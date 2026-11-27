import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  swimmerFragmentShader,
  swimmerVertexShader,
} from "../components/ascension/sperm/spermShaders";
import {
  FAR_DRIFT_BOOST,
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

describe("swimmer shader has no motion blur", () => {
  it("neither declares nor uses a blur uniform in the vertex shader", () => {
    expect(swimmerVertexShader).not.toMatch(/\buBlur\b/);
    expect(swimmerVertexShader).not.toContain("sign(uBlur)");
  });

  it("applies the exact layer scroll to the swimmer position every frame, with no smear", () => {
    const scroll = swimmerVertexShader.indexOf("aA.y + pose.y + uScrollY");
    expect(scroll).toBeGreaterThan(-1);
    expect(swimmerVertexShader).toContain("uniform float uScrollY;");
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
    expect(LAYER_CONFIGS.far.parallax).toBe(0.2);
    expect(LAYER_CONFIGS.mid.parallax).toBe(0.45);
  });

  it("orders the scroll-axis depth FAR < NEAR (MID) < timeline rail (1x), so the biggest swimmers outrun the FAR layer", () => {
    // The timeline rail is the 1x reference on the scroll axis: the FAR layer
    // drifts slowest and the NEAR (MID) layer faster, both behind the rail.
    const RAIL = 1;
    expect(LAYER_CONFIGS.far.parallax).toBeLessThan(LAYER_CONFIGS.mid.parallax);
    expect(LAYER_CONFIGS.mid.parallax).toBeLessThan(RAIL);
    // The same ordering holds at the maximum debug parallax strength (2).
    expect(LAYER_CONFIGS.far.parallax * 2).toBeLessThan(
      LAYER_CONFIGS.mid.parallax * 2,
    );
    expect(LAYER_CONFIGS.mid.parallax * 2).toBeLessThan(RAIL);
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

    // mid moves 0.45x the timeline, far 0.2x.
    const delta = 0.002;
    expect(sync(world, 0.2 + delta)).toBe(false);
    const timelinePx = (0.2 + delta - 0.2) * trackLength(H);
    // FAR drifts FAR_DRIFT_BOOST x its configured parallax; MID is unchanged.
    const expectedFar =
      timelinePx * LAYER_CONFIGS.far.parallax * FAR_DRIFT_BOOST;
    expect(Math.abs(world.view.scrollY.far - packedFar)).toBeCloseTo(
      expectedFar,
      3,
    );
    expect(Math.abs(world.view.scrollY.mid - packedMid)).toBeCloseTo(
      timelinePx * LAYER_CONFIGS.mid.parallax,
      3,
    );
    // Depth order is preserved: background < FAR < MID < timeline rail (1x).
    expect(FAR_DRIFT_BOOST * LAYER_CONFIGS.far.parallax).toBeLessThan(
      LAYER_CONFIGS.mid.parallax,
    );
    expect(LAYER_CONFIGS.mid.parallax).toBeLessThan(1);
    // Nothing was re-packed and the signature ignores scroll.
    expect(world.packedScroll.far).toBe(packedFar);
    expect(world.signature).toEqual(signature);
  });

  it("re-packs once any layer has scrolled a quarter of the viewport since the last pack", () => {
    sync(world, 0.2);
    packAndUpload(world);
    const limit = 0.25 * H;

    // Just under on mid: 0.45 * 6400 * d < 200  =>  d < 0.0694
    expect(sync(world, 0.2 + 0.06)).toBe(false);
    // Over on mid (but far is still below its limit).
    expect(sync(world, 0.2 + 0.08)).toBe(true);
    expect(
      Math.abs(world.view.scrollY.far - world.packedScroll.far),
    ).toBeLessThan(limit);
    expect(
      Math.abs(world.view.scrollY.mid - world.packedScroll.mid),
    ).toBeGreaterThanOrEqual(limit);

    packAndUpload(world);
    expect(sync(world, 0.2 + 0.08)).toBe(false); // freshly packed here
    // Scrolling back by a quarter viewport is just as much of a trigger.
    expect(sync(world, 0.2 + 0.08 - 0.02)).toBe(false);
    expect(sync(world, 0.2 + 0.08 - 0.08)).toBe(true);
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

  it("keeps the same environmental swimmers (same world records) across a tab-transition scroll", () => {
    // Returning to JBBJ from a high MISSION/ERECTION progression must not
    // regenerate or reseed the swimmers: the same homes carry the same records,
    // only the layer scroll differs.
    sync(world, 0.9);
    packAndUpload(world);
    const before = new Map<string, number[]>();
    for (const layer of LAYER_NAMES) {
      for (let i = 0; i < (world.result?.counts[layer] ?? 0); i++) {
        const o = i * 20;
        const rec = Array.from(world.buffers[layer].subarray(o, o + 20));
        before.set(`${layer}|${rec[0]}|${rec[1]}`, rec);
      }
    }
    expect(before.size).toBeGreaterThan(0);

    // The short tab-transition shift: a small scroll back toward the JBBJ view.
    sync(world, 0.9 - 0.01);
    packAndUpload(world);
    let shared = 0;
    for (const layer of LAYER_NAMES) {
      for (let i = 0; i < (world.result?.counts[layer] ?? 0); i++) {
        const o = i * 20;
        const rec = Array.from(world.buffers[layer].subarray(o, o + 20));
        const prev = before.get(`${layer}|${rec[0]}|${rec[1]}`);
        if (!prev) continue;
        shared++;
        // The world record is byte-identical: no regeneration or reseeding.
        expect(rec).toEqual(prev);
      }
    }
    expect(shared).toBeGreaterThan(0);
  });
});
