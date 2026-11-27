import { act } from "@testing-library/react";
import { expect, vi } from "vitest";
import { snapCamera } from "../lib/ascension/cameraController";
import { ASCENSION_CONFIG } from "../lib/ascension/config";
import { snapSection } from "../lib/ascension/sceneOffset";
import { useAscensionStore } from "../lib/ascension/store";
import { useSpatialNavStore } from "../lib/ui/spatialNavStore";

/** Back to the default JBBJ tab with no registered router navigator. */
export function resetSpatialNav(): void {
  useSpatialNavStore.setState({
    section: "jbbj",
    mainSection: "jbbj",
    navigator: null,
  });
  snapSection(0);
  snapCamera("jbbj");
}

/**
 * Layer 1 overlays are CSS-driven. The only inline style allowed is the
 * vignette's static horizontal inset (left / right), which keeps it aligned
 * with the viewport-sized artwork inside the overscanned scene wrapper.
 * Nothing that moves, fades or filters (transform, opacity, filter...) may be inline.
 */
export function expectCssDrivenOverlay(el: HTMLElement): void {
  const props = Array.from({ length: el.style.length }, (_, i) =>
    el.style.item(i),
  );
  for (const p of props) expect(["left", "right"]).toContain(p);
}

/**
 * jsdom has no matchMedia. Reporting `prefers-reduced-motion: reduce` makes the
 * controller settle progress on the next animation frame instead of easing,
 * so assertions see the deterministic end value of each input.
 */
export function installMatchMedia(reduceMotion = true): void {
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    writable: true,
    value: vi.fn((query: string) => ({
      matches: reduceMotion && query.includes("prefers-reduced-motion"),
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(() => false),
    })),
  });
}

/**
 * Puts the nav on the ERECTION tab. On JBBJ the wheel, touch and keys glide the
 * camera between the title and the information section; the cinematic
 * spring scroll (wheel pool, target, velocity) drives the timeline elsewhere.
 * Pair with resetSpatialNav() in cleanup.
 */
export function enterErectionNav(): void {
  useSpatialNavStore.setState({
    section: "erection",
    mainSection: "erection",
    navigator: null,
  });
  snapCamera("upper");
}

export function resetAscensionStore(): void {
  useAscensionStore.setState({
    target: 0,
    progress: 0,
    velocity: 0,
    blur: 0,
    overscroll: 0,
    debug: false,
    lastWheel: { deltaY: 0, deltaMode: 0, px: 0 },
    blurBoost: 1,
    attractedCount: 0,
    autoscroll: { active: false, anchorX: 0, anchorY: 0, offsetY: 0 },
    parallaxMultiplier: ASCENSION_CONFIG.parallaxMultiplier,
  });
}

export interface FrameClock {
  /** Runs one queued frame (~dtMs later); false when nothing was queued. */
  step: () => boolean;
  /** Steps until the loop goes idle; returns the progress trace. */
  runUntilIdle: (maxFrames?: number) => number[];
  /** Number of frames currently queued. */
  queued: () => number;
}

/**
 * Replaces requestAnimationFrame with a manual queue so tests can drive the
 * scroll simulation deterministically. Pair with vi.unstubAllGlobals().
 */
export function installFrameClock(dtMs = 1000 / 60): FrameClock {
  let frames: Array<(t: number) => void> = [];
  let now = 1_000;
  vi.stubGlobal("requestAnimationFrame", (cb: (t: number) => void) => {
    frames.push(cb);
    return frames.length;
  });
  vi.stubGlobal("cancelAnimationFrame", () => {});
  const step = () => {
    const queued = frames;
    if (queued.length === 0) return false;
    frames = [];
    now += dtMs;
    act(() => {
      for (const cb of queued) cb(now);
    });
    return true;
  };
  return {
    step,
    runUntilIdle: (maxFrames = 3_000) => {
      const trace: number[] = [];
      for (let i = 0; i < maxFrames && step(); i++)
        trace.push(useAscensionStore.getState().progress);
      return trace;
    },
    queued: () => frames.length,
  };
}

/** Dispatches a touch event with the given finger Y on window. */
export function touch(
  type: "touchstart" | "touchmove" | "touchend",
  clientY?: number,
): void {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(event, "touches", {
    value: clientY === undefined ? [] : [{ clientY }],
  });
  act(() => {
    window.dispatchEvent(event);
  });
}

/** Parses the Y component of `translate3d(0, Ypx, 0)`. */
export function translateY(el: HTMLElement): number {
  const match = /translate3d\(0,\s*(-?[\d.e+-]+)px/.exec(el.style.transform);
  if (!match)
    throw new Error(`no translate3d on element: ${el.style.transform}`);
  return Number(match[1]);
}
