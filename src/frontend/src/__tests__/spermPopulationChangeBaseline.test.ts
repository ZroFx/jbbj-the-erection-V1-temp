/**
 * Characterization baseline for the swimmer-population change (mid layer
 * targetCount is intentionally retuned). It protects what must NOT move:
 * the far population and its schooling constants, the absence of a NEAR layer,
 * chunk sizes, statelessness of generation, and the fact that every mid
 * population expectation is derived from the config (never a frozen mid
 * number), so any new mid targetCount keeps the same shape.
 */
import { describe, expect, it } from "vitest";
import {
  DEFAULT_WORLD_SEED,
  FIELD,
  LAYER_CONFIGS,
  LAYER_NAMES,
  MAX_DENSITY_FACTOR,
  REFERENCE_AREA,
  SCHOOL_CELL,
  SCHOOL_GROUP_CELL,
  SCHOOL_MAX_SHIFT,
} from "../lib/sperm/config";
import { generateChunk } from "../lib/sperm/worldgen";

const WORLD = { seed: DEFAULT_WORLD_SEED };

type Chunk = ReturnType<typeof generateChunk>;

function fieldOf(chunk: Chunk, f: number, i: number): number {
  return chunk.fields[f * chunk.capacity + i];
}

describe("far population, layer set and schooling constants stay put", () => {
  it("keeps exactly the far and mid layers (no NEAR layer)", () => {
    expect([...LAYER_NAMES]).toEqual(["far", "mid"]);
    expect(Object.keys(LAYER_CONFIGS)).toEqual(["far", "mid"]);
    expect(Object.keys(LAYER_CONFIGS)).not.toContain("near");
  });

  it("keeps the far population (177.5), chunk size and parallax", () => {
    expect(LAYER_CONFIGS.far.targetCount).toBe(177.5);
    expect(LAYER_CONFIGS.far.chunkSize).toBe(900);
    expect(LAYER_CONFIGS.far.parallax).toBe(0.2);
    expect(LAYER_CONFIGS.mid.chunkSize).toBe(1200);
    expect(LAYER_CONFIGS.mid.parallax).toBe(0.45);
  });

  it("keeps the far schooling constants", () => {
    expect(SCHOOL_GROUP_CELL).toBe(380);
    expect(SCHOOL_MAX_SHIFT).toBe(240);
    expect(SCHOOL_CELL).toBeGreaterThan(SCHOOL_GROUP_CELL);
  });
});

describe("generation stays stateless and per-layer independent", () => {
  it("regenerates a far chunk identically even after mid chunks were generated", () => {
    const before = generateChunk("far", 2, -1, WORLD);
    generateChunk("mid", 2, -1, WORLD);
    generateChunk("mid", 0, 0, WORLD);
    const after = generateChunk("far", 2, -1, WORLD);
    expect(after.count).toBe(before.count);
    expect(Array.from(after.fields)).toEqual(Array.from(before.fields));
  });

  it("derives far candidate counts from its own config only", () => {
    const c = LAYER_CONFIGS.far;
    const expected =
      (c.targetCount / REFERENCE_AREA) * c.chunkSize ** 2 * MAX_DENSITY_FACTOR;
    for (const [cx, cy] of [
      [0, 0],
      [4, -3],
      [-6, 5],
    ] as const) {
      const n = generateChunk("far", cx, cy, WORLD).count;
      expect(n).toBeGreaterThanOrEqual(Math.floor(expected * 0.9));
      expect(n).toBeLessThanOrEqual(Math.ceil(expected * 1.1) + 1);
    }
  });
});

describe("mid layer shape is independent of its exact population", () => {
  it("averages config-derived candidates per chunk and fills them with valid swimmers", () => {
    const c = LAYER_CONFIGS.mid;
    expect(c.targetCount).toBeGreaterThan(0);
    const perChunk =
      (c.targetCount / REFERENCE_AREA) * c.chunkSize ** 2 * MAX_DENSITY_FACTOR;
    let total = 0;
    let chunks = 0;
    for (let cx = -3; cx <= 3; cx++) {
      for (let cy = -3; cy <= 3; cy++) {
        const chunk = generateChunk("mid", cx, cy, WORLD);
        total += chunk.count;
        chunks++;
        for (let i = 0; i < chunk.count; i++) {
          const size = fieldOf(chunk, FIELD.size, i);
          expect(size).toBeGreaterThanOrEqual(c.sizeMin - 1e-3);
          expect(size).toBeLessThanOrEqual(c.sizeMax + 1e-3);
          expect(Number.isFinite(fieldOf(chunk, FIELD.homeX, i))).toBe(true);
          expect(Number.isFinite(fieldOf(chunk, FIELD.homeY, i))).toBe(true);
        }
      }
    }
    const mean = total / chunks;
    expect(mean).toBeGreaterThan(perChunk * 0.9);
    expect(mean).toBeLessThan(perChunk * 1.1 + 1);
  });

  it("keeps mid homes inside their own chunk (mid is not schooled or clustered)", () => {
    const c = LAYER_CONFIGS.mid;
    const cx = 3;
    const cy = -2;
    const chunk = generateChunk("mid", cx, cy, WORLD);
    for (let i = 0; i < chunk.count; i++) {
      const x = fieldOf(chunk, FIELD.homeX, i);
      const y = fieldOf(chunk, FIELD.homeY, i);
      expect(x).toBeGreaterThanOrEqual(cx * c.chunkSize - 1e-2);
      expect(x).toBeLessThanOrEqual((cx + 1) * c.chunkSize + 1e-2);
      expect(y).toBeGreaterThanOrEqual(cy * c.chunkSize - 1e-2);
      expect(y).toBeLessThanOrEqual((cy + 1) * c.chunkSize + 1e-2);
    }
  });
});
