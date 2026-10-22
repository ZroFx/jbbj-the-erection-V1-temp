/**
 * Chunk manager: loads/generates/evicts chunks per layer and packs the
 * visible swimmers into caller-owned, preallocated instance buffers.
 *
 * Usage per frame (see end of file for a full renderer example):
 *   manager.update(view);                 // load ahead, evict behind
 *   const r = manager.pack(view, buffers) // fill interleaved instance data
 *
 * Positions use `screenY = worldY + layerScrollY` (see config.ts).
 */

import {
  DEFAULT_WORLD_SEED,
  FIELD,
  FIELD_COUNT,
  LAYER_CONFIGS,
  LAYER_NAMES,
  type LayerName,
  MARGIN_SWIM_SECONDS,
  MAX_DENSITY_FACTOR,
  PEAK_SPEED_FACTOR,
  REFERENCE_AREA,
  layerExtent,
} from "./config";
import { clamp } from "./rng";
import {
  type ChunkData,
  type SwimPose,
  allocChunkBuffer,
  generateChunk,
  keptCount,
  swimPose,
} from "./worldgen";

export type LayerNumbers = Record<LayerName, number>;
export type LayerCounts = LayerNumbers & { total: number };

/* ----------------------------------------------------------------- quality */

export interface QualityInput {
  /** Viewport width in CSS px. */
  width: number;
  /** Optional viewport height; when given, small screens get a per-pixel boost. */
  height?: number;
  isMobile?: boolean;
  reducedMotion?: boolean;
  /** navigator.deviceMemory (GB) when available. */
  deviceMemory?: number;
}

export interface QualitySettings {
  /** Multiply with the user's densityMultiplier. Desktop 1, mobile ~0.45. */
  densityMultiplier: number;
  /** Hard caps for the packed instance buffers (per layer). */
  maxInstances: LayerNumbers;
  /** Multiply dt when integrating swimTime (0.02 when reduced motion). */
  swimTimeScale: number;
  /** Multiply dt when integrating tailTime (0.05 when reduced motion). */
  tailTimeScale: number;
  reducedMotion: boolean;
}

const DESKTOP_CAPS: LayerNumbers = { far: 4800, mid: 1100 };

/**
 * Quality tiers. Desktop (>=1024px) = 1. Narrow screens are reduced
 * (<768: 0.5, <480: 0.4, mobile devices capped at 0.45) but, because the
 * world density is per-pixel, screens smaller than the 1440x900 reference get
 * a boost of REFERENCE_AREA / area (max 2.2x) so they are not left empty.
 * Low device memory (<=4GB) trims a further 20-40%.
 */
export function computeQuality(input: QualityInput): QualitySettings {
  const { width, isMobile = false, reducedMotion = false } = input;
  let tier = width < 480 ? 0.4 : width < 768 ? 0.5 : width < 1024 ? 0.75 : 1;
  if (isMobile) tier = Math.min(tier, 0.45);
  const memory = input.deviceMemory;
  if (memory !== undefined) {
    if (memory <= 2) tier *= 0.6;
    else if (memory <= 4) tier *= 0.8;
  }
  const area = input.height ? width * input.height : REFERENCE_AREA;
  const boost = clamp(REFERENCE_AREA / area, 1, 2.2);
  const densityMultiplier = tier * boost;
  const capScale = Math.max(0.35, tier);
  return {
    densityMultiplier,
    maxInstances: {
      far: Math.ceil(DESKTOP_CAPS.far * capScale * boost),
      mid: Math.ceil(DESKTOP_CAPS.mid * capScale * boost),
    },
    swimTimeScale: reducedMotion ? 0.02 : 1,
    tailTimeScale: reducedMotion ? 0.05 : 1,
    reducedMotion,
  };
}

/* ------------------------------------------------------------------- views */

