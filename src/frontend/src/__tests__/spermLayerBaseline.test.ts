/**
 * Characterization baseline for the swimmer engine, written BEFORE the
 * "3x speed / fewer mid+near / blurrier near / far schooling" retune.
 *
 * Deliberately NOT pinned here (they change on purpose): speedMin/Max,
 * pathRadiusMin/Max, mid and near targetCount, near softness, and the far
 * heading / curveRate distribution. Everything asserted below must stay true
 * after the retune: tail animation, scroll/parallax, geometry (sizes, chunks),
 * far population, and world-space home placement.
 */
import { describe, expect, it } from "vitest";
import {
  ChunkManager,
  type PackedBuffers,
  type WorldView,
  computeQuality,
  createPackedBuffers,
} from "../lib/sperm/chunkManager";
import {
  DEFAULT_WORLD_SEED,
  FIELD,
  FIELD_COUNT,
  LAYER_CONFIGS,
  LAYER_NAMES,
  type LayerName,
  PATH_EXTENT_FACTOR,
  SCHOOL_MAX_SHIFT,
} from "../lib/sperm/config";
import {
  SPERM_SETTING_LIMITS,
  useSpermSettings,
} from "../lib/sperm/spermSettings";
import {
  SWIM_CONSTANTS,
  generateChunk,
  tailLateral,
} from "../lib/sperm/worldgen";

const WORLD = { seed: DEFAULT_WORLD_SEED };

function fieldOf(
  chunk: ReturnType<typeof generateChunk>,
  f: number,
  i: number,
): number {
  return chunk.fields[f * chunk.capacity + i];
}

function viewAt(timelinePx: number, sizeScale = 1): WorldView {
  return {
    width: 1440,
    height: 900,
    scrollY: {
      far: timelinePx * LAYER_CONFIGS.far.parallax,
      mid: timelinePx * LAYER_CONFIGS.mid.parallax,
    },
    densityMultiplier: 1,
    populations: { far: 1, mid: 1 },
    sizeScale,
  };
}

function newBuffers(): PackedBuffers {
  return createPackedBuffers(
    computeQuality({ width: 1440, height: 900 }).maxInstances,
  );
}

describe("unchanged layer geometry and parallax config", () => {
  it("orders parallax far < mid < timeline rail (1x); factors are retuned on purpose", () => {
    expect(LAYER_NAMES).toEqual(["far", "mid"]);
    expect(LAYER_CONFIGS.far.parallax).toBeLessThan(LAYER_CONFIGS.mid.parallax);
    expect(LAYER_CONFIGS.mid.parallax).toBeLessThan(1);
  });

  it("keeps swimmer size ranges and chunk sizes per layer", () => {
    const sizes = LAYER_NAMES.map((n) => [
      LAYER_CONFIGS[n].sizeMin,
      LAYER_CONFIGS[n].sizeMax,
    ]);
    expect(sizes).toEqual([
      [10, 22],
      [70, 140],
    ]);
    expect(LAYER_NAMES.map((n) => LAYER_CONFIGS[n].chunkSize)).toEqual([
      900, 1200,
    ]);
  });

  it("keeps the far softness (population and mid softness are retuned on purpose)", () => {
    expect(LAYER_CONFIGS.far.targetCount).toBeGreaterThan(0);
    expect(LAYER_CONFIGS.far.softness).toBe(0.05);
    expect(LAYER_CONFIGS.mid.softness).toBeGreaterThan(0);
  });

  it("keeps the 1440x900 reference world and the reach padding factor", () => {
    expect(PATH_EXTENT_FACTOR).toBe(1.35);
    expect(FIELD_COUNT).toBe(20);
  });
});

