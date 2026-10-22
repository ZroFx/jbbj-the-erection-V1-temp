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
import {
  ACTIVE_RENDERER,
  type FrameRenderer,
  type FrameRendererProps,
} from "../components/renderers";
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
 * Cover for the soldiers-image background swap.
 *
 * The accepted change replaces the placeholder asset with the supplied
 * soldiers image and adds a flat `.bg-scrim` darkening layer so cream text
 * stays legible over the brighter collage. These tests pin the new asset path
 * and the new overlay while re-asserting the invariants that must survive the
 * swap: full-bleed, never positionally transformed, overlays above the image,
 * and an unchanged pluggable renderer seam.
 */

// The background is the supplied home-bg.png (a copy of the attachment).
const SOLDIERS_SRC = "/assets/images/home-bg.png";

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

function backgroundImage(): HTMLImageElement {
  const img = screen
    .getByTestId("layer-background")
    .querySelector<HTMLImageElement>("img");
  if (!img) throw new Error("Layer 1 rendered no background image");
  return img;
}

describe("Layer 1 soldiers background (cover)", () => {
  it("renders the supplied soldiers image full-bleed behind the scroll content", async () => {
    await renderAscension();
    const img = backgroundImage();
    expect(img).toHaveAttribute("src", SOLDIERS_SRC);
    // Full-bleed: fills the fixed layer and crops to cover.
    expect(img.className).toContain("absolute");
    expect(img.className).toContain("inset-0");
    expect(img.className).toContain("h-full");
    expect(img.className).toContain("w-full");
    expect(img.className).toContain("object-cover");
    // Decorative and non-interactive.
    expect(img).toHaveAttribute("aria-hidden", "true");
    expect(img).toHaveAttribute("draggable", "false");
  });

  it("keeps the background layer stationary across scroll progress", async () => {
    await renderAscension();
    const bg = screen.getByTestId("layer-background");
    const styleAtStart = bg.getAttribute("style");
    expect(bg.style.transform).toBe("");

    for (const p of [0.35, 0.9]) {
      setProgress(p);
      expect(bg.getAttribute("style")).toBe(styleAtStart);
      expect(bg.style.transform).toBe("");
      expect(backgroundImage().style.transform).toBe("");
    }
  });

  it("paints the scrim and readability overlays above the soldiers image", async () => {
    await renderAscension();
    const bg = screen.getByTestId("layer-background");
    const img = backgroundImage();
    const scrim = bg.querySelector<HTMLElement>(".bg-scrim");
    const fade = bg.querySelector<HTMLElement>(".bg-top-fade");
    const blur = bg.querySelector<HTMLElement>(".bg-top-blur");
    const vignette = bg.querySelector<HTMLElement>(".bg-vignette");
    expect(scrim).not.toBeNull();
    expect(fade).not.toBeNull();
    expect(blur).not.toBeNull();
    expect(vignette).not.toBeNull();

    // Every overlay follows the image in document order, so it paints on top.
    for (const overlay of [scrim, fade, blur, vignette] as HTMLElement[]) {
      expect(
        img.compareDocumentPosition(overlay) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
      expect(overlay).toHaveAttribute("aria-hidden", "true");
    }

    // The blur overlay still carries its three progressive bands.
    expect(
      (blur as HTMLElement).querySelectorAll(".bg-top-blur-band").length,
    ).toBe(3);
  });

  it("uses the lighter soft vignette utility alongside the base vignette", async () => {
    await renderAscension();
    const bg = screen.getByTestId("layer-background");
    const soft = bg.querySelector<HTMLElement>(".bg-vignette.bg-vignette-soft");
    expect(soft).not.toBeNull();
    expect(soft).toHaveAttribute("aria-hidden", "true");
    expectCssDrivenOverlay(soft as HTMLElement);
    expect(
      backgroundImage().compareDocumentPosition(soft as HTMLElement) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("keeps the scrim and overlays CSS-only at rest and while scrolling", async () => {
    await renderAscension();
    const bg = screen.getByTestId("layer-background");
    const overlays = [
      bg.querySelector<HTMLElement>(".bg-scrim"),
      bg.querySelector<HTMLElement>(".bg-top-fade"),
      bg.querySelector<HTMLElement>(".bg-top-blur"),
      bg.querySelector<HTMLElement>(".bg-vignette"),
      ...Array.from(bg.querySelectorAll<HTMLElement>(".bg-top-blur-band")),
    ].filter((el): el is HTMLElement => el !== null);
    expect(overlays.length).toBeGreaterThanOrEqual(7);

    for (const el of overlays) expectCssDrivenOverlay(el);
    setProgress(0.6);
    for (const el of overlays) expectCssDrivenOverlay(el);
  });
});

describe("Layer 1 renderer seam (cover)", () => {
  it("keeps the image renderer as the active, swappable renderer", () => {
    expect(ACTIVE_RENDERER).toBe(ImageRenderer);
  });

  it("keeps the FrameRendererProps contract usable by a future renderer", () => {
    // A stand-in renderer that consumes the full contract must type-check and
    // render, proving the seam still accepts a video-style replacement.
    const Stub: FrameRenderer = ({
      progress,
      frame,
      frameCount,
    }: FrameRendererProps) => (
      <div data-testid="stub-renderer">
        {progress}:{frame}:{frameCount}
      </div>
    );
    const { getByTestId } = render(
      <Stub
        progress={0.5}
        frame={10}
        frameCount={ASCENSION_CONFIG.frameCount}
      />,
    );
    expect(getByTestId("stub-renderer")).toHaveTextContent(
      `0.5:10:${ASCENSION_CONFIG.frameCount}`,
    );
  });

  it("draws the soldiers image full-bleed and never transforms the renderer root", () => {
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
    expect(img).toHaveAttribute("src", SOLDIERS_SRC);
    expect(img?.className).toContain("object-cover");
    expect(img?.style.transform).toBe("");
  });
});
