/**
 * Characterization baseline for swimmer behaviour that must survive the
 * "tail ~3x faster / near layer removed / mid halved / far doubled+schooling /
 * far canvas behind hero, mid canvas above hero" change.
 *
 * Deliberately NOT pinned here (they change on purpose): the set of layers,
 * anything about the near layer, mid and far targetCount, tailFreq ranges and
 * the tail clock scale, far heading/curve distribution, and canvas placement.
 * Only the far and mid layers are exercised by name, and every population or
 * tail-frequency expectation is read from the config rather than frozen.
 */
import { describe, expect, it } from "vitest";
import { swimmerVertexShader } from "../components/ascension/sperm/spermShaders";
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
  type ChunkData,
  SWIM_CONSTANTS,
  SWIM_GLSL,
  type SwimPose,
  generateChunk,
  swimPose,
  swimPosePacked,
  tailLateral,
} from "../lib/sperm/worldgen";

const WORLD = { seed: DEFAULT_WORLD_SEED };
const SURVIVING: readonly LayerName[] = ["far", "mid"];

const fresh = (): SwimPose => ({ x: 0, y: 0, heading: 0 });

function field(chunk: ChunkData, f: number, i: number): number {
  return chunk.fields[f * chunk.capacity + i];
}

function angleDiff(a: number, b: number): number {
  let d = a - b;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d <= -Math.PI) d += 2 * Math.PI;
  return d;
}

function sampleSwimmers(
  layer: LayerName,
): { chunk: ChunkData; i: number; speed: number }[] {
  const out: { chunk: ChunkData; i: number; speed: number }[] = [];
  for (const [cx, cy] of [
    [0, 0],
    [-3, 2],
  ] as const) {
    const chunk = generateChunk(layer, cx, cy, WORLD);
    const n = Math.min(chunk.count, 12);
    for (let i = 0; i < n; i++) {
      out.push({ chunk, i, speed: field(chunk, FIELD.speed, i) });
    }
  }
  return out;
}

/** Build a per-layer record over whatever layers the engine currently has. */
function perLayer(f: (layer: LayerName) => number): Record<LayerName, number> {
  return Object.fromEntries(
    LAYER_NAMES.map((layer) => [layer, f(layer)]),
  ) as Record<LayerName, number>;
}

function viewAt(timelinePx: number, sizeScale = 1): WorldView {
  return {
    width: 1440,
    height: 900,
    scrollY: perLayer((l) => timelinePx * LAYER_CONFIGS[l].parallax),
    densityMultiplier: 1,
    populations: perLayer(() => 1),
    sizeScale,
  };
}

function newBuffers(): PackedBuffers {
  return createPackedBuffers(
    computeQuality({ width: 1440, height: 900 }).maxInstances,
  );
}

