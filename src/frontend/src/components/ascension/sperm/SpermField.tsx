import { Canvas, addEffect, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { stepScrollFrame } from "../../../hooks/useAscensionController";
import {
  cameraScrollPx,
  stepCamera,
} from "../../../lib/ascension/cameraController";
import { SWIMMER_CAMERA_PARALLAX } from "../../../lib/ascension/config";
import { markSceneReady } from "../../../lib/ascension/sceneReady";
import { useAscensionStore } from "../../../lib/ascension/store";
import { computeQuality } from "../../../lib/sperm/chunkManager";
import { FIELD_COUNT, type LayerName } from "../../../lib/sperm/config";
import { useSpermSettings } from "../../../lib/sperm/spermSettings";
import { type SwimPose, swimPosePacked } from "../../../lib/sperm/worldgen";
import {
  SWIM_TIME_RATE,
  TAIL_TIME_RATE,
  advanceSpermClock,
  mergeVisible,
  spermClock,
} from "./spermClock";
import {
  ATTRACT_RADIUS_PX,
  CURSOR_FOLLOW_SECONDS,
  attachSpermPointer,
  easePointerStrength,
  isSpermPointerAttached,
  spermAttractDebug,
  spermPointer,
} from "./spermPointer";
import { stepSteer } from "./spermSteer";
import { createSpermWorld, packAndUpload, syncView } from "./spermWorld";
import { hasWebGL } from "./webglSupport";

const COARSE_POINTER = "(pointer: coarse)";
const READOUT_INTERVAL_MS = 250;
const ATTRACT_COUNT_INTERVAL_MS = 250;

/** Attracted swimmers per layer, summed across canvases before publishing. */
const attractedByLayer: Record<LayerName, number> = { far: 0, mid: 0 };

function publishAttracted() {
  useAscensionStore
    .getState()
    .setAttractedCount(attractedByLayer.far + attractedByLayer.mid);
}

const countPose: SwimPose = { x: 0, y: 0, heading: 0 };

function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(
    () =>
      typeof window.matchMedia === "function" &&
      window.matchMedia(query).matches,
  );
  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const mql = window.matchMedia(query);
    const onChange = () => setMatches(mql.matches);
    onChange();
    mql.addEventListener("change", onChange);
    return () => mql.removeEventListener("change", onChange);
  }, [query]);
  return matches;
}

type ReadyKey = "swimmers-far" | "swimmers-mid";

function readyKeys(layers: readonly LayerName[]): ReadyKey[] {
  const keys: ReadyKey[] = [];
  if (layers.includes("far")) keys.push("swimmers-far");
  if (layers.includes("mid")) keys.push("swimmers-mid");
  return keys;
}

/** Frames that must render after the first upload before the gate is signalled. */
const READY_FRAMES = 2;

interface SceneProps {
  layers: readonly LayerName[];
  viewportHeight: number;
  coarse: boolean;
  /** Extra canvas width (px) past the right edge, for the drawer's scene shift. */
  overscanPx: number;
}

