import { describe, expect, it } from "vitest";
import {
  ChunkManager,
  type LayerNumbers,
  type PackResult,
  type PackedBuffers,
  type WorldView,
  computeQuality,
  createPackedBuffers,
} from "../lib/sperm/chunkManager";
import {
  DEFAULT_WORLD_SEED,
  FIELD,
  FIELD_COUNT,
  INSTANCE_STRIDE,
  LAYER_CONFIGS,
  LAYER_NAMES,
  type LayerName,
  MAX_DENSITY_FACTOR,
  SCHOOL_MAX_SHIFT,
} from "../lib/sperm/config";
import { hashInts, mulberry32 } from "../lib/sperm/rng";
import {
  SPERM_SETTING_LIMITS,
  useSpermSettings,
} from "../lib/sperm/spermSettings";
import {
  type SwimPose,
  chunkCapacity,
  generateChunk,
  keptCount,
  swimPose,
} from "../lib/sperm/worldgen";

const WORLD = { seed: DEFAULT_WORLD_SEED };

function viewAt(
  timelinePx: number,
  overrides: Partial<WorldView> = {},
): WorldView {
  return {
    width: 1440,
    height: 900,
    scrollY: {
      far: timelinePx * LAYER_CONFIGS.far.parallax,
      mid: timelinePx * LAYER_CONFIGS.mid.parallax,
    },
    densityMultiplier: 1,
    populations: { far: 1, mid: 1 },
    sizeScale: 1,
    ...overrides,
  };
}

function newBuffers(): PackedBuffers {
  return createPackedBuffers(
    computeQuality({ width: 1440, height: 900 }).maxInstances,
  );
}

/** Copy of the packed instance records of one layer, as arrays of FIELD_COUNT floats. */
function records(
  buffers: PackedBuffers,
  layer: LayerName,
  n: number,
): number[][] {
  const out: number[][] = [];
  for (let i = 0; i < n; i++) {
    out.push(
      Array.from(
        buffers[layer].subarray(i * FIELD_COUNT, (i + 1) * FIELD_COUNT),
      ),
    );
  }
  return out;
}

function packAll(
  manager: ChunkManager,
  view: WorldView,
  buffers: PackedBuffers,
): { result: PackResult; recs: Record<LayerName, number[][]> } {
  manager.update(view);
  const result = manager.pack(view, buffers);
  const recs = {
    far: records(buffers, "far", result.counts.far),
    mid: records(buffers, "mid", result.counts.mid),
  };
  return { result, recs };
}

const idOf = (r: number[]): string =>
  `${r[FIELD.homeX]}|${r[FIELD.homeY]}|${r[FIELD.seed]}`;

