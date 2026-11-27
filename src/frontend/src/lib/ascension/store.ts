import { create } from "zustand";
import { ASCENSION_CONFIG as C } from "./config";
import { clamp01 } from "./scale";

/**
 * The single progress controller.
 * `target` is the absolute accumulated input position (wheel/touch/keys).
 * `progress` follows `target` via a spring; every layer derives from
 * `progress` only.
 */
export interface LastWheel {
  deltaY: number;
  deltaMode: number;
  /** Pixel-normalised delta (line/page modes converted). */
  px: number;
}

export interface AutoscrollState {
  active: boolean;
  anchorX: number;
  anchorY: number;
  /** Cursor offset from the anchor (px, positive = below). */
  offsetY: number;
}

interface AscensionState {
  target: number;
  progress: number;
  /** Smoothed signed progress velocity (progress/s), published with progress. */
  velocity: number;
  /** Artificial motion blur was removed: always exactly 0 (kept for compatibility). */
  blur: number;
  /** Visual-only elastic overscroll offset (px, signed), published with progress; 0 at rest. */
  overscroll: number;
  debug: boolean;
  /** Most recent wheel event, written by the controller on every wheel event. */
  lastWheel: LastWheel;
  /** Legacy debug multiplier; nothing renders blur any more. */
  blurBoost: number;
  /**
   * Gate for the MISSION task: true while a race is counting down, racing or
   * showing its result. The browse controller then ignores wheel/touch/keys
   * and the race loop alone writes the progress camera; before it is true
   * nothing may scroll into the race course.
   */
  raceStarted: boolean;
  setRaceStarted: (started: boolean) => void;
  /** Number of swimmers currently attracted to the cursor (written by the field). */
  attractedCount: number;
  /** Middle-click autoscroll state. */
  autoscroll: AutoscrollState;
  /** Foreground parallax multiplier (runtime adjustable). */
  parallaxMultiplier: number;
  nudge: (delta: number) => void;
  setTarget: (value: number) => void;
  setProgress: (value: number) => void;
  /**
   * Writes the whole per-frame snapshot in one update (one notification per
   * frame). The `blur` argument is accepted for compatibility and ignored:
   * the published blur is a constant 0.
   */
  advance: (
    progress: number,
    target: number,
    velocity?: number,
    blur?: number,
    overscroll?: number,
  ) => void;
  setParallaxMultiplier: (value: number) => void;
  toggleDebug: () => void;
  setLastWheel: (w: LastWheel) => void;
  setBlurBoost: (n: number) => void;
  setAttractedCount: (n: number) => void;
  setAutoscroll: (partial: Partial<AutoscrollState>) => void;
}

export const useAscensionStore = create<AscensionState>((set) => ({
  target: 0,
  progress: 0,
  velocity: 0,
  blur: 0,
  overscroll: 0,
  debug: false,
  lastWheel: { deltaY: 0, deltaMode: 0, px: 0 },
  blurBoost: 1,
  raceStarted: false,
  setRaceStarted: (started) => set({ raceStarted: started }),
  attractedCount: 0,
  autoscroll: { active: false, anchorX: 0, anchorY: 0, offsetY: 0 },
  parallaxMultiplier: C.parallaxMultiplier,
  nudge: (delta) => set((s) => ({ target: clamp01(s.target + delta) })),
  setTarget: (value) => set({ target: clamp01(value) }),
  setProgress: (value) => set({ progress: clamp01(value) }),
  advance: (progress, target, velocity = 0, _blur = 0, overscroll = 0) =>
    set({
      progress: clamp01(progress),
      target: clamp01(target),
      velocity,
      blur: 0,
      overscroll,
    }),
  setParallaxMultiplier: (value) =>
    set({
      parallaxMultiplier: Math.min(
        Math.max(value, C.parallaxMultiplierMin),
        C.parallaxMultiplierMax,
      ),
    }),
  toggleDebug: () => set((s) => ({ debug: !s.debug })),
  setLastWheel: (w) => set({ lastWheel: w }),
  setBlurBoost: (n) => set({ blurBoost: Math.min(Math.max(n, 1), 6) }),
  setAttractedCount: (n) => set({ attractedCount: n }),
  setAutoscroll: (partial) =>
    set((s) => ({ autoscroll: { ...s.autoscroll, ...partial } })),
}));
