/**
 * Swimmer world engine - configuration + renderer contract.
 *
 * Pure and renderer-agnostic: no DOM access, no three.js, no React.
 *
 * ## Coordinate model
 * - Every layer has its own infinite world in CSS pixels.
 * - World x equals viewport x (0 = left edge); the world is unbounded in x so
 *   swimmers may extend beyond the edges (the chunk manager loads a margin).
 * - World y is the scroll axis. The renderer passes one scalar per layer:
 *     layerScrollY = timelineScrollPx * parallaxFactor * parallaxStrength
 *   where timelineScrollPx is the existing `progressToTimelineOffset(...)`
 *   translation (it grows as progress grows, matching CSS translate3d).
 *   Screen position is:  screenY = worldY + layerScrollY,  screenX = worldX.
 *
 * ## Per-swimmer attribute layout (chunk SoA fields AND packed instances)
 * 20 floats per swimmer, grouped as 5 vec4 instance attributes:
 *
 *   vec4 A (offset 0):  homeX, homeY, size, heading   (heading = phase of the base velocity vector)
 *   vec4 B (offset 4):  speed, phase, phase2, curveRate
 *   vec4 C (offset 8):  amp1, tailFreq, tailAmp, tailWaves
 *   vec4 D (offset 12): seed, tint, gloss, threshold
 *   vec4 E (offset 16): amp2, ratio1, ratio2, reach
 *
 * Packed instance buffers are interleaved (stride = 20 floats, index
 * `i * INSTANCE_STRIDE + FIELD.x`). Chunk storage is struct-of-arrays inside
 * one Float32Array: field f of swimmer i lives at `f * capacity + i`.
 */

export type LayerName = "far" | "mid";

export const LAYER_NAMES: readonly LayerName[] = ["far", "mid"];

export const LAYER_INDEX: Record<LayerName, number> = {
  far: 0,
  mid: 1,
};

/** Field indices of the 16-float swimmer record. */
export const FIELD = {
  /** World x of the swimmer's home (path centre), CSS px. */
  homeX: 0,
  /** World y of the home, CSS px (screenY = homeY + layerScrollY). */
  homeY: 1,
  /** Head-to-tail length in CSS px (already multiplied by sizeScale when packed). */
  size: 2,
  /** Phase of the dominant (slowly rotating) velocity component, radians. */
  heading: 3,
  /** Mean swim speed along the path, px per swim-second. */
  speed: 4,
  /** Phase of the 2nd velocity component, radians (also seeds the tail phase). */
  phase: 5,
  /** Phase of the 3rd velocity component, radians. */
  phase2: 6,
  /** Signed angular rate of the dominant velocity component (rad per swim-second). Sign = turn direction. */
  curveRate: 7,
  /** Relative amplitude (0.25..0.4) of the 2nd velocity component. */
  amp1: 8,
  /** Tail wave angular frequency, rad per tail-second. */
  tailFreq: 9,
  /** Tail lateral amplitude as a fraction of size. */
  tailAmp: 10,
  /** Number of tail wave cycles along the tail. */
  tailWaves: 11,
  /** Stable random id in [0,1). Use for per-instance hashing in shaders. */
  seed: 12,
  /** Palette position in [0,1) (renderer maps to bubblegum colours). */
  tint: 13,
  /** Head glossiness 0.2..1. */
  gloss: 14,
  /** Density keep-threshold in [0,1); kept when threshold < multiplier / MAX_DENSITY_FACTOR. */
  threshold: 15,
  /** Relative amplitude (0.1..0.18) of the 3rd velocity component. */
  amp2: 16,
  /** Signed angular-rate ratio of the 2nd component vs curveRate (|r| 1.5..3.2). */
  ratio1: 17,
  /** Signed angular-rate ratio of the 3rd component vs curveRate (|r| 3..5.5). */
  ratio2: 18,
  /** Upper bound (px) on the swimmer's distance from its home (CPU culling only). */
  reach: 19,
} as const;

/** Floats per swimmer, in both chunk storage and packed instance buffers. */
export const FIELD_COUNT = 20;
export const INSTANCE_STRIDE = FIELD_COUNT;

/** Highest effective multiplier (density x layer override) that can be shown. */
export const MAX_DENSITY_FACTOR = 4;

/** Desktop reference viewport that the per-layer population targets refer to. */
export const REFERENCE_VIEWPORT = { width: 1440, height: 900 } as const;
export const REFERENCE_AREA =
  REFERENCE_VIEWPORT.width * REFERENCE_VIEWPORT.height;

export const DEFAULT_WORLD_SEED = 0x5eed1b;

