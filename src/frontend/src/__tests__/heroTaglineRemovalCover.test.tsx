/**
 * Cover for the accepted hero rework:
 *
 *   1. the tagline subtitle ("Everybody has a price. What's yours?") is removed
 *      from the hero entirely, with no empty element left behind;
 *   2. the standalone slogan ("HOW HARD R U?") is removed from the landing hero
 *      too; it now lives as the headline of the MISSION popup.
 *
 * These drive the real AscensionPage composition so they exercise the same
 * wiring the landing page uses, not the component in isolation.
 */
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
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
import AscensionPage from "../pages/Ascension";
import { installDomShims, renderWithRouter, resetInfra } from "./mockInfra";
import { installMatchMedia, resetAscensionStore } from "./testUtils";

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
  resetInfra();
});
afterEach(() => cleanup());

async function renderAscension(): Promise<void> {
  renderWithRouter(AscensionPage);
  await screen.findByTestId("layer-foreground");
}

describe("hero tagline and slogan removal (cover)", () => {
  it("renders the hero without the tagline text or an empty subtitle element", async () => {
    await renderAscension();
    const fg = screen.getByTestId("layer-foreground");

    // The tagline copy is gone from the hero.
    expect(
      within(fg).queryByText("Everybody has a price. What's yours?"),
    ).toBeNull();
    // No empty element is left behind in its place.
    expect(within(fg).queryByTestId("hero-subtitle")).toBeNull();
    // The rest of the hero copy survives.
    expect(within(fg).getByTestId("hero-title")).toHaveAccessibleName(
      "JBBJ: THE ERECTION",
    );
  });

  it("renders no HOW HARD R U? slogan on the landing hero; it lives only in the Mission section", async () => {
    await renderAscension();
    expect(screen.queryByTestId("hero-slogan")).toBeNull();
    expect(
      within(screen.getByTestId("layer-foreground")).queryByText(
        "HOW HARD R U?",
      ),
    ).toBeNull();
    for (const el of screen.queryAllByText("HOW HARD R U?"))
      expect(el.closest('[data-testid="spatial-mission"]')).not.toBeNull();
  });

  it("renders the bare hero component without a slogan element", () => {
    render(<HeroBranding progress={0} />);
    expect(screen.queryByTestId("hero-slogan")).toBeNull();
    expect(screen.queryByText(/HOW HARD/i)).toBeNull();
    expect(screen.getByTestId("hero-logo")).toBeInTheDocument();
  });
});
