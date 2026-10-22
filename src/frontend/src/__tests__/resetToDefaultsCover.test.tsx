import "@testing-library/jest-dom/vitest";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { DebugOverlay } from "../components/ascension/DebugOverlay";
import { ASCENSION_CONFIG } from "../lib/ascension/config";
import { deriveAscension } from "../lib/ascension/scale";
import { useAscensionStore } from "../lib/ascension/store";
import {
  VISUAL_DEFAULTS,
  VISUAL_STORAGE_KEY,
  resetVisualSettings,
  setVisualSetting,
  useVisualSettings,
} from "../lib/debug/visualSettings";
import { useSpermSettings } from "../lib/sperm/spermSettings";
import { installMatchMedia, resetAscensionStore } from "./testUtils";

/**
 * Reset to Defaults restores the visual settings, the aquarium (swimmer)
 * settings and Parallax X together, back to the approved values. Component
 * level in jsdom: it drives the real DebugOverlay and the real stores.
 */

beforeEach(() => {
  installMatchMedia(false);
  localStorage.clear();
  resetAscensionStore();
  act(() => {
    resetVisualSettings();
    useSpermSettings.getState().reset();
  });
});
afterEach(() => {
  cleanup();
  localStorage.clear();
  act(() => {
    resetVisualSettings();
    useSpermSettings.getState().reset();
  });
});

function renderDebug() {
  return render(
    <DebugOverlay
      open
      snapshot={deriveAscension(0, 800)}
      target={0}
      onToggle={() => {}}
    />,
  );
}

describe("Reset to Defaults restores the approved values", () => {
  it("starts at the approved visual, aquarium and parallax defaults", () => {
    expect(VISUAL_DEFAULTS).toMatchObject({
      chartLineWidth: 4,
      timelineLineWidth: 4,
      timelineTickThickness: 2,
      challengeCardSpacing: 60,
      challengeConnectorLength: 100,
      logoCrossfadeMs: 0,
      meterHandleSize: 16,
      meterUnfilledOpacity: 0.2,
    });
    expect(useSpermSettings.getState().populations.mid).toBe(0.7);
    expect(useSpermSettings.getState().swimSpeed).toBe(0.6);
    expect(useAscensionStore.getState().parallaxMultiplier).toBe(6);
    expect(ASCENSION_CONFIG.parallaxMultiplier).toBe(6);
  });

  it("returns visual settings, aquarium settings and Parallax X after they were all changed", () => {
    renderDebug();
    act(() => {
      setVisualSetting("chartLineWidth", 9);
      setVisualSetting("meterUnfilledOpacity", 0.8);
      useSpermSettings.getState().setPopulation("mid", 1.5);
      useSpermSettings.getState().setSwimSpeed(2);
    });
    fireEvent.change(screen.getByTestId("debug-parallax-multiplier"), {
      target: { value: "3" },
    });
    expect(useAscensionStore.getState().parallaxMultiplier).toBe(3);
    expect(
      screen.getByTestId("debug-parallax-multiplier-value"),
    ).toHaveTextContent("3.00");
    expect(localStorage.getItem(VISUAL_STORAGE_KEY)).not.toBeNull();

    fireEvent.click(screen.getByTestId("debug-reset-visual"));

    expect(useVisualSettings.getState().chartLineWidth).toBe(4);
    expect(useVisualSettings.getState().meterUnfilledOpacity).toBe(0.2);
    expect(useSpermSettings.getState().populations.mid).toBe(0.7);
    expect(useSpermSettings.getState().swimSpeed).toBe(0.6);
    expect(useAscensionStore.getState().parallaxMultiplier).toBe(6);
    expect(screen.getByTestId("debug-parallax-multiplier")).toHaveValue("6");
    expect(
      screen.getByTestId("debug-parallax-multiplier-value"),
    ).toHaveTextContent("6.00");
    expect(localStorage.getItem(VISUAL_STORAGE_KEY)).toBeNull();
  });
});
