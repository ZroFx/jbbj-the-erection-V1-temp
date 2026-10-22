import "@testing-library/jest-dom/vitest";
import { QueryClientProvider } from "@tanstack/react-query";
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
import App from "../App";
import { HeroBranding } from "../components/ascension/HeroBranding";
import { ACTIVE_RENDERER } from "../components/renderers";
import { ImageRenderer } from "../components/renderers/ImageRenderer";
import { ASCENSION_CONFIG } from "../lib/ascension/config";
import AscensionPage from "../pages/Ascension";
import {
  installDomShims,
  makeQueryClient,
  renderWithRouter,
  resetInfra,
} from "./mockInfra";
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

async function renderAscension() {
  renderWithRouter(AscensionPage);
  await screen.findByTestId("layer-foreground");
}

describe("homepage branding (characterized baseline)", () => {
  it("renders the exact branding text inside the foreground layer", async () => {
    await renderAscension();
    const fg = screen.getByTestId("layer-foreground");
    // The title may be rendered as text or as a logo image; its accessible name is the contract.
    expect(within(fg).getByTestId("hero-title")).toHaveAccessibleName(
      "JBBJ: THE ERECTION",
    );
    // The slogan lives only in the Mission section (no popup, no hero element).
    expect(screen.queryByTestId("hero-slogan")).toBeNull();
    expect(within(fg).queryByText("HOW HARD R U?")).toBeNull();
    const slogans = screen.queryAllByText("HOW HARD R U?");
    for (const el of slogans)
      expect(el.closest('[data-testid="spatial-mission"]')).not.toBeNull();
    // The tagline subtitle was intentionally removed from the hero.
    expect(within(fg).queryByTestId("hero-subtitle")).toBeNull();
    expect(
      within(fg).queryByText("Everybody has a price. What's yours?"),
    ).toBeNull();
    expect(within(fg).getByTestId("ascend-cue")).toHaveTextContent(
      "Scroll up to ascend",
    );
  });

  it("keeps an accessible page heading for the ascension experience", async () => {
    await renderAscension();
    expect(
      screen.getByRole("heading", {
        level: 1,
        name: "JBBJ: THE ERECTION — market-cap ascension",
      }),
    ).toBeInTheDocument();
  });

  it("fully shows branding at $0 and fades it out once the ascent is under way", () => {
    // The exact fade range is deliberately not asserted (it is being retuned).
    const { container, rerender } = render(<HeroBranding progress={0} />);
    const root = container.firstElementChild as HTMLElement;
    expect(Number(root.style.opacity)).toBe(1);
    expect(Number(screen.getByTestId("ascend-cue").style.opacity)).toBe(1);

    rerender(<HeroBranding progress={0.5} />);
    expect(Number(root.style.opacity)).toBe(0);

    rerender(<HeroBranding progress={0} />);
    expect(Number(root.style.opacity)).toBe(1);
  });
});

describe("Layer 1 renderer seam (characterized baseline)", () => {
  it("uses the static image renderer as the active, swappable renderer", () => {
    expect(ACTIVE_RENDERER).toBe(ImageRenderer);
  });

  it("draws the supplied image full-bleed and never transforms the layer root", () => {
    const { container } = render(
      <ImageRenderer
        progress={0.25}
        frame={42}
        frameCount={ASCENSION_CONFIG.frameCount}
      />,
    );
    const root = container.firstElementChild as HTMLElement;
    expect(root).toHaveAttribute("data-ocid", "background.canvas_target");
    expect(root.style.transform).toBe("");
    const img = root.querySelector<HTMLImageElement>("img");
    expect(img).not.toBeNull();
    // The concrete asset is intentionally swappable; assert the full-bleed
    // contract rather than pinning the src path.
    expect(img?.getAttribute("src")).toMatch(/^\/assets\/images\/.+\.png$/);
    expect(img).toHaveAttribute("aria-hidden", "true");
    // Full-bleed: the image fills the layer and is not scroll-driven.
    expect(img?.className).toContain("absolute");
    expect(img?.className).toContain("inset-0");
    expect(img?.className).toContain("object-cover");
    expect(img?.style.transform).toBe("");
  });
});

describe("primary navigation (characterized baseline)", () => {
  it("keeps The Erection and Profile (no Bounty Board) and marks the current page", async () => {
    render(
      <QueryClientProvider client={makeQueryClient()}>
        <App />
      </QueryClientProvider>,
    );
    await screen.findByTestId("current-mc");
    const nav = screen.getByRole("navigation", { name: "Primary" });
    const home = within(nav).getByRole("link", { name: "THE ERECTION" });
    const profile = within(nav).getByRole("link", { name: "PROFILE" });
    expect(home).toHaveAttribute("href", "/");
    expect(profile).toHaveAttribute("href", "/profile");
    expect(
      within(nav).queryByRole("link", { name: "Bounty Board" }),
    ).toBeNull();
    expect(home).toHaveAttribute("aria-current", "page");
    expect(profile).not.toHaveAttribute("aria-current");
  });
});
