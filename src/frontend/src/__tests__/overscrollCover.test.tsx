import { act, cleanup, fireEvent, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAscensionController } from "../hooks/useAscensionController";
import { ASCENSION_CONFIG as C } from "../lib/ascension/config";
import {
  addOverscrollInput,
  isOverscrollResting,
  resetOverscroll,
  rubberBand,
  stepOverscroll,
} from "../lib/ascension/overscroll";
import { progressToMc } from "../lib/ascension/scale";
import { useAscensionStore } from "../lib/ascension/store";
import {
  enterErectionNav,
  installFrameClock,
  installMatchMedia,
  resetAscensionStore,
  resetSpatialNav,
  touch,
} from "./testUtils";

/**
 * Cover for elastic end-of-timeline overscroll: the pure rubber-band/spring
 * module, the store's 5th `advance` argument, and the controller feeding
 * boundary excess into it. Hook-level coverage under a hand-driven
 * requestAnimationFrame clock; the visual consumers (layers translating by the
 * published offset) are not exercised here.
 */

const get = () => useAscensionStore.getState();
const DT = 1 / 60;
const MAX_MC = 10_000_000;

beforeEach(() => {
  resetOverscroll();
});
afterEach(() => {
  resetOverscroll();
});

describe("rubberBand", () => {
  it("is zero at rest, odd-symmetric, monotonic and strictly bounded by overscrollMaxPx", () => {
    expect(rubberBand(0)).toBe(0);
    let prev = 0;
    for (const pull of [1, 10, 50, 160, 400, 700, 5_000, 1e9]) {
      const y = rubberBand(pull);
      expect(y).toBeGreaterThan(prev);
      expect(y).toBeLessThanOrEqual(C.overscrollMaxPx);
      expect(rubberBand(-pull)).toBeCloseTo(-y, 10);
      prev = y;
    }
    expect(rubberBand(1e9)).toBeLessThanOrEqual(C.overscrollMaxPx);
  });

  it("reaches half the maximum when the pull equals the pull scale (ever-increasing resistance)", () => {
    expect(rubberBand(C.overscrollPullScale)).toBeCloseTo(
      C.overscrollMaxPx / 2,
      8,
    );
    const first = rubberBand(100) - rubberBand(0);
    const later = rubberBand(500) - rubberBand(400);
    expect(later).toBeLessThan(first);
  });
});

describe("overscroll spring", () => {
  it("starts resting and ignores zero, NaN and infinite input", () => {
    expect(isOverscrollResting()).toBe(true);
    addOverscrollInput(0);
    addOverscrollInput(Number.NaN);
    addOverscrollInput(Number.POSITIVE_INFINITY);
    expect(isOverscrollResting()).toBe(true);
    expect(stepOverscroll(DT)).toBe(0);
  });

  it("follows input in its own direction, bounded by the display maximum, even for huge input", () => {
    addOverscrollInput(120);
    const up = stepOverscroll(DT);
    expect(up).toBeGreaterThan(0);
    expect(up).toBeLessThan(C.overscrollMaxPx);
    resetOverscroll();
    addOverscrollInput(-120);
    expect(stepOverscroll(DT)).toBeCloseTo(-up, 10);

    resetOverscroll();
    for (let i = 0; i < 200; i++) {
      addOverscrollInput(5_000);
      const y = stepOverscroll(DT);
      expect(y).toBeLessThanOrEqual(C.overscrollMaxPx);
    }
    // The accumulated pull saturates at overscrollMaxPull.
    expect(stepOverscroll(0)).toBeCloseTo(rubberBand(C.overscrollMaxPull), 6);
  });

  it("springs back to exactly 0 without bounce (never changes sign, never grows)", () => {
    addOverscrollInput(C.overscrollMaxPull);
    let prev = stepOverscroll(DT);
    expect(prev).toBeGreaterThan(0);
    let frames = 0;
    while (!isOverscrollResting() && frames < 600) {
      const y = stepOverscroll(DT);
      expect(y).toBeGreaterThanOrEqual(0);
      expect(y).toBeLessThanOrEqual(prev + 1e-9);
      prev = y;
      frames++;
    }
    expect(isOverscrollResting()).toBe(true);
    expect(prev).toBe(0);
    expect(frames).toBeLessThan(120);
  });

  it("returns without bounce downward as well", () => {
    addOverscrollInput(-400);
    let prev = stepOverscroll(DT);
    expect(prev).toBeLessThan(0);
    for (let i = 0; i < 600 && !isOverscrollResting(); i++) {
      const y = stepOverscroll(DT);
      expect(y).toBeLessThanOrEqual(0);
      expect(y).toBeGreaterThanOrEqual(prev - 1e-9);
      prev = y;
    }
    expect(prev).toBe(0);
  });

  it("resetOverscroll clears queued input and pull", () => {
    addOverscrollInput(300);
    stepOverscroll(DT);
    addOverscrollInput(50);
    expect(isOverscrollResting()).toBe(false);
    resetOverscroll();
    expect(isOverscrollResting()).toBe(true);
    expect(stepOverscroll(DT)).toBe(0);
  });
});

