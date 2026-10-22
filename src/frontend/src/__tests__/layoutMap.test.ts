import { ASCENSION_CONFIG as C } from "@/lib/ascension/config";
import {
  baseMcToProgress,
  baseProgressToMc,
  clearLayoutWarp,
  computeWarp,
  getLayoutWarp,
  identityWarp,
  publishLayoutWarp,
  warpDistance,
  warpMcToProgress,
  warpProgressToMc,
  warpTrackY,
} from "@/lib/ascension/layoutMap";
import { layoutPreviews, previewMetrics } from "@/lib/ascension/previewLayout";
import {
  layoutTrackLength,
  layoutTrackY,
  mcToProgress,
  progressToMc,
} from "@/lib/ascension/scale";
import { afterEach, describe, expect, it } from "vitest";

/**
 * The shared "expanded spacing" mapping: baseline curve + inserted room so
 * large challenge cards never overlap, read by every consumer through
 * mcToProgress / progressToMc.
 */

const VH = 800;
const metrics = previewMetrics(1440);
const pitch = metrics.height + metrics.gap;

afterEach(() => publishLayoutWarp(null));

function warpFor(mcs: number[], liveMc: number | null = null) {
  return computeWarp({
    viewportHeight: VH,
    mcs,
    cardHeight: metrics.height,
    gap: metrics.gap,
    liveMc,
    liveClear: metrics.height / 2 + 40 + metrics.gap,
  });
}

describe("identity / unpublished mapping", () => {
  it("is exactly the baseline curve when no warp is published", () => {
    expect(getLayoutWarp()).toBeNull();
    for (const mc of [0, 250_000, 1_000_000, 5_000_000, C.maxMc]) {
      expect(mcToProgress(mc)).toBeCloseTo(baseMcToProgress(mc), 10);
    }
    expect(progressToMc(0.5)).toBeCloseTo(baseProgressToMc(0.5), 6);
    expect(layoutTrackLength(VH)).toBeCloseTo(VH * C.trackViewports, 6);
  });

  it("identityWarp changes nothing", () => {
    const w = identityWarp(VH);
    expect(w.totalLength).toBe(w.baseLength);
    for (const mc of [100_000, 2_000_000]) {
      expect(warpMcToProgress(w, mc)).toBeCloseTo(baseMcToProgress(mc), 8);
    }
  });
});

describe("computeWarp", () => {
  const mcs = [500_000, 520_000, 540_000, 2_000_000, 2_010_000];

  it("only ever adds room: the track grows and distances never shrink", () => {
    const w = warpFor(mcs);
    expect(w.totalLength).toBeGreaterThan(w.baseLength);
    for (const mc of mcs) {
      const base = baseMcToProgress(mc) * w.baseLength;
      expect(warpDistance(w, mc)).toBeGreaterThanOrEqual(base - 1e-6);
    }
    for (let i = 1; i < w.base.length; i++) {
      expect(w.base[i]).toBeGreaterThan(w.base[i - 1] as number);
      const dBase = (w.base[i] as number) - (w.base[i - 1] as number);
      const dExp = (w.expanded[i] as number) - (w.expanded[i - 1] as number);
      expect(dExp).toBeGreaterThanOrEqual(dBase - 1e-6);
    }
  });

  it("keeps consecutive cards at least half a card pitch apart (no overlap)", () => {
    const w = warpFor(mcs);
    const dists = [...mcs]
      .sort((a, b) => a - b)
      .map((mc) => warpDistance(w, mc));
    for (let i = 1; i < dists.length; i++) {
      expect(
        (dists[i] as number) - (dists[i - 1] as number),
      ).toBeGreaterThanOrEqual(pitch / 2);
    }
  });

  it("stacks cards that share one target with room for the lower card", () => {
    const w = warpFor([1_000_000, 1_000_000, 1_000_000, 1_000_000, 3_000_000]);
    const gapPx = warpDistance(w, 3_000_000) - warpDistance(w, 1_000_000);
    // 4 cards, two per side => one extra pitch below the shared position.
    expect(gapPx).toBeGreaterThanOrEqual(pitch / 2 + pitch);
  });

  it("keeps the live marker clear of card centres on both sides", () => {
    const live = 1_500_000;
    const clear = metrics.height / 2 + 40 + metrics.gap;
    const w = warpFor([1_400_000, 1_600_000], live);
    const liveD = warpDistance(w, live);
    expect(liveD - warpDistance(w, 1_400_000)).toBeGreaterThanOrEqual(clear);
    expect(warpDistance(w, 1_600_000) - liveD).toBeGreaterThanOrEqual(clear);
  });

  it("is deterministic regardless of input order", () => {
    expect(warpFor([...mcs].reverse())).toEqual(warpFor(mcs));
  });

  it("round-trips mc <-> progress and orders y top-down by market cap", () => {
    const w = warpFor(mcs);
    for (const mc of [10_000, 510_000, 1_000_000, 2_005_000, 8_000_000]) {
      const p = warpMcToProgress(w, mc);
      expect(warpProgressToMc(w, p)).toBeCloseTo(mc, -1);
    }
    expect(warpTrackY(w, 2_000_000)).toBeLessThan(warpTrackY(w, 500_000));
  });
});

describe("published warp drives the shared mapping", () => {
  it("makes mcToProgress / progressToMc / layoutTrackY use the expanded track", () => {
    const mcs = [500_000, 520_000, 540_000];
    const w = warpFor(mcs);
    publishLayoutWarp(w);
    expect(getLayoutWarp()).toBe(w);
    expect(layoutTrackLength(VH)).toBeCloseTo(w.totalLength, 6);
    for (const mc of mcs) {
      const p = mcToProgress(mc);
      expect(p).toBeCloseTo(warpMcToProgress(w, mc), 10);
      expect(progressToMc(p)).toBeCloseTo(mc, -1);
      expect(layoutTrackY(p, VH)).toBeCloseTo(warpTrackY(w, mc), 3);
    }
    // The baseline position no longer equals the expanded one.
    expect(mcToProgress(520_000)).not.toBeCloseTo(baseMcToProgress(520_000), 4);
  });

  it("only clears the registry for the warp that is still published", () => {
    const a = warpFor([500_000]);
    const b = warpFor([600_000]);
    publishLayoutWarp(a);
    publishLayoutWarp(b);
    clearLayoutWarp(a);
    expect(getLayoutWarp()).toBe(b);
    clearLayoutWarp(b);
    expect(getLayoutWarp()).toBeNull();
  });
});

describe("expanded spacing + lane layout together", () => {
  it("places a dense cluster of challenges without any card overlap", () => {
    const mcs = Array.from({ length: 12 }, (_, i) => 400_000 + i * 15_000);
    const w = warpFor(mcs);
    const items = mcs.map((mc, i) => ({
      id: `c${i}`,
      y: warpTrackY(w, mc),
    }));
    const placed = layoutPreviews(items, metrics);
    expect(placed).toHaveLength(items.length);
    for (let i = 0; i < placed.length; i++) {
      for (let j = i + 1; j < placed.length; j++) {
        const a = placed[i];
        const b = placed[j];
        if (!a || !b || a.side !== b.side || a.column !== b.column) continue;
        const [upper, lower] = a.top <= b.top ? [a, b] : [b, a];
        expect(upper.top + metrics.height + metrics.gap).toBeLessThanOrEqual(
          lower.top + 1e-6,
        );
      }
    }
    // With the room inserted, every card sits on its own milestone.
    for (const p of placed) expect(Math.abs(p.dy)).toBeLessThan(1);
  });
});