/** Owns the meshes of its layers and the per-frame simulation/upload loop. */
function SwimScene({ layers, viewportHeight, coarse, overscanPx }: SceneProps) {
  const width = useThree((s) => s.size.width);
  const height = useThree((s) => s.size.height);
  const dpr = useThree((s) => s.viewport.dpr);
  const gl = useThree((s) => s.gl);
  const stats = useRef({
    fps: 0,
    lastReadout: 0,
    frames: 0,
    ready: false,
    attract: 0,
    cx: 0,
    cy: 0,
    lastCount: 0,
  });

  const quality = useMemo(
    () =>
      computeQuality({
        // Quality tiers follow the visible viewport, not the over-scanned canvas.
        width: Math.max(width - overscanPx, 1),
        height,
        isMobile: coarse,
        deviceMemory: (navigator as Navigator & { deviceMemory?: number })
          .deviceMemory,
      }),
    [width, height, coarse, overscanPx],
  );
  const { far, mid } = quality.maxInstances;
  const world = useMemo(
    () => createSpermWorld({ far, mid }, layers),
    [far, mid, layers],
  );
  useEffect(() => () => world.dispose(), [world]);
  useEffect(
    () => () => {
      for (const layer of layers) attractedByLayer[layer] = 0;
      publishAttracted();
    },
    [layers],
  );

  // R3F runs global effects at the start of every loop iteration, before any
  // canvas renders. Stepping the shared scroll simulation here (idempotent per
  // frame timestamp) means both canvases and the DOM layers always read the
  // snapshot for the frame being drawn, whichever frame callback runs first.
  // The shared vertical camera is stepped the same way, so the canvases and
  // the DOM planes always show the same camera for the frame being drawn.
  useEffect(
    () =>
      addEffect((timestamp) => {
        stepCamera(timestamp);
        stepScrollFrame(timestamp);
      }),
    [],
  );
  // Camera-induced offset is a scroll offset of this canvas's layer (the field
  // is endless, so no strip is ever uncovered). It is kept apart from the
  // swimmers' own swimming motion, which stays on their paths. Each canvas
  // draws one layer; its parallax factor is the layer's named camera constant.
  const cameraFactor = SWIMMER_CAMERA_PARALLAX[layers[0]];

  // Prewarm: generate and upload the chunks around the initial view before paint.
  useLayoutEffect(() => {
    world.signature = [];
    syncView(
      world,
      width,
      height,
      viewportHeight,
      useAscensionStore.getState().progress,
      useSpermSettings.getState(),
      quality,
      spermClock.swim,
      useAscensionStore.getState().overscroll +
        cameraScrollPx(cameraFactor, viewportHeight),
    );
    packAndUpload(world);
  }, [world, width, height, viewportHeight, quality, cameraFactor]);

  useFrame((_, delta) => {
    if (document.hidden) return;
    const settings = useSpermSettings.getState();
    const { progress, overscroll } = useAscensionStore.getState();
    const c = stats.current;
    if (!c.ready && c.frames >= READY_FRAMES) {
      c.ready = true;
      for (const key of readyKeys(layers)) markSceneReady(key);
    }
    c.frames++;
    advanceSpermClock(
      performance.now(),
      settings.paused
        ? 0
        : settings.swimSpeed * quality.swimTimeScale * SWIM_TIME_RATE,
      settings.paused
        ? 0
        : Math.max(settings.swimSpeed, 0.25) *
            quality.tailTimeScale *
            TAIL_TIME_RATE,
    );

    const changed = syncView(
      world,
      width,
      height,
      viewportHeight,
      progress,
      settings,
      quality,
      spermClock.swim,
      overscroll + cameraScrollPx(cameraFactor, viewportHeight),
    );
    const result = changed ? packAndUpload(world) : world.result;

    const dt = Math.min(delta, 0.1);
    const wasIdle = c.attract === 0;
    // Attraction is always enabled: the OS prefers-reduced-motion setting is
    // intentionally ignored by explicit product request (the user reported
    // zero cursor response). Touch/pen input is ignored in spermPointer.ts, so
    // touch-only devices never attract.
    c.attract = easePointerStrength(c.attract, true, dt);
    const rect = c.attract > 0 ? gl.domElement.getBoundingClientRect() : null;
    if (spermPointer.active) {
      // Smoothed cursor so swimmers steer after it instead of snapping.
      if (wasIdle) {
        c.cx = spermPointer.x;
        c.cy = spermPointer.y;
      } else {
        const k = 1 - Math.exp(-dt / CURSOR_FOLLOW_SECONDS);
        c.cx += (spermPointer.x - c.cx) * k;
        c.cy += (spermPointer.y - c.cy) * k;
      }
    }

    for (const layer of layers) {
      const u = world.materials[layer].uniforms;
      if (rect) {
        // Cursor in this layer's world space: where its swimmers are drawn
        // (world + layer scrollY = screen), same mapping as the vertex shader.
        u.uCursor.value.set(
          c.cx - rect.left,
          c.cy - rect.top - world.view.scrollY[layer],
          c.attract,
        );
      } else {
        u.uCursor.value.z = 0;
      }
      // Heading steering: per-swimmer state advanced here, never in the
      // shader. Position stays on the swimmer's own path; only the integrated
      // heading deflects it. Rows are re-written after every re-pack.
      if (result) {
        const attr = world.steerAttrs[layer];
        const written = stepSteer(
          world.steer[layer],
          world.buffers[layer],
          result.counts[layer],
          u.uCursor.value.x,
          u.uCursor.value.y,
          u.uCursor.value.z,
          spermClock.swim,
          dt,
        );
        if (written) {
          attr.clearUpdateRanges();
          attr.addUpdateRange(0, result.counts[layer] * 4);
          attr.needsUpdate = true;
        }
      }
      u.uScrollY.value = world.view.scrollY[layer];
      u.uSwimTime.value = spermClock.swim;
      u.uTailTime.value = spermClock.tail;
      u.uPixelRatio.value = dpr;
      u.uViewport.value.set(width, height);
    }

    spermAttractDebug.enabled = isSpermPointerAttached();
    spermAttractDebug.strength = c.attract;
    const first = layers[0];
    spermAttractDebug.uCursorX =
      world.materials[first].uniforms.uCursor.value.x;
    spermAttractDebug.uCursorY =
      world.materials[first].uniforms.uCursor.value.y;

    // Low-cadence count of swimmers inside the attraction radius (screen
    // space, from the packed instances at the current swim time). It uses the
    // undeflected swim path: steering only bends it by a few hundred px.
    const nowMs = performance.now();
    if (nowMs - c.lastCount >= ATTRACT_COUNT_INTERVAL_MS) {
      c.lastCount = nowMs;
      const counting = spermPointer.active && result !== null;
      for (const layer of layers) {
        let n = 0;
        if (counting && rect) {
          const buf = world.buffers[layer];
          const total = Math.min(
            result.counts[layer],
            Math.floor(buf.length / FIELD_COUNT),
          );
          const cursorX = c.cx - rect.left;
          const cursorY = c.cy - rect.top - world.view.scrollY[layer];
          const r2 = ATTRACT_RADIUS_PX * ATTRACT_RADIUS_PX;
          for (let i = 0; i < total; i++) {
            swimPosePacked(buf, i, spermClock.swim, countPose);
            const dx = countPose.x - cursorX;
            const dy = countPose.y - cursorY;
            if (dx * dx + dy * dy <= r2) n++;
          }
        }
        attractedByLayer[layer] = n;
      }
      publishAttracted();
    }

    if (delta > 0) {
      const inst = 1 / delta;
      c.fps = c.fps === 0 ? inst : c.fps + (inst - c.fps) * 0.1;
    }
    const now = performance.now();
    if (result && now - c.lastReadout >= READOUT_INTERVAL_MS) {
      c.lastReadout = now;
      settings.setReadouts(
        mergeVisible(layers, result.visible),
        Math.round(c.fps),
      );
    }
  });

  return (
    <group>
      {layers.map((layer) => (
        <primitive key={layer} object={world.meshes[layer]} />
      ))}
    </group>
  );
}

