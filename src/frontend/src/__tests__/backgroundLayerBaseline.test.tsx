import "@testing-library/jest-dom/vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { ACTIVE_RENDERER } from "../components/renderers";
import { ImageRenderer } from "../components/renderers/ImageRenderer";
import { ASCENSION_CONFIG } from "../lib/ascension/config";
import { useAscensionStore } from "../lib/ascension/store";
import AscensionPage from "../pages/Ascension";
import { installDomShims, renderWithRouter, resetInfra } from "./mockInfra";
import {
  expectCssDrivenOverlay,
  installMatchMedia,
  resetAscensionStore,
} from "./testUtils";

vi.mock(
  "@caffeineai/core-infrastructure",
  async () => (await import("./mockInfra")).infraModule,
);

/**
 * Characterized baseline for Layer 1 (the background).
 *
 * The concrete image asset is intentionally being swapped (background-frame.png
 * → the new soldiers image), so these tests deliberately do NOT pin the src
 * path. They protect the invariants that must survive any asset swap:
 *   - the default route paints a background layer (no blank screen),
 *   - the layer draws a full-bleed image,
 *   - the layer is never positionally transformed,
 *   - the readability overlays paint above the background.
 */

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

function setProgress(p: number) {
  act(() => {
    useAscensionStore.setState({ target: p, progress: p });
  });
}

/** The full-bleed image drawn by the active Layer 1 renderer. */
function backgroundImage(): HTMLImageElement {
  const img = screen
    .getByTestId("layer-background")
    .querySelector<HTMLImageElement>("img");
  if (!img) throw new Error("Layer 1 rendered no background image");
  return img;
}

describe("Layer 1 background (characterized baseline)", () => {
  it("loads the default route with a painted background layer, not a blank screen", async () => {
    await renderAscension();
    const bg = screen.getByTestId("layer-background");
    expect(bg).toBeInTheDocument();
    // The layer is a full-viewport fixed surface behind the scroll content.
    expect(bg).toHaveClass("fixed");
    expect(bg).toHaveClass("inset-0");
    expect(bg).toHaveClass("z-0");
    expect(bg).toHaveClass("pointer-events-none");
    // And it actually draws an image.
    expect(backgroundImage()).toBeInTheDocument();
  });

  it("draws the background image full-bleed and non-interactive", async () => {
    await renderAscension();
    const img = backgroundImage();
    // Full-bleed: fills the layer and crops to cover.
    expect(img.className).toContain("absolute");
    expect(img.className).toContain("inset-0");
    expect(img.className).toContain("h-full");
    expect(img.className).toContain("w-full");
    expect(img.className).toContain("object-cover");
    // Decorative: hidden from assistive tech and not draggable.
    expect(img).toHaveAttribute("aria-hidden", "true");
    expect(img).toHaveAttribute("draggable", "false");
  });

  it("never positionally transforms the background layer as progress changes", async () => {
    await renderAscension();
    const bg = screen.getByTestId("layer-background");
    const styleAtStart = bg.getAttribute("style");
    expect(bg.style.transform).toBe("");

    setProgress(0.35);
    expect(bg.getAttribute("style")).toBe(styleAtStart);
    expect(bg.style.transform).toBe("");

    setProgress(0.9);
    expect(bg.getAttribute("style")).toBe(styleAtStart);
    expect(bg.style.transform).toBe("");
  });

  it("paints the readability overlays above the background image", async () => {
    await renderAscension();
    const bg = screen.getByTestId("layer-background");
    const img = backgroundImage();
    const fade = bg.querySelector<HTMLElement>(".bg-top-fade");
    const blur = bg.querySelector<HTMLElement>(".bg-top-blur");
    const vignette = bg.querySelector<HTMLElement>(".bg-vignette");
    expect(fade).not.toBeNull();
    expect(blur).not.toBeNull();
    expect(vignette).not.toBeNull();

    // Each overlay follows the image in document order, so it paints on top.
    for (const overlay of [fade, blur, vignette] as HTMLElement[]) {
      expect(
        img.compareDocumentPosition(overlay) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
      expect(overlay).toHaveAttribute("aria-hidden", "true");
    }

    // The blur overlay carries the three progressive bands.
    expect(
      (blur as HTMLElement).querySelectorAll(".bg-top-blur-band").length,
    ).toBe(3);
  });

  it("keeps the overlays CSS-only (no inline style) at rest and while scrolling", async () => {
    await renderAscension();
    const bg = screen.getByTestId("layer-background");
    const overlays = [
      bg.querySelector<HTMLElement>(".bg-top-fade"),
      bg.querySelector<HTMLElement>(".bg-top-blur"),
      bg.querySelector<HTMLElement>(".bg-vignette"),
      ...Array.from(bg.querySelectorAll<HTMLElement>(".bg-top-blur-band")),
    ].filter((el): el is HTMLElement => el !== null);
    expect(overlays.length).toBeGreaterThanOrEqual(6);

    for (const el of overlays) expectCssDrivenOverlay(el);
    setProgress(0.6);
    for (const el of overlays) expectCssDrivenOverlay(el);
  });
});

describe("Layer 1 renderer seam (characterized baseline)", () => {
  it("keeps the static image renderer as the active, swappable renderer", () => {
    expect(ACTIVE_RENDERER).toBe(ImageRenderer);
  });

  it("draws a full-bleed image and never transforms the renderer root", () => {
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
    expect(img?.className).toContain("object-cover");
    expect(img?.style.transform).toBe("");
  });
});
