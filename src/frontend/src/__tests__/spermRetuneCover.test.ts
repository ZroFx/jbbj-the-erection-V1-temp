/**
 * Cover for the swimmer retune: 3x travel speed (path radius 3x so turn rate is
 * unchanged), ~3x tail frequency, the near layer removed entirely (only far and
 * mid remain), retuned populations, and stronger stateless far-layer schooling.
 */
import { describe, expect, it } from "vitest";
import { createSwimmerGeometry } from "../components/ascension/sperm/spermGeometry";
import { swimmerFragmentShader } from "../components/ascension/sperm/spermShaders";
import { computeQuality, createPackedBuffers } from "../lib/sperm/chunkManager";
import {
  DEFAULT_WORLD_SEED,
  FIELD,
  LAYER_CONFIGS,
  LAYER_NAMES,
  type LayerName,
  PATH_EXTENT_FACTOR,
  SCHOOL_CELL,
  SCHOOL_CELL_LARGE,
} from "../lib/sperm/config";
import { generateChunk } from "../lib/sperm/worldgen";

const WORLD = { seed: DEFAULT_WORLD_SEED };

type Chunk = ReturnType<typeof generateChunk>;

function fieldOf(chunk: Chunk, f: number, i: number): number {
  return chunk.fields[f * chunk.capacity + i];
}

/**
 * Retuned (3x) ranges. The pre-retune ranges were exactly one third of these
 * (far speed 60-140 / radius 350-750, mid 120-260 / 600-1100), so max
 * |curveRate| = speedMax / radiusMin is unchanged.
 */
const NEW = {
  far: { speed: [180, 420], radius: [1050, 2250] },
  mid: { speed: [360, 780], radius: [1800, 3300] },
} as const;
const OLD = {
  far: { speed: [60, 140], radius: [350, 750] },
  mid: { speed: [120, 260], radius: [600, 1100] },
} as const;

interface Swimmer {
  x: number;
  y: number;
  heading: number;
  turn: number;
}

function swimmersOf(layer: LayerName, range: number): Swimmer[] {
  const out: Swimmer[] = [];
  for (let cx = -range; cx <= range; cx++) {
    for (let cy = -range; cy <= range; cy++) {
      const chunk = generateChunk(layer, cx, cy, WORLD);
      for (let i = 0; i < chunk.count; i++) {
        out.push({
          x: fieldOf(chunk, FIELD.homeX, i),
          y: fieldOf(chunk, FIELD.homeY, i),
          heading: fieldOf(chunk, FIELD.heading, i),
          turn: Math.sign(fieldOf(chunk, FIELD.curveRate, i)),
        });
      }
    }
  }
  return out;
}

function within(all: Swimmer[], x: number, y: number, r: number): Swimmer[] {
  return all.filter((s) => (s.x - x) ** 2 + (s.y - y) ** 2 <= r * r);
}

/** Mean resultant length (0 = uniformly scattered, 1 = identical) and mean angle. */
function resultant(items: Swimmer[]): { length: number; angle: number } {
  let sx = 0;
  let sy = 0;
  for (const s of items) {
    sx += Math.cos(s.heading);
    sy += Math.sin(s.heading);
  }
  return {
    length: Math.hypot(sx, sy) / items.length,
    angle: Math.atan2(sy, sx),
  };
}

function angleDiff(a: number, b: number): number {
  const d = Math.abs(a - b) % (Math.PI * 2);
  return d > Math.PI ? Math.PI * 2 - d : d;
}

