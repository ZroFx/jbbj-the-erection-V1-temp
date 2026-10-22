import { create } from "zustand";

/** Temporary visual experiment settings, persisted in localStorage. */
export interface VisualSettings {
  chartLineWidth: number;
  chartGlowIntensity: number;
  timelineLineWidth: number;
  timelineTickThickness: number;
  timelineMarkerScale: number;
  timelineLabelScale: number;
  timelineCurrentMarkerScale: number;
  logoHoverEnabled: boolean;
  logoCrossfadeMs: number;
  challengeCardScale: number;
  challengeCardSpacing: number;
  challengeConnectorLength: number;
  challengeCardParallax: number;
  livingLogoEnabled: boolean;
  livingLogoIntensity: number;
  meterThickness: number;
  meterHandleSize: number;
  meterOpacity: number;
  meterUnfilledOpacity: number;
}

export type VisualSettingKey = keyof VisualSettings;
export type NumericVisualSettingKey = {
  [K in VisualSettingKey]: VisualSettings[K] extends number ? K : never;
}[VisualSettingKey];

/** Bumped when defaults change so payloads saved under older defaults are ignored. */
export const VISUAL_STORAGE_KEY = "jbbj.visualSettings.v2";
/** Pre-approved-defaults storage keys: never read, removed on load and reset. */
const LEGACY_STORAGE_KEYS = ["jbbj.visualSettings.v1"] as const;

export const VISUAL_DEFAULTS: Readonly<VisualSettings> = {
  chartLineWidth: 4,
  chartGlowIntensity: 1,
  timelineLineWidth: 4,
  timelineTickThickness: 2,
  timelineMarkerScale: 1,
  timelineLabelScale: 1,
  timelineCurrentMarkerScale: 1,
  logoHoverEnabled: true,
  logoCrossfadeMs: 0,
  challengeCardScale: 1,
  challengeCardSpacing: 60,
  challengeConnectorLength: 100,
  challengeCardParallax: 0.12,
  livingLogoEnabled: true,
  livingLogoIntensity: 1,
  meterThickness: 6,
  meterHandleSize: 16,
  meterOpacity: 0.9,
  meterUnfilledOpacity: 0.2,
};

export const VISUAL_SETTING_LIMITS: Readonly<
  Record<NumericVisualSettingKey, { min: number; max: number; step: number }>
> = {
  chartLineWidth: { min: 0.5, max: 8, step: 0.25 },
  chartGlowIntensity: { min: 0, max: 3, step: 0.05 },
  timelineLineWidth: { min: 1, max: 8, step: 0.5 },
  timelineTickThickness: { min: 1, max: 6, step: 0.5 },
  timelineMarkerScale: { min: 0.5, max: 3, step: 0.05 },
  timelineLabelScale: { min: 0.6, max: 2.5, step: 0.05 },
  timelineCurrentMarkerScale: { min: 0.5, max: 3, step: 0.05 },
  logoCrossfadeMs: { min: 0, max: 1000, step: 25 },
  challengeCardScale: { min: 0.6, max: 1.6, step: 0.05 },
  challengeCardSpacing: { min: 0, max: 200, step: 4 },
  challengeConnectorLength: { min: 8, max: 240, step: 4 },
  challengeCardParallax: { min: 0, max: 0.4, step: 0.01 },
  livingLogoIntensity: { min: 0, max: 2, step: 0.05 },
  meterThickness: { min: 3, max: 16, step: 1 },
  meterHandleSize: { min: 10, max: 36, step: 1 },
  meterOpacity: { min: 0.2, max: 1, step: 0.05 },
  meterUnfilledOpacity: { min: 0, max: 1, step: 0.05 },
};

const NUMERIC_KEYS = Object.keys(
  VISUAL_SETTING_LIMITS,
) as NumericVisualSettingKey[];

/** Clamp to range and snap to the step grid (anchored at min); non-finite falls back. */
function normalizeNumber(key: NumericVisualSettingKey, value: unknown): number {
  const { min, max, step } = VISUAL_SETTING_LIMITS[key];
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return VISUAL_DEFAULTS[key];
  }
  const clamped = Math.min(Math.max(value, min), max);
  const snapped = min + Math.round((clamped - min) / step) * step;
  const bounded = Math.min(Math.max(snapped, min), max);
  return Number(bounded.toFixed(6));
}