describe("swimmer world configuration", () => {
  it("uses two layers (far, mid) with parallax far < mid < timeline and a far-heavy population ordering", () => {
    // Parallax factors are retuned on purpose (far 0.2, mid 0.45); only the ordering is a baseline.
    expect(LAYER_CONFIGS.far.parallax).toBeLessThan(LAYER_CONFIGS.mid.parallax);
    expect(LAYER_CONFIGS.mid.parallax).toBeLessThan(1);
    expect([...LAYER_NAMES]).toEqual(["far", "mid"]);
    expect(Object.keys(LAYER_CONFIGS).sort()).toEqual(["far", "mid"]);
    // Exact population targets are intentionally tunable; only the ordering is a baseline.
    expect(LAYER_CONFIGS.far.targetCount).toBeGreaterThan(
      LAYER_CONFIGS.mid.targetCount,
    );
    expect(LAYER_CONFIGS.mid.targetCount).toBeGreaterThan(0);
  });

  it("makes the mid layer larger than the far layer", () => {
    expect(LAYER_CONFIGS.far.sizeMax).toBeLessThan(LAYER_CONFIGS.mid.sizeMin);
  });

  it("keeps both populations positive, far-heavy and finite (exact targets are retuned on purpose)", () => {
    expect(Number.isFinite(LAYER_CONFIGS.far.targetCount)).toBe(true);
    expect(LAYER_CONFIGS.mid.targetCount).toBeGreaterThan(0);
    expect(LAYER_CONFIGS.far.targetCount).toBeGreaterThan(
      LAYER_CONFIGS.mid.targetCount,
    );
  });

  it("uses the size ranges far 10-22, mid 70-140", () => {
    expect([LAYER_CONFIGS.far.sizeMin, LAYER_CONFIGS.far.sizeMax]).toEqual([
      10, 22,
    ]);
    expect([LAYER_CONFIGS.mid.sizeMin, LAYER_CONFIGS.mid.sizeMax]).toEqual([
      70, 140,
    ]);
  });

  it("lays out 20 floats per swimmer as five vec4 groups with unique, dense field indices", () => {
    expect(FIELD_COUNT).toBe(20);
    expect(INSTANCE_STRIDE).toBe(FIELD_COUNT);
    const indices = Object.values(FIELD).sort((a, b) => a - b);
    expect(indices).toEqual(Array.from({ length: 20 }, (_, i) => i));
    // The shader reads aA..aE at offsets 0/4/8/12/16.
    expect([FIELD.homeX, FIELD.size, FIELD.heading]).toEqual([0, 2, 3]);
    expect([FIELD.speed, FIELD.phase, FIELD.phase2, FIELD.curveRate]).toEqual([
      4, 5, 6, 7,
    ]);
    expect([
      FIELD.amp1,
      FIELD.tailFreq,
      FIELD.tailAmp,
      FIELD.tailWaves,
    ]).toEqual([8, 9, 10, 11]);
    expect([FIELD.seed, FIELD.tint, FIELD.gloss, FIELD.threshold]).toEqual([
      12, 13, 14, 15,
    ]);
    expect([FIELD.amp2, FIELD.ratio1, FIELD.ratio2, FIELD.reach]).toEqual([
      16, 17, 18, 19,
    ]);
  });
});

describe("rng", () => {
  it("hashes and generates identical sequences for identical inputs", () => {
    expect(hashInts(1, 2, 3, 4)).toBe(hashInts(1, 2, 3, 4));
    expect(hashInts(1, 2, 3, 4)).not.toBe(hashInts(1, 2, 3, 5));
    const a = mulberry32(42);
    const b = mulberry32(42);
    const seqA = [a(), a(), a()];
    expect(seqA).toEqual([b(), b(), b()]);
    for (const v of seqA) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });
});

