import {
  FIXED_DT,
  LANE_HALF_WIDTH,
  MAX_FRAME_DT,
  MAX_STEPS_PER_FRAME,
  PHYSICS as P,
  type RaceSettings,
  TRACK_LENGTH_UNITS,
  fieldHalfWidth,
} from "./config";

/** Pure race physics. No store, DOM or clock access. */

export interface PlayerState {
  /** Lateral position, x units, within +-(halfWidth - radius). */
  x: number;
  /** Lateral velocity, lane units / s. */
  vx: number;
  /** Camera progress 0..1 (track y of the racer's body before lead). */
  y: number;
  /** Forward speed, progress / s. */
  vf: number;
  /** Visual lead ahead of the camera in y units (surge / ease). */
  lead: number;
  /** Radians, 0 = straight ahead, + = right, smoothed from velocity. */
  heading: number;
  /** Boost meter 0..1. */
  boost: number;
  boostActive: boolean;
  /** True after emptying until the meter regenerates past the relock level. */
  boostLocked: boolean;
}

export interface PlayerInput {
  /** -1 (left) .. 1 (right). */
  x: number;
  /** -1 (ease off) .. 1 (surge). */
  y: number;
  boost: boolean;
}

export type PhysicsParams = Pick<
  RaceSettings,
  | "raceDurationSec"
  | "acceleration"
  | "steeringSensitivity"
  | "drag"
  | "boostStrength"
  | "boostRegen"
  | "boostDrain"
>;

export function createPlayer(): PlayerState {
  return {
    x: 0,
    vx: 0,
    y: 0,
    vf: 0,
    lead: 0,
    heading: 0,
    boost: 1,
    boostActive: false,
    boostLocked: false,
  };
}

const clamp = (v: number, lo: number, hi: number) =>
  v < lo ? lo : v > hi ? hi : v;

/** Progress per second of an unsteered, un-boosted run: finishes in par. */
export function cruiseSpeed(raceDurationSec: number): number {
  return 1 / Math.max(raceDurationSec, 1);
}

/** Forward speed multiplier for the vertical steering axis. */
export function throttleMultiplier(inputY: number): number {
  const y = clamp(inputY, -1, 1);
  return 1 + (y > 0 ? P.surge * y : P.ease * y);
}

/** Largest |x| the racer's centre may reach in a field of `halfWidth`. */
export function laneLimit(halfWidth: number = LANE_HALF_WIDTH): number {
  return fieldHalfWidth(halfWidth) - P.playerRadius;
}

/**
 * Advances the racer by exactly one fixed step. `slowMul` is the collision
 * slow-down multiplier (1 = none); `halfWidth` is the play field half-width in
 * x units. Returns a new state.
 */
export function stepPlayer(
  p: PlayerState,
  input: PlayerInput,
  s: PhysicsParams,
  slowMul: number,
  dt: number,
  halfWidth: number = LANE_HALF_WIDTH,
): PlayerState {
  const ix = clamp(input.x, -1, 1);
  const iy = clamp(input.y, -1, 1);

  // Lateral: force - drag * velocity, semi-implicit Euler.
  let vx =
    p.vx +
    (ix * P.lateralAccel * s.steeringSensitivity -
      P.lateralDrag * s.drag * p.vx) *
      dt;
  let x = p.x + vx * dt;
  const limit = laneLimit(halfWidth);
  if (x > limit) {
    x = limit;
    if (vx > 0) vx = 0;
  } else if (x < -limit) {
    x = -limit;
    if (vx < 0) vx = 0;
  }

  // Boost meter.
  let boost = p.boost;
  let locked = p.boostLocked;
  if (locked && boost >= P.boostRelock) locked = false;
  let active = input.boost && !locked && boost > 0;
  if (active) {
    boost -= s.boostDrain * dt;
    if (boost <= 0) {
      boost = 0;
      active = false;
      locked = true;
    }
  } else {
    boost = Math.min(1, boost + s.boostRegen * dt);
  }

  // Forward speed eases toward the target.
  const target =
    cruiseSpeed(s.raceDurationSec) *
    throttleMultiplier(iy) *
    (active ? 1 + s.boostStrength : 1) *
    slowMul;
  const k = P.forwardResponse * s.acceleration;
  const vf = p.vf + (target - p.vf) * (1 - Math.exp(-k * dt));
  const y = p.y + vf * dt;

  const lead =
    p.lead + (iy * P.leadMax - p.lead) * (1 - Math.exp(-P.leadResponse * dt));

  // Heading derived from velocity, smoothed.
  const forwardUnits = Math.max(vf * TRACK_LENGTH_UNITS, 0.3);
  const wanted = clamp(
    Math.atan2(vx, forwardUnits),
    -P.maxHeading,
    P.maxHeading,
  );
  const heading =
    p.heading + (wanted - p.heading) * (1 - Math.exp(-P.headingResponse * dt));

  return {
    x,
    vx,
    y,
    vf,
    lead,
    heading,
    boost,
    boostActive: active,
    boostLocked: locked,
  };
}

/** Linear blend of two states for rendering between fixed steps. */
export function blendPlayers(
  a: PlayerState,
  b: PlayerState,
  t: number,
): PlayerState {
  const l = (from: number, to: number) => from + (to - from) * t;
  return {
    x: l(a.x, b.x),
    vx: l(a.vx, b.vx),
    y: l(a.y, b.y),
    vf: l(a.vf, b.vf),
    lead: l(a.lead, b.lead),
    heading: l(a.heading, b.heading),
    boost: b.boost,
    boostActive: b.boostActive,
    boostLocked: b.boostLocked,
  };
}

/**
 * Fixed-timestep accumulator: converts a frame's delta into a whole number of
 * `FIXED_DT` steps plus the leftover. Large deltas are clamped, so a hidden
 * tab never produces a huge catch-up.
 */
export function consumeFrameTime(
  remainder: number,
  frameDt: number,
): { steps: number; remainder: number } {
  const dt = clamp(frameDt, 0, MAX_FRAME_DT);
  let acc = remainder + dt;
  let steps = Math.floor(acc / FIXED_DT);
  acc -= steps * FIXED_DT;
  if (steps > MAX_STEPS_PER_FRAME) {
    steps = MAX_STEPS_PER_FRAME;
    acc = 0;
  }
  return { steps, remainder: acc };
}
