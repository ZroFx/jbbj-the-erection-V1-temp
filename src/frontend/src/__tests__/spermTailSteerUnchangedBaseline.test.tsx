/**
 * Characterization baseline for the "tail wiggle slower (far 1/10, mid 1/3) /
 * cursor steers heading only" change.
 *
 * Deliberately NOT pinned (they change on purpose): the tailFreq ranges
 * themselves, the tail clock scale, and the shader text of steerPose (how the
 * displacement is applied). Everything is expressed relative to the config so
 * it holds before and after the retune.
 *
 * Protected here:
 *  - the tail-frequency draw keeps its place in the per-swimmer rng stream and
 *    its uniform spread across the configured range (only the range moves);
 *  - swim paths never depend on the tail frequency;
 *  - the shader still evaluates the tail from uTailTime with the instance
 *    attributes, and the cursor block stays gated on uCursor.z;
 *  - SpermField's cursor wiring: the layer-space cursor uniform (pointer minus
 *    canvas origin minus layer scroll, plus eased strength), strength 0 with no
 *    cursor, and the 300px-class radius that selects "reacting" swimmers
 *    (published as attractedCount), with no effect on the clocks.
 *
 * @react-three/fiber is stubbed (jsdom has no WebGL): the captured useFrame
 * callback is invoked by hand. This checks the numbers handed to the shader,
 * not what a GPU paints.
 */
import "@testing-library/jest-dom/vitest";
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { spermClock } from "../components/ascension/sperm/spermClock";
import {
  ATTRACT_RADIUS_PX,
  spermPointer,
} from "../components/ascension/sperm/spermPointer";
import { swimmerVertexShader } from "../components/ascension/sperm/spermShaders";
import type { SpermWorld } from "../components/ascension/sperm/spermWorld";
import { resetSceneReady } from "../lib/ascension/sceneReady";
import { useAscensionStore } from "../lib/ascension/store";
import {
  DEFAULT_WORLD_SEED,
  FIELD,
  FIELD_COUNT,
  LAYER_CONFIGS,
  LAYER_NAMES,
  type LayerName,
} from "../lib/sperm/config";
import { hashInts, mulberry32 } from "../lib/sperm/rng";
import { useSpermSettings } from "../lib/sperm/spermSettings";
import {
  type SwimPose,
  generateChunk,
  swimPose,
  swimPosePacked,
} from "../lib/sperm/worldgen";
import { resetAscensionStore } from "./testUtils";

type FrameCb = (state: unknown, delta: number) => void;

