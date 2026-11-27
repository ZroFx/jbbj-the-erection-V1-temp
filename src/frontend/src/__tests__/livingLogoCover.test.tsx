import "@testing-library/jest-dom/vitest";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { DebugOverlay } from "../components/ascension/DebugOverlay";
import { HeroBranding } from "../components/ascension/HeroBranding";
import { InflatedLogoHover } from "../components/ascension/InflatedLogoHover";
import { deriveAscension } from "../lib/ascension/scale";
import {
  VISUAL_DEFAULTS,
  VISUAL_SETTING_LIMITS,
  VISUAL_STORAGE_KEY,
  resetVisualSettings,
  setVisualSetting,
  useVisualSettings,
} from "../lib/debug/visualSettings";
import { useSpermSettings } from "../lib/sperm/spermSettings";
import { useDialogStore } from "../lib/ui/dialogStore";
import { useSpatialNavStore } from "../lib/ui/spatialNavStore";
import {
  installMatchMedia,
  resetAscensionStore,
  resetSpatialNav,
} from "./testUtils";

/**
 * Living logo: the hero logo, its inflated PNGs and its click zones sit inside
 * nested bob > rock > wobble layers driven by the livingLogoEnabled and
 * livingLogoIntensity visual settings (debug controls + reset). jsdom does not
 * run CSS animations, so assertions read structure, data attributes, the
 * intensity CSS variable and the settings store - never animation timing.
 */

beforeAll(() => installMatchMedia(false));
beforeEach(() => {
  localStorage.clear();
  resetAscensionStore();
  resetSpatialNav();
  act(() => {
    useSpermSettings.getState().reset();
    resetVisualSettings();
    useDialogStore.setState({ missionOpen: false, tokenOpen: false });
  });
  localStorage.clear();
});
afterEach(() => {
  cleanup();
  act(() => resetVisualSettings());
  localStorage.clear();
});

const noop = () => {};

describe("living logo settings", () => {
  it("defaults to enabled at intensity 1.0", () => {
    expect(VISUAL_DEFAULTS.livingLogoEnabled).toBe(true);
    expect(VISUAL_DEFAULTS.livingLogoIntensity).toBe(1);
    const s = useVisualSettings.getState();
    expect(s.livingLogoEnabled).toBe(true);
    expect(s.livingLogoIntensity).toBe(1);
  });

  it("clamps and snaps intensity to the 0-2 range in 0.05 steps", () => {
    expect(VISUAL_SETTING_LIMITS.livingLogoIntensity).toEqual({
      min: 0,
      max: 2,
      step: 0.05,
    });
    act(() => setVisualSetting("livingLogoIntensity", 9));
    expect(useVisualSettings.getState().livingLogoIntensity).toBe(2);
    act(() => setVisualSetting("livingLogoIntensity", -3));
    expect(useVisualSettings.getState().livingLogoIntensity).toBe(0);
    act(() => setVisualSetting("livingLogoIntensity", 0.52));
    expect(useVisualSettings.getState().livingLogoIntensity).toBeCloseTo(
      0.5,
      6,
    );
  });

  it("persists both settings and clears them on reset", () => {
    act(() => {
      setVisualSetting("livingLogoEnabled", false);
      setVisualSetting("livingLogoIntensity", 1.5);
    });
    expect(
      JSON.parse(localStorage.getItem(VISUAL_STORAGE_KEY) ?? "null"),
    ).toMatchObject({ livingLogoEnabled: false, livingLogoIntensity: 1.5 });

    act(() => resetVisualSettings());
    const s = useVisualSettings.getState();
    expect(s.livingLogoEnabled).toBe(true);
    expect(s.livingLogoIntensity).toBe(1);
    expect(localStorage.getItem(VISUAL_STORAGE_KEY)).toBeNull();
  });
});