function normalizeValue<K extends VisualSettingKey>(
  key: K,
  value: unknown,
): VisualSettings[K] {
  if (key === "logoHoverEnabled" || key === "livingLogoEnabled") {
    return (
      typeof value === "boolean" ? value : VISUAL_DEFAULTS[key]
    ) as VisualSettings[K];
  }
  return normalizeNumber(
    key as NumericVisualSettingKey,
    value,
  ) as VisualSettings[K];
}

function getStorage(): Storage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

function clearLegacy(): void {
  try {
    for (const key of LEGACY_STORAGE_KEYS) getStorage()?.removeItem(key);
  } catch {
    // Ignore unavailable storage.
  }
}

function loadSettings(): VisualSettings {
  const settings: VisualSettings = { ...VISUAL_DEFAULTS };
  clearLegacy();
  try {
    const raw = getStorage()?.getItem(VISUAL_STORAGE_KEY);
    if (!raw) return settings;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return settings;
    const record = parsed as Record<string, unknown>;
    for (const key of NUMERIC_KEYS) {
      if (key in record) {
        (settings as unknown as Record<string, number>)[key] = normalizeNumber(
          key,
          record[key],
        );
      }
    }
    if ("logoHoverEnabled" in record) {
      settings.logoHoverEnabled = normalizeValue(
        "logoHoverEnabled",
        record.logoHoverEnabled,
      );
    }
    if ("livingLogoEnabled" in record) {
      settings.livingLogoEnabled = normalizeValue(
        "livingLogoEnabled",
        record.livingLogoEnabled,
      );
    }
  } catch {
    return { ...VISUAL_DEFAULTS };
  }
  return settings;
}

function pickSettings(state: VisualSettings): VisualSettings {
  return {
    chartLineWidth: state.chartLineWidth,
    chartGlowIntensity: state.chartGlowIntensity,
    timelineLineWidth: state.timelineLineWidth,
    timelineTickThickness: state.timelineTickThickness,
    timelineMarkerScale: state.timelineMarkerScale,
    timelineLabelScale: state.timelineLabelScale,
    timelineCurrentMarkerScale: state.timelineCurrentMarkerScale,
    logoHoverEnabled: state.logoHoverEnabled,
    logoCrossfadeMs: state.logoCrossfadeMs,
    challengeCardScale: state.challengeCardScale,
    challengeCardSpacing: state.challengeCardSpacing,
    challengeConnectorLength: state.challengeConnectorLength,
    challengeCardParallax: state.challengeCardParallax,
    livingLogoEnabled: state.livingLogoEnabled,
    livingLogoIntensity: state.livingLogoIntensity,
    meterThickness: state.meterThickness,
    meterHandleSize: state.meterHandleSize,
    meterOpacity: state.meterOpacity,
    meterUnfilledOpacity: state.meterUnfilledOpacity,
  };
}

function persist(settings: VisualSettings): void {
  try {
    getStorage()?.setItem(VISUAL_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Storage unavailable or full: settings stay in memory only.
  }
}

function clearPersisted(): void {
  try {
    getStorage()?.removeItem(VISUAL_STORAGE_KEY);
    for (const key of LEGACY_STORAGE_KEYS) getStorage()?.removeItem(key);
  } catch {
    // Ignore unavailable storage.
  }
}

interface VisualSettingsState extends VisualSettings {
  setSetting: <K extends VisualSettingKey>(
    key: K,
    value: VisualSettings[K],
  ) => void;
  reset: () => void;
}

/** Selector-friendly: useVisualSettings((s) => s.chartLineWidth). */
export const useVisualSettings = create<VisualSettingsState>((set, get) => ({
  ...loadSettings(),
  setSetting: (key, value) => {
    set({ [key]: normalizeValue(key, value) } as Partial<VisualSettings>);
    persist(pickSettings(get()));
  },
  reset: () => {
    set({ ...VISUAL_DEFAULTS });
    clearPersisted();
  },
}));

export function setVisualSetting<K extends VisualSettingKey>(
  key: K,
  value: VisualSettings[K],
): void {
  useVisualSettings.getState().setSetting(key, value);
}

export function resetVisualSettings(): void {
  useVisualSettings.getState().reset();
}
