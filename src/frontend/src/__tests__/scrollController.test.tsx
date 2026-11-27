import { act, cleanup, fireEvent, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAscensionController } from "../hooks/useAscensionController";
import {
  ASCENSION_CONFIG as C,
  CAMERA_PARALLAX,
  SWIMMER_CAMERA_PARALLAX,
} from "../lib/ascension/config";
import { useAscensionStore } from "../lib/ascension/store";
import {
  type FrameClock,
  enterErectionNav,
  installFrameClock,
  installMatchMedia,
  resetAscensionStore,
  resetSpatialNav,
} from "./testUtils";

// The wheel spring drives the timeline on ERECTION; on JBBJ the same input
// glides the shared camera between the title and the information section.
beforeEach(() => enterErectionNav());
afterEach(() => resetSpatialNav());

const get = () => useAscensionStore.getState();
const perEvent = C.wheelMaxDelta / C.totalScrollDistance;

function wheel(init: WheelEventInit) {
  act(() => {
    fireEvent.wheel(window, init);
  });
}

// Wheel notches now land in a pending pool that drains into the target, so the
// distance a gesture travels is asserted after the loop has settled.
const PRECISION = 5; // the pool is dropped below 1e-6, so settle within ~5e-6

describe("wheel input clamp", () => {
  let clock: FrameClock;
  const settle = () => {
    clock.runUntilIdle();
  };

  beforeEach(() => {
    clock = installFrameClock();
    installMatchMedia(true);
    resetAscensionStore();
    renderHook(() => useAscensionController());
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("moves the target by at most ±wheelMaxDelta px per event", () => {
    expect(C.wheelMaxDelta).toBe(220);
    wheel({ deltaY: -100_000 }); // huge scroll up
    settle();
    expect(get().target).toBeCloseTo(perEvent, PRECISION);
    wheel({ deltaY: -100_000 });
    settle();
    expect(get().target).toBeCloseTo(2 * perEvent, PRECISION);

    wheel({ deltaY: 100_000 }); // huge scroll down
    settle();
    expect(get().target).toBeCloseTo(perEvent, PRECISION);
  });

  it("applies deltas below the clamp unchanged", () => {
    wheel({ deltaY: -90 });
    settle();
    expect(get().target).toBeCloseTo(90 / C.totalScrollDistance, PRECISION);
    wheel({ deltaY: -C.wheelMaxDelta });
    settle();
    expect(get().target).toBeCloseTo(
      (90 + C.wheelMaxDelta) / C.totalScrollDistance,
      PRECISION,
    );
  });

  it("clamps after deltaMode scaling (lines ×16, pages × viewport height)", () => {
    wheel({ deltaY: -3, deltaMode: 1 }); // 3 lines = 48px, under the clamp
    settle();
    expect(get().target).toBeCloseTo(48 / C.totalScrollDistance, PRECISION);

    resetAscensionStore();
    settle();
    wheel({ deltaY: -100, deltaMode: 1 }); // 1600px → clamped
    settle();
    expect(get().target).toBeCloseTo(perEvent, PRECISION);

    resetAscensionStore();
    settle();
    wheel({ deltaY: -1, deltaMode: 2 }); // one page → clamped
    settle();
    expect(get().target).toBeCloseTo(perEvent, PRECISION);
  });

  it("still clamps the target at the track ends", () => {
    act(() => get().setTarget(1));
    settle();
    wheel({ deltaY: -220 });
    settle();
    expect(get().target).toBe(1);
    act(() => get().setTarget(0));
    settle();
    wheel({ deltaY: 220 });
    settle();
    expect(get().target).toBe(0);
  });
});

describe("ERECTION upward scroll traversal keeps the shared depth ordering", () => {
  let clock: FrameClock;

  beforeEach(() => {
    clock = installFrameClock();
    installMatchMedia(true);
    resetAscensionStore();
    renderHook(() => useAscensionController());
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("advances the shared progress on an upward wheel, so the aquarium traverses", () => {
    // Scrolling up on ERECTION ascends the timeline (progress grows).
    wheel({ deltaY: -220 });
    clock.runUntilIdle();
    expect(get().progress).toBeGreaterThan(0);
    expect(get().target).toBeCloseTo(get().progress, 5);
  });

  it("moves the layers with the same FAR < plane < NEAR camera ordering as the JBBJ landing", () => {
    // The ERECTION traversal and the JBBJ landing share one camera; the depth
    // ordering the layers read must be identical on both.
    expect(CAMERA_PARALLAX.far).toBeLessThan(CAMERA_PARALLAX.plane);
    expect(CAMERA_PARALLAX.plane).toBeLessThan(CAMERA_PARALLAX.near);
    // The FAR swimmer canvas uses the far factor; the NEAR (MID) canvas the near factor.
    expect(SWIMMER_CAMERA_PARALLAX.far).toBe(CAMERA_PARALLAX.far);
    expect(SWIMMER_CAMERA_PARALLAX.mid).toBe(CAMERA_PARALLAX.near);
    // The timeline/player plane sits strictly between the two swimmer layers.
    expect(SWIMMER_CAMERA_PARALLAX.far).toBeLessThan(CAMERA_PARALLAX.plane);
    expect(CAMERA_PARALLAX.plane).toBeLessThan(SWIMMER_CAMERA_PARALLAX.mid);
  });
});

describe("spring-style smooth follower", () => {
  let frames: Array<(t: number) => void> = [];
  let now = 1_000;

  /** Runs one queued animation frame ~60Hz apart; returns false if idle. */
  function step(): boolean {
    const queued = frames;
    if (queued.length === 0) return false;
    frames = [];
    now += 1000 / 60;
    act(() => {
      for (const cb of queued) cb(now);
    });
    return true;
  }

  function runUntilIdle(maxFrames = 2_000): number[] {
    const trace: number[] = [];
    for (let i = 0; i < maxFrames && step(); i++) trace.push(get().progress);
    return trace;
  }

  beforeEach(() => {
    frames = [];
    now = 1_000;
    vi.stubGlobal("requestAnimationFrame", (cb: (t: number) => void) => {
      frames.push(cb);
      return frames.length;
    });
    vi.stubGlobal("cancelAnimationFrame", () => {});
    installMatchMedia(false); // spring enabled (no reduced motion)
    resetAscensionStore();
    renderHook(() => useAscensionController());
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("eases progress toward a new target instead of jumping, then settles on it", () => {
    act(() => get().setTarget(0.5));
    expect(get().progress).toBe(0); // nothing moves until a frame runs

    step();
    const first = get().progress;
    expect(first).toBeGreaterThan(0);
    expect(first).toBeLessThan(0.5);

    const trace = runUntilIdle();
    expect(trace.length).toBeGreaterThan(10); // many frames, not a snap
    expect(get().progress).toBe(0.5);
    expect(frames).toHaveLength(0); // the loop stops once settled
    // Overshoot (slightly underdamped spring) stays tiny.
    expect(Math.max(first, ...trace)).toBeLessThan(0.5 * 1.02);
  });

  it("never leaves 0..1 at the clamped ends", () => {
    act(() => get().setTarget(1));
    const up = runUntilIdle();
    expect(Math.max(...up)).toBeLessThanOrEqual(1);
    expect(get().progress).toBe(1);

    act(() => get().setTarget(0));
    const down = runUntilIdle();
    expect(Math.min(...down)).toBeGreaterThanOrEqual(0);
    expect(get().progress).toBe(0);
  });

  it("chases a moving target and stays frame-rate independent for long stalls", () => {
    act(() => get().setTarget(0.2));
    step();
    act(() => get().setTarget(0.8)); // retarget mid-flight; loop keeps running
    runUntilIdle();
    expect(get().progress).toBe(0.8);

    // A huge timestamp jump is capped by springMaxDt (no explosion).
    act(() => get().setTarget(0.3));
    now += 60_000;
    step();
    expect(get().progress).toBeLessThanOrEqual(0.8);
    expect(get().progress).toBeGreaterThanOrEqual(0.3 - 0.05);
    runUntilIdle();
    expect(get().progress).toBe(0.3);
  });

  it("applies wheel input through the pool and spring (a notch drains into the target, progress glides after it)", () => {
    wheel({ deltaY: -220 });
    // The notch only fills the pending pool; neither value has moved yet.
    expect(get().target).toBe(0);
    expect(get().progress).toBe(0);

    step();
    // After one frame the pool has released part of the notch into the target
    // and the spring has begun to glide, with no jump.
    expect(get().target).toBeGreaterThan(0);
    expect(get().target).toBeLessThan(perEvent);
    expect(get().progress).toBeGreaterThan(0);
    expect(get().progress).toBeLessThan(get().target);

    const trace = runUntilIdle();
    expect(trace.length).toBeGreaterThan(10);
    expect(get().target).toBeCloseTo(perEvent, PRECISION);
    expect(get().progress).toBeCloseTo(perEvent, PRECISION);
    expect(frames).toHaveLength(0);
  });
});
