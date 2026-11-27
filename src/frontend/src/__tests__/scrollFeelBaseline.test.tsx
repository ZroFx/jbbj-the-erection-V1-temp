import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, renderHook } from "@testing-library/react";
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { useAscensionController } from "../hooks/useAscensionController";
import { ASCENSION_CONFIG as C } from "../lib/ascension/config";
import { mcToProgress, progressToMc } from "../lib/ascension/scale";
import { useAscensionStore } from "../lib/ascension/store";
import {
  type FrameClock,
  enterErectionNav,
  installFrameClock,
  installMatchMedia,
  resetAscensionStore,
  resetSpatialNav,
  touch,
} from "./testUtils";

// Wheel, touch and keys drive the MC scroll target on ERECTION; on JBBJ they
// glide the shared camera between the title and the information section.
beforeEach(() => enterErectionNav());
afterEach(() => resetSpatialNav());

/**
 * Characterization baseline for the scroll-feel refinement.
 *
 * These tests pin the invariants the retune must NOT change — input direction,
 * the single accumulated target shared by every input source, controlled
 * reversal, and the exact non-linear MC curve. Wheel notches now drain from a
 * pending pool, so wheel distances are asserted after the loop settles (the
 * pool is dropped below 1e-6, hence SETTLED decimal places). Reduced motion
 * no longer snaps (explicit product decision).
 */

const SETTLED = 5;

const get = () => useAscensionStore.getState();
const perEvent = C.wheelMaxDelta / C.totalScrollDistance;

function wheel(init: WheelEventInit) {
  act(() => {
    fireEvent.wheel(window, init);
  });
}

