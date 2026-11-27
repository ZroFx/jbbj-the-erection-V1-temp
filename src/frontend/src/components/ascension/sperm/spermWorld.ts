import {
  BufferGeometry,
  DoubleSide,
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedInterleavedBuffer,
  InstancedMesh,
  InterleavedBufferAttribute,
  ShaderMaterial,
  Vector2,
  Vector3,
} from "three";
import { progressToTimelineOffset } from "../../../lib/ascension/scale";
import {
  ChunkManager,
  type LayerNumbers,
  type PackResult,
  type PackedBuffers,
  type QualitySettings,
  type WorldView,
  createPackedBuffers,
} from "../../../lib/sperm/chunkManager";
import {
  INSTANCE_STRIDE,
  LAYER_CONFIGS,
  LAYER_NAMES,
  type LayerName,
  REPACK_SWIM_SECONDS,
} from "../../../lib/sperm/config";
import type { useSpermSettings } from "../../../lib/sperm/spermSettings";
import { createSwimmerGeometry } from "./spermGeometry";
import { swimmerFragmentShader, swimmerVertexShader } from "./spermShaders";
import { type SteerLayer, createSteerLayer } from "./spermSteer";

type Settings = ReturnType<typeof useSpermSettings.getState>;

/**
 * Instances are packed for a window padded by this fraction of the viewport
 * height above and below the screen, and re-packed only once the layer has
 * scrolled REPACK_SCROLL_FRACTION of the viewport height since the last pack
 * (always less than the pad, so nothing can scroll into view unpacked). The
 * vertex shader applies the exact scroll every frame through uScrollY.
 */
const PACK_PAD_FRACTION = 0.5;
const REPACK_SCROLL_FRACTION = 0.25;

/**
 * Extra vertical travel multiplier of the FAR layer relative to its configured
 * parallax, applied in the one shared transform below so browsing and racing
 * behave identically. Camera depth order, as speed relative to the timeline
 * rail (1x): background 0 < FAR (0.2 x this) < MID (0.45) < rail 1 < cards
 * 1.12 < hero. Even at the debug parallax strength maximum (2) both swimmer
 * layers stay slower than the rail.
 */
export const FAR_DRIFT_BOOST = 1;

export interface SpermWorld {
  manager: ChunkManager;
  /** Layers owned by this world (others are never packed or tracked). */
  layers: readonly LayerName[];
  /** Padded view the chunk manager actually loads and packs against. */
  packView: WorldView;
  /** Layer scroll (px) the current instance buffers were packed at. */
  packedScroll: Record<LayerName, number>;
  buffers: PackedBuffers;
  meshes: Record<LayerName, InstancedMesh>;
  materials: Record<LayerName, ShaderMaterial>;
  interleaved: Record<LayerName, InstancedInterleavedBuffer>;
  /** Per-swimmer heading-steering state and its instanced `aF` rows. */
  steer: Record<LayerName, SteerLayer>;
  steerAttrs: Record<LayerName, InstancedBufferAttribute>;
  view: WorldView;
  result: PackResult | null;
  signature: number[];
  /** Swim time (swim-seconds) the current instance buffers were culled for. */
  packedSwimTime: number;
  dispose: () => void;
}

/** Builds the shared geometry, three layer materials/meshes and packed buffers. */
export function createSpermWorld(
  maxInstances: LayerNumbers,
  layers: readonly LayerName[] = LAYER_NAMES,
): SpermWorld {
  const base = createSwimmerGeometry();
  // Layers owned by another canvas get empty buffers and are never loaded.
  const max: LayerNumbers = {
    far: layers.includes("far") ? maxInstances.far : 0,
    mid: layers.includes("mid") ? maxInstances.mid : 0,
  };
  const buffers = createPackedBuffers(max);
  const meshes = {} as Record<LayerName, InstancedMesh>;
  const materials = {} as Record<LayerName, ShaderMaterial>;
  const interleaved = {} as Record<LayerName, InstancedInterleavedBuffer>;
  const steer = {} as Record<LayerName, SteerLayer>;
  const steerAttrs = {} as Record<LayerName, InstancedBufferAttribute>;
  const geometries: BufferGeometry[] = [];

  for (const layer of LAYER_NAMES) {
    const cfg = LAYER_CONFIGS[layer];
    const buffer = new InstancedInterleavedBuffer(
      buffers[layer],
      INSTANCE_STRIDE,
      1,
    );
    buffer.setUsage(DynamicDrawUsage);
    const geometry = new BufferGeometry();
    geometry.setIndex(base.getIndex());
    geometry.setAttribute("position", base.getAttribute("position"));
    geometry.setAttribute("aA", new InterleavedBufferAttribute(buffer, 4, 0));
    geometry.setAttribute("aB", new InterleavedBufferAttribute(buffer, 4, 4));
    geometry.setAttribute("aC", new InterleavedBufferAttribute(buffer, 4, 8));
    geometry.setAttribute("aD", new InterleavedBufferAttribute(buffer, 4, 12));
    geometry.setAttribute("aE", new InterleavedBufferAttribute(buffer, 4, 16));
    const steerState = createSteerLayer(max[layer]);
    const steerAttr = new InstancedBufferAttribute(steerState.data, 4);
    steerAttr.setUsage(DynamicDrawUsage);
    geometry.setAttribute("aF", steerAttr);
    steer[layer] = steerState;
    steerAttrs[layer] = steerAttr;
    geometries.push(geometry);

    const material = new ShaderMaterial({
      vertexShader: swimmerVertexShader,
      fragmentShader: swimmerFragmentShader,
      uniforms: {
        uScrollY: { value: 0 },
        uBlur: { value: 0 },
        uSwimTime: { value: 0 },
        uTailTime: { value: 0 },
        uPixelRatio: { value: 1 },
        uViewport: { value: new Vector2(1, 1) },
        uCursor: { value: new Vector3(0, 0, 0) },
        uSoftness: { value: cfg.softness },
        uOpacity: { value: cfg.opacity },
        uSolid: { value: layer === "mid" ? 1 : 0 },
      },
      transparent: true,
      // The y-down clip mapping mirrors the mesh, so winding is flipped for the
      // head fan; never rely on face culling.
      side: DoubleSide,
      depthTest: false,
      depthWrite: false,
    });

    const mesh = new InstancedMesh(geometry, material, Math.max(1, max[layer]));
    mesh.count = 0;
    mesh.frustumCulled = false;
    mesh.renderOrder = cfg.index;
    meshes[layer] = mesh;
    materials[layer] = material;
    interleaved[layer] = buffer;
  }

  return {
    manager: new ChunkManager({ layers }),
    layers,
    packView: {
      width: 1,
      height: 1,
      scrollY: { far: 0, mid: 0 },
      densityMultiplier: 1,
      populations: { far: 1, mid: 1 },
      sizeScale: 1,
      swimTime: 0,
    },
    packedScroll: { far: Number.NaN, mid: Number.NaN },
    buffers,
    meshes,
    materials,
    interleaved,
    steer,
    steerAttrs,
    view: {
      width: 1,
      height: 1,
      scrollY: { far: 0, mid: 0 },
      densityMultiplier: 1,
      populations: { far: 1, mid: 1 },
      sizeScale: 1,
      swimTime: 0,
    },
    result: null,
    signature: [],
    packedSwimTime: 0,
    dispose: () => {
      for (const g of geometries) g.dispose();
      base.dispose();
      for (const layer of LAYER_NAMES) {
        materials[layer].dispose();
        meshes[layer].dispose();
      }
    },
  };
}