describe("deterministic chunk generation", () => {
  it("generates identical swimmers for the same chunk every time", () => {
    for (const layer of LAYER_NAMES) {
      const a = generateChunk(layer, 3, -2, WORLD);
      const b = generateChunk(layer, 3, -2, WORLD);
      expect(b.count).toBe(a.count);
      expect(Array.from(b.fields)).toEqual(Array.from(a.fields));
    }
  });

  it("is unaffected by a dirty reused buffer", () => {
    const fresh = generateChunk("mid", 1, 1, WORLD);
    const dirty = new Float32Array(chunkCapacity("mid") * FIELD_COUNT).fill(
      123.5,
    );
    const reused = generateChunk("mid", 1, 1, WORLD, dirty);
    const n = fresh.capacity;
    for (let f = 0; f < FIELD_COUNT; f++) {
      for (let i = 0; i < fresh.count; i++) {
        expect(reused.fields[f * n + i]).toBe(fresh.fields[f * n + i]);
      }
    }
  });

  it("differs between neighbouring chunks, layers and seeds", () => {
    const base = generateChunk("far", 0, 0, WORLD);
    const first = (c: typeof base) => c.fields[FIELD.homeX * c.capacity];
    expect(first(generateChunk("far", 1, 0, WORLD))).not.toBe(first(base));
    expect(first(generateChunk("far", 0, 1, WORLD))).not.toBe(first(base));
    expect(first(generateChunk("mid", 0, 0, WORLD))).not.toBe(first(base));
    expect(first(generateChunk("far", 0, 0, { seed: 7 }))).not.toBe(
      first(base),
    );
  });

  it("places candidates inside their chunk and within configured ranges", () => {
    for (const layer of LAYER_NAMES) {
      const c = LAYER_CONFIGS[layer];
      const chunk = generateChunk(layer, -2, 4, WORLD);
      const n = chunk.capacity;
      expect(chunk.count).toBeGreaterThan(0);
      expect(chunk.count).toBeLessThanOrEqual(chunk.capacity);
      for (let i = 0; i < chunk.count; i++) {
        const x = chunk.fields[FIELD.homeX * n + i];
        const y = chunk.fields[FIELD.homeY * n + i];
        const size = chunk.fields[FIELD.size * n + i];
        // Far homes are clustered toward school centres, which may pull a home
        // up to SCHOOL_MAX_SHIFT outside its chunk; other layers stay inside.
        const slack = (layer === "far" ? SCHOOL_MAX_SHIFT : 0) + 1e-3;
        expect(x).toBeGreaterThanOrEqual(-2 * c.chunkSize - slack);
        expect(x).toBeLessThanOrEqual(-1 * c.chunkSize + slack);
        expect(y).toBeGreaterThanOrEqual(4 * c.chunkSize - slack);
        expect(y).toBeLessThanOrEqual(5 * c.chunkSize + slack);
        expect(size).toBeGreaterThanOrEqual(c.sizeMin - 1e-3);
        expect(size).toBeLessThanOrEqual(c.sizeMax + 1e-3);
      }
    }
  });
});

describe("stable prefix density", () => {
  it("keeps thresholds ascending so the kept set is a prefix", () => {
    const chunk = generateChunk("far", 2, 2, WORLD);
    const n = chunk.capacity;
    for (let i = 1; i < chunk.count; i++) {
      expect(chunk.fields[FIELD.threshold * n + i]).toBeGreaterThanOrEqual(
        chunk.fields[FIELD.threshold * n + i - 1],
      );
    }
  });

  it("only grows the kept count as the multiplier rises, up to everything", () => {
    for (const layer of LAYER_NAMES) {
      const chunk = generateChunk(layer, 0, 0, WORLD);
      expect(keptCount(chunk, 0)).toBe(0);
      let previous = 0;
      for (let m = 0.1; m <= MAX_DENSITY_FACTOR; m += 0.1) {
        const k = keptCount(chunk, m);
        expect(k).toBeGreaterThanOrEqual(previous);
        previous = k;
      }
      expect(keptCount(chunk, MAX_DENSITY_FACTOR)).toBe(chunk.count);
      expect(keptCount(chunk, 100)).toBe(chunk.count);
    }
  });

  it("generates each candidate independently of the density setting", () => {
    // Raising density from 0.5 to 1.5 appends swimmers; the existing ones keep their exact records.
    const low = new ChunkManager();
    const high = new ChunkManager();
    const lowPack = packAll(
      low,
      viewAt(0, { densityMultiplier: 0.5 }),
      newBuffers(),
    );
    const highPack = packAll(
      high,
      viewAt(0, { densityMultiplier: 1.5 }),
      newBuffers(),
    );
    for (const layer of LAYER_NAMES) {
      const lowRecs = lowPack.recs[layer];
      const highIds = new Map(highPack.recs[layer].map((r) => [idOf(r), r]));
      expect(highPack.recs[layer].length).toBeGreaterThan(lowRecs.length);
      for (const r of lowRecs) expect(highIds.get(idOf(r))).toEqual(r);
    }
  });

  it("removing density again leaves the survivors untouched", () => {
    const manager = new ChunkManager();
    const buffers = newBuffers();
    const dense = packAll(
      manager,
      viewAt(0, { densityMultiplier: 1.5 }),
      buffers,
    );
    const sparse = packAll(
      manager,
      viewAt(0, { densityMultiplier: 0.7 }),
      buffers,
    );
    const denseIds = new Set(dense.recs.far.map(idOf));
    expect(sparse.recs.far.length).toBeLessThan(dense.recs.far.length);
    for (const r of sparse.recs.far) expect(denseIds.has(idOf(r))).toBe(true);
  });

  it("applies per-layer population overrides to that layer only", () => {
    const base = packAll(new ChunkManager(), viewAt(0), newBuffers());
    const none = packAll(
      new ChunkManager(),
      viewAt(0, { populations: { far: 1, mid: 0 } }),
      newBuffers(),
    );
    expect(none.result.counts.mid).toBe(0);
    expect(none.result.counts.far).toBe(base.result.counts.far);
  });
});

