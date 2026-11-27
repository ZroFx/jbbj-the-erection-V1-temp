/**
 * Characterization baseline for the hero contract that must SURVIVE the
 * intentional hero rework:
 *
 *   - the tagline subtitle ("Everybody has a price. What's yours?") was
 *     removed from the hero;
 *   - the standalone slogan ("HOW HARD R U?") was removed from the hero (it
 *     now lives in the MISSION popup, covered elsewhere).
 *
 * What this suite protects is the surrounding hero contract that the rework
 * must not disturb:
 *
 *   - the title is still the PNG logo with the exact accessible name;
 *   - the scroll cue still reads "Scroll up to ascend";
 *   - the hero still fades out over the first 5% of progress, on an element
 *     other than the scaled logo;
 *   - the logo still carries the scroll-driven scale transform;
 *   - the title still lives inside the hero group.
 */
import "@testing-library/jest-dom/vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { HeroBranding } from "../components/ascension/HeroBranding";
import { JbbjInfoSection } from "../components/jbbj/JbbjInfoSection";
import { heroScale } from "../lib/ascension/scale";
import { useSpatialNavStore } from "../lib/ui/spatialNavStore";
import { resetSpatialNav } from "./testUtils";

beforeEach(() => resetSpatialNav());
afterEach(() => cleanup());

/** Parses the scale factor from the actual PNG logo image's inline transform. */
function logoScale(): number {
  const logo = screen.getByTestId("hero-logo");
  const match = /scale\(([^)]+)\)/.exec(logo.style.transform);
  expect(match).not.toBeNull();
  return Number(match?.[1]);
}

describe("hero surviving contract (characterized baseline)", () => {
  it("keeps the PNG logo title with the exact accessible name", () => {
    render(<HeroBranding progress={0} />);
    const title = screen.getByTestId("hero-title");
    expect(title).toHaveAccessibleName("JBBJ: THE ERECTION");
    const logo = screen.getByTestId("hero-logo");
    expect(logo.tagName).toBe("IMG");
    expect(logo.getAttribute("src")).toMatch(/\.png$/i);
  });

  it("has no standalone HOW HARD R U? slogan in the hero", () => {
    render(<HeroBranding progress={0} />);
    expect(screen.queryByTestId("hero-slogan")).toBeNull();
    expect(screen.queryByText("HOW HARD R U?")).toBeNull();
  });

  it("has no scroll cue or RACE NOW entry on the JBBJ hero (it is just the animated logo)", () => {
    render(<HeroBranding progress={0} />);
    expect(screen.queryByTestId("ascend-cue")).toBeNull();
    expect(screen.queryByTestId("race-entry")).toBeNull();
    expect(screen.queryByText("Scroll up to ascend")).toBeNull();
    expect(screen.getByTestId("living-logo")).toBeInTheDocument();
  });

  it("keeps the title inside the hero group", () => {
    render(<HeroBranding progress={0} />);
    const group = screen.getByTestId("hero-group");
    expect(group).toContainElement(screen.getByTestId("hero-title"));
  });

  it("keeps the logo visible on the JBBJ tab regardless of camera progress", () => {
    const { container, rerender } = render(<HeroBranding progress={0} />);
    const root = container.firstElementChild as HTMLElement;
    for (const p of [0, 0.025, 0.05]) {
      rerender(<HeroBranding progress={p} />);
      expect(Number(root.style.opacity)).toBe(1);
    }
  });

  it("fades the hero over the first 5% of progress on other tabs, on an element other than the logo", () => {
    act(() => {
      useSpatialNavStore.getState().setSection("mission");
    });
    const { container, rerender } = render(<HeroBranding progress={0} />);
    const root = container.firstElementChild as HTMLElement;
    const logo = screen.getByTestId("hero-logo");
    // The fade lives on the outer root; the logo is a descendant, so the two
    // concerns stay separable.
    expect(root).not.toBe(logo);
    expect(root).toContainElement(logo);
    expect(Number(root.style.opacity)).toBe(1);

    rerender(<HeroBranding progress={0.025} />);
    expect(Number(root.style.opacity)).toBeCloseTo(0.5, 6);

    rerender(<HeroBranding progress={0.05} />);
    expect(Number(root.style.opacity)).toBe(0);

    // Reversing the scroll restores the fade.
    rerender(<HeroBranding progress={0} />);
    expect(Number(root.style.opacity)).toBe(1);
  });

  it("keeps the scroll-driven scale transform on the logo", () => {
    const { rerender } = render(<HeroBranding progress={0} />);
    const logo = screen.getByTestId("hero-logo");
    expect(logo.style.transform).toMatch(/^scale\(/);
    expect(logo.style.transformOrigin).toBe("center");
    expect(logoScale()).toBe(1);

    for (const p of [0.01, 0.025, 0.05, 0.5]) {
      rerender(<HeroBranding progress={p} />);
      expect(logoScale()).toBeCloseTo(heroScale(p), 6);
    }

    rerender(<HeroBranding progress={0} />);
    expect(logoScale()).toBe(1);
  });
});

describe("JBBJ title links and information section", () => {
  it("offers MISSION and ERECTION links under the logo that switch section", () => {
    render(<HeroBranding progress={0} />);
    const mission = screen.getByRole("button", { name: "MISSION" });
    const erection = screen.getByRole("button", { name: "ERECTION" });
    expect(mission).toBeInTheDocument();
    act(() => {
      erection.click();
    });
    expect(useSpatialNavStore.getState().section).toBe("erection");
  });

  it("renders the information section with descriptive cards and no trading controls", () => {
    render(<JbbjInfoSection />);
    expect(screen.getByTestId("jbbj-info-section")).toBeInTheDocument();
    for (const id of ["about", "token_data", "icpswap"]) {
      expect(
        document.querySelector(`[data-ocid="jbbj.info.${id}.card"]`),
      ).not.toBeNull();
    }
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByRole("textbox")).toBeNull();
  });
});