export interface WorldView {
  /** Viewport size in CSS px. */
  width: number;
  height: number;
  /** layerScrollY per layer = timelineScrollPx * parallax * parallaxStrength. */
  scrollY: LayerNumbers;
  /** Effective density: settings.densityMultiplier * quality.densityMultiplier. */
  densityMultiplier: number;
  /** Per-layer population overrides (0..2). */
  populations: LayerNumbers;
  /** Size multiplier applied to packed instances (0.4..2.5). */
  sizeScale: number;
  /** Extra load margin in px beyond layerExtent (default 64). */
  margin?: number;
  /** Lookahead in px in the scroll direction (default = viewport height). */
  lookahead?: number;
  /**
   * Swim time (swim-seconds) the instances are being packed for; default 0.
   * Swimmers are culled by their actual position at this time (padded for the
   * travel that can happen before the next pack).
   */
  swimTime?: number;
}

/** Body half-length as a fraction of size (head to tail tip, from the body centre). */
const BODY_REACH = 0.7;

/** Preallocated interleaved instance buffers, FIELD_COUNT floats per swimmer. */
export type PackedBuffers = Record<LayerName, Float32Array>;

export function createPackedBuffers(maxInstances: LayerNumbers): PackedBuffers {
  return {
    far: new Float32Array(maxInstances.far * FIELD_COUNT),
    mid: new Float32Array(maxInstances.mid * FIELD_COUNT),
  };
}

export interface PackResult {
  /** Instances written per layer (draw `counts[layer]` instances). */
  counts: LayerCounts;
  /** Subset whose current position lies inside the viewport (for readouts). */
  visible: LayerCounts;
}

export interface ChunkRange {
  cx0: number;
  cx1: number;
  cy0: number;
  cy1: number;
}

export interface ChunkManagerOptions {
  seed?: number;
  /** Soft cap of cached chunks per layer (LRU beyond it). Default 320 (covers the wide travel-domain chunk range). */
  maxChunksPerLayer?: number;
  /** Extra chunk rings kept before unloading. Default 1. */
  hysteresis?: number;
  /** Layers this manager loads and packs (default: all). */
  layers?: readonly LayerName[];
}

const KEY_OFFSET = 2097152;
const KEY_SPAN = 4194304;

function chunkKey(layerIndex: number, cx: number, cy: number): number {
  return (
    (layerIndex * KEY_SPAN + (cy + KEY_OFFSET)) * KEY_SPAN + (cx + KEY_OFFSET)
  );
}

function emptyCounts(): LayerCounts {
  return { far: 0, mid: 0, total: 0 };
}

/* ----------------------------------------------------------------- manager */

export class ChunkManager {
  readonly seed: number;
  private readonly maxChunks: number;
  private readonly hysteresis: number;
  private readonly cache = new Map<number, ChunkData>();
  private readonly layers: readonly LayerName[];
  private readonly layerChunkCount: LayerNumbers = { far: 0, mid: 0 };
  private readonly pools: Record<LayerName, Float32Array[]> = {
    far: [],
    mid: [],
  };
  private readonly ranges: Partial<Record<LayerName, ChunkRange>> = {};
  private readonly lastScroll: Partial<Record<LayerName, number>> = {};
  private readonly direction: LayerNumbers = { far: 0, mid: 0 };
  private tick = 0;
  private readonly pose: SwimPose = { x: 0, y: 0, heading: 0 };
  private readonly result: PackResult = {
    counts: emptyCounts(),
    visible: emptyCounts(),
  };

  constructor(options: ChunkManagerOptions = {}) {
    this.seed = options.seed ?? DEFAULT_WORLD_SEED;
    this.maxChunks = options.maxChunksPerLayer ?? 320;
    this.layers = options.layers ?? LAYER_NAMES;
    this.hysteresis = options.hysteresis ?? 1;
  }

  /** Number of cached chunks (all layers). */
  get chunkCount(): number {
    return this.cache.size;
  }