describe("unchanged far and mid geometry config", () => {
  it("keeps the far parallax factor at 1 with mid scrolling faster than far (mid factor is retuned on purpose)", () => {
    expect(LAYER_CONFIGS.far.parallax).toBe(1);
    expect(LAYER_CONFIGS.mid.parallax).toBeGreaterThan(
      LAYER_CONFIGS.far.parallax,
    );
  });

  it("keeps swimmer size ranges, chunk sizes, softness and opacity", () => {
    expect([LAYER_CONFIGS.far.sizeMin, LAYER_CONFIGS.far.sizeMax]).toEqual([
      10, 22,
    ]);
    expect([LAYER_CONFIGS.mid.sizeMin, LAYER_CONFIGS.mid.sizeMax]).toEqual([
      70, 140,
    ]);
    expect(LAYER_CONFIGS.far.chunkSize).toBe(900);
    expect(LAYER_CONFIGS.mid.chunkSize).toBe(1200);
    expect(LAYER_CONFIGS.far.softness).toBe(0.05);
    // Mid softness/opacity are retuned on purpose (uniform softness, 100% opacity).
    expect(LAYER_CONFIGS.mid.softness).toBeGreaterThan(0);
    expect(LAYER_CONFIGS.mid.opacity).toBeGreaterThan(0);
    expect(LAYER_CONFIGS.mid.opacity).toBeLessThanOrEqual(1);
    expect(LAYER_CONFIGS.far.opacity).toBe(0.9);
  });

  it("keeps swim speed and path radius ranges (3x retune values)", () => {
    expect([LAYER_CONFIGS.far.speedMin, LAYER_CONFIGS.far.speedMax]).toEqual([
      180, 420,
    ]);
    expect([LAYER_CONFIGS.mid.speedMin, LAYER_CONFIGS.mid.speedMax]).toEqual([
      360, 780,
    ]);
    expect([
      LAYER_CONFIGS.far.pathRadiusMin,
      LAYER_CONFIGS.far.pathRadiusMax,
    ]).toEqual([1050, 2250]);
    expect([
      LAYER_CONFIGS.mid.pathRadiusMin,
      LAYER_CONFIGS.mid.pathRadiusMax,
    ]).toEqual([1800, 3300]);
  });

  it("keeps the reference world, record layout and reach padding", () => {
    expect(PATH_EXTENT_FACTOR).toBe(1.35);
    expect(FIELD_COUNT).toBe(20);
  });

  it("keeps the tail amplitude ranges (only frequency changes)", () => {
    expect([
      LAYER_CONFIGS.far.tailAmpMin,
      LAYER_CONFIGS.far.tailAmpMax,
    ]).toEqual([0.08, 0.16]);
    expect([
      LAYER_CONFIGS.mid.tailAmpMin,
      LAYER_CONFIGS.mid.tailAmpMax,
    ]).toEqual([0.1, 0.2]);
  });

  it("keeps every surviving layer's frequency range positive and ordered", () => {
    for (const layer of SURVIVING) {
      const c = LAYER_CONFIGS[layer];
      expect(c.tailFreqMin, layer).toBeGreaterThan(0);
      expect(c.tailFreqMax, layer).toBeGreaterThan(c.tailFreqMin);
      expect(c.targetCount, layer).toBeGreaterThan(0);
    }
  });
});

describe("unchanged tail wave shape", () => {
  it("keeps the envelope power and phase multiplier", () => {
    expect(SWIM_CONSTANTS.TAIL_ENV_POWER).toBe(1.5);
    expect(SWIM_CONSTANTS.TAIL_PHASE_MUL).toBe(2);
  });

  it("evaluates tailLateral as pinned neck, power envelope, travelling sine", () => {
    expect(tailLateral(0, 3.7, 100, 0.12, 1.5, 10, 0.4)).toBe(0);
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
    const period = (2 * Math.PI) / freq;
    expect(
      tailLateral(s, tt + period, size, amp, waves, freq, phase),
    ).toBeCloseTo(tailLateral(s, tt, size, amp, waves, freq, phase), 8);
    expect(tailLateral(s, tt, size * 2, amp, waves, freq, phase)).toBeCloseTo(
      2 * tailLateral(s, tt, size, amp, waves, freq, phase),
      8,
    );
  });

  it("generates tail parameters inside the configured ranges", () => {
    for (const layer of SURVIVING) {
      const c = LAYER_CONFIGS[layer];
      const chunk = generateChunk(layer, 1, -1, WORLD);
      expect(chunk.count, layer).toBeGreaterThan(0);
      for (let i = 0; i < chunk.count; i++) {
        const freq = field(chunk, FIELD.tailFreq, i);
        const amp = field(chunk, FIELD.tailAmp, i);
        const waves = field(chunk, FIELD.tailWaves, i);
        expect(freq).toBeGreaterThanOrEqual(c.tailFreqMin - 1e-4);
        expect(freq).toBeLessThanOrEqual(c.tailFreqMax + 1e-4);
        expect(amp).toBeGreaterThanOrEqual(c.tailAmpMin - 1e-6);
        expect(amp).toBeLessThanOrEqual(c.tailAmpMax + 1e-6);
        expect(waves).toBeGreaterThanOrEqual(1.1 - 1e-6);
        expect(waves).toBeLessThanOrEqual(1.9 + 1e-6);
      }
    }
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
    for (const layer of SURVIVING) {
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
        for (const f of [FIELD.tailAmp, FIELD.tailWaves]) {
          expect(bufB[layer][o + f]).toBe(bufA[layer][oa + f]);
        }
      }
      expect(compared, layer).toBeGreaterThan(0);
    }
  });
});

