import "@testing-library/jest-dom/vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { HeroBranding } from "../components/ascension/HeroBranding";
import { easeInOutCubic, heroScale } from "../lib/ascension/scale";
import { useSpatialNavStore } from "../lib/ui/spatialNavStore";
import { resetSpatialNav } from "./testUtils";

afterEach(() => {
  cleanup();
  resetSpatialNav();
});

/** Parses the scale factor from the actual PNG logo image's inline transform. */
function logoScale(): number {
  const logo = screen.getByTestId("hero-logo");
  const match = /scale\(([^)]+)\)/.exec(logo.style.transform);
  expect(match).not.toBeNull();
  return Number(match?.[1]);
}

describe("easeInOutCubic", () => {
  it("is 0 at 0, 0.5 at 0.5 and 1 at 1, clamping outside the range", () => {
    expect(easeInOutCubic(0)).toBe(0);
    expect(easeInOutCubic(0.5)).toBeCloseTo(0.5, 9);
    expect(easeInOutCubic(1)).toBe(1);
    expect(easeInOutCubic(-3)).toBe(0);
    expect(easeInOutCubic(4)).toBe(1);
  });

  it("is monotonic non-decreasing and eases in then out", () => {
    let prev = 0;
    for (let i = 1; i <= 100; i++) {
      const v = easeInOutCubic(i / 100);
      expect(v).toBeGreaterThanOrEqual(prev);
      prev = v;
    }
    expect(easeInOutCubic(0.25)).toBeLessThan(0.25);
    expect(easeInOutCubic(0.75)).toBeGreaterThan(0.75);
  });
});

describe("heroScale", () => {
  it("is identity at progress 0 and 0.7 at progress >= 0.05", () => {
    expect(heroScale(0)).toBe(1);
    expect(heroScale(0.05)).toBeCloseTo(0.7, 9);
    expect(heroScale(0.2)).toBeCloseTo(0.7, 9);
    expect(heroScale(1)).toBeCloseTo(0.7, 9);
  });

  it("clamps negative progress to identity", () => {
    expect(heroScale(-0.5)).toBe(1);
  });

  it("is monotonically non-increasing and stays within 0.7..1", () => {
    let prev = heroScale(0);
    for (let i = 1; i <= 200; i++) {
      const s = heroScale(i / 200 / 4);
      expect(s).toBeLessThanOrEqual(prev + 1e-12);
      expect(s).toBeGreaterThanOrEqual(0.7 - 1e-12);
      expect(s).toBeLessThanOrEqual(1);
      prev = s;
    }
    expect(heroScale(0.025)).toBeCloseTo(0.85, 9);
  });

  it("is reversible: scrolling back yields the same scale for the same progress", () => {
    const forward = [0, 0.01, 0.025, 0.04, 0.05, 0.3].map(heroScale);
    const backward = [0.3, 0.05, 0.04, 0.025, 0.01, 0].map(heroScale).reverse();
    expect(backward).toEqual(forward);
  });
});

describe("HeroBranding scale wiring", () => {
  it("applies heroScale as an inline transform on the actual PNG logo image", () => {
    const { rerender } = render(<HeroBranding progress={0} />);
    const logo = screen.getByTestId("hero-logo");
    expect(logo.tagName).toBe("IMG");
    expect(logo.style.transform).toMatch(/^scale\(/);
    expect(logo.style.transformOrigin).toBe("center");
    expect(logoScale()).toBe(1);

    for (const p of [0.01, 0.025, 0.04, 0.05, 0.5]) {
      rerender(<HeroBranding progress={p} />);
      expect(logoScale()).toBeCloseTo(heroScale(p), 6);
    }
    expect(logoScale()).toBeCloseTo(0.7, 6);

    // Reversible through the component as well.
    rerender(<HeroBranding progress={0} />);
    expect(logoScale()).toBe(1);
  });

  it("keeps the scale off the layout wrapper so neighbouring content is not shifted", () => {
    const { rerender } = render(<HeroBranding progress={0.025} />);
    const group = screen.getByTestId("hero-group");
    // The wrapper is layout-only: no transform of its own.
    expect(group.style.transform).toBe("");
    // The scaled element is the visible PNG inside the wrapper.
    expect(group).toContainElement(screen.getByTestId("hero-logo"));

    rerender(<HeroBranding progress={0.05} />);
    expect(group.style.transform).toBe("");
    expect(logoScale()).toBeCloseTo(0.7, 6);
  });

  it("wraps the hero texts in the group while opacity stays on the outer root (non-JBBJ tabs)", () => {
    // The JBBJ tab ignores the scroll fade, so check it on another tab.
    act(() => useSpatialNavStore.getState().setSection("mission"));
    const { container, rerender } = render(<HeroBranding progress={0.025} />);
    const group = screen.getByTestId("hero-group");
    const root = container.firstElementChild as HTMLElement;

    expect(group).toContainElement(screen.getByTestId("hero-title"));
    // The slogan is gone from the hero (it lives in the MISSION popup).
    expect(screen.queryByTestId("hero-slogan")).toBeNull();
    // The tagline subtitle was intentionally removed from the hero group.
    expect(screen.queryByTestId("hero-subtitle")).toBeNull();
    expect(Number(root.style.opacity)).toBeCloseTo(0.5, 6);
    expect(group.style.opacity).toBe("");

    rerender(<HeroBranding progress={0.05} />);
    expect(Number(root.style.opacity)).toBeCloseTo(0, 6);
    expect(logoScale()).toBeCloseTo(0.7, 6);
    expect(screen.queryByTestId("hero-slogan")).toBeNull();
  });
});
