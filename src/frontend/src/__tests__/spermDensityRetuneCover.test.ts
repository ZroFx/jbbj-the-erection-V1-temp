/**
 * Cover for the swimmer density/schooling retune: exact pinned config values
 * (far 177.5 / mid 80/27, tailFreq far 7.2-12 / mid 8-14, parallax 0.2 / 0.45, mid opacity 1 and
 * sharp softness 0.05), the unchanged rng draw order of per-candidate fields,
 * and the SCHOOL_MAX_SHIFT bound on schooled homes.
 */
import { describe, expect, it } from "vitest";
import {
  DEFAULT_WORLD_SEED,
  FIELD,
  LAYER_CONFIGS,
  type LayerName,
  MAX_DENSITY_FACTOR,
  REFERENCE_AREA,
  SCHOOL_MAX_SHIFT,
} from "../lib/sperm/config";
import { hashInts, lerp, mulberry32 } from "../lib/sperm/rng";
import { generateChunk } from "../lib/sperm/worldgen";

const WORLD = { seed: DEFAULT_WORLD_SEED };
const TAU = Math.PI * 2;

type Chunk = ReturnType<typeof generateChunk>;

function fieldOf(chunk: Chunk, f: number, i: number): number {
  return chunk.fields[f * chunk.capacity + i];
}

describe("pinned retune config", () => {
  it("far: half the population, doubled tail frequency, speed/path/size unchanged", () => {
    const far = LAYER_CONFIGS.far;
    expect(far.targetCount).toBe(355 / 2);
    expect(far.targetCount).toBe(177.5);
    // Tail wiggle is 1/10 of the earlier 72-120 range.
    expect([far.tailFreqMin, far.tailFreqMax]).toEqual([7.2, 12]);
    expect([far.speedMin, far.speedMax]).toEqual([180, 420]);
    expect([far.pathRadiusMin, far.pathRadiusMax]).toEqual([1050, 2250]);
    expect([far.sizeMin, far.sizeMax]).toEqual([10, 22]);
    expect(far.parallax).toBe(0.2);
    expect(far.softness).toBe(0.05);
    expect(far.opacity).toBe(0.9);
    expect(far.chunkSize).toBe(900);
  });

  it("mid: opaque, sharp (softness 0.05), parallax 0.45 (behind the timeline), population one third of 80/9 (80/27)", () => {
    const mid = LAYER_CONFIGS.mid;
    expect(mid.targetCount).toBe(80 / 27);
    expect(mid.targetCount).toBeCloseTo(80 / 9 / 3, 12);
    expect(mid.targetCount).toBeLessThan(LAYER_CONFIGS.far.targetCount);
    expect(mid.opacity).toBe(1);
    expect(mid.softness).toBe(0.05);
    expect(mid.parallax).toBe(0.45);
    expect(LAYER_CONFIGS.far.parallax).toBeLessThan(mid.parallax);
    expect(mid.parallax).toBeLessThan(1);
    expect([mid.sizeMin, mid.sizeMax]).toEqual([70, 140]);
    expect([mid.speedMin, mid.speedMax]).toEqual([360, 780]);
    expect([mid.pathRadiusMin, mid.pathRadiusMax]).toEqual([1800, 3300]);
    // Tail wiggle is 1/3 of the earlier 24-42 range.
    expect([mid.tailFreqMin, mid.tailFreqMax]).toEqual([8, 14]);
    expect(mid.chunkSize).toBe(1200);
  });

  it("keeps only the far and mid layers (no NEAR layer)", () => {
    expect(Object.keys(LAYER_CONFIGS)).toEqual(["far", "mid"]);
  });

  it("generates tail frequencies inside the doubled far range and unchanged mid range", () => {
    for (const layer of ["far", "mid"] as const) {
      const c = LAYER_CONFIGS[layer];
      const chunk = generateChunk(layer, 3, -2, WORLD);
      let lo = Number.POSITIVE_INFINITY;
      let hi = 0;
      for (let i = 0; i < chunk.count; i++) {
        const f = fieldOf(chunk, FIELD.tailFreq, i);
        lo = Math.min(lo, f);
        hi = Math.max(hi, f);
        expect(f).toBeGreaterThanOrEqual(c.tailFreqMin - 1e-4);
        expect(f).toBeLessThanOrEqual(c.tailFreqMax + 1e-4);
      }
      // The sample spans most of the range, so it really is the new range.
      expect(lo, layer).toBeLessThan(
        c.tailFreqMin + 0.2 * (c.tailFreqMax - c.tailFreqMin),
      );
      expect(hi, layer).toBeGreaterThan(
        c.tailFreqMax - 0.2 * (c.tailFreqMax - c.tailFreqMin),
      );
    }
    // Far tails stay inside the slowed range: nothing near the old 72-120.
    const far = generateChunk("far", 0, 0, WORLD);
    let fastest = 0;
    for (let i = 0; i < far.count; i++)
      fastest = Math.max(fastest, fieldOf(far, FIELD.tailFreq, i));
    expect(fastest).toBeGreaterThan(9.6);
    expect(fastest).toBeLessThanOrEqual(12 + 1e-4);
  });

  it("derives candidate counts per chunk from the halved/ two-thirds targets", () => {
    for (const layer of ["far", "mid"] as const) {
      const c = LAYER_CONFIGS[layer];
      const expected =
        (c.targetCount / REFERENCE_AREA) *
        c.chunkSize ** 2 *
        MAX_DENSITY_FACTOR;
      for (const [cx, cy] of [
        [0, 0],
        [4, -3],
        [-6, 5],
      ] as const) {
        const n = generateChunk(layer, cx, cy, WORLD).count;
        expect(n, layer).toBeGreaterThanOrEqual(Math.floor(expected * 0.9));
        expect(n, layer).toBeLessThanOrEqual(Math.ceil(expected * 1.1) + 1);
      }
    }
    // Absolute sanity for the unchanged far layer: ~444 candidates per chunk.
    // (The mid count is covered by the config-derived check above.)
    const far = generateChunk("far", 0, 0, WORLD).count;
    expect(far).toBeGreaterThan(390);
    expect(far).toBeLessThan(490);
  });
});