describe("3x travel speed with unchanged turn smoothness", () => {
  it("triples the speed range and path radius range in every layer", () => {
    for (const layer of LAYER_NAMES) {
      const c = LAYER_CONFIGS[layer];
      expect([c.speedMin, c.speedMax], layer).toEqual(NEW[layer].speed);
      expect([c.speedMin, c.speedMax], layer).toEqual(
        OLD[layer].speed.map((v) => v * 3),
      );
      expect([c.pathRadiusMin, c.pathRadiusMax], layer).toEqual(
        NEW[layer].radius,
      );
      expect([c.pathRadiusMin, c.pathRadiusMax], layer).toEqual(
        OLD[layer].radius.map((v) => v * 3),
      );
    }
  });

  it("generates swimmers at the tripled speeds, with arc radii inside the tripled range", () => {
    for (const layer of LAYER_NAMES) {
      const c = LAYER_CONFIGS[layer];
      const chunk = generateChunk(layer, 1, 2, WORLD);
      let fastest = 0;
      for (let i = 0; i < chunk.count; i++) {
        const speed = fieldOf(chunk, FIELD.speed, i);
        const rate = Math.abs(fieldOf(chunk, FIELD.curveRate, i));
        fastest = Math.max(fastest, speed);
        expect(speed).toBeGreaterThanOrEqual(c.speedMin - 1e-2);
        expect(speed).toBeLessThanOrEqual(c.speedMax + 1e-2);
        const radius = speed / rate;
        expect(radius, layer).toBeGreaterThanOrEqual(c.pathRadiusMin * 0.999);
        expect(radius, layer).toBeLessThanOrEqual(c.pathRadiusMax * 1.001);
      }
      // Something in the chunk exceeds the old maximum speed.
      expect(fastest, layer).toBeGreaterThan(OLD[layer].speed[1]);
    }
  });

  it("keeps the angular turn rate inside the pre-retune bounds (curves are as smooth as before)", () => {
    for (const layer of LAYER_NAMES) {
      const maxRate = OLD[layer].speed[1] / OLD[layer].radius[0];
      const minRate = OLD[layer].speed[0] / OLD[layer].radius[1];
      for (const [cx, cy] of [
        [0, 0],
        [-3, 2],
      ] as const) {
        const chunk = generateChunk(layer, cx, cy, WORLD);
        for (let i = 0; i < chunk.count; i++) {
          const rate = Math.abs(fieldOf(chunk, FIELD.curveRate, i));
          expect(rate, layer).toBeLessThanOrEqual(maxRate * 1.001);
          expect(rate, layer).toBeGreaterThanOrEqual(minRate * 0.999);
        }
      }
    }
  });

  it("keeps every swimmer's reach within PATH_EXTENT_FACTOR * pathRadiusMax, including schooled far swimmers", () => {
    for (const layer of LAYER_NAMES) {
      const c = LAYER_CONFIGS[layer];
      for (const [cx, cy] of [
        [4, -3],
        [-7, 9],
      ] as const) {
        const chunk = generateChunk(layer, cx, cy, WORLD);
        for (let i = 0; i < chunk.count; i++) {
          expect(fieldOf(chunk, FIELD.reach, i), layer).toBeLessThanOrEqual(
            PATH_EXTENT_FACTOR * c.pathRadiusMax + 1e-2,
          );
        }
      }
    }
  });
});

describe("retuned populations and caps", () => {
  it("keeps far and mid populations positive with far the dominant layer (exact targets are retuned later on purpose)", () => {
    expect(LAYER_CONFIGS.mid.targetCount).toBeGreaterThan(0);
    expect(LAYER_CONFIGS.far.targetCount).toBeGreaterThan(
      LAYER_CONFIGS.mid.targetCount,
    );
  });

  it("derives candidates per chunk from the new targets (far ~888, mid ~59 at max density)", () => {
    const area = 1440 * 900;
    for (const layer of ["far", "mid"] as const) {
      const c = LAYER_CONFIGS[layer];
      const expected = (c.targetCount / area) * c.chunkSize ** 2 * 4;
      for (const [cx, cy] of [
        [0, 0],
        [2, -1],
      ] as const) {
        const n = generateChunk(layer, cx, cy, WORLD).count;
        expect(n, layer).toBeGreaterThanOrEqual(Math.floor(expected * 0.9));
        expect(n, layer).toBeLessThanOrEqual(Math.ceil(expected * 1.1) + 1);
      }
    }
  });

  it("caps desktop instances at far 4800 / mid 1100", () => {
    const q = computeQuality({ width: 1440, height: 900 });
    expect(q.maxInstances).toEqual({ far: 4800, mid: 1100 });
    const buffers = createPackedBuffers(q.maxInstances);
    expect(buffers.far.length).toBe(4800 * 20);
    expect(buffers.mid.length).toBe(1100 * 20);
  });
});

