import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { snapCamera } from "../lib/ascension/cameraController";
import { ASCENSION_CONFIG as C } from "../lib/ascension/config";
import { deriveAscension } from "../lib/ascension/scale";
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
 * Cover for wheel smoothing: wheel input queues travel that drains into the
 * shared target, and the timeline follows through the single spring loop.
 * Everything is observed through the real AscensionPage `timeline-track`
 * transform under a controlled clock (rAF + performance + Date). Component /
 * integration coverage in jsdom; no real browser, no backend.
 */

const get = () => useAscensionStore.getState();
const FRAME_MS = 16;
const SETTLE_MS = 6_000;

function useClock() {
  vi.useFakeTimers({
    toFake: [
      "setTimeout",
      "clearTimeout",
      "setInterval",
      "clearInterval",
      "Date",
      "performance",
      "requestAnimationFrame",
      "cancelAnimationFrame",
    ],
  });
}

let track: HTMLElement;

interface Sample {
  progress: number;
  offset: number;
}

/** Advances the clock frame by frame, sampling progress and timeline translate. */
function run(ms: number): Sample[] {
  const trace: Sample[] = [];
  for (let t = 0; t < ms; t += FRAME_MS) {
    act(() => {
      vi.advanceTimersByTime(FRAME_MS);
    });
    trace.push({ progress: get().progress, offset: translateY(track) });
  }
  return trace;
}

function wheel(init: WheelEventInit) {
  act(() => {
    fireEvent.wheel(window, init);
  });
}

/** One wheel event per frame; returns the samples taken after each frame. */
function stream(count: number, init: WheelEventInit): Sample[] {
  const trace: Sample[] = [];
  for (let i = 0; i < count; i++) {
    wheel(init);
    trace.push(...run(FRAME_MS));
  }
  return trace;
}

/** Distances moved between consecutive samples, starting from `from`. */
function steps(values: number[], from: number): number[] {
  const out: number[] = [];
  let prev = from;
  for (const v of values) {
    out.push(v - prev);
    prev = v;
  }
  return out;
}

const TRACK_RANGE = () =>
  deriveAscension(1, window.innerHeight).timelineOffset -
  deriveAscension(0, window.innerHeight).timelineOffset;

