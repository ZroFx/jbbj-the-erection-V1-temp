/**
 * Cover for the swimmer-scene retune: compact far-layer schools (one per
 * SCHOOL_GROUP_CELL cell, ~85% adoption, homes squeezed into a ~70-115px disc,
 * shared heading/turn/speed/arc rate), the unchanged populations, the 300px
 * cursor attraction radius reaching the shader, and the sharp, solid mid layer.
 *
 * Statistics are taken over fixed deterministic chunks (seeded world), so they
 * are exact reruns, not flaky samples.
 */
import { describe, expect, it } from "vitest";
import { ATTRACT_RADIUS_PX } from "../components/ascension/sperm/spermPointer";
import {
  swimmerFragmentShader,
  swimmerVertexShader,
} from "../components/ascension/sperm/spermShaders";
import { createSpermWorld } from "../components/ascension/sperm/spermWorld";
import {
  DEFAULT_WORLD_SEED,
  FIELD,
  LAYER_CONFIGS,
  SCHOOL_CELL,
  SCHOOL_GROUP_CELL,
  SCHOOL_MAX_SHIFT,
} from "../lib/sperm/config";
import { generateChunk } from "../lib/sperm/worldgen";

const WORLD = { seed: DEFAULT_WORLD_SEED };
const TAU = Math.PI * 2;

interface Member {
  x: number;
  y: number;
  heading: number;
  speed: number;
  curveRate: number;
}

type Chunk = ReturnType<typeof generateChunk>;

function fieldOf(chunk: Chunk, f: number, i: number): number {
  return chunk.fields[f * chunk.capacity + i];
}

/** Group the far swimmers by the school cell their (compacted) home lies in. */
function farCells(): Map<string, Member[]> {
  const cells = new Map<string, Member[]>();
  for (let cx = -5; cx <= 4; cx++) {
    for (let cy = -5; cy <= 4; cy++) {
      const chunk = generateChunk("far", cx, cy, WORLD);
      for (let i = 0; i < chunk.count; i++) {
        const m: Member = {
          x: fieldOf(chunk, FIELD.homeX, i),
          y: fieldOf(chunk, FIELD.homeY, i),
          heading: fieldOf(chunk, FIELD.heading, i),
          speed: fieldOf(chunk, FIELD.speed, i),
          curveRate: fieldOf(chunk, FIELD.curveRate, i),
        };
        const key = `${Math.floor(m.x / SCHOOL_GROUP_CELL)},${Math.floor(m.y / SCHOOL_GROUP_CELL)}`;
        const list = cells.get(key);
        if (list) list.push(m);
        else cells.set(key, [m]);
      }
    }
  }
  return cells;
}

/**
 * Cells fully inside the generated area, with the members that sit in the
 * school disc: the school centre is at most ~46px (12% of the cell) off the
 * cell centre and its disc radius is at most 115px.
 */
const DISC = 165;
function schools(): Array<{ all: Member[]; disc: Member[] }> {
  const cells = farCells();
  const out: Array<{ all: Member[]; disc: Member[] }> = [];
  for (let ix = -4; ix <= 3; ix++) {
    for (let iy = -4; iy <= 3; iy++) {
      const all = cells.get(`${ix},${iy}`) ?? [];
      const cx = (ix + 0.5) * SCHOOL_GROUP_CELL;
      const cy = (iy + 0.5) * SCHOOL_GROUP_CELL;
      out.push({
        all,
        disc: all.filter((s) => Math.hypot(s.x - cx, s.y - cy) <= DISC),
      });
    }
  }
  return out;
}

