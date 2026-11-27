import "@testing-library/jest-dom/vitest";
import {
  act,
  cleanup,
  fireEvent,
  renderHook,
  screen,
} from "@testing-library/react";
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
import {
  deriveAscension,
  mcToProgress,
  progressToMc,
} from "../lib/ascension/scale";
import { useAscensionStore } from "../lib/ascension/store";
import { goToSection } from "../lib/ui/spatialNavStore";
import AscensionPage from "../pages/Ascension";
import { installDomShims, renderWithRouter, resetInfra } from "./mockInfra";
import {
  installMatchMedia,
  resetAscensionStore,
  resetSpatialNav,
  translateY,
} from "./testUtils";

vi.mock(
  "@caffeineai/core-infrastructure",
  async () => (await import("./mockInfra")).infraModule,
);

/**
 * Cover for the scroll-feel retune (springFrequency 10 / springDamping 0.8).
 *
 * The characterization baseline pins the invariants that must NOT change
 * (direction, single target, reduced motion, controlled reversal, exact MC
 * curve). This file covers the accepted *new* feel: momentum carries the
 * timeline briefly after input stops, the settle is slightly elastic but
 * bounded (no excessive bounce, no jitter), and the three layers still derive
 * from the one spring-animated progress value.
 */

const get = () => useAscensionStore.getState();

/** Deterministic rAF harness: frames run ~60Hz apart on demand. */
function installFrameClock() {
  let frames: Array<(t: number) => void> = [];
  let now = 1_000;
  vi.stubGlobal("requestAnimationFrame", (cb: (t: number) => void) => {
    frames.push(cb);
    return frames.length;
  });
  vi.stubGlobal("cancelAnimationFrame", () => {});
  return {
    /** Runs one queued frame; returns false when the loop has stopped. */
    step(): boolean {
      const queued = frames;
      if (queued.length === 0) return false;
      frames = [];
      now += 1000 / 60;
      act(() => {
        for (const cb of queued) cb(now);
      });
      return true;
    },
    /** Runs frames until idle, returning the progress trace. */
    runUntilIdle(maxFrames = 4_000): number[] {
      const trace: number[] = [];
      for (let i = 0; i < maxFrames && this.step(); i++)
        trace.push(get().progress);
      return trace;
    },
    pending(): number {
      return frames.length;
    },
  };
}

