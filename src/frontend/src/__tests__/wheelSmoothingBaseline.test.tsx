import "@testing-library/jest-dom/vitest";
import {
  act,
  cleanup,
  fireEvent,
  renderHook,
  screen,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAscensionController } from "../hooks/useAscensionController";
import { snapCamera } from "../lib/ascension/cameraController";
import { ASCENSION_CONFIG as C } from "../lib/ascension/config";
import { deriveAscension } from "../lib/ascension/scale";
import { useAscensionStore } from "../lib/ascension/store";
import { goToSection } from "../lib/ui/spatialNavStore";
import AscensionPage from "../pages/Ascension";
import { installDomShims, renderWithRouter, resetInfra } from "./mockInfra";
import {
  enterErectionNav,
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
 * Characterization baseline for wheel smoothing.
 *
 * The upcoming change alters HOW wheel deltas reach the shared target (e.g.
 * time-based accumulation) and may retune the spring. So these tests are
 * deliberately outcome-based and time-tolerant: they fire wheel notches, let
 * a controlled clock run (rAF + performance/Date), and assert only what must
 * not change — direction, 0..1 boundaries, a settled value, no abrupt single-
 * frame jump, no large bounce on reversal, and one shared progress for all
 * layers. They never read `target` synchronously after a wheel event and never
 * pin per-event step sizes or spring constants.
 */

const get = () => useAscensionStore.getState();
const FRAME_MS = 16;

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

/** Runs the clock forward, returning the progress sampled after every frame. */
function run(ms: number): number[] {
  const trace: number[] = [];
  for (let t = 0; t < ms; t += FRAME_MS) {
    act(() => {
      vi.advanceTimersByTime(FRAME_MS);
    });
    trace.push(get().progress);
  }
  return trace;
}

function notch(deltaY: number) {
  act(() => {
    fireEvent.wheel(window, { deltaY });
  });
}

/** Fires `count` notches, one per frame, collecting the progress trace. */
function scroll(count: number, deltaY: number): number[] {
  const trace: number[] = [];
  for (let i = 0; i < count; i++) {
    notch(deltaY);
    trace.push(...run(FRAME_MS));
  }
  return trace;
}

const SETTLE_MS = 6_000;

describe("wheel direction and settling (characterized baseline)", () => {
  beforeEach(() => {
    installMatchMedia(false); // spring enabled
    resetAscensionStore();
    enterErectionNav();
    useClock();
    renderHook(() => useAscensionController());
  });
  afterEach(() => {
    cleanup();
    resetSpatialNav();
    vi.useRealTimers();
  });

  it("wheel up ascends and settles above zero, staying inside 0..1", () => {
    const trace = [...scroll(5, -100), ...run(SETTLE_MS)];
    expect(get().progress).toBeGreaterThan(0);
    expect(get().progress).toBeLessThan(1);
    expect(Math.min(...trace)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...trace)).toBeLessThanOrEqual(1);
    // Settled: the value no longer moves.
    const settled = get().progress;
    run(500);
    expect(get().progress).toBe(settled);
  });

  it("wheel down at the top of the track stays pinned at 0", () => {
    const trace = [...scroll(20, 220), ...run(SETTLE_MS)];
    expect(Math.max(...trace)).toBe(0);
    expect(get().progress).toBe(0);
    expect(get().target).toBe(0);
  });

  it("more upward notches travel further than fewer", () => {
    scroll(3, -100);
    run(SETTLE_MS);
    const few = get().progress;
    scroll(6, -100);
    run(SETTLE_MS);
    expect(get().progress).toBeGreaterThan(few);
  });

  it("wheel down after wheel up descends and returns to the start for equal travel", () => {
    scroll(6, -150);
    run(SETTLE_MS);
    const peak = get().progress;
    expect(peak).toBeGreaterThan(0);

    scroll(3, 150);
    run(SETTLE_MS);
    const mid = get().progress;
    expect(mid).toBeLessThan(peak);
    expect(mid).toBeGreaterThan(0);

    scroll(3, 150);
    run(SETTLE_MS);
    expect(get().progress).toBeCloseTo(0, 3);
  });

  it("a single notch moves smoothly over many frames rather than jumping to its end", () => {
    notch(-220);
    const trace = run(SETTLE_MS);
    const final = get().progress;
    expect(final).toBeGreaterThan(0);

    const steps: number[] = [];
    let prev = 0;
    for (const p of trace) {
      steps.push(Math.abs(p - prev));
      prev = p;
    }
    const moving = steps.filter((s) => s > 1e-9).length;
    expect(moving).toBeGreaterThan(5);
    expect(Math.max(...steps)).toBeLessThan(final * 0.5);
  });

  it("reversing mid-flight changes direction and stays bounded without a large bounce", () => {
    scroll(10, -150);
    run(SETTLE_MS);
    const high = get().progress;
    expect(high).toBeGreaterThan(0.05);

    // Reverse hard with a burst of downward notches, then let it settle.
    const trace = [...scroll(6, 150), ...run(SETTLE_MS)];
    const low = get().progress;
    expect(low).toBeLessThan(high);
    // Never exceeds the pre-reversal height, never leaves the track.
    expect(Math.max(...trace)).toBeLessThanOrEqual(high + 1e-9);
    expect(Math.min(...trace)).toBeGreaterThanOrEqual(0);
    // Any elastic undershoot past the settled value stays small (< 5% of track).
    expect(low - Math.min(...trace)).toBeLessThan(0.05);
  });
});

