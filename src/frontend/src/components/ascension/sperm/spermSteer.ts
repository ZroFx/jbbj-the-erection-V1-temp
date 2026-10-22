import { FIELD, FIELD_COUNT } from "../../../lib/sperm/config";
import { ATTRACT_RADIUS_PX } from "./spermPointer";

/**
 * Cursor steering as per-swimmer state. The cursor only decides WHICH swimmers
 * react (inside ATTRACT_RADIUS_PX) and which way they want to face. Each
 * reacting swimmer owns a steering angle `d` that is rate-limited toward that
 * desired heading change and eases back to 0 outside the radius. Position is
 * never a function of the cursor: the swimmer keeps advancing along its own
 * path at the path's own speed, and the only effect of `d` is that the path
 * velocity is rotated by it, so the displacement from the unsteered path
 * (ox, oy) is the integral of (R(d) - I) * v over swim time. Rows are keyed by
 * the swimmer's stable seed, so they survive re-packs and re-ordering.
 */

/** Time constant (s) of the low-pass on the steering angle. */
const STEER_TAU = 0.45;
/** Hard cap on the turn rate (rad/s). */
const STEER_RATE = 1.1;
/** Cap (rad) on the steering angle itself. */
const STEER_CAP = 2.4;
/** Heading error (fraction of PI) beyond which a swimmer ignores the cursor. */
const STEER_IGNORE = 0.75;
/** Deflection (px) beyond which a swimmer stops accepting new steering. */
const OFFSET_MAX = 360;
/** Cap on remembered swimmers per layer (oldest entries are dropped first). */
const MAX_STATES = 3000;

export interface SwimmerSteer {
  /** Accumulated displacement from the unsteered path, px. */
  ox: number;
  oy: number;
  /** Current steering angle (rad) added to the path heading. */
  d: number;
}

export interface SteerLayer {
  states: Map<number, SwimmerSteer>;
  /** Per-instance (ox, oy, d, active) mirrored to the `aF` attribute. */
  data: Float32Array;
  /** Swim time of the previous step. */
  lastSwim: number;
}

export function createSteerLayer(capacity: number): SteerLayer {
  return {
    states: new Map(),
    data: new Float32Array(Math.max(1, capacity) * 4),
    lastSwim: Number.NaN,
  };
}

function smoothstep(a: number, b: number, x: number): number {
  const t = Math.min(Math.max((x - a) / (b - a), 0), 1);
  return t * t * (3 - 2 * t);
}

function hash11(x: number): number {
  const s = Math.sin(x * 127.1) * 43758.5453;
  return s - Math.floor(s);
}

function wrapAngle(a: number): number {
  return Math.atan2(Math.sin(a), Math.cos(a));
}

/**
 * Advances every steering state by one frame and writes the per-instance rows
 * for the first `count` packed instances. Returns true when rows were written
 * (the caller must upload them).
 *
 * @param cursorX/cursorY cursor in this layer's world space
 * @param strength eased attraction strength 0..1 (0 = cursor inactive)
 * @param swim current swim time (swim-seconds)
 * @param dt wall-clock seconds since the previous frame
 */