describe("tail animation (frequency retuned ~3x, amplitude unchanged)", () => {
  it("keeps the tail amplitude ranges and wave constants (frequency ranges are retuned on purpose)", () => {
    for (const n of LAYER_NAMES) {
      const c = LAYER_CONFIGS[n];
      expect(c.tailFreqMin, n).toBeGreaterThan(0);
      expect(c.tailFreqMax, n).toBeGreaterThan(c.tailFreqMin);
    }
    const amps = LAYER_NAMES.map((n) => {
      const c = LAYER_CONFIGS[n];
      return [c.tailAmpMin, c.tailAmpMax];
    });
    expect(amps).toEqual([
      [0.08, 0.16],
      [0.1, 0.2],
    ]);
    expect(SWIM_CONSTANTS.TAIL_ENV_POWER).toBe(1.5);
    expect(SWIM_CONSTANTS.TAIL_PHASE_MUL).toBe(2);
  });

  it("generates tail parameters inside the configured ranges for every swimmer", () => {
    for (const layer of LAYER_NAMES) {
      const c = LAYER_CONFIGS[layer];
      const chunk = generateChunk(layer, 1, -1, WORLD);
      expect(chunk.count).toBeGreaterThan(0);
      for (let i = 0; i < chunk.count; i++) {
        const freq = fieldOf(chunk, FIELD.tailFreq, i);
        const amp = fieldOf(chunk, FIELD.tailAmp, i);
        const waves = fieldOf(chunk, FIELD.tailWaves, i);
        expect(freq).toBeGreaterThanOrEqual(c.tailFreqMin - 1e-4);
        expect(freq).toBeLessThanOrEqual(c.tailFreqMax + 1e-4);
        expect(amp).toBeGreaterThanOrEqual(c.tailAmpMin - 1e-6);
        expect(amp).toBeLessThanOrEqual(c.tailAmpMax + 1e-6);
        expect(waves).toBeGreaterThanOrEqual(1.1 - 1e-6);
        expect(waves).toBeLessThanOrEqual(1.9 + 1e-6);
      }
    }
  });

  it("evaluates the tail wave exactly as before (neck pinned, power envelope, travelling sine)", () => {
    // Neck is fixed.
    expect(tailLateral(0, 3.7, 100, 0.12, 1.5, 10, 0.4)).toBe(0);
    // Closed form check at a sample point.
    const size = 100;
    const amp = 0.12;
    const waves = 1.5;
    const freq = 10;
    const phase = 0.4;
    const s = 0.6;
    const tt = 2.3;
    const expected =
      size *
      amp *
      s ** 1.5 *
      Math.sin(2 * Math.PI * waves * s - freq * tt + 2 * phase);
    expect(tailLateral(s, tt, size, amp, waves, freq, phase)).toBeCloseTo(
      expected,
      10,
    );
    // Periodic in tail time with period 2PI / freq, linear in size.
    const period = (2 * Math.PI) / freq;
    expect(
      tailLateral(s, tt + period, size, amp, waves, freq, phase),
    ).toBeCloseTo(tailLateral(s, tt, size, amp, waves, freq, phase), 8);
    expect(tailLateral(s, tt, size * 2, amp, waves, freq, phase)).toBeCloseTo(
      2 * tailLateral(s, tt, size, amp, waves, freq, phase),
      8,
    );
  });

  it("drives the tail from its own clock: tail scale is 1 on desktop and slower under reduced motion", () => {
    expect(computeQuality({ width: 1440, height: 900 }).tailTimeScale).toBe(1);
    const reduced = computeQuality({
      width: 1440,
      height: 900,
      reducedMotion: true,
    });
    expect(reduced.tailTimeScale).toBeLessThan(0.2);
    expect(reduced.tailTimeScale).toBeGreaterThan(0);
  });

  it("does not scale tail parameters when sizeScale changes (only size)", () => {
    const base = new ChunkManager();
    const big = new ChunkManager();
    const bufA = newBuffers();
    const bufB = newBuffers();
    const vA = viewAt(0, 1);
    const vB = viewAt(0, 2);
    base.update(vA);
    big.update(vB);
    const ra = base.pack(vA, bufA);
    const rb = big.pack(vB, bufB);
    for (const layer of LAYER_NAMES) {
      const byHome = new Map<string, number>();
      for (let i = 0; i < ra.counts[layer]; i++) {
        const o = i * FIELD_COUNT;
        byHome.set(
          `${bufA[layer][o + FIELD.homeX]}|${bufA[layer][o + FIELD.homeY]}`,
          o,
        );
      }
      let compared = 0;
      for (let i = 0; i < rb.counts[layer]; i++) {
        const o = i * FIELD_COUNT;
        const key = `${bufB[layer][o + FIELD.homeX]}|${bufB[layer][o + FIELD.homeY]}`;
        const oa = byHome.get(key);
        if (oa === undefined) continue;
        compared++;
        for (const f of [FIELD.tailFreq, FIELD.tailAmp, FIELD.tailWaves]) {
          expect(bufB[layer][o + f]).toBe(bufA[layer][oa + f]);
        }
      }
      expect(compared, layer).toBeGreaterThan(0);
    }
  });
});

