import { raceFrame } from "@/lib/race";
import { Canvas, advance, useThree } from "@react-three/fiber";
import {
  type RefObject,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
} from "react";
import type { Ref } from "react";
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
import { FIELD, INSTANCE_STRIDE, LAYER_CONFIGS } from "../../lib/sperm/config";
import { spermClock } from "../ascension/sperm/spermClock";
import {
  HEAD_FROM_BODY_CENTER,
  TAIL_REACH_FROM_HEAD,
  createSwimmerGeometry,
} from "../ascension/sperm/spermGeometry";
import {
  swimmerFragmentShader,
  swimmerVertexShader,
} from "../ascension/sperm/spermShaders";

/** Medium MID-layer swimmer length in px (the layer spans 70..140). */
export const MID_RACER_SIZE = 100;

/** Canvas edge in px for a swimmer of `size`: head centre at its middle. */
export function midRacerCanvasPx(size: number): number {
  return Math.ceil(2 * (TAIL_REACH_FROM_HEAD + 0.12) * size);
}

/** Multiplier on the shared tail clock for the player (lively at par speed). */
const TAIL_RATE = 1.5;
const MID_CFG = LAYER_CONFIGS.mid;
/** Time constant (s) of the low-pass on the racer's heading rate. */
const TURN_TAU = 0.18;
/** Cap (rad/s) on the raw heading rate fed into the smoothing. */
const TURN_RATE_CAP = 6;
/** A per-frame heading change above this (rad) is a reset, not a turn. */
const HEADING_JUMP = 0.35;

export interface MidRacerHandle {
  /** Sync tail pace / amplitude from raceFrame and draw one frame. */
  update: () => void;
}

interface MidRacerProps {
  /** Swimmer head-to-tail length in px. */
  size: number;
  ref?: Ref<MidRacerHandle>;
}

interface Rig {
  mesh: InstancedMesh;
  material: ShaderMaterial;
  buffer: InstancedInterleavedBuffer;
  data: Float32Array;
  lastTail: number;
  /** Wall-clock ms and heading of the previous frame, and the smoothed rate. */
  lastNow: number;
  lastHeading: number;
  turn: number;
  tail: number;
  gain: number;
  amp: number;
  dispose: () => void;
}

/** One instance of the real swimmer mesh + shaders, in the packed 20-float layout. */
function createRig(size: number): Rig {
  const base = createSwimmerGeometry();
  const data = new Float32Array(INSTANCE_STRIDE);
  data[FIELD.size] = size;
  data[FIELD.curveRate] = 0.001; // finite, speed 0: the pose stays at rest
  data[FIELD.tailFreq] = MID_CFG.tailFreqMax;
  data[FIELD.tailAmp] = MID_CFG.tailAmpMin;
  data[FIELD.tailWaves] = 1.5;
  data[FIELD.gloss] = 1;
  data[FIELD.ratio1] = 2;
  data[FIELD.ratio2] = 4;
  const buffer = new InstancedInterleavedBuffer(data, INSTANCE_STRIDE, 1);
  buffer.setUsage(DynamicDrawUsage);
  const geometry = new BufferGeometry();
  geometry.setIndex(base.getIndex());
  geometry.setAttribute("position", base.getAttribute("position"));
  for (const [i, name] of ["aA", "aB", "aC", "aD", "aE"].entries()) {
    geometry.setAttribute(
      name,
      new InterleavedBufferAttribute(buffer, 4, i * 4),
    );
  }
  // No cursor steering for the player (aF.w = 0).
  geometry.setAttribute(
    "aF",
    new InstancedBufferAttribute(new Float32Array(4), 4),
  );
  const material = new ShaderMaterial({
    vertexShader: swimmerVertexShader,
    fragmentShader: swimmerFragmentShader,
    uniforms: {
      uScrollY: { value: 0 },
      uBlur: { value: 0 },
      uSwimTime: { value: 0 },
      uTailTime: { value: 0 },
      uTurnRate: { value: 0 },
      uPixelRatio: { value: 1 },
      uViewport: { value: new Vector2(1, 1) },
      uCursor: { value: new Vector3(0, 0, 0) },
      uSoftness: { value: MID_CFG.softness },
      uOpacity: { value: MID_CFG.opacity },
      uSolid: { value: 1 },
    },
    transparent: true,
    side: DoubleSide,
    depthTest: false,
    depthWrite: false,
  });
  const mesh = new InstancedMesh(geometry, material, 1);
  mesh.frustumCulled = false;
  return {
    mesh,
    material,
    buffer,
    data,
    lastTail: spermClock.tail,
    lastNow: performance.now(),
    lastHeading: raceFrame.heading,
    turn: 0,
    tail: 0,
    gain: TAIL_RATE,
    amp: MID_CFG.tailAmpMin,
    dispose: () => {
      geometry.dispose();
      base.dispose();
      material.dispose();
      mesh.dispose();
    },
  };
}

