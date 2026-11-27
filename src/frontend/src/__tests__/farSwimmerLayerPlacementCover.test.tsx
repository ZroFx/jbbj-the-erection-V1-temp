import "@testing-library/jest-dom/vitest";
import { act, cleanup, screen } from "@testing-library/react";
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { goToSection } from "../lib/ui/spatialNavStore";
import AscensionPage from "../pages/Ascension";
import { installDomShims, renderWithRouter, resetInfra } from "./mockInfra";
import {
  installMatchMedia,
  resetAscensionStore,
  resetSpatialNav,
} from "./testUtils";

/**
 * Page-level placement of the swimmer canvases: the FAR layer is its own fixed
 * layer (z-5) between the stationary background and the timeline, so swimmers
 * pass behind the timeline; the MID canvas stays in the foreground above the
 * timeline. Real WebGL is unavailable in jsdom, so only wrappers are checked.
 */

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

async function renderPage(): Promise<void> {
  await act(async () => {
    renderWithRouter(AscensionPage);
  });
  await screen.findByTestId("layer-foreground");
}

describe("FAR / MID swimmer layer placement on the Ascension page", () => {
  it("mounts the FAR layer as a sibling between background and timeline", async () => {
    await renderPage();
    // The timeline lives on the ERECTION tab only; JBBJ has none.
    expect(screen.queryByTestId("layer-timeline")).toBeNull();
    act(() => goToSection("erection"));
    const bg = screen.getByTestId("layer-background");
    const far = screen.getByTestId("layer-foreground-far");
    const timeline = screen.getByTestId("layer-timeline");
    const fg = screen.getByTestId("layer-foreground");
    const FOLLOWING = Node.DOCUMENT_POSITION_FOLLOWING;

    expect(far.parentElement).toBe(bg.parentElement);
    expect(far.parentElement).toBe(fg.parentElement);
    expect(bg.compareDocumentPosition(far) & FOLLOWING).toBeTruthy();
    expect(far.compareDocumentPosition(timeline) & FOLLOWING).toBeTruthy();
    expect(timeline.compareDocumentPosition(fg) & FOLLOWING).toBeTruthy();

    // Parallax order: FAR z-5 < timeline z-10 < near swimmers z-15.
    const mid = screen.getByTestId("layer-foreground-mid");
    expect(far).toHaveClass("z-[5]");
    expect(mid).toHaveClass("z-[15]");
    expect(timeline).toHaveClass("z-10");
    expect(far.compareDocumentPosition(timeline) & FOLLOWING).toBeTruthy();
    expect(timeline.compareDocumentPosition(mid) & FOLLOWING).toBeTruthy();
  });

  it("keeps the Erection Level barometer in the untranslated screen-space HUD on every plane", async () => {
    await renderPage();
    const sections = ["mission", "erection", "profile"] as const;
    for (const section of sections) {
      act(() => goToSection(section));
      const hud = screen.getByTestId("persistent-hud");
      const meter = screen.getByTestId("erection-meter");
      expect(hud).toHaveAttribute("data-section", section);
      expect(hud).toContainElement(meter);
      expect(hud).toHaveClass("fixed", "inset-0", "pointer-events-none");
      // The HUD hangs directly off the page root, outside every scene wrapper.
      expect(hud.parentElement).toHaveAttribute("data-ocid", "ascension.page");
      for (
        let el: HTMLElement | null = meter;
        el && el !== hud.parentElement;
        el = el.parentElement
      ) {
        expect(el.style.transform).toBe("");
      }
      expect(hud.style.transform).toBe("");
    }
  });

  it("makes the FAR layer inert, decorative and z-5", async () => {
    await renderPage();
    const far = screen.getByTestId("layer-foreground-far");
    expect(far).toHaveAttribute("aria-hidden", "true");
    expect(far).toHaveAttribute("data-ocid", "layer.foreground_far.section");
    expect(far).toHaveClass("fixed", "pointer-events-none", "z-[5]");
  });

  it("keeps the FAR and MID swimmer wrappers out of the foreground, each in its own page-level layer", async () => {
    await renderPage();
    const far = screen.getByTestId("layer-foreground-far");
    const fg = screen.getByTestId("layer-foreground");
    const midLayer = screen.getByTestId("layer-foreground-mid");
    const farField = screen.getByTestId("sperm-field");
    const midField = screen.getByTestId("sperm-field-mid");

    expect(far).toContainElement(farField);
    expect(fg).not.toContainElement(farField);
    // The near canvas is a page sibling (z-15) above the timeline (z-10).
    expect(midLayer.parentElement).toBe(far.parentElement);
    expect(midLayer).toContainElement(midField);
    expect(fg).not.toContainElement(midField);
    expect(far).not.toContainElement(midField);
    expect(midLayer).toHaveAttribute("aria-hidden", "true");
    expect(midLayer).toHaveClass("fixed", "pointer-events-none", "z-[15]");
    expect(farField).toHaveAttribute(
      "data-ocid",
      "layer.swimmers.canvas_target",
    );
    expect(midField).toHaveAttribute(
      "data-ocid",
      "layer.swimmers_mid.canvas_target",
    );
  });
});
