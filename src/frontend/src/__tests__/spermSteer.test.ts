/**
 * Unit cover for per-swimmer cursor steering (spermSteer.ts): the steering
 * angle is rate-limited and capped, the deflection offset is integrated along
 * the swimmer's own path (continuous, never a function of the instantaneous
 * cursor position), and everything eases back to zero when the cursor leaves
 * the radius or goes inactive.
 */
import { describe, expect, it } from "vitest";
import { ATTRACT_RADIUS_PX } from "../components/ascension/sperm/spermPointer";
import {
  type SteerLayer,
  createSteerLayer,
  stepSteer,
} from "../components/ascension/sperm/spermSteer";
import { FIELD, FIELD_COUNT } from "../lib/sperm/config";

const DT = 1 / 60;
/** Swim seconds per wall second (the app runs swim time slowly). */
const SWIM_RATE = 0.2;
const STEER_RATE = 1.1;
const STEER_CAP = 2.4;

interface Swimmer {
  seed: number;
  homeX?: number;
  homeY?: number;
  speed?: number;
  heading?: number;
}

function pack(swimmers: Swimmer[]): Float32Array {
  const buf = new Float32Array(swimmers.length * FIELD_COUNT);
  swimmers.forEach((s, i) => {
    const o = i * FIELD_COUNT;
    buf[o + FIELD.seed] = s.seed;
    buf[o + FIELD.homeX] = s.homeX ?? 0;
    buf[o + FIELD.homeY] = s.homeY ?? 0;
    buf[o + FIELD.size] = 40;
    buf[o + FIELD.heading] = s.heading ?? 0.4;
    buf[o + FIELD.speed] = s.speed ?? 300;
    buf[o + FIELD.phase] = 1.3;
    buf[o + FIELD.phase2] = 2.1;
    buf[o + FIELD.curveRate] = 0.8;
    buf[o + FIELD.amp1] = 0.3;
    buf[o + FIELD.amp2] = 0.12;
    buf[o + FIELD.ratio1] = 2;
    buf[o + FIELD.ratio2] = 3.5;
  });
  return buf;
}

/** Unsteered path position of packed swimmer i at swim time t. */
function pathAt(buf: Float32Array, i: number, t: number): [number, number] {
  const o = i * FIELD_COUNT;
  const speed = buf[o + FIELD.speed];
  const w0 = buf[o + FIELD.curveRate];
  const w1 = buf[o + FIELD.ratio1] * w0;
  const w2 = buf[o + FIELD.ratio2] * w0;
  const a1 = buf[o + FIELD.amp1];
  const a2 = buf[o + FIELD.amp2];
  const th0 = w0 * t + buf[o + FIELD.heading];
  const th1 = w1 * t + buf[o + FIELD.phase];
  const th2 = w2 * t + buf[o + FIELD.phase2];
  return [
    buf[o + FIELD.homeX] +
      speed *
        (Math.sin(th0) / w0 +
          (a1 * Math.sin(th1)) / w1 +
          (a2 * Math.sin(th2)) / w2),
    buf[o + FIELD.homeY] -
      speed *
        (Math.cos(th0) / w0 +
          (a1 * Math.cos(th1)) / w1 +
          (a2 * Math.cos(th2)) / w2),
  ];
}

interface Row {
  ox: number;
  oy: number;
  d: number;
  active: number;
}

function rowOf(layer: SteerLayer, i: number): Row {
  return {
    ox: layer.data[i * 4],
    oy: layer.data[i * 4 + 1],
    d: layer.data[i * 4 + 2],
    active: layer.data[i * 4 + 3],
  };
}

interface Cursor {
  x: number;
  y: number;
  strength: number;
}

