import "@testing-library/jest-dom/vitest";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DebugOverlay } from "../components/ascension/DebugOverlay";
import { deriveAscension } from "../lib/ascension/scale";
import {
  type NumericVisualSettingKey,
  VISUAL_DEFAULTS,
  VISUAL_SETTING_LIMITS,
  VISUAL_STORAGE_KEY,
  type VisualSettingKey,
  resetVisualSettings,
  setVisualSetting,
  useVisualSettings,
} from "../lib/debug/visualSettings";
import { installMatchMedia } from "./testUtils";

/**
 * Value-agnostic invariants that must hold for ANY approved set of defaults:
 * defaults lie inside their slider limits, a fresh visitor gets exactly
 * VISUAL_DEFAULTS, and Reset to Defaults returns to them and clears storage.
 * Deliberately does not pin specific default numbers (they are changing).
 */

const NUMERIC_KEYS = Object.keys(
  VISUAL_SETTING_LIMITS,
) as NumericVisualSettingKey[];

function snapshot() {
  const s = useVisualSettings.getState();
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(VISUAL_DEFAULTS) as VisualSettingKey[]) {
    out[key] = s[key];
  }
  return out;
}

beforeEach(() => {
  installMatchMedia(false);
  localStorage.clear();
  act(() => resetVisualSettings());
});
afterEach(() => {
  cleanup();
  localStorage.clear();
  act(() => resetVisualSettings());
});

describe("visual settings defaults (value-agnostic)", () => {
  it("keeps every numeric default inside its slider limits", () => {
    for (const key of NUMERIC_KEYS) {
      const { min, max } = VISUAL_SETTING_LIMITS[key];
      expect(VISUAL_DEFAULTS[key], key).toBeGreaterThanOrEqual(min);
      expect(VISUAL_DEFAULTS[key], key).toBeLessThanOrEqual(max);
    }
  });

  it("a fresh visitor with no saved entry gets exactly VISUAL_DEFAULTS", async () => {
    localStorage.clear();
    vi.resetModules();
    const m = await import("../lib/debug/visualSettings");
    const s = m.useVisualSettings.getState();
    for (const key of Object.keys(m.VISUAL_DEFAULTS) as VisualSettingKey[]) {
      expect(s[key], key).toBe(m.VISUAL_DEFAULTS[key]);
    }
  });

  it("does not write storage until something is changed", () => {
    expect(localStorage.getItem(VISUAL_STORAGE_KEY)).toBeNull();
  });

  it("Reset restores VISUAL_DEFAULTS and clears the saved entry", () => {
    act(() => {
      setVisualSetting("chartLineWidth", 5);
      setVisualSetting("logoHoverEnabled", false);
      setVisualSetting("livingLogoIntensity", 1.5);
      setVisualSetting("meterThickness", 12);
    });
    expect(localStorage.getItem(VISUAL_STORAGE_KEY)).not.toBeNull();
    act(() => resetVisualSettings());
    expect(snapshot()).toEqual({ ...VISUAL_DEFAULTS });
    expect(localStorage.getItem(VISUAL_STORAGE_KEY)).toBeNull();
  });

  it("a value the visitor sets and saves is restored after a reload", async () => {
    act(() => setVisualSetting("chartLineWidth", 4));
    vi.resetModules();
    const m = await import("../lib/debug/visualSettings");
    expect(m.useVisualSettings.getState().chartLineWidth).toBe(4);
  });
});

describe("debug panel Reset to Defaults (value-agnostic)", () => {
  it("returns every setting to VISUAL_DEFAULTS and clears storage", () => {
    render(
      <DebugOverlay
        open
        snapshot={deriveAscension(0, 800)}
        target={0}
        onToggle={() => {}}
      />,
    );
    fireEvent.change(screen.getByTestId("debug-meter-thickness"), {
      target: { value: "14" },
    });
    fireEvent.change(screen.getByTestId("debug-meter-opacity"), {
      target: { value: "0.5" },
    });
    expect(useVisualSettings.getState().meterThickness).toBe(14);

    fireEvent.click(screen.getByTestId("debug-reset-visual"));
    expect(snapshot()).toEqual({ ...VISUAL_DEFAULTS });
    expect(screen.getByTestId("debug-meter-thickness")).toHaveValue(
      String(VISUAL_DEFAULTS.meterThickness),
    );
    expect(screen.getByTestId("debug-meter-opacity")).toHaveValue(
      String(VISUAL_DEFAULTS.meterOpacity),
    );
    expect(localStorage.getItem(VISUAL_STORAGE_KEY)).toBeNull();
  });
});