describe("packing a view", () => {
  it("keeps every layer populated at various scroll positions", () => {
    const manager = new ChunkManager();
    const buffers = newBuffers();
    for (const scroll of [0, 350, 1200, 4000, 9000, 25000]) {
      const { result } = packAll(manager, viewAt(scroll), buffers);
      // Thresholds are relative to the configured targets so a retuned population stays valid.
      // Far swimmers travel in compact schools (clumped), so the instantaneous
      // on-screen count varies a lot more than a uniform field's; only require
      // that a layer is never emptied (the average is checked separately).
      for (const layer of LAYER_NAMES) {
        expect(result.visible[layer]).toBeGreaterThan(
          LAYER_CONFIGS[layer].targetCount * 0.1,
        );
      }
      expect(result.visible.total).toBeGreaterThan(0);
      expect(result.counts.total).toBeGreaterThanOrEqual(result.visible.total);
      expect(result.counts.total).toBe(result.counts.far + result.counts.mid);
    }
  });

  it("is far-heavy: far > mid visible swimmers", () => {
    const { result } = packAll(new ChunkManager(), viewAt(0), newBuffers());
    expect(result.visible.far).toBeGreaterThan(result.visible.mid);
  });

  it("lands within reach of the per-layer targets on average", () => {
    const manager = new ChunkManager();
    const buffers = newBuffers();
    const sums: LayerNumbers = { far: 0, mid: 0 };
    const scrolls = [0, 500, 1100, 2300, 5000, 7700, 12000, 18000];
    for (const s of scrolls) {
      const { result } = packAll(manager, viewAt(s), buffers);
      for (const layer of LAYER_NAMES) sums[layer] += result.visible[layer];
    }
    for (const layer of LAYER_NAMES) {
      const avg = sums[layer] / scrolls.length;
      const target = LAYER_CONFIGS[layer].targetCount;
      expect(avg).toBeGreaterThan(target * 0.6);
      expect(avg).toBeLessThan(target * 1.4);
    }
  });

  it("returns the same swimmers when scrolling away and back", () => {
    const manager = new ChunkManager();
    const buffers = newBuffers();
    const first = packAll(manager, viewAt(800), buffers);
    packAll(manager, viewAt(6000), buffers);
    packAll(manager, viewAt(-3000), buffers);
    const again = packAll(manager, viewAt(800), buffers);
    expect(again.result.counts.total).toBe(first.result.counts.total);
    for (const layer of LAYER_NAMES)
      expect(again.recs[layer]).toEqual(first.recs[layer]);
  });

  it("returns the same swimmers from a brand-new manager (world is a pure function of position)", () => {
    const a = packAll(new ChunkManager(), viewAt(2500), newBuffers());
    const b = packAll(new ChunkManager(), viewAt(2500), newBuffers());
    for (const layer of LAYER_NAMES)
      expect(b.recs[layer]).toEqual(a.recs[layer]);
  });

  it("keeps swimmers' world coordinates fixed while scroll changes", () => {
    // Scrolling only moves the view; the packed world record of a swimmer never changes.
    const manager = new ChunkManager();
    const buffers = newBuffers();
    const at0 = packAll(manager, viewAt(0), buffers);
    const at100 = packAll(manager, viewAt(100), buffers);
    for (const layer of LAYER_NAMES) {
      const ids0 = new Map(at0.recs[layer].map((r) => [idOf(r), r]));
      let shared = 0;
      for (const r of at100.recs[layer]) {
        const prev = ids0.get(idOf(r));
        if (!prev) continue;
        shared++;
        expect(r[FIELD.homeY]).toBe(prev[FIELD.homeY]);
      }
      expect(shared).toBeGreaterThan(0);
    }
  });

  it("scales packed size with sizeScale without touching other fields", () => {
    const base = packAll(new ChunkManager(), viewAt(0), newBuffers());
    const big = packAll(
      new ChunkManager(),
      viewAt(0, { sizeScale: 2 }),
      newBuffers(),
    );
    const baseById = new Map(base.recs.mid.map((r) => [idOf(r), r]));
    let compared = 0;
    for (const r of big.recs.mid) {
      const b = baseById.get(idOf(r));
      if (!b) continue;
      compared++;
      expect(r[FIELD.size]).toBeCloseTo(b[FIELD.size] * 2, 3);
      expect(r[FIELD.speed]).toBe(b[FIELD.speed]);
    }
    expect(compared).toBeGreaterThan(0);
  });

  it("never writes beyond the preallocated per-layer buffer capacity", () => {
    const tiny: PackedBuffers = createPackedBuffers({
      far: 10,
      mid: 5,
    });
    const manager = new ChunkManager();
    const view = viewAt(0, { densityMultiplier: 2 });
    manager.update(view);
    const result = manager.pack(view, tiny);
    expect(result.counts.far).toBe(10);
    expect(result.counts.mid).toBe(5);
  });
});

