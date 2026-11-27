import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import {
  FarSwimmerLayer,
  ForegroundLayer,
  MidSwimmerLayer,
} from "../components/ascension/ForegroundLayer";
import { hasWebGL } from "../components/ascension/sperm/webglSupport";
import { installMatchMedia } from "./testUtils";

/**
 * jsdom has no WebGL: the swimmer field must degrade to an empty, inert
 * wrapper without throwing, leaving the foreground contract untouched.
 */

beforeAll(() => installMatchMedia(false));
afterEach(() => cleanup());

function renderForeground() {
  return render(
    <>
      <FarSwimmerLayer viewportHeight={800} />
      <MidSwimmerLayer viewportHeight={800} />
      <ForegroundLayer viewportHeight={800} />
    </>,
  );
}

describe("ForegroundLayer without WebGL (jsdom)", () => {
  it("reports WebGL as unsupported without throwing", () => {
    expect(hasWebGL()).toBe(false);
    expect(hasWebGL()).toBe(false);
  });

  it("renders without throwing and without any canvas", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(() => renderForeground()).not.toThrow();
    const fg = screen.getByTestId("layer-foreground");
    expect(fg.querySelector("canvas")).toBeNull();
    expect(
      screen.getByTestId("layer-foreground-far").querySelector("canvas"),
    ).toBeNull();
    expect(error).not.toHaveBeenCalled();
    error.mockRestore();
  });

  it("keeps empty, inert far (own layer) and mid (body-level portal) sperm-field wrappers", () => {
    renderForeground();
    const farLayer = screen.getByTestId("layer-foreground-far");
    const midLayer = screen.getByTestId("layer-foreground-mid");
    const field = screen.getByTestId("sperm-field");
    const mid = screen.getByTestId("sperm-field-mid");
    // Each field is inert via its own flag or its aria-hidden layer wrapper.
    expect(field).toHaveAttribute("aria-hidden", "true");
    expect(midLayer).toHaveAttribute("aria-hidden", "true");
    for (const el of [field, mid]) {
      expect(el).toBeInTheDocument();
      expect(el).toHaveClass("pointer-events-none");
      expect(el).not.toHaveAttribute("data-sperm-layers");
      expect(el.childElementCount).toBe(0);
    }
    expect(farLayer).toContainElement(field);
    expect(screen.getByTestId("layer-foreground")).not.toContainElement(field);
    // The near canvas is its own page-level layer above the timeline, not in the foreground.
    expect(midLayer).toContainElement(mid);
    expect(screen.getByTestId("layer-foreground")).not.toContainElement(mid);
    expect(midLayer).toHaveClass("pointer-events-none", "z-[15]");
  });

  it("preserves the foreground root contract alongside the swimmer wrapper", () => {
    renderForeground();
    const fg = screen.getByTestId("layer-foreground");
    // The root hosts the focusable RACE NOW button, so it must not be
    // aria-hidden; the swimmer-only depth wrappers stay decorative.
    expect(fg).not.toHaveAttribute("aria-hidden", "true");
    expect(fg).toHaveClass("pointer-events-none");
    for (const depth of ["far", "mid"]) {
      expect(fg.querySelector(`[data-depth="${depth}"]`)).toHaveAttribute(
        "aria-hidden",
        "true",
      );
    }
    const depths = Array.from(
      fg.querySelectorAll<HTMLElement>("[data-depth]"),
    ).map((el) => el.dataset.depth);
    expect([...depths].sort()).toEqual(["far", "mid", "near"]);
    const near = fg.querySelector<HTMLElement>('[data-depth="near"]');
    expect(near).not.toBeNull();
    if (!near) return;
    for (const id of ["hero-title", "hero-logo"]) {
      expect(within(near).getByTestId(id)).toBeInTheDocument();
    }
    expect(within(near).queryByTestId("hero-slogan")).toBeNull();
    // Only the three clickable logo zones and the two MISSION / ERECTION title
    // links may take focus or input (RACE NOW lives in MISSION).
    const interactive = Array.from(
      fg.querySelectorAll<HTMLElement>(
        "a, button, input, select, textarea, [tabindex]",
      ),
    ).map((el) => el.dataset.testid ?? el.dataset.ocid);
    expect([...interactive].sort()).toEqual([
      "hover-zone-erection",
      "hover-zone-jbbj",
      "hover-zone-mission",
      "jbbj.erection.link",
      "jbbj.mission.link",
    ]);
  });

  it("does not place the hero inside either swimmer wrapper", () => {
    renderForeground();
    const field = screen.getByTestId("sperm-field");
    const mid = screen.getByTestId("sperm-field-mid");
    expect(within(field).queryByTestId("hero-logo")).toBeNull();
    expect(within(mid).queryByTestId("hero-logo")).toBeNull();
  });
});
