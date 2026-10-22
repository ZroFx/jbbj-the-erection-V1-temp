import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type * as VisualSettingsModule from "../lib/debug/visualSettings";

/**
 * The visual-settings store is read once at module load, so every "reload"
 * case resets the module registry and imports a fresh copy against whatever
 * localStorage holds, exactly like a page refresh.
 */

const KEY = "jbbj.visualSettings.v2";
const LEGACY_KEY = "jbbj.visualSettings.v1";

async function freshStore(): Promise<typeof VisualSettingsModule> {
  vi.resetModules();
  return await import("../lib/debug/visualSettings");
}

beforeEach(() => {
  localStorage.clear();
});
afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

describe("visual settings defaults and limits", () => {
  it("uses the v2 storage key and the approved defaults", async () => {
    const m = await freshStore();
    expect(m.VISUAL_STORAGE_KEY).toBe(KEY);
    const s = m.useVisualSettings.getState();
    expect(s.chartLineWidth).toBe(4);
    expect(s.chartGlowIntensity).toBe(1);
    expect(s.timelineLineWidth).toBe(4);
    expect(s.timelineTickThickness).toBe(2);
    expect(s.timelineMarkerScale).toBe(1);
    expect(s.timelineLabelScale).toBe(1);
    expect(s.timelineCurrentMarkerScale).toBe(1);
    expect(s.logoHoverEnabled).toBe(true);
    expect(s.logoCrossfadeMs).toBe(0);
    expect(s.challengeCardSpacing).toBe(60);
    expect(s.challengeConnectorLength).toBe(100);
    expect(s.meterHandleSize).toBe(16);
    expect(s.meterUnfilledOpacity).toBe(0.2);
  });

  it("never lets a legacy v1 payload override the new defaults and clears it", async () => {
    localStorage.setItem(
      LEGACY_KEY,
      JSON.stringify({
        chartLineWidth: 2,
        timelineLineWidth: 1,
        timelineTickThickness: 1,
        logoCrossfadeMs: 500,
        challengeCardSpacing: 24,
        challengeConnectorLength: 56,
      }),
    );
    const m = await freshStore();
    const s = m.useVisualSettings.getState();
    expect(s.chartLineWidth).toBe(4);
    expect(s.timelineLineWidth).toBe(4);
    expect(s.timelineTickThickness).toBe(2);
    expect(s.logoCrossfadeMs).toBe(0);
    expect(s.challengeCardSpacing).toBe(60);
    expect(s.challengeConnectorLength).toBe(100);
    expect(localStorage.getItem(LEGACY_KEY)).toBeNull();
  });

  it("persists later adjustments under v2 and restores them after a reload", async () => {
    localStorage.setItem(LEGACY_KEY, JSON.stringify({ chartLineWidth: 2 }));
    const first = await freshStore();
    first.setVisualSetting("chartLineWidth", 6);
    expect(JSON.parse(localStorage.getItem(KEY) ?? "null")).toMatchObject({
      chartLineWidth: 6,
    });
    expect(localStorage.getItem(LEGACY_KEY)).toBeNull();
    const second = await freshStore();
    expect(second.useVisualSettings.getState().chartLineWidth).toBe(6);
  });

  it("limits the crossfade slider to 0-1000 in steps of 25", async () => {
    const m = await freshStore();
    expect(m.VISUAL_SETTING_LIMITS.logoCrossfadeMs).toEqual({
      min: 0,
      max: 1000,
      step: 25,
    });
  });
});

describe("challenge card visual settings", () => {
  it("defaults to scale 1, spacing 60, connector 100 and parallax 0.12", async () => {
    const m = await freshStore();
    const s = m.useVisualSettings.getState();
    expect(s.challengeCardScale).toBe(1);
    expect(s.challengeCardSpacing).toBe(60);
    expect(s.challengeConnectorLength).toBe(100);
    expect(s.challengeCardParallax).toBe(0.12);
    expect(m.VISUAL_SETTING_LIMITS.challengeCardScale).toEqual({
      min: 0.6,
      max: 1.6,
      step: 0.05,
    });
    expect(m.VISUAL_SETTING_LIMITS.challengeCardSpacing).toEqual({
      min: 0,
      max: 200,
      step: 4,
    });
    expect(m.VISUAL_SETTING_LIMITS.challengeConnectorLength).toEqual({
      min: 8,
      max: 240,
      step: 4,
    });
    expect(m.VISUAL_SETTING_LIMITS.challengeCardParallax).toEqual({
      min: 0,
      max: 0.4,
      step: 0.01,
    });
  });

  it("persists all four settings and restores them after a reload", async () => {
    const first = await freshStore();
    first.setVisualSetting("challengeCardScale", 1.25);
    first.setVisualSetting("challengeCardSpacing", 80);
    first.setVisualSetting("challengeConnectorLength", 120);
    first.setVisualSetting("challengeCardParallax", 0.3);
    expect(JSON.parse(localStorage.getItem(KEY) ?? "null")).toMatchObject({
      challengeCardScale: 1.25,
      challengeCardSpacing: 80,
      challengeConnectorLength: 120,
      challengeCardParallax: 0.3,
    });

    const second = await freshStore();
    const s = second.useVisualSettings.getState();
    expect(s.challengeCardScale).toBe(1.25);
    expect(s.challengeCardSpacing).toBe(80);
    expect(s.challengeConnectorLength).toBe(120);
    expect(s.challengeCardParallax).toBe(0.3);
    // Unrelated settings are untouched.
    expect(s.logoCrossfadeMs).toBe(0);
  });

  it("clamps out-of-range values on load and at runtime", async () => {
    localStorage.setItem(
      KEY,
      JSON.stringify({
        challengeCardScale: 99,
        challengeCardSpacing: -4,
        challengeConnectorLength: 5000,
        challengeCardParallax: "fast",
      }),
    );
    const m = await freshStore();
    const s = m.useVisualSettings.getState();
    expect(s.challengeCardScale).toBe(1.6);
    expect(s.challengeCardSpacing).toBe(0);
    expect(s.challengeConnectorLength).toBe(240);
    expect(s.challengeCardParallax).toBe(0.12);
    m.setVisualSetting("challengeCardScale", 0.1);
    expect(m.useVisualSettings.getState().challengeCardScale).toBe(0.6);
  });

  it("reset restores the four challenge defaults", async () => {
    const m = await freshStore();
    m.setVisualSetting("challengeCardSpacing", 100);
    m.setVisualSetting("challengeCardParallax", 0);
    m.resetVisualSettings();
    const s = m.useVisualSettings.getState();
    expect(s.challengeCardSpacing).toBe(60);
    expect(s.challengeCardParallax).toBe(0.12);
    expect(
      (await freshStore()).useVisualSettings.getState().challengeCardSpacing,
    ).toBe(60);
  });
});