describe("bounded chunk cache", () => {
  it("keeps the cache bounded while sweeping a very long scroll and still repacks identically", () => {
    const maxChunksPerLayer = 12;
    const manager = new ChunkManager({ maxChunksPerLayer });
    const buffers = newBuffers();
    const reference = packAll(manager, viewAt(1000), buffers);
    let peak = 0;
    for (let s = 1000; s < 400000; s += 900) {
      manager.update(viewAt(s));
      peak = Math.max(peak, manager.chunkCount);
    }
    // Chunks needed by the live view may transiently exceed the soft cap, but history must not accumulate.
    const sweptChunks = (400000 / LAYER_CONFIGS.far.chunkSize) * 4;
    expect(peak).toBeLessThan(sweptChunks);
    // The live view now needs many more chunks (3x path radius widens every
    // layer's range), so the bound is relative to the live range, not a
    // fixed small number: history must not accumulate beyond it.
    const finalView = viewAt(399700);
    let live = 0;
    for (const layer of LAYER_NAMES) {
      const r = manager.getChunkRange(layer, finalView, true);
      live += (r.cx1 - r.cx0 + 1) * (r.cy1 - r.cy0 + 1);
    }
    expect(manager.chunkCount).toBeLessThanOrEqual(live * 2);
    expect(manager.chunkCount).toBeLessThan(sweptChunks / 2);
    const back = packAll(manager, viewAt(1000), buffers);
    for (const layer of LAYER_NAMES)
      expect(back.recs[layer]).toEqual(reference.recs[layer]);
  }, 30_000);

  it("clear() empties the cache", () => {
    const manager = new ChunkManager();
    manager.update(viewAt(0));
    expect(manager.chunkCount).toBeGreaterThan(0);
    manager.clear();
    expect(manager.chunkCount).toBe(0);
  });
});

