import { create } from "zustand";
import {
  RACE_DEFAULTS,
  RACE_SETTING_LIMITS,
  RACE_STORAGE_KEY,
  type RaceSettingKey,
  type RaceSettings,
} from "./config";

const KEYS = Object.keys(RACE_DEFAULTS) as RaceSettingKey[];

/** Clamp to range and snap to the step grid (anchored at min). */
function normalize(key: RaceSettingKey, value: unknown): number {
  const { min, max, step } = RACE_SETTING_LIMITS[key];
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return RACE_DEFAULTS[key];
  }
  const clamped = Math.min(Math.max(value, min), max);
  const snapped = min + Math.round((clamped - min) / step) * step;
  return Number(Math.min(Math.max(snapped, min), max).toFixed(6));
}

function getStorage(): Storage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

function load(): RaceSettings {
  const settings: RaceSettings = { ...RACE_DEFAULTS };
  try {
    const raw = getStorage()?.getItem(RACE_STORAGE_KEY);
    if (!raw) return settings;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return settings;
    const record = parsed as Record<string, unknown>;
    for (const key of KEYS) {
      if (key in record) settings[key] = normalize(key, record[key]);
    }
  } catch {
    return { ...RACE_DEFAULTS };
  }
  return settings;
}

function pick(state: RaceSettings): RaceSettings {
  const out = { ...RACE_DEFAULTS };
  for (const key of KEYS) out[key] = state[key];
  return out;
}

function persist(settings: RaceSettings): void {
  try {
    getStorage()?.setItem(RACE_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Storage unavailable or full: settings stay in memory only.
  }
}

interface RaceSettingsState extends RaceSettings {
  setSetting: (key: RaceSettingKey, value: number) => void;
  reset: () => void;
}

/** Selector-friendly: useRaceSettings((s) => s.drag). */
export const useRaceSettings = create<RaceSettingsState>((set, get) => ({
  ...load(),
  setSetting: (key, value) => {
    set({ [key]: normalize(key, value) } as Partial<RaceSettings>);
    persist(pick(get()));
  },
  reset: () => {
    set({ ...RACE_DEFAULTS });
    try {
      getStorage()?.removeItem(RACE_STORAGE_KEY);
    } catch {
      // Ignore unavailable storage.
    }
  },
}));

export function setRaceSetting(key: RaceSettingKey, value: number): void {
  useRaceSettings.getState().setSetting(key, value);
}

export function resetRaceSettings(): void {
  useRaceSettings.getState().reset();
}

/** Snapshot of the numeric settings (non-reactive, for the loop). */
export function getRaceSettings(): RaceSettings {
  return pick(useRaceSettings.getState());
}
