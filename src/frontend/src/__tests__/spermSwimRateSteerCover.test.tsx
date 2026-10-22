/**
 * Cover for the swimmer speed / cursor change:
 *  - forward speed is the pre-cursor speed times SWIM_TIME_RATE (0.1, 1/20 of
 *    the previous 2), applied to the swim clock only;
 *  - the tail-wiggle clock runs at TAIL_TIME_RATE (0.5, half the previous rate);
 *  - the swim clock does not depend on the cursor being nearby;
 *  - cursor attraction is heading steering (steerPose), not a position pull.
 *
 * @react-three/fiber is stubbed (jsdom has no WebGL): the Canvas renders its
 * scene and the captured useFrame callback is invoked by hand with a faked
 * performance.now(). Real worlds and real three.js materials are used; this
 * checks the numbers handed to the shader, not what a GPU paints.
 */
import "@testing-library/jest-dom/vitest";
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  SWIM_TIME_RATE,
  TAIL_TIME_RATE,
  advanceSpermClock,
  spermClock,
} from "../components/ascension/sperm/spermClock";
import { ATTRACT_RADIUS_PX } from "../components/ascension/sperm/spermPointer";
import { swimmerVertexShader } from "../components/ascension/sperm/spermShaders";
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

/** Mounts the field, ticks once to start the clock, then once 50ms later. */
function swimDeltaOver50ms(): {
  swim: number;
  tail: number;
  world: SpermWorld;
} {
  render(<SpermField layers={["far", "mid"]} viewportHeight={800} />);
  const world = hoisted.worlds[hoisted.worlds.length - 1] as SpermWorld;
  expect(world).toBeDefined();
  frameAt(1000);
  const swim0 = spermClock.swim;
  const tail0 = spermClock.tail;
  frameAt(1050);
  return {
    swim: spermClock.swim - swim0,
    tail: spermClock.tail - tail0,
    world,
  };
}