const hoisted = vi.hoisted(() => ({
  frames: [] as Array<(state: unknown, delta: number) => void>,
  worlds: [] as unknown[],
  rect: { left: 20, top: 10, width: 1000, height: 800 },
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
          getBoundingClientRect: () => hoisted.rect as DOMRect,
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

const WORLD = { seed: DEFAULT_WORLD_SEED };
const LAYERS: readonly LayerName[] = ["far", "mid"];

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

function mountField(): SpermWorld {
  render(<SpermField layers={["far", "mid"]} viewportHeight={800} />);
  const world = hoisted.worlds[hoisted.worlds.length - 1] as SpermWorld;
  expect(world).toBeDefined();
  return world;
}

beforeEach(() => {
  hoisted.frames.length = 0;
  hoisted.worlds.length = 0;
  hoisted.rect = { left: 20, top: 10, width: 1000, height: 800 };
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
  resetAscensionStore();
  vi.restoreAllMocks();
  useSpermSettings.setState({ swimSpeed: 1, paused: false });
});

describe("tail frequency draw is range-agnostic", () => {
  it("keeps the tailFreq draw in the same rng slot, uniformly spread over whatever range the layer configures", () => {
    for (const layer of LAYERS) {
      const c = LAYER_CONFIGS[layer];
      let lo = 1;
      let hi = 0;
      for (const [cx, cy] of [
        [0, 0],
        [-3, 4],
      ] as const) {
        const chunk = generateChunk(layer, cx, cy, WORLD);
        const chunkSeed = hashInts(WORLD.seed, c.index, chunk.cx, chunk.cy);
        for (let i = 0; i < chunk.count; i++) {
          const rng = mulberry32(hashInts(chunkSeed, i, 0x5a17));
          // homeX, homeY, size, heading, speed, radius, turn, phase, phase2, amp1
          for (let k = 0; k < 10; k++) rng();
          const u = rng();
          const freq = chunk.fields[FIELD.tailFreq * chunk.capacity + i];
          const fraction =
            (freq - c.tailFreqMin) / (c.tailFreqMax - c.tailFreqMin);
          expect(fraction, `${layer}@${i}`).toBeCloseTo(u, 3);
          lo = Math.min(lo, fraction);
          hi = Math.max(hi, fraction);
        }
      }
      expect(lo, layer).toBeLessThan(0.1);
      expect(hi, layer).toBeGreaterThan(0.9);
    }
  });

  it("never lets the tail frequency influence a swim path (pose is independent of tailFreq)", () => {
    for (const layer of LAYERS) {
      const chunk = generateChunk(layer, 1, 1, WORLD);
      const altered = {
        ...chunk,
        fields: new Float32Array(chunk.fields),
      };
      for (let i = 0; i < chunk.count; i++) {
        altered.fields[FIELD.tailFreq * chunk.capacity + i] *= 0.1;
      }
      const a: SwimPose = { x: 0, y: 0, heading: 0 };
      const b: SwimPose = { x: 0, y: 0, heading: 0 };
      for (let i = 0; i < Math.min(chunk.count, 30); i++) {
        for (const t of [0, 4.2, 91.7]) {
          swimPose(chunk, i, t, a);
          swimPose(altered, i, t, b);
          expect(b).toEqual(a);
        }
      }
    }
  });
});

describe("shader tail and cursor-gate seams", () => {
  it("evaluates the tail from the tail clock and the instance attributes, and keeps the swim clock for the path", () => {
    expect(swimmerVertexShader).toContain("uniform float uTailTime;");
    expect(swimmerVertexShader).toContain(
      "tailLateral(s, uTailTime, aA, aB, aC)",
    );
    expect(swimmerVertexShader).toContain(
      "tailLateral(s2, uTailTime, aA, aB, aC)",
    );
    expect(swimmerVertexShader).toContain(
      "swimPose(aA, aB, aC, aE, uSwimTime)",
    );
  });

  it("applies the per-swimmer steering row only when it is active, after the unmodified swimPose", () => {
    const poseAt = swimmerVertexShader.indexOf(
      "swimPose(aA, aB, aC, aE, uSwimTime)",
    );
    const gateAt = swimmerVertexShader.indexOf("if (aF.w > 0.5)");
    expect(poseAt).toBeGreaterThan(-1);
    expect(gateAt).toBeGreaterThan(poseAt);
    // The steering row is applied as a plain offset + heading add-on.
    expect(swimmerVertexShader).toContain("pose.xy += aF.xy;");
    expect(swimmerVertexShader).toContain("pose.z += aF.z;");
    // The cursor uniform stays declared as part of the wiring contract.
    expect(swimmerVertexShader).toContain("uniform vec3 uCursor;");
  });
});

describe("SpermField cursor wiring (layer-space uniform, strength, reach)", () => {
  it("leaves the cursor strength at 0 and counts nobody when no cursor is active", () => {
    const world = mountField();
    frameAt(1000);
    frameAt(1300);
    for (const layer of LAYERS) {
      expect(world.materials[layer].uniforms.uCursor.value.z).toBe(0);
    }
    expect(useAscensionStore.getState().attractedCount).toBe(0);
  });

  it("hands each layer the cursor in its own layer space (pointer - canvas origin - layer scroll) with eased strength", () => {
    useAscensionStore.setState({ progress: 0.3 });
    spermPointer.x = 500;
    spermPointer.y = 400;
    spermPointer.active = true;
    const world = mountField();
    frameAt(1000);
    expect(world.view.scrollY.far).not.toBe(world.view.scrollY.mid);
    for (const layer of LAYERS) {
      const cursor = world.materials[layer].uniforms.uCursor.value;
      expect(cursor.x, layer).toBeCloseTo(500 - hoisted.rect.left, 9);
      expect(cursor.y, layer).toBeCloseTo(
        400 - hoisted.rect.top - world.view.scrollY[layer],
        9,
      );
      expect(cursor.z, layer).toBeGreaterThan(0);
      expect(cursor.z, layer).toBeLessThanOrEqual(1);
    }
    // Strength keeps easing toward 1 while the cursor stays.
    const first = world.materials.far.uniforms.uCursor.value.z;
    for (let k = 1; k <= 40; k++) frameAt(1000 + k * 50);
    expect(world.materials.far.uniforms.uCursor.value.z).toBeGreaterThan(first);
    expect(world.materials.far.uniforms.uCursor.value.z).toBeLessThanOrEqual(1);
  });

  it("selects reacting swimmers by distance to the cursor within the attraction radius and publishes the count", () => {
    const world = mountField();
    // Aim the cursor at a real far swimmer (screen = world + layer scroll).
    const probe: SwimPose = { x: 0, y: 0, heading: 0 };
    swimPosePacked(world.buffers.far, 0, 0, probe);
    spermPointer.x = probe.x + hoisted.rect.left;
    spermPointer.y = probe.y + world.view.scrollY.far + hoisted.rect.top;
    spermPointer.active = true;
    frameAt(1000);

    const cursorX = spermPointer.x - hoisted.rect.left;
    let expected = 0;
    let total = 0;
    const r2 = ATTRACT_RADIUS_PX * ATTRACT_RADIUS_PX;
    const pose: SwimPose = { x: 0, y: 0, heading: 0 };
    const result = world.result;
    expect(result).not.toBeNull();
    for (const layer of LAYER_NAMES) {
      const cursorY =
        spermPointer.y - hoisted.rect.top - world.view.scrollY[layer];
      const n = Math.min(
        result?.counts[layer] ?? 0,
        Math.floor(world.buffers[layer].length / FIELD_COUNT),
      );
      total += n;
      for (let i = 0; i < n; i++) {
        swimPosePacked(world.buffers[layer], i, spermClock.swim, pose);
        const dx = pose.x - cursorX;
        const dy = pose.y - cursorY;
        if (dx * dx + dy * dy <= r2) expected++;
      }
    }
    expect(expected).toBeGreaterThan(0);
    expect(expected).toBeLessThan(total);
    expect(useAscensionStore.getState().attractedCount).toBe(expected);
  });

  it("feeds the cursor into per-swimmer steering state: nobody steered without a cursor, only nearby swimmers with one, rows mirrored to aF", () => {
    const idle = mountField();
    frameAt(1000);
    frameAt(1300);
    for (const layer of LAYERS) {
      expect(idle.steer[layer].states.size, layer).toBe(0);
    }
    cleanup();
    hoisted.frames.length = 0;
    hoisted.worlds.length = 0;
    spermClock.swim = 0;
    spermClock.tail = 0;
    spermClock.last = -1;

    const world = mountField();
    const probe: SwimPose = { x: 0, y: 0, heading: 0 };
    swimPosePacked(world.buffers.far, 0, 0, probe);
    spermPointer.x = probe.x + hoisted.rect.left;
    spermPointer.y = probe.y + world.view.scrollY.far + hoisted.rect.top;
    spermPointer.active = true;
    for (let k = 0; k < 20; k++) frameAt(1000 + k * 50);

    const far = world.steer.far;
    const total = world.result?.counts.far ?? 0;
    expect(far.states.size).toBeGreaterThan(0);
    expect(far.states.size).toBeLessThan(total);
    // The uploaded attribute is the steering layer's own row buffer, and
    // every steered swimmer's row is flagged active.
    expect(world.steerAttrs.far.array).toBe(far.data);
    let active = 0;
    for (let i = 0; i < total; i++) active += far.data[i * 4 + 3];
    expect(active).toBeGreaterThan(0);
    expect(active).toBeLessThanOrEqual(far.states.size);
  });

  it("counts nobody when the cursor is far outside the attraction radius of every swimmer", () => {
    spermPointer.x = -100_000;
    spermPointer.y = -100_000;
    spermPointer.active = true;
    mountField();
    frameAt(1000);
    expect(useAscensionStore.getState().attractedCount).toBe(0);
  });

  it("moves neither the swim clock nor the tail clock when the cursor is present (no speed change)", () => {
    mountField();
    frameAt(1000);
    frameAt(1050);
    const swimWithout = spermClock.swim;
    const tailWithout = spermClock.tail;
    cleanup();

    hoisted.frames.length = 0;
    hoisted.worlds.length = 0;
    spermClock.swim = 0;
    spermClock.tail = 0;
    spermClock.last = -1;
    spermPointer.x = 500;
    spermPointer.y = 400;
    spermPointer.active = true;
    mountField();
    frameAt(1000);
    frameAt(1050);
    expect(spermClock.swim).toBeCloseTo(swimWithout, 12);
    expect(spermClock.tail).toBeCloseTo(tailWithout, 12);
  });
});

describe("far and mid tail config stays ordered and positive", () => {
  it("keeps a positive, ordered frequency range per layer", () => {
    for (const layer of LAYERS) {
      const c = LAYER_CONFIGS[layer];
      expect(c.tailFreqMin, layer).toBeGreaterThan(0);
      expect(c.tailFreqMax, layer).toBeGreaterThan(c.tailFreqMin);
    }
  });
});