/**
 * Refreshes world.view from progress + settings. Returns true when anything that
 * affects the packed instances changed (so the caller must update/pack/upload).
 */
export function syncView(
  world: SpermWorld,
  width: number,
  height: number,
  viewportHeight: number,
  progress: number,
  settings: Settings,
  quality: QualitySettings,
  swimTime: number,
  overscroll = 0,
): boolean {
  const timelinePx = progressToTimelineOffset(progress, viewportHeight);
  const { view } = world;
  view.width = width;
  view.height = height;
  view.densityMultiplier =
    settings.densityMultiplier * quality.densityMultiplier;
  view.sizeScale = settings.sizeScale;
  view.swimTime = swimTime;
  for (const layer of LAYER_NAMES) {
    // The visual-only elastic overscroll (px) shifts every layer equally.
    view.scrollY[layer] =
      timelinePx *
        LAYER_CONFIGS[layer].parallax *
        (layer === "far" ? FAR_DRIFT_BOOST : 1) *
        settings.parallaxStrength +
      overscroll;
    view.populations[layer] = settings.populations[layer];
  }
  // Scroll is deliberately not part of the signature: only a pack-relevant
  // scroll distance (below) forces a re-pack, not every scrolling frame.
  const next = [
    view.densityMultiplier,
    view.populations.far,
    view.populations.mid,
    view.sizeScale,
    width,
    height,
  ];
  const prev = world.signature;
  const changed = next.some((v, i) => v !== prev[i]);
  if (changed) world.signature = next;
  const limit = height * REPACK_SCROLL_FRACTION;
  // NaN (never packed) fails the comparison and so counts as scrolled.
  const scrolled = world.layers.some(
    (layer) =>
      !(Math.abs(view.scrollY[layer] - world.packedScroll[layer]) < limit),
  );
  // Swimmers travel, so the cull (done on the CPU with a travel margin) is
  // refreshed whenever swim time advanced by one re-pack interval.
  const travelled =
    Math.abs(swimTime - world.packedSwimTime) >= REPACK_SWIM_SECONDS;
  return changed || scrolled || travelled;
}

/** Runs the chunk manager, then uploads only the used range of each layer. */
export function packAndUpload(world: SpermWorld): PackResult {
  const { view, packView } = world;
  world.packedSwimTime = view.swimTime ?? 0;
  // Shift the window by `pad` and grow it by 2*pad: the manager's own cull then
  // keeps swimmers up to `pad` px beyond both screen edges.
  const pad = view.height * PACK_PAD_FRACTION;
  packView.width = view.width;
  packView.height = view.height + 2 * pad;
  packView.densityMultiplier = view.densityMultiplier;
  packView.sizeScale = view.sizeScale;
  packView.swimTime = view.swimTime;
  packView.margin = view.margin;
  packView.lookahead = view.lookahead ?? view.height;
  for (const layer of LAYER_NAMES) {
    packView.scrollY[layer] = view.scrollY[layer] + pad;
    packView.populations[layer] = view.populations[layer];
    world.packedScroll[layer] = view.scrollY[layer];
  }
  world.manager.update(packView);
  const result = world.manager.pack(packView, world.buffers);
  for (const layer of LAYER_NAMES) {
    const count = result.counts[layer];
    const buffer = world.interleaved[layer];
    buffer.clearUpdateRanges();
    if (count > 0) {
      buffer.addUpdateRange(0, count * INSTANCE_STRIDE);
      buffer.needsUpdate = true;
    }
    world.meshes[layer].count = count;
  }
  world.result = result;
  return result;
}