describe("input direction is preserved (characterized baseline)", () => {
  let clock: FrameClock;
  beforeEach(() => {
    clock = installFrameClock();
    installMatchMedia(true); // reduced motion must not change the feel
    resetAscensionStore();
    renderHook(() => useAscensionController());
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("wheel up ascends and wheel down descends", () => {
    wheel({ deltaY: -220 }); // up
    clock.runUntilIdle();
    expect(get().target).toBeCloseTo(perEvent, SETTLED);
    wheel({ deltaY: 220 }); // down
    clock.runUntilIdle();
    expect(get().target).toBeCloseTo(0, SETTLED);
  });

  it("touch swipe up ascends and swipe down descends", () => {
    touch("touchstart", 600);
    touch("touchmove", 300); // finger moves up
    touch("touchend");
    expect(get().target).toBeCloseTo(
      (300 * C.touchMultiplier) / C.totalScrollDistance,
      10,
    );

    touch("touchstart", 300);
    touch("touchmove", 600); // finger moves down
    touch("touchend");
    expect(get().target).toBeCloseTo(0, 10);
  });

  it("keyboard ArrowUp/PageUp ascend and ArrowDown/PageDown descend", () => {
    act(() => {
      fireEvent.keyDown(window, { key: "ArrowUp" });
    });
    expect(get().target).toBeCloseTo(C.arrowStep, 10);
    act(() => {
      fireEvent.keyDown(window, { key: "PageUp" });
    });
    expect(get().target).toBeCloseTo(C.arrowStep + C.pageStep, 10);
    act(() => {
      fireEvent.keyDown(window, { key: "ArrowDown" });
    });
    expect(get().target).toBeCloseTo(C.pageStep, 10);
    act(() => {
      fireEvent.keyDown(window, { key: "PageDown" });
    });
    expect(get().target).toBeCloseTo(0, 10);
  });
});

describe("one accumulated target shared by every input source (characterized baseline)", () => {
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

  it("wheel, touch and keyboard all accumulate into the same target", () => {
    wheel({ deltaY: -220 });
    clock.runUntilIdle(); // the wheel pool drains into the target over frames
    const afterWheel = get().target;
    expect(afterWheel).toBeCloseTo(perEvent, SETTLED);

    touch("touchstart", 500);
    touch("touchmove", 400); // +100px * touchMultiplier
    touch("touchend");
    const afterTouch = get().target;
    expect(afterTouch).toBeCloseTo(
      afterWheel + (100 * C.touchMultiplier) / C.totalScrollDistance,
      10,
    );

    act(() => {
      fireEvent.keyDown(window, { key: "ArrowUp" });
    });
    expect(get().target).toBeCloseTo(afterTouch + C.arrowStep, 10);

    // Every source wrote the same single accumulator; there is no second
    // controller or per-input scroll state.
    expect(get().target).toBeCloseTo(
      perEvent +
        (100 * C.touchMultiplier) / C.totalScrollDistance +
        C.arrowStep,
      SETTLED,
    );
  });

  it("Home and End set the same target to the track ends", () => {
    act(() => {
      fireEvent.keyDown(window, { key: "End" });
    });
    expect(get().target).toBe(1);
    act(() => {
      fireEvent.keyDown(window, { key: "Home" });
    });
    expect(get().target).toBe(0);
  });
});

describe("reduced motion no longer snaps: the spring still eases (product decision)", () => {
  beforeEach(() => {
    installMatchMedia(true);
    resetAscensionStore();
    renderHook(() => useAscensionController());
  });
  afterEach(() => cleanup());

  it("progress glides toward the target over several frames instead of landing on it", () => {
    const frames: Array<(t: number) => void> = [];
    vi.stubGlobal("requestAnimationFrame", (cb: (t: number) => void) => {
      frames.push(cb);
      return frames.length;
    });
    vi.stubGlobal("cancelAnimationFrame", () => {});
    try {
      act(() => get().setTarget(0.42));
      expect(get().progress).toBe(0); // nothing until a frame runs
      act(() => {
        for (const cb of frames.splice(0)) cb(1_000);
      });
      expect(get().progress).toBeGreaterThan(0);
      expect(get().progress).toBeLessThan(0.42 * 0.5);
      expect(frames.length).toBeGreaterThan(0); // follow-up easing frames
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe("spring follower preserves direction and stays controlled (characterized baseline)", () => {
  let frames: Array<(t: number) => void> = [];
  let now = 1_000;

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

  function runUntilIdle(maxFrames = 4_000): number[] {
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
    installMatchMedia(false); // spring enabled
    resetAscensionStore();
    renderHook(() => useAscensionController());
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("wheel up moves progress up and wheel down moves it back down", () => {
    wheel({ deltaY: -220 });
    runUntilIdle();
    expect(get().progress).toBeCloseTo(perEvent, SETTLED);

    wheel({ deltaY: 220 });
    runUntilIdle();
    expect(get().progress).toBeCloseTo(0, SETTLED);
  });

  it("reversing direction changes movement immediately and stays bounded", () => {
    // Ascend to a mid target and let it settle.
    act(() => get().setTarget(0.5));
    runUntilIdle();
    expect(get().progress).toBeCloseTo(0.5, 6);

    // Reverse hard: the new target is below the current progress.
    act(() => get().setTarget(0.1));
    step();
    const afterFirstFrame = get().progress;
    // Movement direction flips on the first frame after the reversal.
    expect(afterFirstFrame).toBeLessThan(0.5);

    const trace = runUntilIdle();
    expect(get().progress).toBeCloseTo(0.1, 6);
    // No large overshoot past the new target in the reversed direction.
    expect(Math.min(...trace)).toBeGreaterThan(0.1 - 0.05);
    expect(Math.max(...trace)).toBeLessThanOrEqual(0.5 + 1e-9);
  });

  it("settles on the target with no visible jitter (loop stops, value stable)", () => {
    act(() => get().setTarget(0.6));
    runUntilIdle();
    expect(get().progress).toBe(0.6);
    expect(frames).toHaveLength(0); // the animation loop has stopped

    // No further frames are queued and the value does not drift.
    expect(step()).toBe(false);
    expect(get().progress).toBe(0.6);
  });
});

describe("non-linear market-cap positioning is preserved exactly (characterized baseline)", () => {
  it("keeps scaleCurve at 5", () => {
    expect(C.scaleCurve).toBe(5);
  });

  it("matches the exact exponential curve formula", () => {
    const k = C.scaleCurve;
    const span = C.maxMc - C.minMc;
    for (const p of [0, 0.1, 0.25, 0.5, 0.75, 0.9, 1]) {
      const expected =
        C.minMc + (span * (Math.exp(k * p) - 1)) / (Math.exp(k) - 1);
      expect(progressToMc(p)).toBeCloseTo(expected, 6);
    }
  });

  it("keeps the low-MC region compressed and round-trips through the inverse", () => {
    // $0–$30K stays a small share of the track.
    const lowShare = mcToProgress(30_000) - mcToProgress(0);
    expect(lowShare).toBeGreaterThan(0);
    expect(lowShare).toBeLessThan(0.1);
    for (const mc of [0, 30_000, 420_000, 1_200_000, 10_000_000]) {
      expect(progressToMc(mcToProgress(mc))).toBeCloseTo(mc, 0);
    }
  });
});
