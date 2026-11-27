/**
 * Characterization baseline for swimmer/racer behavior that the aquarium
 * restyle (white glowing racer, turn-lag tail, parallax depth) must not change:
 * the racer stays a MID-layer-sized swimmer, ambient swimmers stay unglowed
 * and untinted by default, MID stays the solid layer, and the shared swimmer
 * geometry/clock seams keep their shape.
 */
import type { IUniform } from "three";
import { describe, expect, it } from "vitest";
import {
  TAIL_REACH_FROM_HEAD,
  createSwimmerGeometry,
} from "../components/ascension/sperm/spermGeometry";
import {
  swimmerFragmentShader,
  swimmerVertexShader,
} from "../components/ascension/sperm/spermShaders";
import { createSpermWorld } from "../components/ascension/sperm/spermWorld";
import { MID_RACER_SIZE, midRacerCanvasPx } from "../components/race/MidRacer";
import { LAYER_CONFIGS } from "../lib/sperm/config";
import { SWIM_GLSL, TURN_LAG } from "../lib/sperm/worldgen";

type Uniforms = Record<string, IUniform>;

describe("swimmer camera parallax and turn lag (cover)", () => {
  it("keeps FAR slower than MID and both slower than the timeline rail (1x)", () => {
    expect(LAYER_CONFIGS.far.parallax).toBeGreaterThan(0);
    expect(LAYER_CONFIGS.far.parallax).toBeLessThan(LAYER_CONFIGS.mid.parallax);
    expect(LAYER_CONFIGS.mid.parallax).toBeLessThan(1);
    // Even at the maximum debug parallax strength (2) MID stays behind the rail.
    expect(LAYER_CONFIGS.mid.parallax * 2).toBeLessThan(1);
  });

  it("shares one bounded turn-lag function between path turn and the racer's turn-rate uniform", () => {
    expect(TURN_LAG.maxFraction).toBeGreaterThan(0);
    expect(TURN_LAG.maxFraction).toBeLessThanOrEqual(0.15);
    expect(SWIM_GLSL).toContain(
      "float turnLag(float s, float size, float turn)",
    );
    expect(swimmerVertexShader).toContain("uniform float uTurnRate;");
    expect(swimmerVertexShader).toContain("gPathTurn + uTurnRate");
    // Both tail edges use the lag so the ribbon stays continuous (the third
    // match would be the shared definition prepended from SWIM_GLSL).
    expect(swimmerVertexShader.match(/\+ turnLag\(/g)?.length).toBe(2);
  });

  it("gives ambient swimmers no glow and no racer turn-rate or tint by default", () => {
    const world = createSpermWorld({ far: 8, mid: 8 });
    try {
      for (const layer of ["far", "mid"] as const) {
        const u: Uniforms = world.materials[layer].uniforms;
        expect(u.uTintMix?.value ?? 0).toBe(0);
        expect(u.uTurnRate?.value ?? 0).toBe(0);
        expect(u.uGlow).toBeUndefined();
      }
    } finally {
      world.dispose();
    }
  });
});

describe("racer sizing (characterized baseline)", () => {
  it("keeps the racer inside the MID layer's swimmer size range", () => {
    expect(MID_RACER_SIZE).toBeGreaterThanOrEqual(LAYER_CONFIGS.mid.sizeMin);
    expect(MID_RACER_SIZE).toBeLessThanOrEqual(LAYER_CONFIGS.mid.sizeMax);
  });

  it("sizes the racer canvas to hold head-centred tail reach, growing with size", () => {
    const small = midRacerCanvasPx(70);
    const large = midRacerCanvasPx(140);
    expect(large).toBeGreaterThan(small);
    expect(Number.isInteger(small)).toBe(true);
    // Head centre is at the canvas middle, so half the canvas covers the tail.
    expect(midRacerCanvasPx(MID_RACER_SIZE) / 2).toBeGreaterThanOrEqual(
      TAIL_REACH_FROM_HEAD * MID_RACER_SIZE,
    );
  });
});

describe("ambient swimmer material (characterized baseline)", () => {
  it("keeps MID the solid layer and FAR the soft one", () => {
    const world = createSpermWorld({ far: 8, mid: 8 });
    try {
      const far: Uniforms = world.materials.far.uniforms;
      const mid: Uniforms = world.materials.mid.uniforms;
      expect(mid.uSolid.value).toBe(1);
      expect(far.uSolid.value).toBe(0);
    } finally {
      world.dispose();
    }
  });

  it("does not recolour ambient swimmers by default (tint mix is zero or absent)", () => {
    const world = createSpermWorld({ far: 8, mid: 8 });
    try {
      for (const layer of ["far", "mid"] as const) {
        const u: Uniforms = world.materials[layer].uniforms;
        const mix = u.uTintMix?.value ?? 0;
        expect(mix).toBe(0);
      }
    } finally {
      world.dispose();
    }
  });

  it("keeps the shared fragment shader's optional recolour gated on the mix uniform", () => {
    expect(swimmerFragmentShader).toContain("uniform float uTintMix;");
    expect(swimmerFragmentShader).toContain("if (uTintMix > 0.0)");
  });
});

describe("swimmer geometry (characterized baseline)", () => {
  it("builds an indexed mesh with positions for the head and tail", () => {
    const geometry = createSwimmerGeometry();
    try {
      expect(geometry.getAttribute("position").count).toBeGreaterThan(0);
      expect(geometry.getIndex()?.count ?? 0).toBeGreaterThan(0);
    } finally {
      geometry.dispose();
    }
  });
});