export interface LayerConfig {
  name: LayerName;
  index: number;
  /**
   * Multiple of timeline movement (px) this layer scrolls by. Depth order,
   * slowest to fastest: FAR (0.2) < NEAR/MID (0.45) < timeline rail (1x), so
   * the biggest swimmers move downward faster than the FAR layer while the
   * timeline and the player depth plane stay at the intermediate speed between
   * the FAR and NEAR swimmer layers. Mirrors the camera parallax factors in
   * lib/ascension/config.ts (far 0.35 < plane 1 < near 1.6).
   */
  parallax: number;
  /** Visible swimmers on the 1440x900 reference viewport at multiplier 1. */
  targetCount: number;
  /** Head-to-tail size range, CSS px. */
  sizeMin: number;
  sizeMax: number;
  /** 0 = sharp, 1 = very soft, >1 = extra-wide feather (renderer maps to edge feather / blur). */
  softness: number;
  opacity: number;
  /** Mean path speed range, px per swim-second. */
  speedMin: number;
  speedMax: number;
  /**
   * Tail wave angular frequency range, rad per tail-second (the tail clock
   * additionally runs at TAIL_TIME_RATE 0.5): far 7.2-12 and mid 8-14 give an
   * effective 3.6-6 / 4-7 rad/s, i.e. 1/10 and 1/3 of the earlier 72-120 / 24-42.
   */
  tailFreqMin: number;
  tailFreqMax: number;
  /** Tail amplitude range, fraction of size. */
  tailAmpMin: number;
  tailAmpMax: number;
  /** Radius of the dominant arc (speed / |curveRate|), CSS px. */
  pathRadiusMin: number;
  pathRadiusMax: number;
  /** Square chunk edge length, CSS px. */
  chunkSize: number;
}

export const LAYER_CONFIGS: Record<LayerName, LayerConfig> = {
  far: {
    name: "far",
    index: 0,
    // Slowest swimmers: 0.2x the timeline rail, so the small FAR swimmers drift
    // downward well behind the rail, the cards and the NEAR layer.
    parallax: 0.2,
    targetCount: 177.5,
    sizeMin: 10,
    sizeMax: 22,
    softness: 0.05,
    opacity: 0.9,
    speedMin: 180,
    speedMax: 420,
    tailFreqMin: 7.2,
    tailFreqMax: 12,
    tailAmpMin: 0.08,
    tailAmpMax: 0.16,
    pathRadiusMin: 1050,
    pathRadiusMax: 2250,
    chunkSize: 900,
  },
  mid: {
    name: "mid",
    index: 1,
    // Nearest swimmer layer: 0.45x the timeline rail, so the biggest (NEAR)
    // swimmers move downward faster than the FAR layer but still behind the
    // rail. Depth order, slowest to fastest: FAR (0.2) < NEAR/MID (0.45) <
    // timeline rail (1x), keeping the timeline and the player depth plane at
    // the intermediate speed between the FAR and NEAR swimmer layers.
    parallax: 0.45,
    // One third of the previous 80 / 9 (~8.9 -> ~3.0 per 1440x900 viewport).
    // generateChunk clamps every chunk to at least one candidate
    // (Math.max(1, ...)) and capacity derives from the same expectation, so
    // the lower target causes no empty-chunk or capacity problems.
    targetCount: 80 / 27,
    sizeMin: 70,
    sizeMax: 140,
    softness: 0.05,
    opacity: 1,
    speedMin: 360,
    speedMax: 780,
    tailFreqMin: 8,
    tailFreqMax: 14,
    tailAmpMin: 0.1,
    tailAmpMax: 0.2,
    pathRadiusMin: 1800,
    pathRadiusMax: 3300,
    chunkSize: 1200,
  },
};

/** Edge of a far-layer school region (lattice cell), CSS px. */
export const SCHOOL_CELL = 1500;
/** Edge of the second, larger heading octave, CSS px. */
export const SCHOOL_CELL_LARGE = 3600;
/** Edge of a compact far-layer school's cell (one school per cell), CSS px. */
export const SCHOOL_GROUP_CELL = 380;
/** Max distance (px) a far swimmer's home is pulled towards its school centre. */
export const SCHOOL_MAX_SHIFT = 240;

/**
 * Max |offset| of a swimmer from its home = this x arc radius (see worldgen):
 * 1 (dominant arc) + amp1/|ratio1| + amp2/|ratio2| <= 1 + 0.4/1.5 + 0.18/3.
 */
export const PATH_EXTENT_FACTOR = 1.35;

/** Sum of the relative velocity amplitudes bounds the peak speed: 1 + 0.4 + 0.18 (rounded up). */
export const PEAK_SPEED_FACTOR = 1.6;

/**
 * The renderer re-packs when swim time advanced this much (swim-seconds); the
 * pack-time cull margin covers MARGIN_SWIM_SECONDS of travel at peak speed.
 */
export const REPACK_SWIM_SECONDS = 0.25;
export const MARGIN_SWIM_SECONDS = 0.6;

/**
 * Furthest a swimmer's drawn geometry can reach from its home position, in
 * px (travel domain + full body length + cull slack for the re-pack interval).
 * Chunk range padding uses this as the margin.
 */
export function layerExtent(layer: LayerName, sizeScale = 1): number {
  const c = LAYER_CONFIGS[layer];
  return (
    (layer === "far" ? SCHOOL_MAX_SHIFT : 0) +
    PATH_EXTENT_FACTOR * c.pathRadiusMax +
    c.sizeMax * sizeScale +
    c.speedMax * PEAK_SPEED_FACTOR * MARGIN_SWIM_SECONDS
  );
}