interface SceneProps {
  size: number;
  driverRef: RefObject<(() => void) | null>;
}

/** Owns the racer mesh and publishes a one-frame driver for the race loop. */
function RacerScene({ size, driverRef }: SceneProps) {
  const get = useThree((s) => s.get);
  const rig = useMemo(() => createRig(size), [size]);
  useEffect(() => () => rig.dispose(), [rig]);

  useEffect(() => {
    const u = rig.material.uniforms;
    driverRef.current = () => {
      const state = get();
      const { width, height } = state.size;
      if (width === 0 || height === 0) return;

      // Pace from the shared tail clock, scaled by speed and boost; the
      // accumulated phase never jumps when the pace changes.
      const now = spermClock.tail;
      const dt = Math.max(0, Math.min(now - rig.lastTail, 0.25));
      rig.lastTail = now;
      const v = Math.min(Math.max(raceFrame.speed, 0), 2.4);
      const boost = raceFrame.boosting ? 1 : 0;
      const gainTarget = TAIL_RATE * (0.6 + 0.5 * v) * (1 + 0.45 * boost);
      const ampTarget = 0.12 + 0.045 * Math.min(v, 2) + 0.035 * boost;
      rig.gain += (gainTarget - rig.gain) * 0.2;
      rig.amp += (ampTarget - rig.amp) * 0.2;
      rig.tail += dt * rig.gain;

      // Turn follow-through signal: the per-frame change of the eased race
      // heading, low-passed into one rad/s value (the shader lags the tail).
      const wall = performance.now();
      const wdt = Math.min((wall - rig.lastNow) / 1000, 0.1);
      const dh = raceFrame.heading - rig.lastHeading;
      if (wdt > 0.0005) {
        const rate =
          Math.abs(dh) > HEADING_JUMP
            ? 0
            : Math.max(-TURN_RATE_CAP, Math.min(TURN_RATE_CAP, dh / wdt));
        rig.turn += (rate - rig.turn) * (1 - Math.exp(-wdt / TURN_TAU));
        if (Math.abs(rig.turn) < 1e-4) rig.turn = 0;
        rig.lastNow = wall;
        rig.lastHeading = raceFrame.heading;
      }

      rig.data[FIELD.homeX] = width / 2 - HEAD_FROM_BODY_CENTER * size;
      rig.data[FIELD.homeY] = height / 2;
      rig.data[FIELD.tailAmp] = rig.amp;
      rig.buffer.needsUpdate = true;
      u.uTailTime.value = rig.tail;
      u.uTurnRate.value = rig.turn;
      u.uPixelRatio.value = state.viewport.dpr;
      u.uViewport.value.set(width, height);
      advance(performance.now() / 1000, false, state);
    };
    return () => {
      driverRef.current = null;
    };
  }, [rig, get, size, driverRef]);

  return <primitive object={rig.mesh} />;
}

/**
 * The player's body: the exact MID-layer swimmer (shared geometry, shaders and
 * tail clock) in its own small canvas, with its original white colours (no
 * tint). It never runs its own loop (frameloop "never"): the race
 * loop's `update()` renders one frame. The head centre sits at the canvas
 * centre and the head points along +x; the parent rotates and positions it.
 */
export function MidRacer({ size, ref }: MidRacerProps) {
  const driverRef = useRef<(() => void) | null>(null);
  useImperativeHandle(ref, () => ({ update: () => driverRef.current?.() }), []);
  const dpr = Math.min(window.devicePixelRatio || 1, 2);

  return (
    <Canvas
      orthographic
      flat
      frameloop="never"
      dpr={dpr}
      // Transforms rotate this element; measure the untransformed box.
      resize={{ scroll: false, offsetSize: true, debounce: 0 }}
      camera={{ position: [0, 0, 10], near: 0.1, far: 100, zoom: 1 }}
      gl={{ alpha: true, antialias: false }}
      style={{ pointerEvents: "none" }}
      aria-hidden="true"
    >
      <RacerScene size={size} driverRef={driverRef} />
    </Canvas>
  );
}

export default MidRacer;
