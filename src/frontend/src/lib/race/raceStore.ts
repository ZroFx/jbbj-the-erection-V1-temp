import { create } from "zustand";
import {
  COUNTDOWN_START,
  LANE_HALF_WIDTH,
  RACE_PB_STORAGE_KEY,
  fieldHalfWidth,
} from "./config";
import type { Track } from "./track";

/** Race state machine. Independent of market-cap / challenge code. */

export type RaceStatus = "idle" | "countdown" | "racing" | "finished";
export type RaceKey = "up" | "down" | "left" | "right" | "boost";

export interface RaceInputState {
  up: boolean;
  down: boolean;
  left: boolean;
  right: boolean;
  boost: boolean;
  /** Touch steering vector, each axis -1..1 (y positive = up / surge). */
  touchX: number;
  touchY: number;
  touchBoost: boolean;
}

export interface RaceHudValues {
  elapsed: number;
  progress: number;
  boost: number;
  boostActive: boolean;
  /** Forward speed relative to par cruise speed (1 = cruise). */
  speed: number;
  invulnerable: boolean;
}

/**
 * Imperative per-frame state for renderers (read in rAF; no React updates).
 * Written by useRaceLoop. `x`/`y` are the racer on the track (y includes the
 * surge lead); `camera` is the progress written to the ascension store.
 */
export const raceFrame = {
  x: 0,
  y: 0,
  vx: 0,
  heading: 0,
  /** Forward speed relative to par cruise speed. */
  speed: 0,
  camera: 0,
  /** Race time in seconds (fixed-step clock, 0 until GO). */
  time: 0,
  boosting: false,
  invulnerable: false,
  /** performance.now() of the last hit; 0 when none this run. */
  hitAt: 0,
  hits: 0,
  /**
   * Half-width of the play field in x units: (viewportWidth / 2) / unit.
   * Written by RaceLayer on mount, resize and orientation change; it is a
   * viewport property, so resetRaceFrame leaves it alone.
   */
  halfWidth: LANE_HALF_WIDTH as number,
  /**
   * The track the current run is simulated on (fixed at run start, so a
   * settings change mid-run cannot desync renderers). Null before the first run.
   */
  track: null as Track | null,
};

export function setRaceHalfWidth(halfWidth: number): void {
  raceFrame.halfWidth = fieldHalfWidth(halfWidth);
}

export function resetRaceFrame(): void {
  raceFrame.x = 0;
  raceFrame.y = 0;
  raceFrame.vx = 0;
  raceFrame.heading = 0;
  raceFrame.speed = 0;
  raceFrame.camera = 0;
  raceFrame.time = 0;
  raceFrame.boosting = false;
  raceFrame.invulnerable = false;
  raceFrame.hitAt = 0;
  raceFrame.hits = 0;
}

const IDLE_INPUT: RaceInputState = {
  up: false,
  down: false,
  left: false,
  right: false,
  boost: false,
  touchX: 0,
  touchY: 0,
  touchBoost: false,
};

const IDLE_HUD: RaceHudValues = {
  elapsed: 0,
  progress: 0,
  boost: 1,
  boostActive: false,
  speed: 0,
  invulnerable: false,
};

interface RaceState extends RaceHudValues {
  status: RaceStatus;
  /** True while a countdown/race is frozen because MISSION is not the active tab. */
  paused: boolean;
  /** Increments on every start so the loop can reset its simulation. */
  runId: number;
  /** 3, 2, 1, then 0 = "GO". */
  countdown: number;
  hits: number;
  /** performance.now() of the last hit (0 = none), for hit flashes. */
  lastHitAt: number;
  finishTime: number | null;
  personalBest: number | null;
  isNewPersonalBest: boolean;
  input: RaceInputState;
  startRace: () => void;
  setPaused: (paused: boolean) => void;
  restartRace: () => void;
  exitRace: () => void;
  finish: (time: number) => void;
  setCountdown: (value: number) => void;
  beginRacing: () => void;
  publishHud: (values: RaceHudValues) => void;
  registerHit: (hits: number, at: number) => void;
  setKey: (key: RaceKey, pressed: boolean) => void;
  setTouchVector: (x: number, y: number) => void;
  setTouchBoost: (pressed: boolean) => void;
  resetInput: () => void;
}

