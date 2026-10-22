import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  swimmerFragmentShader,
  swimmerVertexShader,
} from "../components/ascension/sperm/spermShaders";
import {
  type SpermWorld,
  createSpermWorld,
  packAndUpload,
  syncView,
} from "../components/ascension/sperm/spermWorld";
import { ASCENSION_CONFIG as C } from "../lib/ascension/config";
import { trackLength } from "../lib/ascension/scale";
import { computeQuality } from "../lib/sperm/chunkManager";
import {
  LAYER_CONFIGS,
  LAYER_NAMES,
  REPACK_SWIM_SECONDS,
} from "../lib/sperm/config";
import { useSpermSettings } from "../lib/sperm/spermSettings";

/**
 * Cover for the swimmer layer's scroll handling: signed uBlur uniform that is
 * skipped at 0, exact scrollY applied in the shader, and packing against a
 * padded view that re-packs only after a quarter-viewport of scroll or the
 * swim-time cadence. Shader checks are on source text (jsdom cannot run GLSL);
 * world checks run the real pure packing code. No GPU or canvas is involved.
 */

const W = 1000;
const H = 800;

const quality = computeQuality({
  width: W,
  height: H,
  isMobile: false,
  reducedMotion: false,
  deviceMemory: 8,
});

function sync(world: SpermWorld, progress: number, swimTime = 0): boolean {
  return syncView(
    world,
    W,
    H,
    H,
    progress,
    useSpermSettings.getState(),
    quality,
    swimTime,
  );
}

describe("swimmer shader blur uniform", () => {
  it("declares a signed uBlur and applies it only inside an `if (uBlur != 0.0)` guard", () => {
    expect(swimmerVertexShader).toContain("uniform float uBlur;");
    const guard = swimmerVertexShader.indexOf("if (uBlur != 0.0) {");
    expect(guard).toBeGreaterThan(-1);
    const end = swimmerVertexShader.indexOf("\n  }\n", guard);
    expect(end).toBeGreaterThan(guard);

    const uses = [...swimmerVertexShader.matchAll(/\buBlur\b/g)].map(
      (m) => m.index as number,
    );
    const decl =
      swimmerVertexShader.indexOf("uniform float uBlur;") +
      "uniform float ".length;
    for (const at of uses) {
      if (at === decl) continue; // the declaration
      expect(at).toBeGreaterThanOrEqual(guard);
      expect(at).toBeLessThan(end);
    }
    // Uses the sign of the uniform (direction) rather than a fixed direction.
    expect(swimmerVertexShader.slice(guard, end)).toContain("sign(uBlur)");
  });

  it("applies the exact layer scroll to the swimmer every frame, before any smear", () => {
    const scroll = swimmerVertexShader.indexOf("aA.y + pose.y + uScrollY");
    const guard = swimmerVertexShader.indexOf("if (uBlur != 0.0)");
    expect(scroll).toBeGreaterThan(-1);
    expect(guard).toBeGreaterThan(scroll);
  });

  it("does not touch the fragment shader's solid/opacity behaviour for blur", () => {
    expect(swimmerFragmentShader).not.toMatch(/\buBlur\b/);
    expect(swimmerFragmentShader).toContain("uniform float uSolid;");
    expect(swimmerFragmentShader).toContain(
      "mix(0.82 + 0.18 * smoothstep(0.2, 1.0, dd), 1.0, uSolid)",
    );
  });

  it("creates every layer with uBlur at rest (0), and keeps uSolid far 0 / mid 1", () => {
    const world = createSpermWorld({ far: 8, mid: 8 });
    try {
      for (const layer of LAYER_NAMES) {
        expect(world.materials[layer].uniforms.uBlur.value).toBe(0);
      }
      expect(world.materials.far.uniforms.uSolid.value).toBe(0);
      expect(world.materials.mid.uniforms.uSolid.value).toBe(1);
    } finally {
      world.dispose();
    }
  });

  it("keeps positive swimmer blur strengths (magnitudes are retunable) and the unchanged parallax multipliers", () => {
    expect(C.swimmerBlurPx.far).toBeGreaterThan(0);
    expect(C.swimmerBlurPx.mid).toBeGreaterThan(0);
    expect(LAYER_CONFIGS.far.parallax).toBe(1);
    expect(LAYER_CONFIGS.mid.parallax).toBe(7);
  });
});

