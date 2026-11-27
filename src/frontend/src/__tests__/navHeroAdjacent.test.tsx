/**
 * Characterization baseline for behaviour ADJACENT to the two features that
 * are intentionally being reworked:
 *
 *   1. navigation hover enlargement (`.nav-item` in src/index.css)
 *   2. homepage logo scroll-shrink (HeroBranding / lib/ascension/scale.ts)
 *
 * The exact scale values and the mechanism that produces them are deliberately
 * NOT asserted here — those are the behaviours under change. What this suite
 * protects is the surrounding contract that must survive the rework:
 *
 *   - every navigation link keeps the shared `nav-item` styling hook, so a
 *     hover rework cannot silently drop a link from the effect;
 *   - the primary nav stays a flex row and the hover treatment stays
 *     layout-neutral (no width/height/padding/margin/font-size/display/position
 *     change), which is what keeps neighbouring links from shifting;
 *   - the active link keeps its distinct current-page treatment;
 *   - the hero fade is an independent concern from the logo scale: the fade
 *     still runs over the first 5% of progress and lives on an element other
 *     than the scaled logo.
 *
 * jsdom cannot paint CSS, so the stylesheet is read as text for the CSS
 * contract, exactly as the existing navHoverScale suite does.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import "@testing-library/jest-dom/vitest";
import { QueryClientProvider } from "@tanstack/react-query";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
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
import { useSpatialNavStore } from "../lib/ui/spatialNavStore";
import { installDomShims, makeQueryClient, resetInfra } from "./mockInfra";
import {
  installMatchMedia,
  resetAscensionStore,
  resetSpatialNav,
} from "./testUtils";

vi.mock(
  "@caffeineai/core-infrastructure",
  async () => (await import("./mockInfra")).infraModule,
);

const css = readFileSync(resolve(process.cwd(), "src/index.css"), "utf8");

/** Extracts the body of the first rule whose selector list matches `selector`. */
function ruleBody(selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = new RegExp(`(?:^|\\n)\\s*${escaped}\\s*\\{([^}]*)\\}`).exec(
    css,
  );
  expect(match, `no CSS rule found for ${selector}`).not.toBeNull();
  return match?.[1] ?? "";
}

beforeAll(() => {
  installMatchMedia(true);
  installDomShims();
});
beforeEach(() => {
  resetAscensionStore();
  resetInfra();
});
afterEach(() => {
  cleanup();
  resetSpatialNav();
  // Navigating tabs pushes a real URL in jsdom; start every test on JBBJ.
  window.history.replaceState({}, "", "/");
});

describe("navigation links keep the shared hover hook (adjacent baseline)", () => {
  it("applies the nav-item class to every primary link and the action link", async () => {
    render(
      <QueryClientProvider client={makeQueryClient()}>
        <App />
      </QueryClientProvider>,
    );
    await screen.findByRole("navigation", { name: "Primary" });

    // Every primary destination carries the shared styling hook.
    for (const testId of ["nav-mission", "nav-erection"]) {
      expect(screen.getByTestId(testId)).toHaveClass("nav-item");
    }
    // The action button ("CREATE") is a nav item too. It is only shown on the
    // ERECTION tab, lives in the header's action cluster (outside the <nav>)
    // and is queried by its stable data-ocid.
    act(() => {
      fireEvent.click(screen.getByTestId("nav-erection"));
    });
    const action = await waitFor(() => {
      const el = document.querySelector<HTMLElement>(
        '[data-ocid="nav.create.link"]',
      );
      expect(el).not.toBeNull();
      return el as HTMLElement;
    });
    expect(action).toHaveClass("nav-item");
  });

  it("lays the primary nav out as a flex row so items sit side by side", async () => {
    render(
      <QueryClientProvider client={makeQueryClient()}>
        <App />
      </QueryClientProvider>,
    );
    const nav = await screen.findByRole("navigation", { name: "Primary" });
    expect(nav).toHaveClass("flex");
  });

  it("keeps the current-page link visually distinct from the others", async () => {
    render(
      <QueryClientProvider client={makeQueryClient()}>
        <App />
      </QueryClientProvider>,
    );
    await screen.findByTestId("current-mc");
    // The landing route is JBBJ, which is no longer a nav tab, so navigate to
    // MISSION to observe the current-page treatment on a real tab.
    act(() => {
      fireEvent.click(screen.getByTestId("nav-mission"));
    });
    const current = await waitFor(() => {
      const el = screen.getByTestId("nav-mission");
      expect(el).toHaveAttribute("aria-current", "page");
      return el;
    });
    const other = screen.getByTestId("nav-erection");
    expect(current).toHaveAttribute("aria-current", "page");
    expect(other).not.toHaveAttribute("aria-current");
    // The active treatment is driven by aria-current in the stylesheet.
    expect(ruleBody('.nav-item[aria-current="page"]')).toMatch(
      /font-weight:\s*700/,
    );
  });
});