describe("visual settings persistence", () => {
  it("writes the full settings object to localStorage on change", async () => {
    const m = await freshStore();
    m.setVisualSetting("timelineLineWidth", 3);
    m.setVisualSetting("logoHoverEnabled", false);
    const saved = JSON.parse(localStorage.getItem(KEY) ?? "null");
    expect(saved).toMatchObject({
      timelineLineWidth: 3,
      logoHoverEnabled: false,
      chartLineWidth: 4,
      logoCrossfadeMs: 0,
    });
  });

  it("restores saved values after a reload", async () => {
    const first = await freshStore();
    first.setVisualSetting("chartLineWidth", 4.5);
    first.setVisualSetting("logoCrossfadeMs", 250);
    first.setVisualSetting("logoHoverEnabled", false);

    const second = await freshStore();
    const s = second.useVisualSettings.getState();
    expect(s.chartLineWidth).toBe(4.5);
    expect(s.logoCrossfadeMs).toBe(250);
    expect(s.logoHoverEnabled).toBe(false);
    expect(s.timelineMarkerScale).toBe(1);
  });

  it("clamps out-of-range persisted numbers on load", async () => {
    localStorage.setItem(
      KEY,
      JSON.stringify({
        chartLineWidth: 999,
        chartGlowIntensity: -5,
        timelineLineWidth: 0,
        timelineMarkerScale: 50,
        logoCrossfadeMs: 99999,
      }),
    );
    const m = await freshStore();
    const s = m.useVisualSettings.getState();
    const L = m.VISUAL_SETTING_LIMITS;
    expect(s.chartLineWidth).toBe(L.chartLineWidth.max);
    expect(s.chartGlowIntensity).toBe(L.chartGlowIntensity.min);
    expect(s.timelineLineWidth).toBe(L.timelineLineWidth.min);
    expect(s.timelineMarkerScale).toBe(L.timelineMarkerScale.max);
    expect(s.logoCrossfadeMs).toBe(1000);
  });

  it("snaps persisted crossfade values to the 25ms step grid", async () => {
    localStorage.setItem(KEY, JSON.stringify({ logoCrossfadeMs: 513 }));
    const m = await freshStore();
    expect(m.useVisualSettings.getState().logoCrossfadeMs).toBe(525);
  });

  it("falls back to defaults for wrong types, corrupt JSON and non-objects", async () => {
    localStorage.setItem(
      KEY,
      JSON.stringify({
        chartLineWidth: "wide",
        timelineTickThickness: null,
        logoHoverEnabled: "yes",
      }),
    );
    let m = await freshStore();
    let s = m.useVisualSettings.getState();
    expect(s.chartLineWidth).toBe(4);
    expect(s.timelineTickThickness).toBe(2);
    expect(s.logoHoverEnabled).toBe(true);

    localStorage.setItem(KEY, "{not json");
    m = await freshStore();
    expect(m.useVisualSettings.getState().chartLineWidth).toBe(4);

    localStorage.setItem(KEY, "42");
    m = await freshStore();
    s = m.useVisualSettings.getState();
    expect(s.logoCrossfadeMs).toBe(0);
  });

  it("clamps values set at runtime too", async () => {
    const m = await freshStore();
    m.setVisualSetting("logoCrossfadeMs", 5000);
    expect(m.useVisualSettings.getState().logoCrossfadeMs).toBe(1000);
    m.setVisualSetting("logoCrossfadeMs", -10);
    expect(m.useVisualSettings.getState().logoCrossfadeMs).toBe(0);
  });

  it("reset restores every default and does not leave modified values behind for the next load", async () => {
    const m = await freshStore();
    m.setVisualSetting("chartLineWidth", 6);
    m.setVisualSetting("timelineLabelScale", 2);
    m.setVisualSetting("logoCrossfadeMs", 300);
    m.setVisualSetting("logoHoverEnabled", false);
    m.resetVisualSettings();

    const s = m.useVisualSettings.getState();
    for (const [key, value] of Object.entries(m.VISUAL_DEFAULTS)) {
      expect(s[key as keyof typeof m.VISUAL_DEFAULTS]).toBe(value);
    }

    const reloaded = await freshStore();
    expect(reloaded.useVisualSettings.getState().chartLineWidth).toBe(4);
    expect(reloaded.useVisualSettings.getState().logoHoverEnabled).toBe(true);
  });

  it("keeps working in memory when localStorage throws", async () => {
    const m = await freshStore();
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("quota");
    });
    expect(() => m.setVisualSetting("chartLineWidth", 3)).not.toThrow();
    expect(m.useVisualSettings.getState().chartLineWidth).toBe(3);
  });
});
