import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import {
  FarSwimmerLayer,
  ForegroundLayer,
  MidSwimmerLayer,
} from "../components/ascension/ForegroundLayer";
import { installMatchMedia } from "./testUtils";

/**
 * With WebGL reported as available the layer mounts the (lazy) swimmer field
 * inside its wrapper; a failing field must be contained by the boundary and
 * flip the wrapper back to the inert state. The real three.js canvas is
 * replaced by a stub here: jsdom cannot run shaders.
 */

const field = vi.hoisted(() => ({ shouldThrow: false }));

vi.mock("../components/ascension/sperm/webglSupport", () => ({
  hasWebGL: () => true,
}));

vi.mock("../components/ascension/sperm/SpermField", () => ({
  default: ({
    viewportHeight,
    layers,
  }: {
    viewportHeight: number;
    layers: readonly string[];
  }) => {
    if (field.shouldThrow) throw new Error("shader compile failed");
    return (
      <canvas
        data-testid={`stub-canvas-${layers.join(",")}`}
        data-layers={layers.join(",")}
        data-vh={viewportHeight}
      />
    );
  },
}));

beforeAll(() => installMatchMedia(false));
afterEach(() => {
  cleanup();
  field.shouldThrow = false;
});

function renderForeground() {
  return render(
    <>
      <MidSwimmerLayer viewportHeight={800} />
      <ForegroundLayer viewportHeight={800} />
    </>,
  );
}

/** The page mounts the far and mid swimmer layers as siblings before the foreground. */
function renderBoth() {
  return render(
    <>
      <FarSwimmerLayer viewportHeight={800} />
      <MidSwimmerLayer viewportHeight={800} />
      <ForegroundLayer viewportHeight={800} />
    </>,
  );
}

describe("FarSwimmerLayer with WebGL available (stubbed field)", () => {
  it("mounts a far-only field in its own layer behind the timeline and advertises it", async () => {
    render(<FarSwimmerLayer viewportHeight={800} />);
    const layer = screen.getByTestId("layer-foreground-far");
    expect(layer).toHaveAttribute("aria-hidden", "true");
    expect(layer).toHaveClass("pointer-events-none", "fixed", "z-[5]");
    const wrapper = screen.getByTestId("sperm-field");
    expect(layer).toContainElement(wrapper);
    expect(wrapper).toHaveAttribute("data-sperm-layers", "far");
    const canvas = await screen.findByTestId("stub-canvas-far");
    expect(wrapper).toContainElement(canvas);
    expect(canvas).toHaveAttribute("data-vh", "800");
    expect(canvas).toHaveAttribute("data-layers", "far");
  });
});

describe("ForegroundLayer with WebGL available (stubbed field)", () => {
  it("no longer hosts the far field or advertises a far layer", async () => {
    renderForeground();
    await screen.findByTestId("stub-canvas-mid");
    const fg = screen.getByTestId("layer-foreground");
    expect(screen.queryByTestId("sperm-field")).toBeNull();
    expect(screen.queryByTestId("stub-canvas-far")).toBeNull();
    expect(fg.querySelector('[data-sperm-layers="far"]')).toBeNull();
    expect(fg).toHaveClass("pointer-events-none");
  });

  it("mounts a mid-only field in its own inert layer at z-15, above the timeline and below the hero", async () => {
    renderForeground();
    const mid = screen.getByTestId("sperm-field-mid");
    const midLayer = screen.getByTestId("layer-foreground-mid");
    expect(mid).toHaveAttribute("data-sperm-layers", "mid");
    expect(midLayer).toHaveAttribute("aria-hidden", "true");
    expect(midLayer).toHaveClass("pointer-events-none", "z-[15]");
    expect(mid).toHaveClass("pointer-events-none");
    const canvas = await screen.findByTestId("stub-canvas-mid");
    expect(mid).toContainElement(canvas);
    expect(canvas).toHaveAttribute("data-vh", "800");
    expect(midLayer).toContainElement(mid);
    expect(screen.getByTestId("layer-foreground")).not.toContainElement(mid);
  });

  it("never advertises or mounts a near layer", async () => {
    renderBoth();
    await screen.findByTestId("stub-canvas-mid");
    await screen.findByTestId("stub-canvas-far");
    const all = Array.from(
      document.body.querySelectorAll<HTMLElement>("[data-sperm-layers]"),
    ).map((el) => el.dataset.spermLayers);
    expect(all.sort()).toEqual(["far", "mid"]);
    // Foreground root holds no canvas now: far and mid each have their own layer.
    const fg = screen.getByTestId("layer-foreground");
    expect(fg.querySelectorAll("[data-sperm-layers]")).toHaveLength(0);
    expect(fg.querySelectorAll("canvas")).toHaveLength(0);
    expect(
      Array.from(
        screen
          .getByTestId("layer-foreground-mid")
          .querySelectorAll<HTMLElement>("[data-sperm-layers]"),
      ).map((el) => el.dataset.spermLayers),
    ).toEqual(["mid"]);
    expect(document.body.innerHTML).not.toMatch(/data-layers="[^"]*near/);
  });

  it("keeps the far and mid layers behind the timeline and hero", async () => {
    renderBoth();
    await screen.findByTestId("stub-canvas-far");
    const farLayer = screen.getByTestId("layer-foreground-far");
    const fg = screen.getByTestId("layer-foreground");
    const midLayer = screen.getByTestId("layer-foreground-mid");
    const near = fg.querySelector<HTMLElement>('[data-depth="near"]');
    expect(near).not.toBeNull();
    expect(farLayer).toContainElement(screen.getByTestId("stub-canvas-far"));
    expect(fg).not.toContainElement(screen.getByTestId("stub-canvas-far"));
    expect(near).not.toContainElement(screen.getByTestId("stub-canvas-mid"));
    expect(near).toContainElement(screen.getByTestId("hero-logo"));
    // Document order is paint order for siblings: far layer first, foreground after.
    const FOLLOWING = Node.DOCUMENT_POSITION_FOLLOWING;
    expect(farLayer.compareDocumentPosition(fg) & FOLLOWING).toBe(FOLLOWING);
    // Far layer z-5 sits below the timeline (z-10) and the foreground (z-20).
    expect(farLayer.className).toContain("z-[5]");
    expect(fg).toHaveClass("z-20");
    // Near swimmer layer z-15 sits above the timeline (z-10), below the foreground (z-20).
    expect(midLayer).toHaveClass("z-[15]");
    expect(farLayer.compareDocumentPosition(midLayer) & FOLLOWING).toBe(
      FOLLOWING,
    );
    expect(screen.getByTestId("layer-foreground")).toHaveClass("z-20");
  });

  it("contains a field failure: no crash, both wrappers revert to inert, hero remains", async () => {
    field.shouldThrow = true;
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(() => renderBoth()).not.toThrow();
    await waitFor(() => {
      expect(screen.getByTestId("sperm-field")).not.toHaveAttribute(
        "data-sperm-layers",
      );
      expect(screen.getByTestId("sperm-field-mid")).not.toHaveAttribute(
        "data-sperm-layers",
      );
    });
    expect(screen.queryByTestId("stub-canvas-far")).toBeNull();
    expect(screen.queryByTestId("stub-canvas-mid")).toBeNull();
    expect(screen.getByTestId("hero-logo")).toBeInTheDocument();
    expect(screen.getByTestId("layer-foreground")).toBeInTheDocument();
    error.mockRestore();
  });
});