/**
 * Independent re-implementation of the per-candidate rng() draw order. The
 * retune must not change it: schooling reads a separate hash stream.
 */
function expectedCandidate(layer: LayerName, chunk: Chunk, i: number) {
  const c = LAYER_CONFIGS[layer];
  const chunkSeed = hashInts(WORLD.seed, c.index, chunk.cx, chunk.cy);
  const rng = mulberry32(hashInts(chunkSeed, i, 0x5a17));
  const homeX = chunk.cx * c.chunkSize + rng() * c.chunkSize;
  const homeY = chunk.cy * c.chunkSize + rng() * c.chunkSize;
  const size = lerp(c.sizeMin, c.sizeMax, rng() ** 1.4);
  const heading = rng() * TAU;
  const speed = lerp(c.speedMin, c.speedMax, rng());
  const radius = lerp(c.pathRadiusMin, c.pathRadiusMax, rng());
  const turn = rng() < 0.5 ? -1 : 1;
  const phase = rng() * TAU;
  const phase2 = rng() * TAU;
  const amp1 = lerp(0.25, 0.4, rng());
  const tailFreq = lerp(c.tailFreqMin, c.tailFreqMax, rng());
  const tailAmp = lerp(c.tailAmpMin, c.tailAmpMax, rng());
  const tailWaves = lerp(1.1, 1.9, rng());
  const seed = rng();
  const tint = rng();
  const gloss = lerp(0.2, 1, rng());
  const threshold = (i + rng()) / chunk.count;
  const amp2 = lerp(0.1, 0.18, rng());
  const ratio1 = (rng() < 0.5 ? -1 : 1) * lerp(1.5, 3.2, rng());
  const ratio2 = (rng() < 0.5 ? -1 : 1) * lerp(3, 5.5, rng());
  return {
    homeX,
    homeY,
    size,
    heading,
    speed,
    radius,
    turn,
    phase,
    phase2,
    amp1,
    tailFreq,
    tailAmp,
    tailWaves,
    seed,
    tint,
    gloss,
    threshold,
    amp2,
    ratio1,
    ratio2,
  };
}