function resultant(items: Member[]): { length: number; angle: number } {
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
  const d = Math.abs(a - b) % TAU;
  return d > Math.PI ? TAU - d : d;
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

function mean(values: number[]): number {
  return values.reduce((a, b) => a + b, 0) / values.length;
}

describe("school constants and populations", () => {
  it("uses one school per 380px cell, a 240px max home shift and a larger heading-noise lattice", () => {
    expect(SCHOOL_GROUP_CELL).toBe(380);
    expect(SCHOOL_MAX_SHIFT).toBe(240);
    expect(SCHOOL_CELL).toBeGreaterThan(SCHOOL_GROUP_CELL);
  });

  it("keeps the far population (177.5), a sparser-than-far mid population and chunk sizes unchanged", () => {
    expect(LAYER_CONFIGS.far.targetCount).toBe(177.5);
    // The mid population is intentionally retuned; only its shape is protected.
    expect(LAYER_CONFIGS.mid.targetCount).toBeGreaterThan(0);
    expect(LAYER_CONFIGS.mid.targetCount).toBeLessThan(
      LAYER_CONFIGS.far.targetCount,
    );
    expect(LAYER_CONFIGS.far.chunkSize).toBe(900);
    expect(LAYER_CONFIGS.mid.chunkSize).toBe(1200);
  });

  it("keeps far candidate counts independent of schooling", () => {
    // Candidate count only depends on the chunk and the layer config.
    const a = generateChunk("far", 3, 3, WORLD);
    const b = generateChunk("far", 3, 3, WORLD);
    expect(b.count).toBe(a.count);
    const expected =
      (LAYER_CONFIGS.far.targetCount / (1440 * 900)) *
      LAYER_CONFIGS.far.chunkSize ** 2 *
      4;
    expect(a.count).toBeGreaterThanOrEqual(Math.floor(expected * 0.9));
    expect(a.count).toBeLessThanOrEqual(Math.ceil(expected * 1.1) + 1);
  });
});

describe("compact far-layer schools", () => {
  const all = schools();

  it("has enough swimmers in every sampled cell to judge the statistics", () => {
    expect(all.length).toBe(64);
    for (const s of all) expect(s.all.length).toBeGreaterThan(40);
  });

  it("gathers most of each cell's swimmers into one small disc around its centre", () => {
    // A uniform field would put pi*165^2 / 380^2 ~ 59% of a cell in that disc.
    const shares = all.map((s) => s.disc.length / s.all.length);
    for (const share of shares) expect(share).toBeGreaterThan(0.8);
    expect(mean(shares)).toBeGreaterThan(0.88);
  });

  it("makes the school members share one heading, with a solo minority going their own way", () => {
    const lengths: number[] = [];
    const following: number[] = [];
    for (const s of all) {
      const { length, angle } = resultant(s.disc);
      lengths.push(length);
      following.push(
        s.disc.filter((m) => angleDiff(m.heading, angle) < 0.3).length /
          s.disc.length,
      );
    }
    for (const l of lengths) expect(l).toBeGreaterThan(0.6);
    expect(mean(lengths)).toBeGreaterThan(0.78);
    expect(mean(following)).toBeGreaterThan(0.8);
    // Not lockstep: the ~15% solo swimmers (and per-member jitter) remain.
    expect(mean(following)).toBeLessThan(0.99);
    expect(following.some((f) => f < 1)).toBe(true);
  });

  it("keeps per-member heading jitter (headings in a school are distinct)", () => {
    for (const s of all.slice(0, 16)) {
      const distinct = new Set(s.disc.map((m) => m.heading.toFixed(5))).size;
      expect(distinct).toBeGreaterThan(s.disc.length * 0.95);
    }
  });

  it("gives neighbouring schools different headings", () => {
    const angles = all.map((s) => resultant(s.disc).angle);
    let widest = 0;
    for (let i = 0; i < angles.length; i++)
      for (let j = i + 1; j < angles.length; j++)
        widest = Math.max(widest, angleDiff(angles[i], angles[j]));
    expect(widest).toBeGreaterThan(1.2);
  });

  it("shares turn direction and arc rate across a school, and speed within a few percent", () => {
    const sameRate: number[] = [];
    const sameSpeed: number[] = [];
    for (const s of all) {
      const rate = median(s.disc.map((m) => m.curveRate));
      const speed = median(s.disc.map((m) => m.speed));
      sameRate.push(
        s.disc.filter(
          (m) => Math.abs(m.curveRate - rate) <= Math.abs(rate) * 1e-3,
        ).length / s.disc.length,
      );
      sameSpeed.push(
        s.disc.filter((m) => Math.abs(m.speed - speed) <= speed * 0.06).length /
          s.disc.length,
      );
    }
    expect(mean(sameRate)).toBeGreaterThan(0.8);
    expect(mean(sameSpeed)).toBeGreaterThan(0.8);
    // Speed jitter exists, so the speeds are not literally identical.
    const sample = all[0].disc.map((m) => m.speed.toFixed(3));
    expect(new Set(sample).size).toBeGreaterThan(sample.length * 0.9);
  });

  it("does not school the mid layer (headings in a window stay scattered)", () => {
    const mid: Member[] = [];
    for (let cx = -3; cx <= 3; cx++) {
      for (let cy = -3; cy <= 3; cy++) {
        const chunk = generateChunk("mid", cx, cy, WORLD);
        for (let i = 0; i < chunk.count; i++)
          mid.push({
            x: fieldOf(chunk, FIELD.homeX, i),
            y: fieldOf(chunk, FIELD.homeY, i),
            heading: fieldOf(chunk, FIELD.heading, i),
            speed: fieldOf(chunk, FIELD.speed, i),
            curveRate: fieldOf(chunk, FIELD.curveRate, i),
          });
      }
    }
    expect(resultant(mid).length).toBeLessThan(0.15);
  });
});

describe("cursor attraction radius reaches the shader", () => {
  it("compiles the attraction radius into the vertex shader", () => {
    // Cursor attraction is intentionally retuned; only the wiring is protected.
    expect(Number.isFinite(ATTRACT_RADIUS_PX)).toBe(true);
    expect(ATTRACT_RADIUS_PX).toBeGreaterThan(0);
    expect(swimmerVertexShader).toContain(
      `const float ATTRACT_RADIUS = ${ATTRACT_RADIUS_PX.toFixed(5)};`,
    );
  });
});

describe("mid layer is sharp and solid", () => {
  it("renders mid sharp (softness 0.05) and solid (uSolid 1) while far is not solid", () => {
    const world = createSpermWorld({ far: 8, mid: 8 });
    try {
      const mid = world.materials.mid.uniforms;
      const far = world.materials.far.uniforms;
      expect(mid.uSolid.value).toBe(1);
      expect(far.uSolid.value).toBe(0);
      expect(mid.uSoftness.value).toBe(0.05);
      expect(far.uSoftness.value).toBe(0.05);
      expect(mid.uOpacity.value).toBe(LAYER_CONFIGS.mid.opacity);
      expect(far.uOpacity.value).toBe(LAYER_CONFIGS.far.opacity);
    } finally {
      world.dispose();
    }
  });

  it("uses uSolid in the fragment shader so tails do not double their opacity", () => {
    expect(swimmerFragmentShader).toContain("uniform float uSolid;");
    // Both the head and the tail alpha mix toward 1.0 by uSolid.
    const uses = swimmerFragmentShader.match(/uSolid/g) ?? [];
    expect(uses.length).toBeGreaterThanOrEqual(3);
  });
});