function readPersonalBest(): number | null {
  try {
    const raw =
      typeof localStorage === "undefined"
        ? null
        : localStorage.getItem(RACE_PB_STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    const value =
      typeof parsed === "number"
        ? parsed
        : typeof parsed === "object" && parsed !== null
          ? (parsed as { timeSec?: unknown }).timeSec
          : null;
    return typeof value === "number" && Number.isFinite(value) && value > 0
      ? value
      : null;
  } catch {
    return null;
  }
}

function writePersonalBest(timeSec: number): void {
  try {
    localStorage.setItem(RACE_PB_STORAGE_KEY, JSON.stringify({ timeSec }));
  } catch {
    // Storage unavailable: the best stays in memory only.
  }
}

export const useRaceStore = create<RaceState>((set, get) => ({
  ...IDLE_HUD,
  status: "idle",
  paused: false,
  runId: 0,
  countdown: COUNTDOWN_START,
  hits: 0,
  lastHitAt: 0,
  finishTime: null,
  personalBest: readPersonalBest(),
  isNewPersonalBest: false,
  input: { ...IDLE_INPUT },

  startRace: () => {
    resetRaceFrame();
    set((s) => ({
      ...IDLE_HUD,
      status: "countdown",
      paused: false,
      runId: s.runId + 1,
      countdown: COUNTDOWN_START,
      hits: 0,
      lastHitAt: 0,
      finishTime: null,
      isNewPersonalBest: false,
    }));
  },
  setPaused: (paused) => {
    const s = get();
    if (s.paused === paused) return;
    if (paused) {
      // Freeze: drop held keys and touch so nothing is stuck on resume.
      if (!isRaceActive(s.status)) return;
      set({ paused: true, input: { ...IDLE_INPUT } });
    } else {
      set({ paused: false });
    }
  },
  restartRace: () => get().startRace(),
  exitRace: () => {
    resetRaceFrame();
    set({
      ...IDLE_HUD,
      status: "idle",
      paused: false,
      countdown: COUNTDOWN_START,
      hits: 0,
      lastHitAt: 0,
      finishTime: null,
      isNewPersonalBest: false,
      input: { ...IDLE_INPUT },
    });
  },
  finish: (time) => {
    if (get().status !== "racing") return;
    const best = get().personalBest;
    const isNew = best === null || time < best;
    if (isNew) writePersonalBest(time);
    set({
      status: "finished",
      paused: false,
      finishTime: time,
      elapsed: time,
      progress: 1,
      boostActive: false,
      personalBest: isNew ? time : best,
      isNewPersonalBest: isNew,
      input: { ...IDLE_INPUT },
    });
  },
  setCountdown: (value) => {
    if (get().status === "countdown" && get().countdown !== value) {
      set({ countdown: value });
    }
  },
  beginRacing: () => {
    if (get().status === "countdown") set({ status: "racing", countdown: 0 });
  },
  publishHud: (values) => {
    if (get().status === "racing") set(values);
  },
  registerHit: (hits, at) => set({ hits, lastHitAt: at }),
  setKey: (key, pressed) => {
    const input = get().input;
    if (input[key] === pressed) return;
    set({ input: { ...input, [key]: pressed } });
  },
  setTouchVector: (x, y) => {
    const input = get().input;
    const cx = Math.max(-1, Math.min(1, x));
    const cy = Math.max(-1, Math.min(1, y));
    if (input.touchX === cx && input.touchY === cy) return;
    set({ input: { ...input, touchX: cx, touchY: cy } });
  },
  setTouchBoost: (pressed) => {
    const input = get().input;
    if (input.touchBoost === pressed) return;
    set({ input: { ...input, touchBoost: pressed } });
  },
  resetInput: () => {
    const input = get().input;
    const idle =
      !input.up &&
      !input.down &&
      !input.left &&
      !input.right &&
      !input.boost &&
      input.touchX === 0 &&
      input.touchY === 0 &&
      !input.touchBoost;
    if (!idle) set({ input: { ...IDLE_INPUT } });
  },
}));

export function isRaceActive(status: RaceStatus): boolean {
  return status === "countdown" || status === "racing";
}

/** Locally stored best finish time in seconds, or null. */
export function getPersonalBest(): number | null {
  return useRaceStore.getState().personalBest;
}

/** 83.456 -> "1:23.45". */
export function formatRaceTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00.00";
  const total = Math.floor(seconds * 100) / 100;
  const minutes = Math.floor(total / 60);
  const rest = total - minutes * 60;
  return `${minutes}:${rest.toFixed(2).padStart(5, "0")}`;
}