describe("retuned spring carries momentum then settles cleanly", () => {
  let clock: ReturnType<typeof installFrameClock>;

  beforeEach(() => {
    clock = installFrameClock();
    installMatchMedia(false); // spring enabled
    resetAscensionStore();
    renderHook(() => useAscensionController());
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("keeps moving for several frames after input stops, then settles on the target", () => {
    // A single input event sets the target once; no further input follows.
    act(() => get().setTarget(0.5));
    clock.step();
    const afterFirst = get().progress;
    expect(afterFirst).toBeGreaterThan(0);
    expect(afterFirst).toBeLessThan(0.5);

    // Momentum: progress keeps advancing across the next frames even though the
    // target is already fixed.
    const trace = clock.runUntilIdle();
    expect(trace.length).toBeGreaterThan(10);
    let advancedFrames = 0;
    for (let i = 1; i < trace.length; i++) {
      if (trace[i] > trace[i - 1]) advancedFrames++;
    }
    expect(advancedFrames).toBeGreaterThan(5);

    // It settles exactly on the target and the loop stops.
    expect(get().progress).toBe(0.5);
    expect(clock.pending()).toBe(0);
  });

  it("is slightly elastic: a mid-target step overshoots a little but not excessively", () => {
    act(() => get().setTarget(0.5));
    const trace = clock.runUntilIdle();
    const peak = Math.max(...trace);
    // Underdamped: it passes the target (elastic), unlike a critically damped snap.
    expect(peak).toBeGreaterThan(0.5);
    // But the bounce stays small — well under 5% of the travel.
    expect(peak).toBeLessThan(0.5 * 1.05);
    expect(get().progress).toBe(0.5);
  });

  it("settles with no visible jitter: the value is stable and no frames remain", () => {
    act(() => get().setTarget(0.6));
    clock.runUntilIdle();
    expect(get().progress).toBe(0.6);
    expect(clock.pending()).toBe(0);

    // No further frames are queued and the value does not drift.
    expect(clock.step()).toBe(false);
    expect(get().progress).toBe(0.6);
  });

  it("reverses immediately and stays controlled without a large overshoot", () => {
    act(() => get().setTarget(0.6));
    clock.runUntilIdle();
    expect(get().progress).toBeCloseTo(0.6, 6);

    // Hard reversal: new target below the current progress.
    act(() => get().setTarget(0.15));
    clock.step();
    expect(get().progress).toBeLessThan(0.6); // direction flips on the first frame

    const trace = clock.runUntilIdle();
    expect(get().progress).toBeCloseTo(0.15, 6);
    // No large overshoot past the new target in the reversed direction.
    expect(Math.min(...trace)).toBeGreaterThan(0.15 - 0.05);
    expect(Math.max(...trace)).toBeLessThanOrEqual(0.6 + 1e-9);
  });
});

describe("reduced motion no longer bypasses the spring", () => {
  beforeEach(() => {
    installMatchMedia(true); // prefers-reduced-motion: reduce
    resetAscensionStore();
    renderHook(() => useAscensionController());
  });
  afterEach(() => cleanup());

  it("keeps easing over several frames instead of landing on the target at once", () => {
    const frames: Array<(t: number) => void> = [];
    vi.stubGlobal("requestAnimationFrame", (cb: (t: number) => void) => {
      frames.push(cb);
      return frames.length;
    });
    vi.stubGlobal("cancelAnimationFrame", () => {});
    try {
      act(() => get().setTarget(0.42));
      expect(get().progress).toBe(0);
      act(() => {
        for (const cb of frames.splice(0)) cb(1_000);
      });
      expect(get().progress).toBeGreaterThan(0);
      expect(get().progress).toBeLessThan(0.42);
      expect(frames.length).toBeGreaterThan(0); // follow-up easing frames
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe("the retuned spring drives all three layers from one progress value", () => {
  beforeAll(() => {
    installMatchMedia(true); // reduced motion: deterministic end value per input
    installDomShims();
  });
  beforeEach(() => {
    resetAscensionStore();
    resetSpatialNav();
    resetInfra();
  });
  afterEach(() => {
    cleanup();
    resetSpatialNav();
  });

  it("moves the timeline and foreground from the shared progress while Layer 1 stays fixed", async () => {
    renderWithRouter(AscensionPage);
    await screen.findByTestId("layer-foreground");
    // The timeline is mounted on the ERECTION tab only.
    act(() => goToSection("erection"));

    const bg = screen.getByTestId("layer-background");
    const track = await screen.findByTestId("timeline-track");
    const fg = screen
      .getByTestId("layer-foreground")
      .querySelector<HTMLElement>('[style*="translate3d"]') as HTMLElement;

    const bgStyle = bg.getAttribute("style");
    const t0 = translateY(track);
    const f0 = translateY(fg);

    // Drive the single shared progress value the spring animates.
    act(() => {
      useAscensionStore.setState({ target: 0.3, progress: 0.3 });
    });

    const snap = deriveAscension(0.3, window.innerHeight);
    // Layer 1: frame only, never positionally transformed.
    expect(bg.getAttribute("style")).toBe(bgStyle);
    expect(bg.style.transform).toBe("");
    // Layer 2: timeline translates with the shared progress.
    expect(translateY(track)).toBeCloseTo(snap.timelineOffset, 3);
    expect(translateY(track)).toBeGreaterThan(t0);
    // Layer 3: foreground translates faster than the timeline, same progress.
    expect(translateY(fg) - f0).toBeGreaterThan(translateY(track) - t0);
  });

  it("keeps the nonlinear market-cap positioning unchanged", () => {
    expect(C.scaleCurve).toBe(5);
    const k = C.scaleCurve;
    const span = C.maxMc - C.minMc;
    for (const p of [0, 0.1, 0.25, 0.5, 0.75, 0.9, 1]) {
      const expected =
        C.minMc + (span * (Math.exp(k * p) - 1)) / (Math.exp(k) - 1);
      expect(progressToMc(p)).toBeCloseTo(expected, 6);
    }
    // Low-MC region stays compressed; the inverse round-trips.
    expect(mcToProgress(30_000) - mcToProgress(0)).toBeLessThan(0.1);
    expect(progressToMc(mcToProgress(420_000))).toBeCloseTo(420_000, 0);
  });
});
