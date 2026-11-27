/**
 * Characterization baseline for swimmer-scene invariants that must survive the
 * "cursor attraction ~300px / stronger far schooling / mid tail rendering"
 * change. Deliberately NOT pinned: attraction radius or strength, any SCHOOL_*
 * constant, clustering numbers, mid softness and tail shader alpha.
 *
 * Protected: cursor state never leaks into the CPU-side world (attraction is a
 * GPU concern, so populations, culling and packed records are pointer
 * independent), populations scale with the per-layer multipliers, and the
 * parallax offsets handed to the world stay proportional to the timeline.
 */
import { afterEach, describe, expect, it } from "vitest";
import { spermPointer } from "../components/ascension/sperm/spermPointer";
import {
  ChunkManager,
  type PackedBuffers,
  type WorldView,
  computeQuality,
  createPackedBuffers,
} from "../lib/sperm/chunkManager";
import {
  FIELD_COUNT,
  LAYER_CONFIGS,
  LAYER_NAMES,
  type LayerName,
} from "../lib/sperm/config";

function view(
  timelinePx: number,
  populations: Record<LayerName, number> = { far: 1, mid: 1 },
): WorldView {
  return {
    width: 1440,
    height: 900,
    scrollY: {
      far: timelinePx * LAYER_CONFIGS.far.parallax,
      mid: timelinePx * LAYER_CONFIGS.mid.parallax,
    },
    densityMultiplier: 1,
    populations,
    sizeScale: 1,
  };
}

function buffers(): PackedBuffers {
  return createPackedBuffers(
    computeQuality({ width: 1440, height: 900 }).maxInstances,
  );
}

function packOnce(v: WorldView) {
  const manager = new ChunkManager();
  const buf = buffers();
  manager.update(v);
  const result = manager.pack(v, buf);
  return { result, buf };
}

afterEach(() => {
  spermPointer.x = 0;
  spermPointer.y = 0;
  spermPointer.active = false;
});

describe("swimmer world is independent of the cursor", () => {
  it("packs identical counts and records whether or not a cursor is active", () => {
    const v = view(1200);
    spermPointer.active = false;
    const idle = packOnce(v);

    spermPointer.x = 700;
    spermPointer.y = 400;
    spermPointer.active = true;
    const hovering = packOnce(v);

    for (const layer of LAYER_NAMES) {
      const n = idle.result.counts[layer];
      expect(n, layer).toBeGreaterThan(0);
      expect(hovering.result.counts[layer], layer).toBe(n);
      expect(hovering.result.visible[layer], layer).toBe(
        idle.result.visible[layer],
      );
      expect(
        Array.from(hovering.buf[layer].subarray(0, n * FIELD_COUNT)),
        layer,
      ).toEqual(Array.from(idle.buf[layer].subarray(0, n * FIELD_COUNT)));
    }
  });
});

describe("populations", () => {
  it("keeps both surviving layers populated and under their instance caps", () => {
    const { maxInstances } = computeQuality({ width: 1440, height: 900 });
    const { result } = packOnce(view(0));
    for (const layer of LAYER_NAMES) {
      expect(result.counts[layer], layer).toBeGreaterThan(0);
      expect(result.counts[layer], layer).toBeLessThanOrEqual(
        maxInstances[layer],
      );
    }
  });

  it("lets one layer's multiplier empty it without touching the other layer", () => {
    const base = packOnce(view(0));
    const noMid = packOnce(view(0, { far: 1, mid: 0 }));
    const noFar = packOnce(view(0, { far: 0, mid: 1 }));
    expect(noMid.result.counts.mid).toBe(0);
    expect(noMid.result.counts.far).toBe(base.result.counts.far);
    expect(noFar.result.counts.far).toBe(0);
    expect(noFar.result.counts.mid).toBe(base.result.counts.mid);
  });

  it("repacks the same view to the same visible populations (deterministic world)", () => {
    const a = packOnce(view(3300));
    const b = packOnce(view(3300));
    expect(b.result.visible).toEqual(a.result.visible);
    expect(b.result.counts).toEqual(a.result.counts);
  });
});

describe("parallax into the world", () => {
  it("keeps far < mid < timeline (1x) parallax, scaling linearly in the same direction", () => {
    expect(LAYER_CONFIGS.far.parallax).toBeLessThan(LAYER_CONFIGS.mid.parallax);
    expect(LAYER_CONFIGS.mid.parallax).toBeLessThan(1);
    const a = view(500);
    const b = view(1000);
    expect(b.scrollY.far).toBeCloseTo(2 * a.scrollY.far, 9);
    expect(b.scrollY.mid).toBeCloseTo(2 * a.scrollY.mid, 9);
  });
});