describe("swimmer packing against a padded view", () => {
  let world!: SpermWorld;

  beforeEach(() => {
    useSpermSettings.setState({ parallaxStrength: 1 });
    world = createSpermWorld({ far: 600, mid: 600 });
    world.signature = [];
  });
  afterEach(() => world.dispose());

  it("packs a view padded by half a viewport above and below, leaving the real view untouched", () => {
    expect(sync(world, 0.2)).toBe(true); // never packed yet
    packAndUpload(world);
    expect(world.view.height).toBe(H);
    expect(world.packView.height).toBe(H + 2 * (0.5 * H));
    for (const layer of LAYER_NAMES) {
      expect(world.packView.scrollY[layer]).toBeCloseTo(
        world.view.scrollY[layer] + 0.5 * H,
        6,
      );
      expect(world.packedScroll[layer]).toBe(world.view.scrollY[layer]);
    }
    expect(world.result).not.toBeNull();
    expect(world.result?.counts.far).toBeGreaterThan(0);
    expect(world.result?.counts.mid).toBeGreaterThan(0);
  });

  it("does not re-pack for small scrolls but still tracks the exact scroll in view.scrollY", () => {
    sync(world, 0.2);
    packAndUpload(world);
    const packedFar = world.packedScroll.far;
    const packedMid = world.packedScroll.mid;
    const signature = [...world.signature];

    // mid moves 7x faster than the timeline: this is ~90px on mid, ~13px on far.
    const delta = 0.002;
    expect(sync(world, 0.2 + delta)).toBe(false);
    const expectedFar =
      (0.2 + delta - 0.2) * trackLength(H) * LAYER_CONFIGS.far.parallax;
    expect(Math.abs(world.view.scrollY.far - packedFar)).toBeCloseTo(
      expectedFar,
      3,
    );
    expect(Math.abs(world.view.scrollY.mid - packedMid)).toBeCloseTo(
      expectedFar * LAYER_CONFIGS.mid.parallax,
      3,
    );
    // Nothing was re-packed and the signature ignores scroll.
    expect(world.packedScroll.far).toBe(packedFar);
    expect(world.signature).toEqual(signature);
  });

  it("re-packs once any layer has scrolled a quarter of the viewport since the last pack", () => {
    sync(world, 0.2);
    packAndUpload(world);
    const limit = 0.25 * H;

    // Just under on mid: 7 * 6400 * d < 200  =>  d < 0.00446
    expect(sync(world, 0.2 + 0.004)).toBe(false);
    // Over on mid (but far is still below its limit).
    expect(sync(world, 0.2 + 0.006)).toBe(true);
    expect(
      Math.abs(world.view.scrollY.far - world.packedScroll.far),
    ).toBeLessThan(limit);
    expect(
      Math.abs(world.view.scrollY.mid - world.packedScroll.mid),
    ).toBeGreaterThanOrEqual(limit);

    packAndUpload(world);
    expect(sync(world, 0.2 + 0.006)).toBe(false); // freshly packed here
    // Scrolling back by a quarter viewport is just as much of a trigger.
    expect(sync(world, 0.2 + 0.006 - 0.002)).toBe(false);
    expect(sync(world, 0.2 + 0.006 - 0.006)).toBe(true);
  });

  it("keeps the signature free of scroll but sensitive to size and density", () => {
    sync(world, 0.1);
    packAndUpload(world);
    const before = [...world.signature];
    sync(world, 0.9);
    expect(world.signature).toEqual(before);
    expect(
      syncView(
        world,
        W + 50,
        H,
        H,
        0.9,
        useSpermSettings.getState(),
        quality,
        0,
      ),
    ).toBe(true);
    expect(world.signature).not.toEqual(before);
  });

  it("re-packs on the swim-time cadence even without any scroll", () => {
    sync(world, 0.2, 0);
    packAndUpload(world);
    expect(REPACK_SWIM_SECONDS).toBe(0.25);
    expect(sync(world, 0.2, REPACK_SWIM_SECONDS - 0.01)).toBe(false);
    expect(sync(world, 0.2, REPACK_SWIM_SECONDS)).toBe(true);
    packAndUpload(world);
    expect(world.packedSwimTime).toBe(REPACK_SWIM_SECONDS);
    expect(sync(world, 0.2, REPACK_SWIM_SECONDS + 0.1)).toBe(false);
  });
});