describe("unchanged world-space home placement", () => {
  it("places homes uniformly inside their chunk, for every layer (far homes may be clustered up to SCHOOL_MAX_SHIFT outside)", () => {
    for (const layer of LAYER_NAMES) {
      const cs = LAYER_CONFIGS[layer].chunkSize;
      const slack = (layer === "far" ? SCHOOL_MAX_SHIFT : 0) / cs + 1e-4;
      let sumX = 0;
      let sumY = 0;
      let n = 0;
      for (let cx = -2; cx <= 2; cx++) {
        for (let cy = -2; cy <= 2; cy++) {
          const chunk = generateChunk(layer, cx, cy, WORLD);
          for (let i = 0; i < chunk.count; i++) {
            const fx = fieldOf(chunk, FIELD.homeX, i) / cs - cx;
            const fy = fieldOf(chunk, FIELD.homeY, i) / cs - cy;
            expect(fx).toBeGreaterThanOrEqual(-slack);
            expect(fx).toBeLessThanOrEqual(1 + slack);
            expect(fy).toBeGreaterThanOrEqual(-slack);
            expect(fy).toBeLessThanOrEqual(1 + slack);
            sumX += fx;
            sumY += fy;
            n++;
          }
        }
      }
      // Clustering is density-preserving on average, so the mean stays central.
      expect(Math.abs(sumX / n - 0.5), layer).toBeLessThan(0.05);
      expect(Math.abs(sumY / n - 0.5), layer).toBeLessThan(0.05);
    }
  });

  it("keeps the far layer candidate density derived from its configured target (at max density)", () => {
    // target visible per 1440x900 * MAX_DENSITY_FACTOR 4 over a 900x900 chunk, +-10% jitter.
    const expected =
      (LAYER_CONFIGS.far.targetCount / (1440 * 900)) * 900 * 900 * 4;
    for (const [cx, cy] of [
      [0, 0],
      [3, -2],
      [-5, 7],
    ] as const) {
      const chunk = generateChunk("far", cx, cy, WORLD);
      expect(chunk.count).toBeGreaterThanOrEqual(Math.floor(expected * 0.9));
      expect(chunk.count).toBeLessThanOrEqual(Math.ceil(expected * 1.1));
    }
  });

  it("keeps sizes inside the configured range and size independent of density", () => {
    for (const layer of LAYER_NAMES) {
      const c = LAYER_CONFIGS[layer];
      const chunk = generateChunk(layer, 2, 3, WORLD);
      for (let i = 0; i < chunk.count; i++) {
        const size = fieldOf(chunk, FIELD.size, i);
        expect(size).toBeGreaterThanOrEqual(c.sizeMin - 1e-3);
        expect(size).toBeLessThanOrEqual(c.sizeMax + 1e-3);
      }
    }
  });

  it("keeps every swimmer's travel domain inside the padded reach used for chunk ranges", () => {
    for (const layer of LAYER_NAMES) {
      const c = LAYER_CONFIGS[layer];
      const chunk = generateChunk(layer, 0, 0, WORLD);
      for (let i = 0; i < chunk.count; i++) {
        const reach = fieldOf(chunk, FIELD.reach, i);
        expect(reach).toBeGreaterThan(0);
        expect(reach).toBeLessThanOrEqual(
          PATH_EXTENT_FACTOR * c.pathRadiusMax + 1e-3,
        );
      }
    }
  });
});