describe("unchanged world-space generation", () => {
  it("is deterministic for a given layer, chunk and seed", () => {
    for (const layer of SURVIVING) {
      const a = generateChunk(layer, 4, -2, WORLD);
      const b = generateChunk(layer, 4, -2, WORLD);
      expect(b.count).toBe(a.count);
      for (let i = 0; i < a.count; i++) {
        for (const f of [FIELD.homeX, FIELD.homeY, FIELD.size, FIELD.speed]) {
          expect(field(b, f, i)).toBe(field(a, f, i));
        }
      }
    }
  });

  it("places homes uniformly inside their chunk (far homes may be clustered up to SCHOOL_MAX_SHIFT outside)", () => {
    for (const layer of SURVIVING) {
      const cs = LAYER_CONFIGS[layer].chunkSize;
      const slack = (layer === "far" ? SCHOOL_MAX_SHIFT : 0) / cs + 1e-4;
      let sumX = 0;
      let sumY = 0;
      let n = 0;
      for (let cx = -2; cx <= 2; cx++) {
        for (let cy = -2; cy <= 2; cy++) {
          const chunk = generateChunk(layer, cx, cy, WORLD);
          for (let i = 0; i < chunk.count; i++) {
            const fx = field(chunk, FIELD.homeX, i) / cs - cx;
            const fy = field(chunk, FIELD.homeY, i) / cs - cy;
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
      expect(Math.abs(sumX / n - 0.5), layer).toBeLessThan(0.05);
      expect(Math.abs(sumY / n - 0.5), layer).toBeLessThan(0.05);
    }
  });

  it("keeps sizes and speeds inside the configured ranges, with a bounded reach", () => {
    for (const layer of SURVIVING) {
      const c = LAYER_CONFIGS[layer];
      const chunk = generateChunk(layer, 2, 3, WORLD);
      expect(chunk.count, layer).toBeGreaterThan(0);
      for (let i = 0; i < chunk.count; i++) {
        const size = field(chunk, FIELD.size, i);
        expect(size).toBeGreaterThanOrEqual(c.sizeMin - 1e-3);
        expect(size).toBeLessThanOrEqual(c.sizeMax + 1e-3);
        const speed = field(chunk, FIELD.speed, i);
        expect(speed).toBeGreaterThanOrEqual(c.speedMin - 1e-3);
        expect(speed).toBeLessThanOrEqual(c.speedMax + 1e-3);
        const reach = field(chunk, FIELD.reach, i);
        expect(reach).toBeGreaterThan(0);
        expect(reach).toBeLessThanOrEqual(
          PATH_EXTENT_FACTOR * c.pathRadiusMax + 1e-3,
        );
      }
    }
  });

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
    for (const layer of SURVIVING) {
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

  it("keeps average visible counts near each surviving layer's configured target", () => {
    const manager = new ChunkManager();
    const buffers = newBuffers();
    const sums: Partial<Record<LayerName, number>> = {};
    let samples = 0;
    for (const scroll of [0, 700, 2100, 6400, 11000, 17000]) {
      const view = viewAt(scroll);
      manager.update(view);
      const { visible } = manager.pack(view, buffers);
      for (const layer of SURVIVING) {
        sums[layer] = (sums[layer] ?? 0) + visible[layer];
      }
      samples++;
    }
    for (const layer of SURVIVING) {
      const avg = (sums[layer] ?? 0) / samples;
      const target = LAYER_CONFIGS[layer].targetCount;
      expect(avg, layer).toBeGreaterThan(target * 0.4);
      expect(avg, layer).toBeLessThan(target * 1.8);
    }
  });
});

describe("unchanged swim trajectories", () => {
  it("gives every swimmer a meaningful net displacement over several seconds", () => {
    const SECONDS = 4;
    for (const layer of SURVIVING) {
      const swimmers = sampleSwimmers(layer);
      expect(swimmers.length, layer).toBeGreaterThan(5);
      for (const { chunk, i, speed } of swimmers) {
        const a = { ...swimPose(chunk, i, 10, fresh()) };
        const b = swimPose(chunk, i, 10 + SECONDS, fresh());
        const disp = Math.hypot(b.x - a.x, b.y - a.y);
        expect(disp).toBeGreaterThan(0.15 * speed * SECONDS);
        expect(disp).toBeLessThan(1.6 * speed * SECONDS + 1);
      }
    }
  });

  it("keeps each swimmer inside its recorded reach around home", () => {
    for (const layer of SURVIVING) {
      for (const { chunk, i } of sampleSwimmers(layer)) {
        const hx = field(chunk, FIELD.homeX, i);
        const hy = field(chunk, FIELD.homeY, i);
        const reach = field(chunk, FIELD.reach, i);
        for (let t = 0; t < 600; t += 3.7) {
          const p = swimPose(chunk, i, t, fresh());
          expect(Math.hypot(p.x - hx, p.y - hy)).toBeLessThanOrEqual(
            reach * 1.001 + 1e-3,
          );
        }
      }
    }
  });

  it("never jumps between small time steps (position and heading)", () => {
    const DT = 1 / 60;
    for (const layer of SURVIVING) {
      for (const { chunk, i, speed } of sampleSwimmers(layer).slice(0, 6)) {
        let maxStep = 0;
        let maxTurn = 0;
        for (const base of [0, 250, 5000]) {
          let prev = { ...swimPose(chunk, i, base, fresh()) };
          for (let k = 1; k <= 300; k++) {
            const cur = swimPose(chunk, i, base + k * DT, fresh());
            maxStep = Math.max(
              maxStep,
              Math.hypot(cur.x - prev.x, cur.y - prev.y),
            );
            maxTurn = Math.max(
              maxTurn,
              Math.abs(angleDiff(cur.heading, prev.heading)),
            );
            prev = { ...cur };
          }
        }
        expect(maxStep).toBeLessThanOrEqual(1.6 * speed * DT + 1e-6);
        expect(maxTurn).toBeLessThan(0.1);
      }
    }
  });

  it("is a pure function of time (pose does not depend on call history)", () => {
    const chunk = generateChunk("mid", 0, 0, WORLD);
    const p1 = { ...swimPose(chunk, 2, 12.34, fresh()) };
    swimPose(chunk, 2, 0.1, fresh());
    swimPose(chunk, 2, 77, fresh());
    expect(swimPose(chunk, 2, 12.34, fresh())).toEqual(p1);
  });

  it("points the head along the instantaneous direction of travel", () => {
    const H = 1e-4;
    for (const layer of SURVIVING) {
      for (const { chunk, i } of sampleSwimmers(layer).slice(0, 6)) {
        for (const t of [0, 1.3, 7.9, 23.4, 61]) {
          const before = { ...swimPose(chunk, i, t - H, fresh()) };
          const after = swimPose(chunk, i, t + H, fresh());
          const mid = swimPose(chunk, i, t, fresh());
          const heading = Math.atan2(after.y - before.y, after.x - before.x);
          expect(Math.abs(angleDiff(mid.heading, heading))).toBeLessThan(2e-3);
        }
      }
    }
  });

  it("packs swimPose identically for the SoA chunk and interleaved buffers", () => {
    const chunk = generateChunk("far", 1, -1, WORLD);
    const packed = new Float32Array(chunk.count * FIELD_COUNT);
    for (let i = 0; i < chunk.count; i++) {
      for (let f = 0; f < FIELD_COUNT; f++) {
        packed[i * FIELD_COUNT + f] = field(chunk, f, i);
      }
    }
    for (let i = 0; i < Math.min(chunk.count, 40); i++) {
      for (const t of [0, 3.3, 41.7]) {
        expect(swimPosePacked(packed, i, t, fresh())).toEqual(
          swimPose(chunk, i, t, fresh()),
        );
      }
    }
  });

  it("still runs the shared GLSL swim helpers in the vertex shader", () => {
    expect(swimmerVertexShader).toContain(SWIM_GLSL);
    expect(swimmerVertexShader).toContain(
      "swimPose(aA, aB, aC, aE, uSwimTime)",
    );
    for (const attr of ["aA", "aB", "aC", "aD", "aE"]) {
      expect(swimmerVertexShader).toContain(`attribute vec4 ${attr};`);
    }
  });
});

describe("unchanged swimmer settings seam", () => {
  it("keeps the debug multipliers' approved defaults (swim 0.6, MID 0.7) and limits", () => {
    useSpermSettings.getState().reset();
    const s = useSpermSettings.getState();
    expect(s.swimSpeed).toBe(0.6);
    expect(s.sizeScale).toBe(1);
    expect(s.parallaxStrength).toBe(1);
    expect(s.densityMultiplier).toBe(1);
    expect(s.populations.far).toBe(1);
    expect(s.populations.mid).toBe(0.7);
    expect(SPERM_SETTING_LIMITS.swimSpeed).toEqual([0, 3]);
    expect(SPERM_SETTING_LIMITS.population).toEqual([0, 2]);
    expect(SPERM_SETTING_LIMITS.parallaxStrength).toEqual([0, 2]);
  });
});