describe("timeline boundaries stay stable at progress 0 and 1 (characterized baseline)", () => {
  beforeEach(() => {
    installMatchMedia(false);
    resetAscensionStore();
    enterErectionNav();
    useClock();
    renderHook(() => useAscensionController());
  });
  afterEach(() => {
    cleanup();
    resetSpatialNav();
    vi.useRealTimers();
  });

  it("a long upward scroll never exceeds 1 and settles exactly on 1, further wheel up changes nothing", () => {
    const needed = Math.ceil(C.totalScrollDistance / C.wheelMaxDelta) + 60;
    const trace = [...scroll(needed, -220), ...run(SETTLE_MS)];
    expect(Math.max(...trace)).toBeLessThanOrEqual(1);
    expect(Math.min(...trace)).toBeGreaterThanOrEqual(0);
    expect(get().progress).toBe(1);
    expect(get().target).toBe(1);

    const extra = [...scroll(10, -220), ...run(SETTLE_MS)];
    expect(Math.max(...extra)).toBe(1);
    expect(Math.min(...extra)).toBeGreaterThan(0.99);
    expect(get().progress).toBe(1);
  });

  it("a long downward scroll from the top of the timeline comes back to exactly 0", () => {
    act(() => get().setTarget(1));
    run(SETTLE_MS);
    expect(get().progress).toBe(1);

    const needed = Math.ceil(C.totalScrollDistance / C.wheelMaxDelta) + 60;
    const trace = [...scroll(needed, 220), ...run(SETTLE_MS)];
    expect(Math.min(...trace)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...trace)).toBeLessThanOrEqual(1);
    expect(get().progress).toBe(0);
    expect(get().target).toBe(0);
  });
});

describe("wheel drives the one shared progress that every layer reads (characterized baseline)", () => {
  beforeEach(() => {
    installMatchMedia(false);
    installDomShims();
    resetAscensionStore();
    resetSpatialNav();
    resetInfra();
  });
  afterEach(() => {
    cleanup();
    resetSpatialNav();
    vi.useRealTimers();
  });

  it("moves the timeline and foreground from wheel input via store progress, background fixed", async () => {
    renderWithRouter(AscensionPage);
    await screen.findByTestId("layer-foreground");
    // The timeline is mounted on the ERECTION tab only.
    act(() => goToSection("erection"));
    // Wheel reaches the MC scroll only once the camera has arrived upstairs.
    act(() => snapCamera("upper"));
    const track = await screen.findByTestId("timeline-track");
    // Fake the clock only after the async render settled.
    useClock();

    const bg = screen.getByTestId("layer-background");
    const fg = screen
      .getByTestId("layer-foreground")
      .querySelector<HTMLElement>('[style*="translate3d"]') as HTMLElement;
    const bgStyle = bg.getAttribute("style");
    const t0 = translateY(track);
    const f0 = translateY(fg);

    scroll(8, -200);
    run(SETTLE_MS);

    const progress = get().progress;
    expect(progress).toBeGreaterThan(0);
    const snap = deriveAscension(progress, window.innerHeight);
    expect(translateY(track)).toBeCloseTo(snap.timelineOffset, 3);
    expect(translateY(track)).toBeGreaterThan(t0);
    expect(translateY(fg) - f0).toBeGreaterThan(translateY(track) - t0);
    expect(bg.getAttribute("style")).toBe(bgStyle);
    expect(bg.style.transform).toBe("");

    // Wheel down brings the layers back through the same progress value.
    scroll(8, 200);
    run(SETTLE_MS);
    expect(get().progress).toBeCloseTo(0, 3);
    expect(translateY(track)).toBeCloseTo(t0, 1);
  });
});