interface Props {
  /** Layers drawn by this canvas (e.g. ["far"] behind the hero, ["mid"] above it). */
  layers: readonly LayerName[];
  viewportHeight: number;
  /** Canvas extends this many px past the right edge (drawer scene shift). */
  overscanPx?: number;
}

/**
 * Batched WebGL swimmer field: one transparent canvas with one instanced draw
 * per assigned layer. Canvases share the world seed, scroll progress and the
 * module-level swim/tail clock. Renders nothing when WebGL is unavailable.
 */
export function SpermField({ layers, viewportHeight, overscanPx = 0 }: Props) {
  const layerKey = layers.join(",");
  const stableLayers = useMemo(
    () => layerKey.split(",") as LayerName[],
    [layerKey],
  );
  const coarse = useMediaQuery(COARSE_POINTER);
  const supported = useMemo(() => hasWebGL(), []);

  // Attraction follows any moving mouse-like pointer. The OS reduced-motion
  // setting is intentionally ignored by explicit product request (the user
  // reported zero cursor response), and primary-pointer media queries are not
  // consulted (hybrid devices report coarse yet emit mouse moves). Touch/pen
  // input is ignored by the pointer handler, so touch-only devices never attract.
  useEffect(() => {
    if (!supported) return;
    return attachSpermPointer();
  }, [supported]);

  // Without WebGL nothing will ever render; release the loading gate instead.
  useEffect(() => {
    if (supported) return;
    for (const key of readyKeys(stableLayers)) markSceneReady(key);
  }, [supported, stableLayers]);

  if (!supported) return null;

  const maxDpr = coarse ? 1.25 : 1.5;
  const dpr = Math.min(window.devicePixelRatio || 1, maxDpr);

  return (
    <Canvas
      orthographic
      flat
      frameloop="always"
      dpr={dpr}
      camera={{ position: [0, 0, 10], near: 0.1, far: 100, zoom: 1 }}
      gl={{
        alpha: true,
        antialias: false,
        powerPreference: "high-performance",
      }}
      style={{ pointerEvents: "none" }}
      aria-hidden="true"
    >
      <SwimScene
        layers={stableLayers}
        viewportHeight={viewportHeight}
        coarse={coarse}
        overscanPx={overscanPx}
      />
    </Canvas>
  );
}

export default SpermField;
