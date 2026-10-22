/**
 * SpermField decides whether the cursor attraction listeners exist: attached
 * for every viewport, including prefers-reduced-motion and coarse (touch)
 * pointers (explicit product decision); touch/pen pointer events are still
 * ignored by the listener. The three.js canvas is stubbed (jsdom has no
 * WebGL), so this covers the wiring, not the shader.
 */
import "@testing-library/jest-dom/vitest";
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  isSpermPointerAttached,
  spermPointer,
} from "../components/ascension/sperm/spermPointer";
import { resetSceneReady } from "../lib/ascension/sceneReady";

vi.mock("../components/ascension/sperm/webglSupport", () => ({
  hasWebGL: () => true,
}));

vi.mock("@react-three/fiber", () => ({
  Canvas: () => <canvas data-testid="stub-canvas" />,
  useFrame: () => {},
  useThree: () => undefined,
}));

import SpermField from "../components/ascension/sperm/SpermField";

function stubMedia(opts: { reduced?: boolean; coarse?: boolean }) {
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    writable: true,
    value: vi.fn((query: string) => ({
      matches:
        (!!opts.reduced && query.includes("prefers-reduced-motion")) ||
        (!!opts.coarse && query.includes("pointer: coarse")),
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(() => false),
    })),
  });
}

function mouseMove(x: number, y: number, pointerType = "mouse") {
  const e = new Event("pointermove", { bubbles: true });
  Object.assign(e, { pointerType, clientX: x, clientY: y });
  act(() => {
    window.dispatchEvent(e);
  });
}

const LAYERS = ["far"] as const;

beforeEach(() => {
  spermPointer.x = 0;
  spermPointer.y = 0;
  spermPointer.active = false;
  resetSceneReady();
});
afterEach(() => {
  cleanup();
  resetSceneReady();
});

describe("SpermField cursor attraction wiring", () => {
  it("tracks a mouse cursor for a fine pointer without reduced motion", () => {
    stubMedia({});
    render(<SpermField layers={LAYERS} viewportHeight={800} />);
    mouseMove(400, 300);
    expect(spermPointer).toMatchObject({ x: 400, y: 300, active: true });
  });

  it("ignores touch and pen pointers even when attraction is enabled", () => {
    stubMedia({});
    render(<SpermField layers={LAYERS} viewportHeight={800} />);
    mouseMove(400, 300, "touch");
    mouseMove(410, 310, "pen");
    expect(spermPointer.active).toBe(false);
  });

  it("is NOT disabled under prefers-reduced-motion (explicit product decision)", () => {
    stubMedia({ reduced: true });
    render(<SpermField layers={LAYERS} viewportHeight={800} />);
    mouseMove(400, 300);
    expect(spermPointer).toMatchObject({ x: 400, y: 300, active: true });
    expect(isSpermPointerAttached()).toBe(true);
  });

  it("is NOT disabled on coarse (touch-primary) devices, but touch/pen events are still ignored", () => {
    stubMedia({ coarse: true });
    render(<SpermField layers={LAYERS} viewportHeight={800} />);
    mouseMove(400, 300);
    expect(spermPointer).toMatchObject({ x: 400, y: 300, active: true });
    spermPointer.active = false;
    mouseMove(10, 10, "touch");
    mouseMove(20, 20, "pen");
    expect(spermPointer.active).toBe(false);
    expect(spermPointer.x).toBe(400);
  });

  it("tracks with both reduced motion and a coarse pointer reported at once", () => {
    stubMedia({ reduced: true, coarse: true });
    render(<SpermField layers={LAYERS} viewportHeight={800} />);
    mouseMove(12, 34);
    expect(spermPointer).toMatchObject({ x: 12, y: 34, active: true });
  });

  it("stops tracking when the field unmounts", () => {
    stubMedia({});
    const { unmount } = render(
      <SpermField layers={LAYERS} viewportHeight={800} />,
    );
    mouseMove(10, 20);
    expect(spermPointer.active).toBe(true);
    unmount();
    expect(spermPointer.active).toBe(false);
    mouseMove(30, 40);
    expect(spermPointer).toMatchObject({ x: 10, y: 20, active: false });
  });

  it("shares the listeners between the far and mid canvases", () => {
    stubMedia({});
    const far = render(<SpermField layers={["far"]} viewportHeight={800} />);
    const mid = render(<SpermField layers={["mid"]} viewportHeight={800} />);
    mouseMove(5, 6);
    expect(spermPointer.active).toBe(true);
    far.unmount();
    mouseMove(7, 8);
    expect(spermPointer).toMatchObject({ x: 7, y: 8, active: true });
    mid.unmount();
    expect(spermPointer.active).toBe(false);
  });
});