describe("nav hover stays layout-neutral (adjacent baseline)", () => {
  it("changes no layout-affecting property on hover, so neighbours cannot shift", () => {
    const hover = ruleBody(".nav-item:hover");
    // A transform (or colour) is fine; anything that participates in layout is
    // not, because it would reflow the row and move the neighbouring links.
    for (const prop of [
      "width",
      "height",
      "padding",
      "margin",
      "font-size",
      "font-weight",
      "letter-spacing",
      "display",
      "position",
      "top",
      "left",
      "right",
      "bottom",
    ]) {
      expect(hover).not.toMatch(new RegExp(`(?:^|;)\\s*${prop}\\s*:`));
    }
  });

  it("keeps the hover colour treatment (pink) and no underline", () => {
    const hover = ruleBody(".nav-item:hover");
    expect(hover).toMatch(/color:\s*oklch\(var\(--primary\)\)/);
    expect(hover).not.toMatch(/text-decoration:\s*underline/);
  });
});

describe("hero fade is independent of the logo scale (adjacent baseline)", () => {
  it("fades the hero over the first 5% of progress regardless of the scale (non-JBBJ tabs)", () => {
    // The JBBJ tab ignores the scroll fade, so check it on another tab.
    act(() => useSpatialNavStore.getState().setSection("mission"));
    const { container, rerender } = render(<HeroBranding progress={0} />);
    const root = container.firstElementChild as HTMLElement;
    expect(Number(root.style.opacity)).toBe(1);

    rerender(<HeroBranding progress={0.025} />);
    expect(Number(root.style.opacity)).toBeCloseTo(0.5, 6);

    rerender(<HeroBranding progress={0.05} />);
    expect(Number(root.style.opacity)).toBe(0);

    // Reversing the scroll restores the fade.
    rerender(<HeroBranding progress={0} />);
    expect(Number(root.style.opacity)).toBe(1);
  });

  it("keeps the fade on an element other than the scaled logo", () => {
    const { container } = render(<HeroBranding progress={0.025} />);
    const root = container.firstElementChild as HTMLElement;
    const logo = screen.getByTestId("hero-logo");
    // The fade lives on the outer root; the logo is a descendant, so the two
    // concerns stay separable when the scale mechanism is reworked.
    expect(root).not.toBe(logo);
    expect(root).toContainElement(logo);
    expect(logo.style.opacity).toBe("");
  });

  it("keeps the exact hero copy and the PNG logo identity", () => {
    render(<HeroBranding progress={0} />);
    expect(screen.getByTestId("hero-title")).toHaveAccessibleName(
      "JBBJ: THE ERECTION",
    );
    const logo = screen.getByTestId("hero-logo");
    expect(logo.tagName).toBe("IMG");
    expect(logo.getAttribute("src")).toMatch(/\.png$/i);
    expect(screen.queryByTestId("hero-slogan")).toBeNull();
    // The tagline subtitle was intentionally removed from the hero.
    expect(screen.queryByTestId("hero-subtitle")).toBeNull();
  });
});