/** Runs `frames` frames; `cursorAt(frame)` supplies the cursor each frame. */
function run(
  layer: SteerLayer,
  buf: Float32Array,
  count: number,
  frames: number,
  cursorAt: (frame: number) => Cursor,
  startFrame = 0,
  dt = DT,
): Row[] {
  const rows: Row[] = [];
  for (let f = startFrame; f < startFrame + frames; f++) {
    const c = cursorAt(f);
    stepSteer(layer, buf, count, c.x, c.y, c.strength, f * dt * SWIM_RATE, dt);
    rows.push(rowOf(layer, 0));
  }
  return rows;
}

/** A cursor 150px off the swimmer's start, perpendicular-ish to its path. */
function nearCursor(buf: Float32Array, strength = 1): Cursor {
  const [x, y] = pathAt(buf, 0, 0);
  return { x: x + 40, y: y + 150, strength };
}

describe("stepSteer: which swimmers react", () => {
  it("does nothing (returns false, allocates no state) while the cursor is inactive", () => {
    const layer = createSteerLayer(4);
    const buf = pack([{ seed: 0.1 }]);
    const c = nearCursor(buf, 0);
    expect(stepSteer(layer, buf, 1, c.x, c.y, c.strength, 0, DT)).toBe(false);
    expect(layer.states.size).toBe(0);
  });

  it("leaves a swimmer outside the attraction radius inactive with a zero row", () => {
    const layer = createSteerLayer(4);
    const buf = pack([{ seed: 0.1 }]);
    const [x, y] = pathAt(buf, 0, 0);
    const written = stepSteer(
      layer,
      buf,
      1,
      x + ATTRACT_RADIUS_PX + 50,
      y,
      1,
      0,
      DT,
    );
    expect(written).toBe(true);
    expect(layer.states.size).toBe(0);
    expect(rowOf(layer, 0)).toEqual({ ox: 0, oy: 0, d: 0, active: 0 });
  });

  it("starts steering a swimmer inside the radius: state created, row active, angle moves off 0", () => {
    const layer = createSteerLayer(4);
    const buf = pack([{ seed: 0.1 }]);
    const rows = run(layer, buf, 1, 90, () => nearCursor(buf));
    expect(layer.states.has(buf[FIELD.seed])).toBe(true);
    expect(rows[0].active).toBe(1);
    expect(Math.max(...rows.map((r) => Math.abs(r.d)))).toBeGreaterThan(0.1);
  });

  it("only touches the first `count` rows and never writes past the layer capacity", () => {
    const layer = createSteerLayer(1);
    const buf = pack([{ seed: 0.1 }, { seed: 0.2 }, { seed: 0.3 }]);
    const c = nearCursor(buf);
    expect(() =>
      stepSteer(layer, buf, 3, c.x, c.y, c.strength, 0, DT),
    ).not.toThrow();
    expect(layer.data.length).toBe(4);
    expect(layer.states.size).toBeLessThanOrEqual(1);
  });
});

describe("stepSteer: bounded turn rate", () => {
  it("never turns faster than the rate limit, even when the cursor teleports every frame", () => {
    const layer = createSteerLayer(4);
    const buf = pack([{ seed: 0.1 }]);
    const base = nearCursor(buf);
    const rows = run(layer, buf, 1, 240, (f) => ({
      ...base,
      // Alternate between opposite sides of the swimmer every frame.
      y: base.y + (f % 2 === 0 ? 0 : -300),
      x: base.x + (f % 2 === 0 ? 0 : -80),
    }));
    let prev = 0;
    for (const r of rows) {
      expect(Math.abs(r.d - prev)).toBeLessThanOrEqual(STEER_RATE * DT + 1e-6);
      expect(Math.abs(r.d)).toBeLessThanOrEqual(STEER_CAP + 1e-6);
      prev = r.d;
    }
  });

  it("scales the allowed step with frame time (long frames cannot snap the heading)", () => {
    const layer = createSteerLayer(4);
    const buf = pack([{ seed: 0.1 }]);
    const dt = 0.1;
    const rows = run(layer, buf, 1, 60, () => nearCursor(buf), 0, dt);
    let prev = 0;
    for (const r of rows) {
      expect(Math.abs(r.d - prev)).toBeLessThanOrEqual(STEER_RATE * dt + 1e-6);
      prev = r.d;
    }
  });
});