  /**
   * Chunk range whose swimmers may be on screen (viewport + extent + margin).
   * With `lookahead` the range also extends >= `lookahead` px in the scroll
   * direction (both ways if no direction is known yet).
   */
  getChunkRange(
    layer: LayerName,
    view: WorldView,
    lookahead: boolean,
  ): ChunkRange {
    const cs = LAYER_CONFIGS[layer].chunkSize;
    const pad = layerExtent(layer, view.sizeScale) + (view.margin ?? 64);
    const scroll = view.scrollY[layer];
    let top = -scroll - pad;
    let bottom = -scroll + view.height + pad;
    if (lookahead) {
      const ahead = view.lookahead ?? view.height;
      const dir = this.direction[layer];
      // Scrolling forward (scrollY grows) reveals smaller world y.
      if (dir >= 0) top -= ahead;
      if (dir <= 0) bottom += ahead;
    }
    return {
      cx0: Math.floor(-pad / cs),
      cx1: Math.floor((view.width + pad) / cs),
      cy0: Math.floor(top / cs),
      cy1: Math.floor(bottom / cs),
    };
  }

  /** Load chunks around/ahead of the view, then unload far-away ones. */
  update(view: WorldView): void {
    this.tick++;
    for (const layer of this.layers) {
      const scroll = view.scrollY[layer];
      const previous = this.lastScroll[layer];
      if (previous !== undefined) {
        const delta = scroll - previous;
        if (Math.abs(delta) > 0.5) this.direction[layer] = delta > 0 ? 1 : -1;
      }
      this.lastScroll[layer] = scroll;
      const range = this.getChunkRange(layer, view, true);
      this.ranges[layer] = range;
      for (let cy = range.cy0; cy <= range.cy1; cy++) {
        for (let cx = range.cx0; cx <= range.cx1; cx++) {
          this.acquire(layer, cx, cy);
        }
      }
    }
    this.evict();
  }

  /**
   * Pack swimmers into `out` (interleaved, FIELD_COUNT floats each). Applies
   * the density keep-test, population overrides, sizeScale, and viewport
   * culling by each swimmer's *current* position (home + analytic swim offset
   * at view.swimTime) with a margin that covers the travel until the next
   * pack. Writes at most `out[layer].length / FIELD_COUNT` instances per
   * layer. The returned object is reused.
   */
  pack(view: WorldView, out: PackedBuffers): PackResult {
    const { counts, visible } = this.result;
    const swimTime = view.swimTime ?? 0;
    const pose = this.pose;
    let total = 0;
    let totalVisible = 0;
    for (const layer of this.layers) {
      const buffer = out[layer];
      const cap = Math.floor(buffer.length / FIELD_COUNT);
      const multiplier = clamp(
        view.densityMultiplier * view.populations[layer],
        0,
        MAX_DENSITY_FACTOR,
      );
      const scroll = view.scrollY[layer];
      const range = this.getChunkRange(layer, view, false);
      let n = 0;
      let seen = 0;
      outer: for (let cy = range.cy0; cy <= range.cy1; cy++) {
        for (let cx = range.cx0; cx <= range.cx1; cx++) {
          const chunk = this.acquire(layer, cx, cy);
          const kept = keptCount(chunk, multiplier);
          const f = chunk.fields;
          const cc = chunk.capacity;
          for (let i = 0; i < kept; i++) {
            const hx = f[FIELD.homeX * cc + i];
            const hy = f[FIELD.homeY * cc + i] + scroll;
            const size = f[FIELD.size * cc + i] * view.sizeScale;
            const body = size * BODY_REACH;
            const slack =
              f[FIELD.speed * cc + i] * PEAK_SPEED_FACTOR * MARGIN_SWIM_SECONDS;
            // Cheap reject: the swimmer can never leave its travel domain.
            const bound = f[FIELD.reach * cc + i] + body + slack;
            if (hx < -bound || hx > view.width + bound) continue;
            if (hy < -bound || hy > view.height + bound) continue;
            swimPose(chunk, i, swimTime, pose);
            const px = pose.x;
            const py = pose.y + scroll;
            const m = body + slack;
            if (px < -m || px > view.width + m) continue;
            if (py < -m || py > view.height + m) continue;
            if (n >= cap) break outer;
            const o = n * FIELD_COUNT;
            for (let k = 0; k < FIELD_COUNT; k++) buffer[o + k] = f[k * cc + i];
            buffer[o + FIELD.size] = size;
            n++;
            if (px >= 0 && px <= view.width && py >= 0 && py <= view.height) {
              seen++;
            }
          }
        }
      }
      counts[layer] = n;
      visible[layer] = seen;
      total += n;
      totalVisible += seen;
    }
    counts.total = total;
    visible.total = totalVisible;
    return this.result;
  }

