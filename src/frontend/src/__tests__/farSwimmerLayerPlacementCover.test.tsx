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
import AscensionPage from "../pages/Ascension";
import { installDomShims, renderWithRouter, resetInfra } from "./mockInfra";
import { installMatchMedia, resetAscensionStore } from "./testUtils";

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
  resetInfra();
});
afterEach(() => cleanup());

async function renderPage(): Promise<void> {
  await act(async () => {
    renderWithRouter(AscensionPage);
  });
  await screen.findByTestId("layer-foreground");
}

describe("FAR / MID swimmer layer placement on the Ascension page", () => {
  it("mounts the FAR layer as a sibling between background and timeline", async () => {
    await renderPage();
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
  });

  it("makes the FAR layer inert, decorative and z-5", async () => {
    await renderPage();
    const far = screen.getByTestId("layer-foreground-far");
    expect(far).toHaveAttribute("aria-hidden", "true");
    expect(far).toHaveAttribute("data-ocid", "layer.foreground_far.section");
    expect(far).toHaveClass("fixed", "pointer-events-none", "z-[5]");
  });

  it("keeps the FAR swimmer wrapper out of the foreground and the MID one in its own body-level layer above it", async () => {
    await renderPage();
    const far = screen.getByTestId("layer-foreground-far");
    const fg = screen.getByTestId("layer-foreground");
    const midLayer = screen.getByTestId("layer-foreground-mid");
    const farField = screen.getByTestId("sperm-field");
    const midField = screen.getByTestId("sperm-field-mid");

    expect(far).toContainElement(farField);
    expect(fg).not.toContainElement(farField);
    // The mid canvas is portalled to <body> so it paints above the chat drawer.
    expect(midLayer.parentElement).toBe(document.body);
    expect(midLayer).toContainElement(midField);
    expect(fg).not.toContainElement(midField);
    expect(far).not.toContainElement(midField);
    expect(midLayer).toHaveAttribute("aria-hidden", "true");
    expect(midLayer).toHaveClass("fixed", "pointer-events-none", "z-[39]");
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