describe("wheel smoothing through the real timeline track", () => {
  beforeEach(async () => {
    installMatchMedia(false); // spring enabled
    installDomShims();
    resetAscensionStore();
    resetSpatialNav();
    resetInfra();
    renderWithRouter(AscensionPage);
    await screen.findByTestId("layer-foreground");
    // The timeline is mounted on the ERECTION tab only.
    act(() => goToSection("erection"));
    // Wheel reaches the MC scroll only once the camera has arrived upstairs.
    act(() => snapCamera("upper"));
    track = await screen.findByTestId("timeline-track");
    // Fake the clock only after the async render settled.
    useClock();
    resetAscensionStore();
  });
  afterEach(() => {
    cleanup();
    resetSpatialNav();
    vi.useRealTimers();
  });

  it("a clicky-wheel notch (deltaY 100) glides over many frames instead of jumping", () => {
    const t0 = translateY(track);
    wheel({ deltaY: -100 });
    // The notch only fills the pending pool; neither the target nor the
    // timeline has moved synchronously. It drains and the spring glides after.
    expect(translateY(track)).toBe(t0);
    expect(get().target).toBe(0);
    expect(get().progress).toBe(0);

    const trace = run(SETTLE_MS);
    const total = trace[trace.length - 1].offset - t0;
    expect(get().progress).toBeCloseTo(100 / C.totalScrollDistance, 4);
    // Wheel up ascends: the timeline translate grows, to the shared-progress value.
    expect(total).toBeGreaterThan(0);
    expect(translateY(track)).toBeCloseTo(
      deriveAscension(get().progress, window.innerHeight).timelineOffset,
      3,
    );

    const moves = steps(
      trace.map((s) => s.offset),
      t0,
    );
    // Continuous: many frames carry motion and none carries most of it.
    expect(moves.filter((m) => Math.abs(m) > 1e-6).length).toBeGreaterThan(8);
    expect(Math.max(...moves.map(Math.abs))).toBeLessThan(total * 0.35);
    // The first frame after the notch has only started to move.
    expect(Math.abs(moves[0])).toBeLessThan(total * 0.35);
  });

  it.each([
    ["lines (deltaMode 1)", 1],
    ["pages (deltaMode 2)", 2],
  ])(
    "a deltaY 100 notch in %s moves continuously and travels the clamped per-event distance",
    (_label, deltaMode) => {
      const t0 = translateY(track);
      wheel({ deltaY: -100, deltaMode });
      const trace = run(SETTLE_MS);

      // Scaled well past the per-event clamp, so travel is exactly the clamp.
      expect(get().progress).toBeCloseTo(
        C.wheelMaxDelta / C.totalScrollDistance,
        4,
      );
      const total = trace[trace.length - 1].offset - t0;
      const moves = steps(
        trace.map((s) => s.offset),
        t0,
      );
      expect(moves.filter((m) => Math.abs(m) > 1e-6).length).toBeGreaterThan(8);
      expect(Math.max(...moves.map(Math.abs))).toBeLessThan(total * 0.35);
      // Subtle elastic settle only: any backward step is a tiny fraction of the travel.
      for (const m of moves) expect(m).toBeGreaterThanOrEqual(-total * 0.03);
    },
  );

  it("a trackpad stream of small deltas moves every frame with travel proportional to the summed delta", () => {
    const t0 = translateY(track);
    const trace = stream(20, { deltaY: -3 }); // 60px over 20 frames
    // Moving on essentially every frame after the first (continuous, no stalls).
    const moves = steps(
      trace.map((s) => s.offset),
      t0,
    );
    expect(moves.filter((m) => m > 1e-6).length).toBeGreaterThanOrEqual(18);
    run(SETTLE_MS);
    const small = get().progress;
    expect(small).toBeCloseTo(60 / C.totalScrollDistance, 4);

    resetAscensionStore();
    run(100);
    stream(20, { deltaY: -6 }); // 120px
    run(SETTLE_MS);
    const large = get().progress;
    expect(large).toBeCloseTo(120 / C.totalScrollDistance, 4);
    // Consistent travel per delta.
    expect(large / small).toBeCloseTo(2, 2);

    // A single notch of the same total delta lands in the same place.
    resetAscensionStore();
    run(100);
    wheel({ deltaY: -120 });
    run(SETTLE_MS);
    expect(get().progress).toBeCloseTo(large, 4);
  });

  it("caps queued wheel travel so a huge burst cannot launch the timeline", () => {
    for (let i = 0; i < 100; i++) wheel({ deltaY: -220 });
    run(SETTLE_MS);
    expect(get().progress).toBeCloseTo(C.wheelMaxPending, 4);
    expect(get().progress).toBeLessThanOrEqual(1);
  });

  it("direction reversal turns around with only a small elastic overshoot and undershoot", () => {
    stream(30, { deltaY: -150 });
    const before = get().progress;
    expect(before).toBeGreaterThan(0.1);

    const down = stream(16, { deltaY: 150 });
    const tail = run(SETTLE_MS);
    const trace = [...down, ...tail].map((s) => s.progress);
    const final = get().progress;

    // It really reversed: ends well below where it was, still above the floor.
    expect(final).toBeLessThan(before - 0.1);
    expect(final).toBeGreaterThan(0);
    // Momentum carries the timeline briefly past the reversal point (the
    // follower's tail at this very fast stream), but it is bounded and it
    // turns around promptly rather than bouncing on.
    const peakIndex = trace.indexOf(Math.max(...trace));
    const carry = trace[peakIndex] - before;
    expect(carry).toBeLessThan(0.12);
    expect(peakIndex).toBeLessThan(12); // within ~190ms of the reversal
    // After the peak it only goes down while the downward stream is running.
    for (let i = peakIndex + 1; i < down.length; i++) {
      expect(trace[i]).toBeLessThanOrEqual(trace[i - 1] + 1e-9);
    }
    // Elastic undershoot past the settled value stays tiny.
    expect(final - Math.min(...trace)).toBeLessThan(0.01);
    // Settled: no residual motion.
    expect(run(500).every((s) => s.progress === final)).toBe(true);
  });

  it("boundaries stay stable: wheel down at 0 stays pinned and wheel up at 1 stays at 1", () => {
    const t0 = translateY(track);
    stream(10, { deltaY: 220 });
    run(SETTLE_MS);
    expect(get().progress).toBe(0);
    expect(get().target).toBe(0);
    expect(translateY(track)).toBeCloseTo(t0, 3);

    act(() => get().setTarget(1));
    run(SETTLE_MS);
    expect(get().progress).toBe(1);
    const tEnd = translateY(track);
    expect(tEnd).toBeCloseTo(t0 + TRACK_RANGE(), 3);
    const after = [...stream(10, { deltaY: -220 }), ...run(SETTLE_MS)];
    expect(Math.max(...after.map((s) => s.progress))).toBe(1);
    expect(get().progress).toBe(1);
    expect(translateY(track)).toBeCloseTo(tEnd, 3);
  });
});