describe("quality tiers", () => {
  it("uses full density on desktop and reduces it for narrow or mobile screens", () => {
    const desktop = computeQuality({ width: 1440, height: 900 });
    expect(desktop.densityMultiplier).toBe(1);
    expect(desktop.swimTimeScale).toBe(1);
    expect(desktop.reducedMotion).toBe(false);
    const phone = computeQuality({ width: 390, height: 844, isMobile: true });
    expect(phone.densityMultiplier).toBeLessThan(1.2);
    expect(phone.maxInstances.far).toBeLessThan(
      Math.ceil(desktop.maxInstances.far * 2.2) + 1,
    );
  });

  it("slows the swim and tail clocks under reduced motion", () => {
    const q = computeQuality({ width: 1440, height: 900, reducedMotion: true });
    expect(q.reducedMotion).toBe(true);
    expect(q.swimTimeScale).toBeLessThan(0.1);
    expect(q.tailTimeScale).toBeLessThan(0.2);
  });
});

describe("analytic swimming", () => {
  const out = (): SwimPose => ({ x: 0, y: 0, heading: 0 });

  it("is a pure function of swim time (repeatable, order independent)", () => {
    const chunk = generateChunk("mid", 0, 0, WORLD);
    const a1 = { ...swimPose(chunk, 3, 12.5, out()) };
    swimPose(chunk, 3, 99, out());
    const a2 = { ...swimPose(chunk, 3, 12.5, out()) };
    expect(a2).toEqual(a1);
  });

  it("actually moves over time with finite poses", () => {
    // The swim model (bounded loop vs continuous travel) is intentionally changing,
    // so only motion and finiteness are baselined here.
    for (const layer of LAYER_NAMES) {
      const chunk = generateChunk(layer, 0, 0, WORLD);
      let moved = false;
      for (let i = 0; i < Math.min(chunk.count, 20); i++) {
        const p0 = { ...swimPose(chunk, i, 0, out()) };
        for (let t = 0; t < 400; t += 7.3) {
          const p = swimPose(chunk, i, t, out());
          expect(Number.isFinite(p.x)).toBe(true);
          expect(Number.isFinite(p.y)).toBe(true);
          expect(Number.isFinite(p.heading)).toBe(true);
          if (Math.hypot(p.x - p0.x, p.y - p0.y) > 1) moved = true;
        }
      }
      expect(moved).toBe(true);
    }
  });

  it("does not depend on scroll: the pose of a packed swimmer uses only world fields and time", () => {
    const manager = new ChunkManager();
    const buffers = newBuffers();
    const a = packAll(manager, viewAt(0), buffers);
    const rec = a.recs.mid[0];
    const b = packAll(manager, viewAt(5), buffers);
    const same = b.recs.mid.find((r) => idOf(r) === idOf(rec));
    expect(same).toBeDefined();
    expect(same).toEqual(rec);
  });
});

describe("useSpermSettings store", () => {
  it("clamps tunables, updates a single layer population and resets", () => {
    const s = useSpermSettings.getState();
    s.reset();
    s.setDensityMultiplier(50);
    expect(useSpermSettings.getState().densityMultiplier).toBe(
      SPERM_SETTING_LIMITS.densityMultiplier[1],
    );
    s.setDensityMultiplier(-1);
    expect(useSpermSettings.getState().densityMultiplier).toBe(
      SPERM_SETTING_LIMITS.densityMultiplier[0],
    );
    s.setPopulation("mid", 0.25);
    expect(useSpermSettings.getState().populations).toEqual({
      far: 1,
      mid: 0.25,
    });
    s.setSwimSpeed(2);
    s.setSizeScale(1.5);
    s.setParallaxStrength(0.5);
    s.togglePaused();
    const mid = useSpermSettings.getState();
    expect([
      mid.swimSpeed,
      mid.sizeScale,
      mid.parallaxStrength,
      mid.paused,
    ]).toEqual([2, 1.5, 0.5, true]);
    s.setReadouts({ far: 1, mid: 2, total: 3 }, 59);
    s.reset();
    const after = useSpermSettings.getState();
    expect(after.densityMultiplier).toBe(1);
    expect(after.populations).toEqual({ far: 1, mid: 0.7 });
    expect(after.swimSpeed).toBe(0.6);
    expect(after.paused).toBe(false);
    // readouts are untouched by reset
    expect(after.visibleCount.total).toBe(3);
    expect(after.fps).toBe(59);
  });
});
