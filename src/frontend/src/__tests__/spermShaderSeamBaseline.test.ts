/**
 * Characterization baseline for the swimmer shader/material seam.
 *
 * The upcoming wheel-smoothing change adds a velocity-driven blur uniform to
 * the swimmer material. These tests protect what must stay as it is when a
 * uniform is added: world-space scroll uniforms, the per-layer config reaching
 * the material, the cursor-attraction uniform (vec3, off by default), the
 * unchanged swimPose entry point, and the mesh set-up. They never pin the new
 * blur uniform, and they only check that the original uniforms still exist.
 */
import type { IUniform } from "three";
import { Vector2, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { ATTRACT_RADIUS_PX } from "../components/ascension/sperm/spermPointer";
import {
  swimmerFragmentShader,
  swimmerVertexShader,
} from "../components/ascension/sperm/spermShaders";
import { createSpermWorld } from "../components/ascension/sperm/spermWorld";
import { LAYER_CONFIGS } from "../lib/sperm/config";

type Uniforms = Record<string, IUniform>;

describe("swimmer material keeps its original uniforms (characterized baseline)", () => {
  it("declares scroll, swim/tail time, viewport, softness and cursor uniforms in the vertex shader", () => {
    for (const decl of [
      "uniform float uScrollY;",
      "uniform float uSwimTime;",
      "uniform float uTailTime;",
      "uniform float uPixelRatio;",
      "uniform vec2 uViewport;",
      "uniform float uSoftness;",
      "uniform vec3 uCursor;",
    ]) {
      expect(swimmerVertexShader).toContain(decl);
    }
  });

  it("keeps the fragment shader's softness, opacity and solid uniforms", () => {
    for (const decl of [
      "uniform float uSoftness;",
      "uniform float uOpacity;",
      "uniform float uSolid;",
    ]) {
      expect(swimmerFragmentShader).toContain(decl);
    }
  });

  it("still computes the pose with swimPose before applying the per-swimmer steering row (aF), with no cursor math left in the shader", () => {
    const poseAt = swimmerVertexShader.indexOf(
      "swimPose(aA, aB, aC, aE, uSwimTime)",
    );
    const gateAt = swimmerVertexShader.indexOf("if (aF.w > 0.5)");
    expect(poseAt).toBeGreaterThan(-1);
    expect(gateAt).toBeGreaterThan(poseAt);
    expect(swimmerVertexShader).toContain("attribute vec4 aF;");
    expect(swimmerVertexShader).not.toContain("steerPose");
    expect(swimmerVertexShader).not.toContain("if (uCursor.z > 0.001)");
    expect(swimmerVertexShader).toContain(
      `const float ATTRACT_RADIUS = ${ATTRACT_RADIUS_PX.toFixed(5)};`,
    );
  });

  it("creates every layer's material with the original uniforms at their rest values", () => {
    const world = createSpermWorld({ far: 8, mid: 8 });
    try {
      for (const layer of ["far", "mid"] as const) {
        const u: Uniforms = world.materials[layer].uniforms;
        expect(u.uScrollY.value).toBe(0);
        expect(u.uSwimTime.value).toBe(0);
        expect(u.uTailTime.value).toBe(0);
        expect(u.uPixelRatio.value).toBe(1);
        expect(u.uViewport.value).toBeInstanceOf(Vector2);
        // Cursor attraction starts disabled (strength z = 0) at the origin.
        expect(u.uCursor.value).toBeInstanceOf(Vector3);
        expect((u.uCursor.value as Vector3).toArray()).toEqual([0, 0, 0]);
        expect(u.uSoftness.value).toBe(LAYER_CONFIGS[layer].softness);
        expect(u.uOpacity.value).toBe(LAYER_CONFIGS[layer].opacity);
      }
    } finally {
      world.dispose();
    }
  });

  it("keeps one non-culled, transparent, depth-free mesh per layer ordered by layer index", () => {
    const world = createSpermWorld({ far: 8, mid: 8 });
    try {
      for (const layer of ["far", "mid"] as const) {
        const mesh = world.meshes[layer];
        const material = world.materials[layer];
        expect(mesh.frustumCulled).toBe(false);
        expect(mesh.renderOrder).toBe(LAYER_CONFIGS[layer].index);
        expect(material.transparent).toBe(true);
        expect(material.depthTest).toBe(false);
        expect(material.depthWrite).toBe(false);
      }
      expect(world.meshes.far.renderOrder).toBeLessThan(
        world.meshes.mid.renderOrder,
      );
    } finally {
      world.dispose();
    }
  });
});