describe("InflatedLogoHover living layers", () => {
  it("nests bob > rock > wobble around the logo, inflated PNGs and click zones", () => {
    render(<InflatedLogoHover scale={1} />);
    const root = screen.getByTestId("living-logo");
    const bob = screen.getByTestId("living-logo-bob");
    const rock = screen.getByTestId("living-logo-rock");
    const wobble = screen.getByTestId("living-logo-wobble");

    expect(root).toHaveAttribute("data-living", "on");
    expect(root).toContainElement(bob);
    expect(bob).toContainElement(rock);
    expect(rock).toContainElement(wobble);

    expect(wobble).toContainElement(screen.getByTestId("hero-logo"));
    expect(wobble).toContainElement(screen.getByTestId("logo-hover-layer"));
    expect(wobble).toContainElement(screen.getByTestId("logo-zone-layer"));
    for (const w of ["jbbj", "mission", "erection"]) {
      expect(wobble).toContainElement(screen.getByTestId(`inflated-${w}`));
      expect(wobble).toContainElement(screen.getByTestId(`hover-zone-${w}`));
    }
  });

  it("exposes the intensity to the animation as a CSS variable and follows the setting", () => {
    render(<InflatedLogoHover scale={1} />);
    const root = screen.getByTestId("living-logo");
    expect(root.style.getPropertyValue("--ll-i")).toBe("1");
    act(() => setVisualSetting("livingLogoIntensity", 1.5));
    expect(root.style.getPropertyValue("--ll-i")).toBe("1.5");
    act(() => setVisualSetting("livingLogoIntensity", 0));
    expect(root.style.getPropertyValue("--ll-i")).toBe("0");
  });

  it("switches the animated layer classes off when disabled but keeps the structure", () => {
    render(<InflatedLogoHover scale={1} />);
    const layers = ["bob", "rock", "wobble"].map((n) =>
      screen.getByTestId(`living-logo-${n}`),
    );
    for (const el of layers)
      expect(el.className).toContain("living-logo-layer");

    act(() => setVisualSetting("livingLogoEnabled", false));
    expect(screen.getByTestId("living-logo")).toHaveAttribute(
      "data-living",
      "off",
    );
    for (const el of layers) {
      expect(el.className).not.toContain("living-logo-layer");
    }
    expect(screen.getByTestId("hero-logo")).toBeInTheDocument();

    act(() => setVisualSetting("livingLogoEnabled", true));
    for (const el of layers)
      expect(el.className).toContain("living-logo-layer");
  });

  it("pauses the motion once the hero is no longer interactive", () => {
    render(<InflatedLogoHover scale={1} interactive={false} />);
    expect(screen.getByTestId("living-logo")).toHaveAttribute(
      "data-paused",
      "true",
    );
    expect(screen.getByTestId("living-logo-bob")).toHaveAttribute(
      "data-paused",
      "true",
    );
  });

  it("renders the living logo inside the real hero branding", () => {
    render(<HeroBranding progress={0} />);
    expect(
      within(screen.getByTestId("hero-title")).getByTestId("living-logo"),
    ).toBeInTheDocument();
  });

  it.each([true, false])(
    "logo zone clicks still work with living enabled=%s (MISSION navigates, JBBJ stays on its tab)",
    (enabled) => {
      act(() => setVisualSetting("livingLogoEnabled", enabled));
      render(<InflatedLogoHover scale={1} />);
      fireEvent.click(screen.getByTestId("hover-zone-mission"));
      expect(useDialogStore.getState()).toMatchObject({
        missionOpen: false,
        tokenOpen: false,
      });
      expect(useSpatialNavStore.getState().section).toBe("mission");
      fireEvent.click(screen.getByTestId("hover-zone-jbbj"));
      expect(useDialogStore.getState().tokenOpen).toBe(false);
      expect(useSpatialNavStore.getState().section).toBe("jbbj");
    },
  );

  it("still crossfades the inflated layer on hover inside the wobble layer", () => {
    render(<InflatedLogoHover scale={1} />);
    fireEvent.pointerEnter(screen.getByTestId("hover-zone-mission"));
    expect(screen.getByTestId("inflated-mission").style.opacity).toBe("1");
    expect(screen.getByTestId("inflated-jbbj").style.opacity).toBe("0");
  });
});

describe("living logo debug controls", () => {
  function renderOverlay() {
    return render(
      <DebugOverlay
        open
        snapshot={deriveAscension(0, 800)}
        target={0}
        onToggle={noop}
      />,
    );
  }

  it("shows a Living Logo toggle (ON by default) in the logo group and flips it", () => {
    renderOverlay();
    const group = screen.getByTestId("debug-visual-logo");
    const toggle = within(group).getByTestId("debug-living-logo");
    expect(toggle).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByTestId("debug-living-logo-state")).toHaveTextContent(
      "ON",
    );

    fireEvent.click(toggle);
    expect(useVisualSettings.getState().livingLogoEnabled).toBe(false);
    expect(toggle).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByTestId("debug-living-logo-state")).toHaveTextContent(
      "OFF",
    );
  });

  it("moves the intensity slider over 0-2 and updates the store and readout", () => {
    renderOverlay();
    const slider = screen.getByTestId("debug-living-logo-intensity");
    expect(slider).toHaveValue("1");
    fireEvent.change(slider, { target: { value: "2" } });
    expect(useVisualSettings.getState().livingLogoIntensity).toBe(2);
    expect(
      screen.getByTestId("debug-living-logo-intensity-value"),
    ).toHaveTextContent("2.00x");
    fireEvent.change(slider, { target: { value: "0" } });
    expect(useVisualSettings.getState().livingLogoIntensity).toBe(0);
    expect(
      screen.getByTestId("debug-living-logo-intensity-value"),
    ).toHaveTextContent("0.00x");
  });

  it("drives a mounted logo end to end and Reset to Defaults restores both controls", () => {
    render(
      <>
        <InflatedLogoHover scale={1} />
        <DebugOverlay
          open
          snapshot={deriveAscension(0, 800)}
          target={0}
          onToggle={noop}
        />
      </>,
    );
    const logo = screen.getByTestId("living-logo");

    fireEvent.click(screen.getByTestId("debug-living-logo"));
    fireEvent.change(screen.getByTestId("debug-living-logo-intensity"), {
      target: { value: "1.5" },
    });
    expect(logo).toHaveAttribute("data-living", "off");
    expect(logo.style.getPropertyValue("--ll-i")).toBe("1.5");

    fireEvent.click(screen.getByRole("button", { name: "Reset to Defaults" }));
    expect(logo).toHaveAttribute("data-living", "on");
    expect(logo.style.getPropertyValue("--ll-i")).toBe("1");
    expect(screen.getByTestId("debug-living-logo-state")).toHaveTextContent(
      "ON",
    );
    expect(screen.getByTestId("debug-living-logo-intensity")).toHaveValue("1");
    expect(localStorage.getItem(VISUAL_STORAGE_KEY)).toBeNull();
  });
});
