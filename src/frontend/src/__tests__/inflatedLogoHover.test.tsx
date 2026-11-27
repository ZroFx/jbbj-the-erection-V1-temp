import "@testing-library/jest-dom/vitest";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { HeroBranding } from "../components/ascension/HeroBranding";
import { InflatedLogoHover } from "../components/ascension/InflatedLogoHover";
import {
  resetVisualSettings,
  setVisualSetting,
} from "../lib/debug/visualSettings";
import { useSpatialNavStore } from "../lib/ui/spatialNavStore";
import { resetSpatialNav } from "./testUtils";

/**
 * Inflated logo hover: three hover zones, each crossfading only its own
 * inflated layer. jsdom has no layout or pointer geometry, so zones are
 * driven with pointer enter/leave events; the assertions read opacity and
 * transition inline styles, not rendered pixels.
 */

type Word = "jbbj" | "mission" | "erection";
const WORDS: Word[] = ["jbbj", "mission", "erection"];

beforeEach(() => {
  localStorage.clear();
  act(() => resetVisualSettings());
});
afterEach(() => {
  cleanup();
  resetSpatialNav();
  act(() => resetVisualSettings());
  localStorage.clear();
});

const layer = (w: Word) => screen.getByTestId(`inflated-${w}`);
const zone = (w: Word) => screen.getByTestId(`hover-zone-${w}`);
const opacities = () => WORDS.map((w) => layer(w).style.opacity);