  /** Drop every cached chunk (buffers return to the pools). */
  clear(): void {
    for (const [key, chunk] of this.cache) this.release(key, chunk);
  }

  private acquire(layer: LayerName, cx: number, cy: number): ChunkData {
    const index = LAYER_CONFIGS[layer].index;
    const key = chunkKey(index, cx, cy);
    let chunk = this.cache.get(key);
    if (!chunk) {
      chunk = generateChunk(
        layer,
        cx,
        cy,
        { seed: this.seed },
        this.pools[layer].pop() ?? allocChunkBuffer(layer),
      );
      this.cache.set(key, chunk);
      this.layerChunkCount[layer]++;
    }
    chunk.lastUsed = this.tick;
    return chunk;
  }

  private release(key: number, chunk: ChunkData): void {
    this.cache.delete(key);
    this.layerChunkCount[chunk.layer]--;
    const pool = this.pools[chunk.layer];
    if (pool.length < 24) pool.push(chunk.fields);
  }

  private evict(): void {
    const h = this.hysteresis;
    for (const [key, chunk] of this.cache) {
      if (chunk.lastUsed === this.tick) continue;
      const r = this.ranges[chunk.layer];
      if (!r) continue;
      if (
        chunk.cx < r.cx0 - h ||
        chunk.cx > r.cx1 + h ||
        chunk.cy < r.cy0 - h ||
        chunk.cy > r.cy1 + h
      ) {
        this.release(key, chunk);
      }
    }
    for (const layer of this.layers) {
      while (this.layerChunkCount[layer] > this.maxChunks) {
        let oldestKey = -1;
        let oldest: ChunkData | undefined;
        for (const [key, chunk] of this.cache) {
          if (chunk.layer !== layer || chunk.lastUsed === this.tick) continue;
          if (!oldest || chunk.lastUsed < oldest.lastUsed) {
            oldest = chunk;
            oldestKey = key;
          }
        }
        if (!oldest) break;
        this.release(oldestKey, oldest);
      }
    }
  }
}

/*
 * Renderer usage example
 * ----------------------
 *   const quality = computeQuality({ width: innerWidth, height: innerHeight,
 *     isMobile: coarsePointer, reducedMotion, deviceMemory });
 *   const manager = new ChunkManager();
 *   const buffers = createPackedBuffers(quality.maxInstances);
 *   let swimTime = 0, tailTime = 0;
 *
 *   // every frame (useFrame), reading the existing Zustand spring progress:
 *   const s = useSpermSettings.getState();
 *   const timelinePx = progressToTimelineOffset(progress, height);
 *   if (!s.paused) {
 *     swimTime += dt * s.swimSpeed * quality.swimTimeScale;
 *     tailTime += dt * Math.max(s.swimSpeed, 0.25) * quality.tailTimeScale;
 *   }
 *   const view: WorldView = {
 *     width, height,
 *     scrollY: {
 *       far:  timelinePx * LAYER_CONFIGS.far.parallax  * s.parallaxStrength,
 *       mid:  timelinePx * LAYER_CONFIGS.mid.parallax  * s.parallaxStrength,
 *     },
 *     densityMultiplier: s.densityMultiplier * quality.densityMultiplier,
 *     populations: s.populations, sizeScale: s.sizeScale, swimTime,
 *   };
 *   manager.update(view);
 *   const { counts, visible } = manager.pack(view, buffers);
 *   for (const layer of LAYER_NAMES) {
 *     // upload buffers[layer] as InterleavedBuffer(stride 20) -> 5 vec4
 *     // attributes (A@0, B@4, C@8, D@12, E@16); mesh.count = counts[layer];
 *     // uniforms: uScrollY = view.scrollY[layer], uSwimTime, uTailTime.
 *     // vertex: pose = swimPose(A,B,C,E,uSwimTime) (SWIM_GLSL);
 *     //         screen = (A.x + pose.x, A.y + pose.y + uScrollY)
 *   }
 *   useSpermSettings.getState().setReadouts(visible, fps); // throttle ~4 Hz
 */
