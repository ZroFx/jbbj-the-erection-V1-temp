import { create } from "zustand";
import type { LayerName } from "./config";

export interface VisibleCount {
  far: number;
  mid: number;
  total: number;
}

export type Populations = Record<LayerName, number>;

interface TunableSettings {
  /** 0.1..2 - global density multiplier. */
  densityMultiplier: number;
  /** 0..2 per layer. */
  populations: Populations;
  /** 0..3 - multiplies swim clock speed. */
  swimSpeed: number;
  /** 0.4..2.5 - multiplies swimmer size. */
  sizeScale: number;
  /** 0..2 - multiplies the per-layer parallax factor. */
  parallaxStrength: number;
  paused: boolean;
}

interface SpermSettingsState extends TunableSettings {
  /** Non-persisted readouts, updated via setReadouts. */
  visibleCount: VisibleCount;
  fps: number;
  setDensityMultiplier: (value: number) => void;
  setPopulation: (layer: LayerName, value: number) => void;
  setSwimSpeed: (value: number) => void;
  setSizeScale: (value: number) => void;
  setParallaxStrength: (value: number) => void;
  setPaused: (value: boolean) => void;
  togglePaused: () => void;
  /** Single throttle-friendly readout update. */
  setReadouts: (visibleCount: VisibleCount, fps: number) => void;
  /** Restore all tunables to defaults (readouts untouched). */
  reset: () => void;
}

const clampRange = (value: number, min: number, max: number): number =>
  Number.isFinite(value) ? Math.min(Math.max(value, min), max) : min;

export const SPERM_SETTING_LIMITS = {
  densityMultiplier: [0.1, 2],
  population: [0, 2],
  swimSpeed: [0, 3],
  sizeScale: [0.4, 2.5],
  parallaxStrength: [0, 2],
} as const;

const defaults = (): TunableSettings => ({
  densityMultiplier: 1,
  populations: { far: 1, mid: 0.7 },
  swimSpeed: 0.6,
  sizeScale: 1,
  parallaxStrength: 1,
  paused: false,
});

export const useSpermSettings = create<SpermSettingsState>((set) => ({
  ...defaults(),
  visibleCount: { far: 0, mid: 0, total: 0 },
  fps: 0,
  setDensityMultiplier: (value) =>
    set({
      densityMultiplier: clampRange(
        value,
        ...SPERM_SETTING_LIMITS.densityMultiplier,
      ),
    }),
  setPopulation: (layer, value) =>
    set((s) => ({
      populations: {
        ...s.populations,
        [layer]: clampRange(value, ...SPERM_SETTING_LIMITS.population),
      },
    })),
  setSwimSpeed: (value) =>
    set({ swimSpeed: clampRange(value, ...SPERM_SETTING_LIMITS.swimSpeed) }),
  setSizeScale: (value) =>
    set({ sizeScale: clampRange(value, ...SPERM_SETTING_LIMITS.sizeScale) }),
  setParallaxStrength: (value) =>
    set({
      parallaxStrength: clampRange(
        value,
        ...SPERM_SETTING_LIMITS.parallaxStrength,
      ),
    }),
  setPaused: (value) => set({ paused: value }),
  togglePaused: () => set((s) => ({ paused: !s.paused })),
  setReadouts: (visibleCount, fps) =>
    set({
      visibleCount: {
        far: visibleCount.far,
        mid: visibleCount.mid,
        total: visibleCount.total,
      },
      fps,
    }),
  reset: () => set(defaults()),
}));