describe("stepSteer: continuity and independence from the instantaneous cursor", () => {
  it("moves the position offset only by a small amount per frame even when the cursor jumps hundreds of px", () => {
    const layer = createSteerLayer(4);
    const buf = pack([{ seed: 0.1 }]);
    const base = nearCursor(buf);
    const rows = run(
      layer,
      buf,
      1,
      300,
      (f) => (f < 150 ? base : { ...base, x: base.x + 220, y: base.y - 260 }), // jump while still in radius
    );
    const speedMax = 300 * (1 + 0.3 + 0.12);
    const dSwim = DT * SWIM_RATE;
    // |R(d) - I| <= |d| and |d| moves <= rate*dt, so the offset step is tiny.
    let prev = { ox: 0, oy: 0 };
    for (const r of rows) {
      const step = Math.hypot(r.ox - prev.ox, r.oy - prev.oy);
      expect(step).toBeLessThanOrEqual(STEER_CAP * speedMax * dSwim + 1e-6);
      prev = r;
    }
    // Across the jump frame itself the offset is continuous (no teleport).
    const before = rows[149];
    const after = rows[150];
    expect(Math.hypot(after.ox - before.ox, after.oy - before.oy)).toBeLessThan(
      1,
    );
  });

  it("gives two histories that differ only in the final cursor position the same offset, up to one bounded turn step", () => {
    const buf = pack([{ seed: 0.1 }]);
    const base = nearCursor(buf);
    const a = createSteerLayer(4);
    const b = createSteerLayer(4);
    run(a, buf, 1, 200, () => base);
    run(b, buf, 1, 200, () => base);
    const last = 200;
    const t = last * DT * SWIM_RATE;
    stepSteer(a, buf, 1, base.x, base.y, 1, t, DT);
    // Same step, but the cursor is 500px away from where it was.
    stepSteer(b, buf, 1, base.x + 500, base.y - 500, 1, t, DT);
    const ra = rowOf(a, 0);
    const rb = rowOf(b, 0);
    // The position offset cannot see a 500px cursor jump: it differs by less
    // than one turn-limited rotation step of the path velocity.
    expect(Math.hypot(ra.ox - rb.ox, ra.oy - rb.oy)).toBeLessThan(0.5);
    expect(Math.abs(ra.d - rb.d)).toBeLessThanOrEqual(2 * STEER_RATE * DT);
  });

  it("integrates the offset along the swimmer's own path: it never grows while swim time is frozen", () => {
    const layer = createSteerLayer(4);
    const buf = pack([{ seed: 0.1 }]);
    const c = nearCursor(buf);
    run(layer, buf, 1, 60, () => c);
    const t = 60 * DT * SWIM_RATE;
    stepSteer(layer, buf, 1, c.x, c.y, 1, t, DT);
    const frozen = rowOf(layer, 0);
    for (let k = 0; k < 120; k++) {
      stepSteer(layer, buf, 1, c.x, c.y, 1, t, DT);
    }
    const after = rowOf(layer, 0);
    expect(after.ox).toBeCloseTo(frozen.ox, 5);
    expect(after.oy).toBeCloseTo(frozen.oy, 5);
    // The angle itself is free to keep easing while time is frozen.
    expect(after.d).not.toBe(0);
  });

  it("keeps the displacement of the path at its own speed: offset step <= |d| * path speed * swim step", () => {
    const layer = createSteerLayer(4);
    const buf = pack([{ seed: 0.1, speed: 500 }]);
    const base = nearCursor(buf);
    const rows = run(layer, buf, 1, 240, () => base);
    const vMax = 500 * (1 + 0.3 + 0.12);
    const dSwim = DT * SWIM_RATE;
    let prev = { ox: 0, oy: 0, d: 0 };
    for (const r of rows) {
      const step = Math.hypot(r.ox - prev.ox, r.oy - prev.oy);
      expect(step).toBeLessThanOrEqual(Math.abs(r.d) * vMax * dSwim + 1e-6);
      prev = r;
    }
  });

  it("keys state by seed so re-ordering the packed buffer keeps each swimmer's steering", () => {
    const layer = createSteerLayer(4);
    const s1: Swimmer = { seed: 0.11, homeX: 0, homeY: 0 };
    const s2: Swimmer = { seed: 0.22, homeX: 5000, homeY: 5000 };
    const buf = pack([s1, s2]);
    const c = nearCursor(buf);
    run(layer, buf, 2, 90, () => c);
    const steered = layer.states.get(buf[FIELD.seed]);
    expect(steered).toBeDefined();
    const dBefore = steered?.d ?? 0;
    expect(Math.abs(dBefore)).toBeGreaterThan(0);

    // Re-pack in the opposite order: the steered swimmer is now row 1.
    const swapped = pack([s2, s1]);
    stepSteer(layer, swapped, 2, c.x, c.y, 1, 90 * DT * SWIM_RATE, DT);
    expect(rowOf(layer, 1).active).toBe(1);
    expect(Math.abs(rowOf(layer, 1).d - dBefore)).toBeLessThanOrEqual(
      STEER_RATE * DT + 1e-6,
    );
    expect(rowOf(layer, 0).active).toBe(0);
  });
});