describe("rng draw order is unchanged", () => {
  const neutral = [
    "size",
    "phase",
    "phase2",
    "amp1",
    "tailFreq",
    "tailAmp",
    "tailWaves",
    "seed",
    "tint",
    "gloss",
    "threshold",
    "amp2",
    "ratio1",
    "ratio2",
  ] as const;
  // Far adopters take the school's heading, speed, arc rate, meander phase and
  // shape and a compact home; everything else keeps the original draws.
  const farNeutral = [
    "size",
    "tailFreq",
    "tailAmp",
    "tailWaves",
    "seed",
    "tint",
    "gloss",
    "threshold",
  ] as const;
  const farSchooled = [
    "phase",
    "phase2",
    "amp1",
    "amp2",
    "ratio1",
    "ratio2",
    "heading",
    "speed",
    "homeX",
    "homeY",
  ] as const;

  it("far: every field schooling does not touch still equals the original draw sequence", () => {
    for (const [cx, cy] of [
      [0, 0],
      [-3, 4],
    ] as const) {
      const chunk = generateChunk("far", cx, cy, WORLD);
      for (let i = 0; i < chunk.count; i++) {
        const e = expectedCandidate("far", chunk, i);
        for (const name of farNeutral) {
          expect(fieldOf(chunk, FIELD[name], i), `${name}@${i}`).toBeCloseTo(
            e[name],
            3,
          );
        }
      }
    }
  });

  it("far: the solo minority keeps every original draw while the rest are rewritten by their school", () => {
    let solo = 0;
    let total = 0;
    for (const [cx, cy] of [
      [0, 0],
      [-3, 4],
      [2, 2],
    ] as const) {
      const chunk = generateChunk("far", cx, cy, WORLD);
      for (let i = 0; i < chunk.count; i++) {
        const e = expectedCandidate("far", chunk, i);
        const untouched = farSchooled.every(
          (name) => Math.abs(fieldOf(chunk, FIELD[name], i) - e[name]) < 1e-2,
        );
        total++;
        if (untouched) solo++;
      }
    }
    // About 15% (1 - SCHOOL_ADOPT) swim solo; everyone else was rewritten.
    expect(solo / total).toBeGreaterThan(0.08);
    expect(solo / total).toBeLessThan(0.25);
  });

  it("far: clustered homes stay within SCHOOL_MAX_SHIFT of the originally drawn home", () => {
    const chunk = generateChunk("far", 2, -1, WORLD);
    for (let i = 0; i < chunk.count; i++) {
      const e = expectedCandidate("far", chunk, i);
      const dx = fieldOf(chunk, FIELD.homeX, i) - e.homeX;
      const dy = fieldOf(chunk, FIELD.homeY, i) - e.homeY;
      expect(Math.hypot(dx, dy)).toBeLessThanOrEqual(SCHOOL_MAX_SHIFT + 1e-2);
    }
  });

  it("mid (unschooled): every field including home, heading, speed and turn equals the original draw sequence", () => {
    for (const [cx, cy] of [
      [0, 0],
      [5, -2],
    ] as const) {
      const chunk = generateChunk("mid", cx, cy, WORLD);
      for (let i = 0; i < chunk.count; i++) {
        const e = expectedCandidate("mid", chunk, i);
        for (const name of [
          ...neutral,
          "homeX",
          "homeY",
          "heading",
          "speed",
        ] as const) {
          expect(fieldOf(chunk, FIELD[name], i), `${name}@${i}`).toBeCloseTo(
            e[name],
            3,
          );
        }
        expect(fieldOf(chunk, FIELD.curveRate, i)).toBeCloseTo(
          (e.turn * e.speed) / e.radius,
          6,
        );
      }
    }
  });
});

// Compact-school statistics (compactness, shared heading/turn/speed, solo
// minority) live in spermSchoolingCover.test.ts.
describe("far-layer schooling determinism", () => {
  it("is deterministic for the same seed and differs for another seed", () => {
    const a = generateChunk("far", 1, 1, WORLD);
    const b = generateChunk("far", 1, 1, WORLD);
    const other = generateChunk("far", 1, 1, { seed: WORLD.seed + 1 });
    expect(Array.from(b.fields)).toEqual(Array.from(a.fields));
    expect(Array.from(other.fields)).not.toEqual(Array.from(a.fields));
  });
});
