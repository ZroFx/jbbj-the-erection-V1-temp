import { PledgeStatus, type PledgeView } from "@/backend";
import {
  type TimelineEntry,
  entryPreviewStatus,
  milestoneEntries,
  pledgeEntries,
} from "@/lib/ascension/challenges";
import {
  type PlacedPreview,
  layoutPreviews,
  liveClearance,
  previewMetrics,
} from "@/lib/ascension/previewLayout";
import { describe, expect, it } from "vitest";

/** Pure-logic coverage for the timeline preview cards. */

function overlaps(
  a: PlacedPreview,
  b: PlacedPreview,
  height: number,
  gap: number,
) {
  if (a.side !== b.side || a.column !== b.column) return false;
  const [upper, lower] = a.top <= b.top ? [a, b] : [b, a];
  return upper.top + height + gap > lower.top;
}

describe("previewMetrics", () => {
  it("uses the compact single-lane feed card below 640px", () => {
    const m = previewMetrics(390);
    expect(m.compact).toBe(true);
    expect(m.leftColumns).toBe(1);
    expect(m.rightColumns).toBe(1);
    // Fills the room beside the rail (half the viewport minus connector).
    expect(m.width).toBeGreaterThanOrEqual(120);
    expect(m.width).toBeLessThanOrEqual(390 / 2);
    expect(m.connector).toBeLessThanOrEqual(32);
  });

  it("uses the large feed card from 640px, one column per side", () => {
    for (const w of [1024, 1440, 2560]) {
      const m = previewMetrics(w);
      expect(m.compact).toBe(false);
      expect(m.width).toBe(380);
      expect(m.leftColumns).toBe(1);
      expect(m.rightColumns).toBe(1);
    }
    const narrow = previewMetrics(640);
    expect(narrow.compact).toBe(false);
    expect(narrow.width).toBeGreaterThanOrEqual(200);
    expect(narrow.width).toBeLessThanOrEqual(380);
  });

  it("derives a fixed height from a 16:9 media box between header and body", () => {
    const m = previewMetrics(1440);
    expect(m.mediaHeight).toBe(Math.round((m.width * 9) / 16));
    expect(m.height).toBe(m.headerHeight + m.mediaHeight + m.bodyHeight);
    // Large cards are far taller than the previous 200-256px preview cards.
    expect(m.height).toBeGreaterThan(300);
  });

  it("honours the scale, spacing and connector debug options", () => {
    const base = previewMetrics(1440);
    const big = previewMetrics(1440, { scale: 0.75 });
    expect(big.width).toBeLessThan(base.width);
    expect(base.gap).toBe(24);
    expect(previewMetrics(1440, { spacing: 80 }).gap).toBe(80);
    const c = previewMetrics(1440, { connector: 120 });
    expect(c.connector).toBe(120);
    expect(c.leftBase).toBe(120);
    expect(c.rightBase).toBe(120);
  });

  it("liveClearance grows with the card height, band and spacing", () => {
    const m = previewMetrics(1440);
    expect(liveClearance(m, 30)).toBe(m.height / 2 + 30 + m.gap);
  });
});

