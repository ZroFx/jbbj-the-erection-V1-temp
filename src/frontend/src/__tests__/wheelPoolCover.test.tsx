import { act, cleanup, fireEvent, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAscensionController } from "../hooks/useAscensionController";
import { ASCENSION_CONFIG as C } from "../lib/ascension/config";
import { useAscensionStore } from "../lib/ascension/store";
import {
  type FrameClock,
  enterErectionNav,
  installFrameClock,
  installMatchMedia,
  resetAscensionStore,
  resetSpatialNav,
} from "./testUtils";

/**
 * Cover for the wheel pending pool: notches add to a pool that drains
 * exponentially (wheelDrainTime) into the target, which the spring follows.
 * Hook-level coverage in jsdom under a hand-driven rAF clock; no browser.
 */

const get = () => useAscensionStore.getState();
const NOTCH = C.wheelMaxDelta / C.totalScrollDistance;
/** The first step after a wake-up uses a nominal 1/60 s frame. */
const FIRST_DT = 1 / 60;
const FIRST_RELEASE = 1 - Math.exp(-FIRST_DT / C.wheelDrainTime);

function wheel(deltaY: number) {
  act(() => {
    fireEvent.wheel(window, { deltaY });
  });
}

let clock: FrameClock;

beforeEach(() => {
  clock = installFrameClock();
  installMatchMedia(false);
  resetAscensionStore();
  enterErectionNav();
  renderHook(() => useAscensionController());
});
afterEach(() => {
  cleanup();
  resetSpatialNav();
  vi.unstubAllGlobals();
});

describe("wheel pending pool", () => {
  it("drains exponentially into the target with time constant wheelDrainTime (0.07 s)", () => {
    expect(C.wheelDrainTime).toBe(0.07);
    wheel(-C.wheelMaxDelta);
    clock.step();
    expect(get().target).toBeCloseTo(NOTCH * FIRST_RELEASE, 9);
    clock.step();
    const second =
      NOTCH * FIRST_RELEASE + NOTCH * (1 - FIRST_RELEASE) * FIRST_RELEASE;
    expect(get().target).toBeCloseTo(second, 9);
  });

  it("adds overlapping notches to one pool, so two notches before a frame drain together", () => {
    wheel(-C.wheelMaxDelta);
    wheel(-C.wheelMaxDelta);
    clock.step();
    expect(get().target).toBeCloseTo(2 * NOTCH * FIRST_RELEASE, 9);
    clock.runUntilIdle();
    expect(get().target).toBeCloseTo(2 * NOTCH, 5);
  });

  it("keeps the leftover pool when the next notch goes the same way", () => {
    wheel(-C.wheelMaxDelta);
    clock.step();
    wheel(-C.wheelMaxDelta);
    clock.runUntilIdle();
    expect(get().target).toBeCloseTo(2 * NOTCH, 5);
  });

  it("drops the leftover opposite impulse on a direction reversal", () => {
    for (let i = 0; i < 4; i++) wheel(-C.wheelMaxDelta); // pool = 4 notches (up)
    for (let i = 0; i < 3; i++) clock.step();
    const drained = get().target;
    expect(drained).toBeGreaterThan(NOTCH);
    expect(drained).toBeLessThan(4 * NOTCH - NOTCH); // plenty still pending

    wheel(C.wheelMaxDelta); // one notch down: the remaining up-pool is dropped
    clock.runUntilIdle();
    // Without the drop the target would end at 3 notches; with it, only the
    // already-released part minus the new down notch remains.
    expect(get().target).toBeCloseTo(drained - NOTCH, 5);
    expect(get().target).toBeLessThan(2 * NOTCH);
  });

  it("caps the pool at wheelMaxPending however many notches arrive between frames", () => {
    for (let i = 0; i < 200; i++) wheel(-C.wheelMaxDelta);
    expect(get().target).toBe(0); // nothing is released until a frame runs
    clock.runUntilIdle();
    expect(get().target).toBeCloseTo(C.wheelMaxPending, 5);
  });

  it("moves in the wheel direction: up raises, down lowers, never leaving 0..1", () => {
    wheel(-C.wheelMaxDelta);
    const up = clock.runUntilIdle();
    expect(Math.max(...up)).toBeGreaterThan(0);
    wheel(C.wheelMaxDelta * 2);
    const down = clock.runUntilIdle();
    for (const p of [...up, ...down]) {
      expect(p).toBeGreaterThanOrEqual(0);
      expect(p).toBeLessThanOrEqual(1);
    }
    expect(get().progress).toBe(0);
    expect(get().target).toBe(0);
  });

  it("ignores a zero-delta wheel event (no wake-up, no motion)", () => {
    wheel(0);
    expect(clock.queued()).toBe(0);
    expect(get().target).toBe(0);
  });

  it("records the latest wheel event in the store for the diagnostics", () => {
    wheel(-120);
    expect(get().lastWheel).toEqual({ deltaY: -120, deltaMode: 0, px: -120 });
    act(() => {
      fireEvent.wheel(window, { deltaY: 3, deltaMode: 1 });
    });
    expect(get().lastWheel).toEqual({ deltaY: 3, deltaMode: 1, px: 48 });
  });
});

describe("wheel feel is the same with reduced motion on", () => {
  it("produces an identical progress trace", () => {
    wheel(-C.wheelMaxDelta);
    const normal = clock.runUntilIdle();

    cleanup();
    vi.unstubAllGlobals();
    clock = installFrameClock();
    installMatchMedia(true);
    resetAscensionStore();
    renderHook(() => useAscensionController());
    wheel(-C.wheelMaxDelta);
    const reduced = clock.runUntilIdle();

    expect(reduced).toEqual(normal);
  });
});