describe("near layer removed", () => {
  it("exposes only the far and mid layers everywhere in the config", () => {
    expect([...LAYER_NAMES]).toEqual(["far", "mid"]);
    expect(Object.keys(LAYER_CONFIGS)).toEqual(["far", "mid"]);
    const q = computeQuality({ width: 1440, height: 900 });
    expect(Object.keys(q.maxInstances).sort()).toEqual(["far", "mid"]);
    expect(createPackedBuffers(q.maxInstances)).not.toHaveProperty("near");
  });

  it("keeps far and mid softness and the shader feather formula", () => {
    // Mid is now sharp (0.05, same as far); only the uSolid uniform tells them apart.
    expect(LAYER_CONFIGS.mid.softness).toBe(0.05);
    expect(LAYER_CONFIGS.far.softness).toBe(0.05);
    // The shader derives the feather as mix(0.035, 0.42, uSoftness), clamped to 0.7.
    expect(swimmerFragmentShader).toContain("mix(0.035, 0.42, uSoftness)");
    expect(swimmerFragmentShader).toMatch(/clamp\([^;]*0\.03, 0\.7\)/);
    const feather = (s: number) =>
      Math.min(0.7, Math.max(0.03, 0.035 + (0.42 - 0.035) * s));
    expect(feather(LAYER_CONFIGS.far.softness)).toBeCloseTo(0.054, 2);
    expect(feather(LAYER_CONFIGS.mid.softness)).toBeCloseTo(
      feather(LAYER_CONFIGS.far.softness),
      9,
    );
  });

  it("pads the mesh far enough for the widest feather to fade out", () => {
    const pos = createSwimmerGeometry().getAttribute("position");
    let maxExtent = 0;
    for (let i = 0; i < pos.count; i++) {
      maxExtent = Math.max(
        maxExtent,
        Math.abs(pos.getX(i)) > 1.2 && pos.getZ(i) > 0.5
          ? Math.abs(pos.getX(i))
          : 0,
        pos.getZ(i) < 0.5 ? Math.abs(pos.getY(i)) : 0,
      );
    }
    // 1 (shape edge) + 0.7 (widest feather) must fit inside the padded quads.
    expect(maxExtent).toBeGreaterThanOrEqual(1.7);
  });
});

describe("far-layer schooling", () => {
  const far = swimmersOf("far", 6);
  const windowRadius = 150;
  // Window centres spread across well-separated regions of the heading lattice.
  const centres: Array<[number, number]> = [
    [200, 200],
    [1900, -700],
    [-2300, 1400],
    [3100, 2600],
    [-1100, -2400],
    [600, 3300],
  ];

  // Compact-school statistics (compactness, shared heading/turn/speed, solo
  // minority) live in spermSchoolingCover.test.ts.

  it("keeps two school lattices with the second octave larger than the first", () => {
    // Exact cell sizes are retuned on purpose (tighter far schooling).
    expect(SCHOOL_CELL).toBeGreaterThan(0);
    expect(SCHOOL_CELL_LARGE).toBeGreaterThan(SCHOOL_CELL);
  });

  it("does not school mid swimmers (headings stay scattered)", () => {
    // Mid is a third as dense as before (80/27), so the windows are wider.
    for (const [layer, radius, range] of [["mid", 1100, 3]] as const) {
      const all = swimmersOf(layer, range);
      const lengths: number[] = [];
      for (const [x, y] of centres.slice(0, 4)) {
        const win = within(all, x / 2, y / 2, radius);
        expect(win.length, layer).toBeGreaterThan(8);
        lengths.push(resultant(win).length);
      }
      const mean = lengths.reduce((a, b) => a + b, 0) / lengths.length;
      expect(mean, layer).toBeLessThan(0.45);
    }
  });

  it("gives different regions different group headings", () => {
    const angles = centres.map(
      ([x, y]) => resultant(within(far, x, y, windowRadius)).angle,
    );
    let widest = 0;
    for (let i = 0; i < angles.length; i++)
      for (let j = i + 1; j < angles.length; j++)
        widest = Math.max(widest, angleDiff(angles[i], angles[j]));
    expect(widest).toBeGreaterThan(1.2);
  });

  it("varies group heading smoothly: very close neighbours agree more than distant ones", () => {
    let closeGap = 0;
    let farGap = 0;
    let n = 0;
    for (const [x, y] of centres) {
      const here = resultant(within(far, x, y, 90));
      const adjacent = resultant(within(far, x + 90, y, 90));
      const distant = resultant(within(far, x + 1500, y + 900, 90));
      if (!here.length || !adjacent.length || !distant.length) continue;
      closeGap += angleDiff(here.angle, adjacent.angle);
      farGap += angleDiff(here.angle, distant.angle);
      n++;
    }
    expect(n).toBeGreaterThan(0);
    expect(closeGap / n).toBeLessThan(farGap / n);
  });

  it("is stateless: regenerating a far chunk yields identical swimmers", () => {
    const a = generateChunk("far", 5, -4, WORLD);
    const b = generateChunk("far", 5, -4, WORLD);
    expect(Array.from(b.fields)).toEqual(Array.from(a.fields));
    expect(b.count).toBe(a.count);
  });

  it("still produces both turn directions across the far layer", () => {
    const left = far.filter((s) => s.turn < 0).length;
    const right = far.filter((s) => s.turn > 0).length;
    expect(left).toBeGreaterThan(far.length * 0.2);
    expect(right).toBeGreaterThan(far.length * 0.2);
  });
});