describe("unchanged scroll / parallax behaviour of the packed world", () => {
  it("never alters a swimmer's world record when only the scroll changes", () => {
    const manager = new ChunkManager();
    const bufA = newBuffers();
    const bufB = newBuffers();
    const a = viewAt(0);
    const b = viewAt(40);
    manager.update(a);
    const ra = manager.pack(a, bufA);
    manager.update(b);
    const rb = manager.pack(b, bufB);
    for (const layer of LAYER_NAMES as readonly LayerName[]) {
      const idsA = new Map<string, number[]>();
      for (let i = 0; i < ra.counts[layer]; i++) {
        const rec = Array.from(
          bufA[layer].subarray(i * FIELD_COUNT, (i + 1) * FIELD_COUNT),
        );
        idsA.set(`${rec[FIELD.homeX]}|${rec[FIELD.homeY]}`, rec);
      }
      let shared = 0;
      for (let i = 0; i < rb.counts[layer]; i++) {
        const rec = Array.from(
          bufB[layer].subarray(i * FIELD_COUNT, (i + 1) * FIELD_COUNT),
        );
        const prev = idsA.get(`${rec[FIELD.homeX]}|${rec[FIELD.homeY]}`);
        if (!prev) continue;
        shared++;
        expect(rec).toEqual(prev);
      }
      expect(shared, layer).toBeGreaterThan(0);
    }
  });

  it("keeps far visibility near its configured target while scrolling", () => {
    const target = LAYER_CONFIGS.far.targetCount;
    const manager = new ChunkManager();
    const buffers = newBuffers();
    let sum = 0;
    const scrolls = [0, 500, 1100, 2300, 5000, 7700, 12000, 18000];
    for (const s of scrolls) {
      const v = viewAt(s);
      manager.update(v);
      sum += manager.pack(v, buffers).visible.far;
    }
    const avg = sum / scrolls.length;
    expect(avg).toBeGreaterThan(target * 0.6);
    expect(avg).toBeLessThan(target * 1.4);
  });
});

describe("unchanged swimmer speed settings seam", () => {
  it("keeps the approved debug swim-speed default (0.6) and limits", () => {
    useSpermSettings.getState().reset();
    const s = useSpermSettings.getState();
    expect(s.swimSpeed).toBe(0.6);
    expect(s.sizeScale).toBe(1);
    expect(s.parallaxStrength).toBe(1);
    expect(s.densityMultiplier).toBe(1);
    expect(s.populations).toEqual({ far: 1, mid: 0.7 });
    expect(SPERM_SETTING_LIMITS.swimSpeed).toEqual([0, 3]);
    expect(SPERM_SETTING_LIMITS.population).toEqual([0, 2]);
    expect(SPERM_SETTING_LIMITS.parallaxStrength).toEqual([0, 2]);
  });

  it("gives every swimmer a positive speed inside its layer's configured range", () => {
    for (const layer of LAYER_NAMES) {
      const c = LAYER_CONFIGS[layer];
      expect(c.speedMin).toBeGreaterThan(0);
      expect(c.speedMax).toBeGreaterThan(c.speedMin);
      const chunk = generateChunk(layer, 0, 0, WORLD);
      for (let i = 0; i < chunk.count; i++) {
        const speed = fieldOf(chunk, FIELD.speed, i);
        expect(speed).toBeGreaterThanOrEqual(c.speedMin - 1e-3);
        expect(speed).toBeLessThanOrEqual(c.speedMax + 1e-3);
      }
    }
  });
});
