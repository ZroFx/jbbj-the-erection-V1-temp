/**
 * Characterization of how SpermField drives the swimmer shader uniforms from
 * the shared scroll snapshot each frame. The scroll blur on swimmers stays
 * (it becomes the only blur in the page), so the signed, per-layer, boosted
 * uBlur drive and the exact layer scroll are protected here. Deliberately says
 * nothing about swim speed or cursor uniforms (both are being changed).
 *
 * @react-three/fiber is stubbed (jsdom has no WebGL): the Canvas just renders
 * its scene and the captured useFrame callback is invoked by hand. Real world
 * packing and real three.js materials are used; nothing is painted.
 */
import "@testing-library/jest-dom/vitest";
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SpermWorld } from "../components/ascension/sperm/spermWorld";
import { ASCENSION_CONFIG as C } from "../lib/ascension/config";
import { resetSceneReady } from "../lib/ascension/sceneReady";
import { useAscensionStore } from "../lib/ascension/store";
import { resetAscensionStore } from "./testUtils";

type FrameCb = (state: unknown, delta: number) => void;

const hoisted = vi.hoisted(() => ({
  frames: [] as Array<(state: unknown, delta: number) => void>,
  worlds: [] as unknown[],
}));

vi.mock("../components/ascension/sperm/webglSupport", () => ({
  hasWebGL: () => true,
}));

vi.mock("@react-three/fiber", () => ({
  Canvas: ({ children }: { children?: unknown }) => (
    <div data-testid="stub-canvas">{children as never}</div>
  ),
  useFrame: (cb: (state: unknown, delta: number) => void) => {
    hoisted.frames.push(cb);
  },
  useThree: (
    selector: (s: {
      size: { width: number; height: number };
      viewport: { dpr: number };
      gl: { domElement: { getBoundingClientRect: () => DOMRect } };
    }) => unknown,
  ) =>
    selector({
      size: { width: 1000, height: 800 },
      viewport: { dpr: 1 },
      gl: {
        domElement: {
          getBoundingClientRect: () =>
            ({ left: 0, top: 0, width: 1000, height: 800 }) as DOMRect,
        },
      },
    }),
  addEffect: () => () => {},
}));

vi.mock("../components/ascension/sperm/spermWorld", async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import("../components/ascension/sperm/spermWorld")
    >();
  return {
    ...actual,
    createSpermWorld: (...args: Parameters<typeof actual.createSpermWorld>) => {
      const world = actual.createSpermWorld(...args);
      hoisted.worlds.push(world);
      return world;
    },
  };
});

import SpermField from "../components/ascension/sperm/SpermField";
import { spermPointer } from "../components/ascension/sperm/spermPointer";

function stubMedia() {
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    writable: true,
    value: vi.fn((query: string) => ({
      matches: false,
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

function latestWorld(): SpermWorld {
  const world = hoisted.worlds[hoisted.worlds.length - 1] as SpermWorld;
  expect(world).toBeDefined();
  return world;
}

function frame(delta = 1 / 60) {
  const cb = hoisted.frames[hoisted.frames.length - 1] as FrameCb;
  expect(cb).toBeTypeOf("function");
  act(() => cb({}, delta));
}

function mount() {
  render(<SpermField layers={["far", "mid"]} viewportHeight={800} />);
  return latestWorld();
}

beforeEach(() => {
  hoisted.frames.length = 0;
  hoisted.worlds.length = 0;
  stubMedia();
  resetAscensionStore();
  resetSceneReady();
  spermPointer.active = false;
});
afterEach(() => {
  cleanup();
  resetSceneReady();
});

describe("SpermField drives the swimmer blur from the scroll snapshot", () => {
  it("leaves uBlur at 0 at rest on every layer", () => {
    const world = mount();
    frame();
    expect(world.materials.far.uniforms.uBlur.value).toBe(0);
    expect(world.materials.mid.uniforms.uBlur.value).toBe(0);
  });

  it("scales the blur per layer by swimmerBlurPx and blurBoost, signed by scroll direction", () => {
    const world = mount();

    useAscensionStore.setState({
      progress: 0.2,
      target: 0.2,
      velocity: 1.5,
      blur: 0.5,
      blurBoost: 2,
    });
    frame();
    expect(world.materials.far.uniforms.uBlur.value).toBeCloseTo(
      0.5 * C.swimmerBlurPx.far * 2,
      6,
    );
    expect(world.materials.mid.uniforms.uBlur.value).toBeCloseTo(
      0.5 * C.swimmerBlurPx.mid * 2,
      6,
    );

    useAscensionStore.setState({ velocity: -1.5 });
    frame();
    expect(world.materials.far.uniforms.uBlur.value).toBeCloseTo(
      -0.5 * C.swimmerBlurPx.far * 2,
      6,
    );
    expect(world.materials.mid.uniforms.uBlur.value).toBeCloseTo(
      -0.5 * C.swimmerBlurPx.mid * 2,
      6,
    );
  });

  it("falls back to no blur when the scroll stops, even before the blur amount has decayed", () => {
    const world = mount();
    useAscensionStore.setState({ velocity: 1, blur: 0.8, blurBoost: 1 });
    frame();
    expect(
      Math.abs(Number(world.materials.far.uniforms.uBlur.value)),
    ).toBeGreaterThan(0);

    useAscensionStore.setState({ velocity: 0, blur: 0.8 });
    frame();
    expect(world.materials.far.uniforms.uBlur.value).toBe(0);
    expect(world.materials.mid.uniforms.uBlur.value).toBe(0);

    useAscensionStore.setState({ velocity: 1, blur: 0 });
    frame();
    expect(world.materials.far.uniforms.uBlur.value).toBe(0);
    expect(world.materials.mid.uniforms.uBlur.value).toBe(0);
  });

  it("applies the exact layer scroll to each layer's uScrollY uniform", () => {
    const world = mount();
    useAscensionStore.setState({ progress: 0.35, target: 0.35 });
    frame();
    expect(world.view.scrollY.far).not.toBe(world.view.scrollY.mid);
    expect(world.materials.far.uniforms.uScrollY.value).toBe(
      world.view.scrollY.far,
    );
    expect(world.materials.mid.uniforms.uScrollY.value).toBe(
      world.view.scrollY.mid,
    );
  });

  it("applies the same blur drive whether or not the cursor is active", () => {
    const world = mount();
    useAscensionStore.setState({ velocity: 1, blur: 0.6, blurBoost: 1 });

    frame();
    const without = {
      far: world.materials.far.uniforms.uBlur.value,
      mid: world.materials.mid.uniforms.uBlur.value,
    };

    spermPointer.x = 500;
    spermPointer.y = 400;
    spermPointer.active = true;
    frame();
    expect(world.materials.far.uniforms.uBlur.value).toBe(without.far);
    expect(world.materials.mid.uniforms.uBlur.value).toBe(without.mid);
  });
});