describe("store.advance overscroll argument", () => {
  beforeEach(() => resetAscensionStore());

  it("publishes the 5th argument and defaults it to 0", () => {
    get().advance(0.4, 0.5, 0.1, 2, -33);
    expect(get().overscroll).toBe(-33);
    expect(get().progress).toBe(0.4);
    expect(get().target).toBe(0.5);
    get().advance(0.4, 0.5, 0.1, 2);
    expect(get().overscroll).toBe(0);
  });

  it("clamps progress and target into [0,1] and setTarget never leaves the range", () => {
    get().advance(1.5, -2, 0, 0, 10);
    expect(get().progress).toBe(1);
    expect(get().target).toBe(0);
    get().setTarget(7);
    expect(get().target).toBe(1);
    get().setTarget(-7);
    expect(get().target).toBe(0);
    get().nudge(5);
    expect(get().target).toBe(1);
    get().nudge(-5);
    expect(get().target).toBe(0);
  });
});

describe("controller overscroll at the timeline ends", () => {
  let clock: ReturnType<typeof installFrameClock>;

  beforeEach(() => {
    clock = installFrameClock();
    installMatchMedia(false);
    resetAscensionStore();
    // Wheel and touch drive the MC scroll (and its overscroll) on ERECTION.
    enterErectionNav();
  });
  afterEach(() => {
    cleanup();
    resetSpatialNav();
    vi.unstubAllGlobals();
  });

  interface Frame {
    progress: number;
    target: number;
    overscroll: number;
  }

  function run(maxFrames = 3_000): Frame[] {
    const frames: Frame[] = [];
    for (let i = 0; i < maxFrames && clock.step(); i++) {
      const s = get();
      frames.push({
        progress: s.progress,
        target: s.target,
        overscroll: s.overscroll,
      });
    }
    return frames;
  }

  function expectWithinBounds(frames: Frame[]) {
    for (const f of frames) {
      expect(f.progress).toBeGreaterThanOrEqual(0);
      expect(f.progress).toBeLessThanOrEqual(1);
      expect(f.target).toBeGreaterThanOrEqual(0);
      expect(f.target).toBeLessThanOrEqual(1);
      expect(Math.abs(f.overscroll)).toBeLessThanOrEqual(C.overscrollMaxPx);
      const mc = progressToMc(f.progress);
      expect(mc).toBeGreaterThanOrEqual(0);
      expect(mc).toBeLessThanOrEqual(MAX_MC);
    }
  }

  function expectNoBounce(frames: Frame[], sign: 1 | -1) {
    // Once the pull is released it only decays: sign never flips.
    for (const f of frames)
      expect(f.overscroll * sign).toBeGreaterThanOrEqual(0);
    const last = frames.at(-1);
    expect(last?.overscroll).toBe(0);
  }

  it("wheeling past $0 pulls the content down (negative offset), keeps progress at 0 and springs back to 0", () => {
    renderHook(() => useAscensionController());
    act(() => {
      for (let i = 0; i < 6; i++) fireEvent.wheel(window, { deltaY: 400 });
    });
    const frames = run();
    expect(frames.length).toBeGreaterThan(5);
    expect(Math.min(...frames.map((f) => f.overscroll))).toBeLessThan(-1);
    expectWithinBounds(frames);
    expect(frames.every((f) => f.progress === 0 && f.target === 0)).toBe(true);
    expectNoBounce(frames, -1);
    expect(get().overscroll).toBe(0);
    expect(get().progress).toBe(0);
    expect(clock.queued()).toBe(0);
  });

  it("wheeling past $10M eases the content up (positive offset), keeps progress at 1 and springs back to 0", () => {
    useAscensionStore.setState({ target: 1, progress: 1 });
    renderHook(() => useAscensionController());
    act(() => {
      for (let i = 0; i < 8; i++) fireEvent.wheel(window, { deltaY: -500 });
    });
    const frames = run();
    expect(Math.max(...frames.map((f) => f.overscroll))).toBeGreaterThan(1);
    expectWithinBounds(frames);
    expect(frames.every((f) => f.progress === 1 && f.target === 1)).toBe(true);
    expectNoBounce(frames, 1);
    expect(progressToMc(get().progress)).toBeLessThanOrEqual(MAX_MC);
  });

  it("a long wheel flood stays within bounds on both ends", () => {
    renderHook(() => useAscensionController());
    act(() => {
      for (let i = 0; i < 200; i++) fireEvent.wheel(window, { deltaY: 1_000 });
    });
    const down = run();
    expectWithinBounds(down);
    act(() => {
      for (let i = 0; i < 400; i++) fireEvent.wheel(window, { deltaY: -1_000 });
    });
    const up = run();
    expectWithinBounds(up);
    // Content really moved (the pending wheel pool is capped), never out of range.
    expect(get().progress).toBeGreaterThan(0);
    expect(get().progress).toBeLessThanOrEqual(1);
    expect(get().overscroll).toBe(0);
  });

  it("touch swiping past the top end overscrolls then settles without leaving [0,1]", () => {
    useAscensionStore.setState({ target: 1, progress: 1 });
    renderHook(() => useAscensionController());
    touch("touchstart", 500);
    touch("touchmove", 400);
    touch("touchmove", 200);
    touch("touchmove", 100);
    touch("touchend");
    expect(get().target).toBe(1);
    const frames = run();
    expect(frames.length).toBeGreaterThan(1);
    expect(Math.max(...frames.map((f) => f.overscroll))).toBeGreaterThan(0);
    expectWithinBounds(frames);
    expectNoBounce(frames, 1);
  });

  it("touch swiping past the bottom end overscrolls the other way", () => {
    renderHook(() => useAscensionController());
    touch("touchstart", 100);
    touch("touchmove", 300);
    touch("touchmove", 600);
    touch("touchend");
    expect(get().target).toBe(0);
    const frames = run();
    expect(Math.min(...frames.map((f) => f.overscroll))).toBeLessThan(0);
    expectWithinBounds(frames);
    expectNoBounce(frames, -1);
  });

  it("keyboard nudges past the ends stay clamped", () => {
    renderHook(() => useAscensionController());
    act(() => {
      fireEvent.keyDown(window, { key: "ArrowDown" });
      fireEvent.keyDown(window, { key: "PageDown" });
    });
    expect(get().target).toBe(0);
    expectWithinBounds(run());
    useAscensionStore.setState({ target: 1, progress: 1 });
    act(() => {
      fireEvent.keyDown(window, { key: "PageUp" });
      fireEvent.keyDown(window, { key: "ArrowUp" });
    });
    expect(get().target).toBe(1);
    expectWithinBounds(run());
    expect(get().overscroll).toBe(0);
  });

  it("scrolling within the range produces no overscroll", () => {
    renderHook(() => useAscensionController());
    act(() => {
      fireEvent.wheel(window, { deltaY: -150 });
    });
    const frames = run();
    expect(frames.every((f) => f.overscroll === 0)).toBe(true);
    expect(get().progress).toBeGreaterThan(0);
  });

  it("remounting the controller discards any stale overscroll and stops listening after unmount", () => {
    const first = renderHook(() => useAscensionController());
    act(() => {
      fireEvent.wheel(window, { deltaY: 400 });
    });
    clock.step();
    first.unmount();
    renderHook(() => useAscensionController());
    expect(isOverscrollResting()).toBe(true);
    expect(get().target).toBe(0);
  });
});