describe("layoutPreviews", () => {
  const ys = [0, 10, 20, 400, 410, 420, 430, 1000];
  const items = ys.map((y, i) => ({ id: `m${i}`, y }));

  for (const width of [390, 800, 1440]) {
    it(`places every card exactly once without overlap at ${width}px`, () => {
      const m = previewMetrics(width);
      const placed = layoutPreviews(items, m);
      expect(placed.map((p) => p.id).sort()).toEqual(
        items.map((i) => i.id).sort(),
      );
      for (let i = 0; i < placed.length; i++) {
        for (let j = i + 1; j < placed.length; j++) {
          expect(overlaps(placed[i], placed[j], m.height, m.gap)).toBe(false);
        }
      }
    });
  }

  it("never moves the milestone y and reports the card's offset from it", () => {
    const m = previewMetrics(1440);
    const placed = layoutPreviews(items, m);
    for (const p of placed) {
      const src = items.find((i) => i.id === p.id);
      expect(p.y).toBe(src?.y);
      expect(p.dy).toBeCloseTo(p.top + m.height / 2 - p.y);
    }
  });

  it("centres an isolated card on its milestone", () => {
    const m = previewMetrics(1440);
    const [only] = layoutPreviews([{ id: "solo", y: 500 }], m);
    expect(only.top).toBe(500 - m.height / 2);
    expect(only.dy).toBeCloseTo(0);
  });

  it("is deterministic regardless of input order", () => {
    const m = previewMetrics(1024);
    const a = layoutPreviews(items, m);
    const b = layoutPreviews([...items].reverse(), m);
    expect(b).toEqual(a);
  });

  it("keeps cards out of the reserved first-column band", () => {
    const m = previewMetrics(1440);
    const obstacle = { y: 500, half: 120 };
    const placed = layoutPreviews([{ id: "near", y: 500 }], m, [obstacle]);
    const [p] = placed;
    if (p.column === 0) {
      const bottom = p.top + m.height;
      const clear =
        bottom + m.gap <= obstacle.y - obstacle.half ||
        p.top >= obstacle.y + obstacle.half + m.gap;
      expect(clear).toBe(true);
    }
  });

  it("returns nothing for no items", () => {
    expect(layoutPreviews([], previewMetrics(1024))).toEqual([]);
  });
});

describe("entryPreviewStatus", () => {
  const milestone = milestoneEntries[0];
  const pledge = (status: PledgeStatus, completed = false): TimelineEntry => ({
    kind: "pledge",
    id: "pledge-1",
    index: 1,
    title: "A pledge",
    mc: 1_000_000,
    completed,
    pledge: { status } as unknown as PledgeView,
  });

  it("is Locked below the target and when market data is unavailable", () => {
    expect(entryPreviewStatus(pledge(PledgeStatus.open), 999_999)).toBe(
      "locked",
    );
    expect(entryPreviewStatus(pledge(PledgeStatus.open), null)).toBe("locked");
  });

  it("is Unlocked at or above the target", () => {
    expect(entryPreviewStatus(pledge(PledgeStatus.open), 1_000_000)).toBe(
      "unlocked",
    );
    expect(entryPreviewStatus(pledge(PledgeStatus.open), 5_000_000)).toBe(
      "unlocked",
    );
  });

  it("completed wins over everything, expired wins over unlocked", () => {
    expect(entryPreviewStatus(pledge(PledgeStatus.completed, true), null)).toBe(
      "completed",
    );
    expect(entryPreviewStatus(pledge(PledgeStatus.expired), 9_000_000)).toBe(
      "expired",
    );
    expect(entryPreviewStatus(pledge(PledgeStatus.expired), null)).toBe(
      "expired",
    );
  });

  it("milestones are never expired", () => {
    const fresh: TimelineEntry = { ...milestone, completed: false };
    expect(entryPreviewStatus(fresh, null)).toBe("locked");
    expect(entryPreviewStatus(fresh, fresh.mc)).toBe("unlocked");
    expect(entryPreviewStatus({ ...fresh, completed: true }, null)).toBe(
      "completed",
    );
  });
});

describe("pledgeEntries", () => {
  it("includes expired pledges that have a market-cap target and skips ones without a position", () => {
    const mk = (id: bigint, status: PledgeStatus, mcTarget?: bigint) =>
      ({ id, title: `P${id}`, status, mcTarget }) as unknown as PledgeView;
    const entries = pledgeEntries([
      mk(1n, PledgeStatus.expired, 2_000_000n),
      mk(2n, PledgeStatus.open, undefined),
      mk(3n, PledgeStatus.open, 3_000_000n),
    ]);
    expect(entries.map((e) => e.id)).toEqual(["pledge-1", "pledge-3"]);
  });
});