describe("stepSteer: easing back to straight", () => {
  function steered(): { layer: SteerLayer; buf: Float32Array; f: number } {
    const layer = createSteerLayer(4);
    const buf = pack([{ seed: 0.1 }]);
    const rows = run(layer, buf, 1, 120, () => nearCursor(buf));
    expect(Math.max(...rows.map((r) => Math.abs(r.d)))).toBeGreaterThan(0.1);
    return { layer, buf, f: 120 };
  }

  it("eases the angle to exactly zero once the cursor goes inactive, then freezes the offset", () => {
    const { layer, buf, f } = steered();
    const startD = rowOf(layer, 0).d;
    const c = nearCursor(buf, 0);
    const rows = run(layer, buf, 1, 60 * 8, () => c, f);
    const end = rows[rows.length - 1];
    expect(end.d).toBe(0);
    // Once straight, the offset no longer changes: the swimmer simply keeps
    // advancing along its own path from where steering left it.
    const frozen = { ox: end.ox, oy: end.oy };
    const more = run(layer, buf, 1, 60, () => c, f + rows.length);
    for (const r of more) {
      expect(r.d).toBe(0);
      expect(r.ox).toBeCloseTo(frozen.ox, 9);
      expect(r.oy).toBeCloseTo(frozen.oy, 9);
    }
    // Still the same continuous steps while easing out.
    let prev = startD;
    for (const r of rows) {
      expect(Math.abs(r.d - prev)).toBeLessThanOrEqual(STEER_RATE * DT + 1e-6);
      prev = r.d;
    }
  });

  it("eases the angle to zero when the cursor stays active but moves outside the radius", () => {
    const { layer, buf, f } = steered();
    const far: Cursor = { x: 1e6, y: 1e6, strength: 1 };
    const rows = run(layer, buf, 1, 60 * 8, () => far, f);
    expect(rows[rows.length - 1].d).toBe(0);
  });

  it("drops its steering rows to inactive for swimmers that never reacted, even after others did", () => {
    const layer = createSteerLayer(4);
    const buf = pack([{ seed: 0.1 }, { seed: 0.9, homeX: 9000, homeY: 9000 }]);
    const c = nearCursor(buf);
    run(layer, buf, 2, 90, () => c);
    expect(rowOf(layer, 0).active).toBe(1);
    expect(rowOf(layer, 1)).toEqual({ ox: 0, oy: 0, d: 0, active: 0 });
  });
});
