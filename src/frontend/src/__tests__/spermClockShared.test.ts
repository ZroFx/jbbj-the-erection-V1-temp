import { beforeEach, describe, expect, it } from "vitest";
import {
  advanceSpermClock,
  mergeVisible,
  spermClock,
} from "../components/ascension/sperm/spermClock";

/**
 * The far and mid canvases are separate SpermField instances; they stay in
 * sync because they read one module-level clock and report into one readout.
 */

beforeEach(() => {
  spermClock.swim = 0;
  spermClock.tail = 0;
  spermClock.last = -1;
});

describe("shared spermClock (two canvases, one clock)", () => {
  it("does not advance on the first tick, then integrates elapsed wall time at the given rates", () => {
    advanceSpermClock(1000, 1, 2);
    expect(spermClock.swim).toBe(0);
    expect(spermClock.tail).toBe(0);
    advanceSpermClock(1050, 1, 2);
    expect(spermClock.swim).toBeCloseTo(0.05, 10);
    expect(spermClock.tail).toBeCloseTo(0.1, 10);
  });

  it("is a single shared object: a second tick in the same frame adds no time, so both canvases read the same value", () => {
    advanceSpermClock(0, 1, 1);
    advanceSpermClock(16, 1, 1); // canvas A ticks first
    const afterA = spermClock.swim;
    advanceSpermClock(16, 1, 1); // canvas B ticks in the same frame
    expect(spermClock.swim).toBe(afterA);
  });

  it("caps a long stall at 0.1s so swimmers do not teleport", () => {
    advanceSpermClock(0, 1, 1);
    advanceSpermClock(60_000, 1, 1);
    expect(spermClock.swim).toBeCloseTo(0.1, 10);
  });

  it("freezes when the rates are zero (paused)", () => {
    advanceSpermClock(0, 0, 0);
    advanceSpermClock(100, 0, 0);
    expect(spermClock.swim).toBe(0);
    expect(spermClock.tail).toBe(0);
  });
});

describe("mergeVisible readout across the far and mid canvases", () => {
  it("merges per-canvas counts into far + mid = total with no near entry", () => {
    mergeVisible(["far"], { far: 300, mid: 0 });
    const merged = mergeVisible(["mid"], { far: 0, mid: 12 });
    expect(merged).toEqual({ far: 300, mid: 12, total: 312 });
    expect(merged).not.toHaveProperty("near");
  });
});
