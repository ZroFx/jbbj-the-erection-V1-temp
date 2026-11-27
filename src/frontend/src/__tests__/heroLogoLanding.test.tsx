import "@testing-library/jest-dom/vitest";
import { act, cleanup, render, screen, within } from "@testing-library/react";
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { HeroBranding } from "../components/ascension/HeroBranding";
import { heroScale } from "../lib/ascension/scale";
import { useAscensionStore } from "../lib/ascension/store";
import { goToSection } from "../lib/ui/spatialNavStore";
import AscensionPage from "../pages/Ascension";
import { installDomShims, renderWithRouter, resetInfra } from "./mockInfra";
import {
  installMatchMedia,
  resetAscensionStore,
  resetSpatialNav,
} from "./testUtils";

vi.mock(
  "@caffeineai/core-infrastructure",
  async () => (await import("./mockInfra")).infraModule,
);

beforeAll(() => {
  installMatchMedia(true);
  installDomShims();
});
beforeEach(() => {
  resetAscensionStore();
  resetSpatialNav();
  resetInfra();
});
afterEach(() => {
  cleanup();
  resetSpatialNav();
});

/**
 * Characterization baseline for the accepted requirement: the landing page hero
 * displays the JBBJ logo sticker image with the accessible name
 * "JBBJ: THE ERECTION". These assertions describe behavior that must survive
 * the upcoming change, so they deliberately avoid the parts being retuned
 * (exact fade range, scale curve, parallax offsets).
 */
describe("landing page hero logo (characterized baseline)", () => {
  it("renders the hero logo image with the exact accessible name on the landing page", async () => {
    renderWithRouter(AscensionPage);
    await screen.findByTestId("layer-foreground");

    const title = screen.getByTestId("hero-title");
    expect(title).toHaveAccessibleName("JBBJ: THE ERECTION");

    // The logo is the image inside the titled heading, carrying the same name.
    const logo = within(title).getByTestId("hero-logo");
    expect(logo.tagName).toBe("IMG");
    expect(logo).toHaveAttribute("alt", "JBBJ: THE ERECTION");
    expect(logo).toHaveAttribute("src", "/assets/images/jbbj-logo.png");
  });

  it("keeps the hero logo inside the foreground layer at the landing state", async () => {
    renderWithRouter(AscensionPage);
    await screen.findByTestId("layer-foreground");

    const fg = screen.getByTestId("layer-foreground");
    expect(fg).toContainElement(screen.getByTestId("hero-logo"));
    // The hero is fully visible at progress 0 (the landing state).
    const root = screen
      .getByTestId("hero-logo")
      .closest("[style*='opacity']") as HTMLElement | null;
    expect(root).not.toBeNull();
    expect(Number(root?.style.opacity)).toBe(1);
  });

  it("renders the logo as a real image element with intrinsic dimensions", () => {
    render(<HeroBranding progress={0} />);
    const logo = screen.getByTestId("hero-logo");
    expect(logo.tagName).toBe("IMG");
    expect(logo).toHaveAttribute("width", "1916");
    expect(logo).toHaveAttribute("height", "821");
    expect(logo.getAttribute("src")).toMatch(/jbbj-logo\.png$/);
  });
});

/**
 * Cover for the accepted requirement that the new logo keeps its scroll-driven
 * scale/fade behavior. These drive the real AscensionPage composition through
 * the shared progress store, so they exercise the same wiring the landing page
 * uses rather than the component in isolation.
 */
describe("landing page hero logo scroll behavior (cover)", () => {
  function setProgress(p: number): void {
    act(() => {
      useAscensionStore.setState({ target: p, progress: p });
    });
  }

  function logoScale(): number {
    const logo = screen.getByTestId("hero-logo");
    const match = /scale\(([^)]+)\)/.exec(logo.style.transform);
    expect(match).not.toBeNull();
    return Number(match?.[1]);
  }

  it("scales the logo down with progress while keeping the accessible name", async () => {
    renderWithRouter(AscensionPage);
    await screen.findByTestId("layer-foreground");

    const title = screen.getByTestId("hero-title");
    expect(title).toHaveAccessibleName("JBBJ: THE ERECTION");
    expect(logoScale()).toBe(1);

    setProgress(0.025);
    expect(logoScale()).toBeCloseTo(heroScale(0.025), 6);
    expect(title).toHaveAccessibleName("JBBJ: THE ERECTION");

    setProgress(0.05);
    expect(logoScale()).toBeCloseTo(0.7, 6);

    // Returning to the top restores the landing scale.
    setProgress(0);
    expect(logoScale()).toBe(1);
  });

  it("keeps the hero logo visible on JBBJ at any progress and fades it on other tabs", async () => {
    renderWithRouter(AscensionPage);
    await screen.findByTestId("layer-foreground");

    // Scroll fade lives on the outer hero root, above the JBBJ tab crossfade wrapper.
    const root = screen.getByTestId("jbbj-tab").parentElement;
    expect(root).not.toBeNull();
    expect(Number(root?.style.opacity)).toBe(1);

    // JBBJ ignores the scroll fade so the logo stays visible after a race.
    setProgress(0.05);
    expect(Number(root?.style.opacity)).toBe(1);

    act(() => goToSection("mission"));
    expect(Number(root?.style.opacity)).toBe(0);

    setProgress(0);
    expect(Number(root?.style.opacity)).toBe(1);
  });
});