beforeEach(() => {
  hoisted.frames.length = 0;
  hoisted.worlds.length = 0;
  spermClock.swim = 0;
  spermClock.tail = 0;
  spermClock.last = -1;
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

describe("swim clock rate (pure clock)", () => {
  it("pins SWIM_TIME_RATE at 0.1 (1/20 of the previous 2) and TAIL_TIME_RATE at 0.5", () => {
    expect(SWIM_TIME_RATE).toBe(0.1);
    expect(SWIM_TIME_RATE).toBeCloseTo(2 / 20, 12);
    expect(TAIL_TIME_RATE).toBe(0.5);
  });

  it("integrates the swim and tail clocks independently, each at its own rate", () => {
    spermClock.swim = 0;
    spermClock.tail = 0;
    spermClock.last = -1;
    advanceSpermClock(0, 1 * SWIM_TIME_RATE, 1 * TAIL_TIME_RATE);
    advanceSpermClock(50, 1 * SWIM_TIME_RATE, 1 * TAIL_TIME_RATE);
    expect(spermClock.swim).toBeCloseTo(0.05 * 0.1, 10);
    expect(spermClock.tail).toBeCloseTo(0.05 * 0.5, 10);
    expect(spermClock.swim / spermClock.tail).toBeCloseTo(
      SWIM_TIME_RATE / TAIL_TIME_RATE,
      10,
    );
  });
});

describe("SpermField feeds the swim clock at 0.1x and the tail clock at 0.5x", () => {
  it("advances swim time at SWIM_TIME_RATE x and tail time at TAIL_TIME_RATE x the configured speed", () => {
    const { swim, tail, world } = swimDeltaOver50ms();
    expect(swim).toBeCloseTo(0.05 * 1 * SWIM_TIME_RATE, 9);
    expect(tail).toBeCloseTo(0.05 * 1 * TAIL_TIME_RATE, 9);
    // The shader receives exactly the shared clock values.
    for (const layer of ["far", "mid"] as const) {
      expect(world.materials[layer].uniforms.uSwimTime.value).toBe(
        spermClock.swim,
      );
      expect(world.materials[layer].uniforms.uTailTime.value).toBe(
        spermClock.tail,
      );
    }
  });

  it("keeps speed proportional to the swimSpeed setting, and tail rate floored at 0.25", () => {
    useSpermSettings.setState({ swimSpeed: 2 });
    const fast = swimDeltaOver50ms();
    expect(fast.swim).toBeCloseTo(0.05 * 2 * SWIM_TIME_RATE, 9);
    expect(fast.tail).toBeCloseTo(0.05 * 2 * TAIL_TIME_RATE, 9);
    cleanup();

    hoisted.frames.length = 0;
    hoisted.worlds.length = 0;
    spermClock.swim = 0;
    spermClock.tail = 0;
    spermClock.last = -1;
    useSpermSettings.setState({ swimSpeed: 0 });
    const still = swimDeltaOver50ms();
    expect(still.swim).toBe(0);
    expect(still.tail).toBeCloseTo(0.05 * 0.25 * TAIL_TIME_RATE, 9);
  });

  it("freezes both clocks when paused", () => {
    useSpermSettings.setState({ paused: true });
    const { swim, tail } = swimDeltaOver50ms();
    expect(swim).toBe(0);
    expect(tail).toBe(0);
  });

  it("swims at the same speed with and without the cursor nearby", () => {
    const without = swimDeltaOver50ms();
    cleanup();

    hoisted.frames.length = 0;
    hoisted.worlds.length = 0;
    spermClock.swim = 0;
    spermClock.tail = 0;
    spermClock.last = -1;
    // Cursor well inside the attraction radius of the view centre.
    spermPointer.x = 500;
    spermPointer.y = 400;
    spermPointer.active = true;
    const withCursor = swimDeltaOver50ms();

    // The cursor really was engaged for this run (strength > 0)...
    expect(
      withCursor.world.materials.far.uniforms.uCursor.value.z,
    ).toBeGreaterThan(0);
    // ...and still the clock, and so every swimmer's path speed, is unchanged.
    expect(withCursor.swim).toBeCloseTo(without.swim, 12);
    expect(withCursor.tail).toBeCloseTo(without.tail, 12);
    expect(withCursor.swim).toBeCloseTo(0.05 * SWIM_TIME_RATE, 9);
  });
});

describe("cursor attraction is heading steering, not a position pull", () => {
  it("keeps the 300px attraction radius", () => {
    expect(ATTRACT_RADIUS_PX).toBe(300);
    expect(swimmerVertexShader).toContain(
      `const float ATTRACT_RADIUS = ${ATTRACT_RADIUS_PX.toFixed(5)};`,
    );
  });

  it("no longer contains the old attractOffset position pull", () => {
    expect(swimmerVertexShader).not.toContain("attractOffset");
  });

  it("takes steering from the per-swimmer aF row, applied after swimPose; the stateless steerPose is gone", () => {
    expect(swimmerVertexShader).not.toContain("steerPose");
    expect(swimmerVertexShader).toContain("attribute vec4 aF;");
    const poseAt = swimmerVertexShader.indexOf(
      "swimPose(aA, aB, aC, aE, uSwimTime)",
    );
    const gateAt = swimmerVertexShader.indexOf("if (aF.w > 0.5)");
    expect(poseAt).toBeGreaterThan(-1);
    expect(gateAt).toBeGreaterThan(poseAt);
    // Steering row = (dx, dy, heading offset, active): displacement is the
    // CPU-integrated offset, and the head orientation turns with it.
    expect(swimmerVertexShader).toContain("pose.xy += aF.xy;");
    expect(swimmerVertexShader).toContain("pose.z += aF.z;");
  });

  it("never reads the cursor uniform for position: the vertex main() body has no uCursor term", () => {
    const start = swimmerVertexShader.indexOf("void main()");
    const body = swimmerVertexShader.slice(start);
    expect(start).toBeGreaterThan(-1);
    expect(body).not.toContain("uCursor");
    // No term moves a swimmer straight toward the cursor.
    expect(body).not.toMatch(/mix\(\s*pose/);
  });
});