describe("InflatedLogoHover", () => {
  it("renders the original logo plus three inflated layers and three zones, all hidden at rest", () => {
    render(<InflatedLogoHover scale={1} />);
    expect(screen.getByTestId("hero-logo")).toHaveAccessibleName(
      "JBBJ: THE ERECTION",
    );
    for (const w of WORDS) {
      expect(layer(w)).toBeInTheDocument();
      expect(zone(w)).toBeInTheDocument();
    }
    expect(opacities()).toEqual(["0", "0", "0"]);
    // Decorative overlay: the logo stays the only accessible image.
    expect(screen.getByTestId("logo-hover-layer")).toHaveAttribute(
      "aria-hidden",
      "true",
    );
  });

  it.each(WORDS)(
    "hovering %s activates only its own inflated layer",
    (word) => {
      render(<InflatedLogoHover scale={1} />);
      fireEvent.pointerEnter(zone(word));
      for (const w of WORDS) {
        expect(layer(w).style.opacity).toBe(w === word ? "1" : "0");
      }
    },
  );

  it.each(WORDS)("hovering out of %s returns to the original logo", (word) => {
    render(<InflatedLogoHover scale={1} />);
    fireEvent.pointerEnter(zone(word));
    fireEvent.pointerLeave(zone(word));
    expect(opacities()).toEqual(["0", "0", "0"]);
  });

  it("moves from one zone to another without leaving two layers up", () => {
    render(<InflatedLogoHover scale={1} />);
    fireEvent.pointerEnter(zone("jbbj"));
    fireEvent.pointerLeave(zone("jbbj"));
    fireEvent.pointerEnter(zone("erection"));
    expect(opacities()).toEqual(["0", "0", "1"]);
    // A late leave from a zone that is no longer current must not clear it.
    fireEvent.pointerLeave(zone("jbbj"));
    expect(opacities()).toEqual(["0", "0", "1"]);
  });

  it("ignores touch and pen pointers", () => {
    render(<InflatedLogoHover scale={1} />);
    const enter = (pointerType: string) => {
      const event = new MouseEvent("pointerover", {
        bubbles: true,
      }) as MouseEvent & { pointerType: string };
      Object.defineProperty(event, "pointerType", { value: pointerType });
      act(() => {
        zone("jbbj").dispatchEvent(event);
      });
    };
    enter("touch");
    expect(opacities()).toEqual(["0", "0", "0"]);
    enter("pen");
    expect(opacities()).toEqual(["0", "0", "0"]);
    enter("mouse");
    expect(opacities()).toEqual(["1", "0", "0"]);
  });

  it("uses the crossfade duration setting for the layer transition", () => {
    render(<InflatedLogoHover scale={1} />);
    // Approved default is an instant swap (0 ms): no transition at all.
    expect(layer("jbbj").style.transition).toMatch(/none|^$/);
    act(() => setVisualSetting("logoCrossfadeMs", 500));
    expect(layer("jbbj").style.transition).toContain("500ms");
    act(() => setVisualSetting("logoCrossfadeMs", 200));
    for (const w of WORDS) {
      expect(layer(w).style.transition).toContain("200ms");
      expect(layer(w).style.transition).toContain("opacity");
    }
    act(() => setVisualSetting("logoCrossfadeMs", 1000));
    expect(layer("mission").style.transition).toContain("1000ms");
  });

  it("switches instantly (no transition) at a 0ms duration but still swaps layers", () => {
    act(() => setVisualSetting("logoCrossfadeMs", 0));
    render(<InflatedLogoHover scale={1} />);
    fireEvent.pointerEnter(zone("mission"));
    expect(opacities()).toEqual(["0", "1", "0"]);
    expect(layer("mission").style.transition).toMatch(/none|^$/);
  });

  describe("when the debug toggle disables it", () => {
    it("makes hovering inert and shows only the original logo", () => {
      render(<InflatedLogoHover scale={1} />);
      for (const w of WORDS) {
        expect(zone(w).className).toContain("pointer-events-auto");
      }
      fireEvent.pointerEnter(zone("jbbj"));
      expect(opacities()).toEqual(["1", "0", "0"]);

      act(() => setVisualSetting("logoHoverEnabled", false));
      // A hover that was active when it got switched off is dropped.
      expect(opacities()).toEqual(["0", "0", "0"]);
      // The debug toggle only controls the hover crossfade; the zones are now
      // clickable, so their pointer-events are driven by `interactive` alone.
      for (const w of WORDS) fireEvent.pointerEnter(zone(w));
      expect(opacities()).toEqual(["0", "0", "0"]);
      expect(screen.getByTestId("hero-logo")).toBeInTheDocument();
    });

    it("restores hovering when re-enabled", () => {
      act(() => setVisualSetting("logoHoverEnabled", false));
      render(<InflatedLogoHover scale={1} />);
      fireEvent.pointerEnter(zone("erection"));
      expect(opacities()).toEqual(["0", "0", "0"]);
      act(() => setVisualSetting("logoHoverEnabled", true));
      expect(zone("erection").className).toContain("pointer-events-auto");
      fireEvent.pointerEnter(zone("erection"));
      expect(opacities()).toEqual(["0", "0", "1"]);
    });
  });

  it("makes the zones inert once the hero has faded out (interactive=false)", () => {
    render(<InflatedLogoHover scale={1} interactive={false} />);
    for (const w of WORDS) {
      expect(zone(w).className).toContain("pointer-events-none");
      fireEvent.pointerEnter(zone(w));
    }
    expect(opacities()).toEqual(["0", "0", "0"]);
  });

  it("scales the logo and the overlay together", () => {
    render(<InflatedLogoHover scale={1.4} />);
    expect(screen.getByTestId("hero-logo").style.transform).toBe("scale(1.4)");
    expect(screen.getByTestId("logo-hover-layer").style.transform).toBe(
      "scale(1.4)",
    );
    expect(screen.getByTestId("logo-zone-layer").style.transform).toBe(
      "scale(1.4)",
    );
  });
});

describe("hover inside the hero", () => {
  it("stays live on the JBBJ tab whatever the camera progress", () => {
    const { rerender } = render(<HeroBranding progress={0} />);
    fireEvent.pointerEnter(zone("jbbj"));
    expect(layer("jbbj").style.opacity).toBe("1");

    rerender(<HeroBranding progress={0.05} />);
    expect(layer("jbbj").style.opacity).toBe("1");
    expect(zone("jbbj").className).not.toContain("pointer-events-none");
  });

  it("is inert once another tab is current", () => {
    act(() => useSpatialNavStore.getState().setSection("mission"));
    render(<HeroBranding progress={0} />);
    expect(zone("jbbj").className).toContain("pointer-events-none");
    fireEvent.pointerEnter(zone("jbbj"));
    expect(layer("jbbj").style.opacity).toBe("0");
  });
});
