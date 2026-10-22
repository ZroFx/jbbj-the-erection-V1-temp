/**
 * Characterization for the swimmer speed / tail-wiggle retune.
 *
 * The retune intentionally changes two constants: SWIM_TIME_RATE (2 -> 0.1) and
 * the tail clock rate (halved). This file therefore never asserts either
 * absolute value. It protects what must stay the same, expressed as ratios
 * between runs so it holds before and after the retune:
 *  - both clocks stay proportional to the swimSpeed setting;
 *  - the tail rate keeps its 0.25 floor relative to swimSpeed 1;
 *  - swim time is zero at swimSpeed 0, and both clocks freeze when paused;
 *  - cursor proximity never changes either clock (attraction is direction only);
 *  - both layer materials receive the single shared clock;
 *  - the shared clock integrator is linear in its rates and caps stalls.
 *
 * @react-three/fiber is stubbed (jsdom has no WebGL): the captured useFrame
 * callback is invoked by hand with a faked performance.now(). This checks the
 * numbers handed to the shader, not what a GPU paints.
 */
import "@testing-library/jest-dom/vitest";
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  advanceSpermClock,
  spermClock,
} from "../components/ascension/sperm/spermClock";
import type { SpermWorld } from "../components/ascension/sperm/spermWorld";
import { resetSceneReady } from "../lib/ascension/sceneReady";
import { useSpermSettings } from "../lib/sperm/spermSettings";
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

let nowMs = 0;

function frameAt(ms: number) {
  nowMs = ms;
  const cb = hoisted.frames[hoisted.frames.length - 1] as FrameCb;
  expect(cb).toBeTypeOf("function");
  act(() => cb({}, 1 / 60));
}

function resetClock() {
  hoisted.frames.length = 0;
  hoisted.worlds.length = 0;
  spermClock.swim = 0;
  spermClock.tail = 0;
  spermClock.last = -1;
}

/** Mounts the field, ticks once to start the clock, then once 50ms later. */
function clockDeltaOver50ms(): {
  swim: number;
  tail: number;
  world: SpermWorld;
} {
  resetClock();
  render(<SpermField layers={["far", "mid"]} viewportHeight={800} />);
  const world = hoisted.worlds[hoisted.worlds.length - 1] as SpermWorld;
  expect(world).toBeDefined();
  frameAt(1000);
  const swim0 = spermClock.swim;
  const tail0 = spermClock.tail;
  frameAt(1050);
  const result = {
    swim: spermClock.swim - swim0,
    tail: spermClock.tail - tail0,
    world,
  };
  cleanup();
  return result;
}

beforeEach(() => {
  resetClock();
  nowMs = 0;
  vi.spyOn(performance, "now").mockImplementation(() => nowMs);
  stubMedia();
  resetAscensionStore();
  resetSceneReady();
  useSpermSettings.setState({ swimSpeed: 1, paused: false });
  spermPointer.x = 0;
  spermPointer.y = 0;
  spermPointer.active = false;
});
afterEach(() => {
  cleanup();
  resetSceneReady();
  vi.restoreAllMocks();
  useSpermSettings.setState({ swimSpeed: 1, paused: false });
});

describe("SpermField clock feed (rate-agnostic)", () => {
  it("advances both clocks forward at a positive rate", () => {
    const { swim, tail } = clockDeltaOver50ms();
    expect(swim).toBeGreaterThan(0);
    expect(tail).toBeGreaterThan(0);
  });

  it("keeps both clocks proportional to the swimSpeed setting", () => {
    const base = clockDeltaOver50ms();
    useSpermSettings.setState({ swimSpeed: 2 });
    const fast = clockDeltaOver50ms();
    expect(fast.swim / base.swim).toBeCloseTo(2, 9);
    expect(fast.tail / base.tail).toBeCloseTo(2, 9);
  });

  it("stops the swim clock at swimSpeed 0 while the tail clock keeps a 0.25 floor", () => {
    const base = clockDeltaOver50ms();
    useSpermSettings.setState({ swimSpeed: 0 });
    const still = clockDeltaOver50ms();
    expect(still.swim).toBe(0);
    expect(still.tail / base.tail).toBeCloseTo(0.25, 9);
  });

  it("freezes both clocks when paused", () => {
    useSpermSettings.setState({ paused: true });
    const { swim, tail } = clockDeltaOver50ms();
    expect(swim).toBe(0);
    expect(tail).toBe(0);
  });

  it("is unaffected by cursor proximity: attraction steers heading, never speed", () => {
    const without = clockDeltaOver50ms();

    spermPointer.x = 500;
    spermPointer.y = 400;
    spermPointer.active = true;
    const withCursor = clockDeltaOver50ms();

    // The cursor really was engaged for this run (strength > 0)...
    expect(
      withCursor.world.materials.far.uniforms.uCursor.value.z,
    ).toBeGreaterThan(0);
    // ...and neither clock moved differently.
    expect(withCursor.swim).toBeCloseTo(without.swim, 12);
    expect(withCursor.tail).toBeCloseTo(without.tail, 12);
  });

  it("hands the one shared clock to both layer materials", () => {
    resetClock();
    render(<SpermField layers={["far", "mid"]} viewportHeight={800} />);
    const world = hoisted.worlds[hoisted.worlds.length - 1] as SpermWorld;
    frameAt(1000);
    frameAt(1050);
    for (const layer of ["far", "mid"] as const) {
      expect(world.materials[layer].uniforms.uSwimTime.value).toBe(
        spermClock.swim,
      );
      expect(world.materials[layer].uniforms.uTailTime.value).toBe(
        spermClock.tail,
      );
    }
  });
});

describe("advanceSpermClock integrator (rate-agnostic)", () => {
  it("is linear in each rate and independent between the two clocks", () => {
    resetClock();
    advanceSpermClock(0, 0.1, 0.5);
    advanceSpermClock(100, 0.1, 0.5);
    const swimSlow = spermClock.swim;
    const tailSlow = spermClock.tail;

    resetClock();
    advanceSpermClock(0, 2, 1);
    advanceSpermClock(100, 2, 1);
    expect(spermClock.swim / swimSlow).toBeCloseTo(20, 9);
    expect(spermClock.tail / tailSlow).toBeCloseTo(2, 9);
  });

  it("caps a long stall at 0.1 wall-seconds regardless of rate", () => {
    resetClock();
    advanceSpermClock(0, 0.1, 0.5);
    advanceSpermClock(60_000, 0.1, 0.5);
    expect(spermClock.swim).toBeCloseTo(0.1 * 0.1, 10);
    expect(spermClock.tail).toBeCloseTo(0.1 * 0.5, 10);
  });
});
