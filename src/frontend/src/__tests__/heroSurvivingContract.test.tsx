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
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { HeroBranding } from "../components/ascension/HeroBranding";
import { heroScale } from "../lib/ascension/scale";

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

  it("keeps the scroll cue copy", () => {
    render(<HeroBranding progress={0} />);
    expect(screen.getByTestId("ascend-cue")).toHaveTextContent(
      "Scroll up to ascend",
    );
  });

  it("keeps the title inside the hero group", () => {
    render(<HeroBranding progress={0} />);
    const group = screen.getByTestId("hero-group");
    expect(group).toContainElement(screen.getByTestId("hero-title"));
  });

  it("fades the hero over the first 5% of progress on an element other than the logo", () => {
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