export function stepSteer(
  layer: SteerLayer,
  buf: Float32Array,
  count: number,
  cursorX: number,
  cursorY: number,
  strength: number,
  swim: number,
  dt: number,
): boolean {
  const { states, data } = layer;
  const engaged = strength > 0.001;
  const dSwim = Number.isNaN(layer.lastSwim)
    ? 0
    : Math.max(swim - layer.lastSwim, 0);
  layer.lastSwim = swim;
  if (!engaged && states.size === 0) return false;

  const rows = Math.min(count, Math.floor(data.length / 4));
  const follow = 1 - Math.exp(-dt / STEER_TAU);
  const maxTurn = STEER_RATE * dt;
  const r2 = ATTRACT_RADIUS_PX * ATTRACT_RADIUS_PX;

  for (let i = 0; i < rows; i++) {
    const o = i * FIELD_COUNT;
    const seed = buf[o + FIELD.seed];
    let st = states.get(seed);
    const row = i * 4;

    // Path pose and velocity (mirrors swimPose in the vertex shader).
    const speed = buf[o + FIELD.speed];
    const w0 = buf[o + FIELD.curveRate];
    const w1 = buf[o + FIELD.ratio1] * w0;
    const w2 = buf[o + FIELD.ratio2] * w0;
    const a1 = buf[o + FIELD.amp1];
    const a2 = buf[o + FIELD.amp2];
    const th0 = w0 * swim + buf[o + FIELD.heading];
    const th1 = w1 * swim + buf[o + FIELD.phase];
    const th2 = w2 * swim + buf[o + FIELD.phase2];
    const s0 = Math.sin(th0);
    const c0 = Math.cos(th0);
    const s1 = Math.sin(th1);
    const c1 = Math.cos(th1);
    const s2 = Math.sin(th2);
    const c2 = Math.cos(th2);
    const x =
      buf[o + FIELD.homeX] +
      speed * (s0 / w0 + (a1 * s1) / w1 + (a2 * s2) / w2) +
      (st ? st.ox : 0);
    const y =
      buf[o + FIELD.homeY] -
      speed * (c0 / w0 + (a1 * c1) / w1 + (a2 * c2) / w2) +
      (st ? st.oy : 0);

    if (!st) {
      if (!engaged) {
        data[row] = 0;
        data[row + 1] = 0;
        data[row + 2] = 0;
        data[row + 3] = 0;
        continue;
      }
      const dx = x - cursorX;
      const dy = y - cursorY;
      if (dx * dx + dy * dy >= r2) {
        data[row] = 0;
        data[row + 1] = 0;
        data[row + 2] = 0;
        data[row + 3] = 0;
        continue;
      }
      st = { ox: 0, oy: 0, d: 0 };
      states.set(seed, st);
      if (states.size > MAX_STATES) {
        const oldest = states.keys().next();
        if (!oldest.done) states.delete(oldest.value);
      }
    }

    const vx = speed * (c0 + a1 * c1 + a2 * c2);
    const vy = speed * (s0 + a1 * s1 + a2 * s2);

    // Desired steering angle: face the cursor, or pass it tangentially once
    // closer than rin. Zero outside the radius edge, so it always eases out.
    let target = 0;
    if (engaged && Math.hypot(st.ox, st.oy) < OFFSET_MAX) {
      const ex = cursorX - x;
      const ey = cursorY - y;
      const dist = Math.hypot(ex, ey);
      const key = buf[o + FIELD.phase] * 3.17 + buf[o + FIELD.phase2] * 5.91;
      const rin = 70 + 100 * hash11(key + buf[o + FIELD.size] * 0.37);
      const side = hash11(key + 63.1) > 0.5 ? 1 : -1;
      const weight =
        strength *
        (1 - smoothstep(0.3 * ATTRACT_RADIUS_PX, ATTRACT_RADIUS_PX, dist)) *
        smoothstep(0, rin, dist);
      if (weight > 0) {
        const phi = side * 1.5707963 * (1 - smoothstep(rin, 2 * rin, dist));
        const aim = dist > 0.001 ? Math.atan2(ey, ex) : 0;
        const err = wrapAngle(aim + phi - Math.atan2(vy, vx));
        target =
          weight *
          Math.min(Math.max(err, -STEER_CAP), STEER_CAP) *
          (1 - smoothstep(STEER_IGNORE * Math.PI, Math.PI, Math.abs(err)));
      }
    }

    const step = Math.min(
      Math.max((target - st.d) * follow, -maxTurn),
      maxTurn,
    );
    st.d += step;
    if (target === 0 && Math.abs(st.d) < 1e-4) st.d = 0;

    if (st.d !== 0 && dSwim > 0) {
      const c = Math.cos(st.d);
      const s = Math.sin(st.d);
      st.ox += ((c - 1) * vx - s * vy) * dSwim;
      st.oy += (s * vx + (c - 1) * vy) * dSwim;
    }

    data[row] = st.ox;
    data[row + 1] = st.oy;
    data[row + 2] = st.d;
    data[row + 3] = 1;
  }
  return true;
}
