import { describe, expect, it } from "vitest";
import { CHALLENGES, isChallengeCompleted } from "../lib/ascension/challenges";
import {
  ASCENSION_CONFIG,
  MAJOR_TICKS,
  MINOR_TICKS,
} from "../lib/ascension/config";
import {
  deriveAscension,
  formatFrame,
  formatMcShort,
  mcToProgress,
  progressToMc,
  trackY,
} from "../lib/ascension/scale";
import { useAscensionStore } from "../lib/ascension/store";

const VH = 800;

describe("ascension scale", () => {
  it("starts at $0, frame 0000, 0% and ends at $10M, frame 0899, 100%", () => {
    const start = deriveAscension(0, VH);
    expect(start.mc).toBe(0);
    expect(formatFrame(start.frame)).toBe("0000");
    expect(start.percent).toBe(0);

    const end = deriveAscension(1, VH);
    expect(end.mc).toBeCloseTo(10_000_000, 0);
    expect(formatFrame(end.frame)).toBe("0899");
    expect(end.percent).toBe(100);
  });

  it("clamps progress outside 0..1", () => {
    expect(deriveAscension(-0.5, VH)).toEqual(deriveAscension(0, VH));
    expect(deriveAscension(1.7, VH)).toEqual(deriveAscension(1, VH));
  });

  it("is deterministic: the same progress always yields the same snapshot", () => {
    for (const p of [0, 0.123, 0.5, 0.987, 1]) {
      expect(deriveAscension(p, VH)).toEqual(deriveAscension(p, VH));
    }
  });

  it("is monotonic in frame, MC and both offsets", () => {
    let prev = deriveAscension(0, VH);
    for (let i = 1; i <= 20; i++) {
      const next = deriveAscension(i / 20, VH);
      expect(next.frame).toBeGreaterThanOrEqual(prev.frame);
      expect(next.mc).toBeGreaterThan(prev.mc);
      expect(next.timelineOffset).toBeGreaterThan(prev.timelineOffset);
      expect(next.parallaxOffset).toBeGreaterThan(prev.parallaxOffset);
      prev = next;
    }
  });

  it("moves the foreground faster than the timeline", () => {
    const a = deriveAscension(0.2, VH);
    const b = deriveAscension(0.6, VH);
    const timelineDelta = b.timelineOffset - a.timelineOffset;
    const parallaxDelta = b.parallaxOffset - a.parallaxOffset;
    expect(parallaxDelta).toBeGreaterThan(timelineDelta);
  });

  it("gives more scroll distance to low market caps (non-linear)", () => {
    // First 10% of MC range uses far more than 10% of progress.
    expect(mcToProgress(1_000_000)).toBeGreaterThan(0.5);
    // Equal $500K spans: the low one gets much more track than the high one.
    const lowSpan =
      trackY(mcToProgress(0), VH) - trackY(mcToProgress(500_000), VH);
    const highSpan =
      trackY(mcToProgress(9_500_000), VH) -
      trackY(mcToProgress(10_000_000), VH);
    expect(lowSpan).toBeGreaterThan(highSpan * 5);
  });

  it("round-trips MC ↔ progress", () => {
    for (const mc of [0, 25_000, 420_000, 5_000_000, 10_000_000]) {
      expect(progressToMc(mcToProgress(mc))).toBeCloseTo(mc, 0);
    }
  });

  it("formats timeline labels from $0 to $10M", () => {
    expect(formatMcShort(0)).toBe("$0");
    expect(formatMcShort(250_000)).toBe("$250K");
    expect(formatMcShort(10_000_000)).toBe("$10M");
  });

  it("marks only challenges at or below the demo MC as completed", () => {
    for (const c of CHALLENGES) {
      expect(isChallengeCompleted(c)).toBe(
        c.mc <= ASCENSION_CONFIG.demoCurrentMc,
      );
    }
    expect(CHALLENGES.some(isChallengeCompleted)).toBe(true);
    expect(CHALLENGES.some((c) => !isChallengeCompleted(c))).toBe(true);
  });
});

describe("MC scale mapping invariants (shape-agnostic)", () => {
  const allMcs = [
    ...MAJOR_TICKS,
    ...MINOR_TICKS,
    ...CHALLENGES.map((c) => c.mc),
    ASCENSION_CONFIG.demoCurrentMc,
  ].sort((a, b) => a - b);

  it("pins the full $0–$10M range to progress 0..1", () => {
    expect(ASCENSION_CONFIG.minMc).toBe(0);
    expect(ASCENSION_CONFIG.maxMc).toBe(10_000_000);
    expect(progressToMc(0)).toBe(0);
    expect(progressToMc(1)).toBeCloseTo(10_000_000, 0);
    expect(mcToProgress(0)).toBe(0);
    expect(mcToProgress(10_000_000)).toBeCloseTo(1, 9);
    expect(mcToProgress(-5)).toBe(0);
    expect(mcToProgress(50_000_000)).toBeCloseTo(1, 9);
  });

  it("maps every tick, milestone and demo MC strictly monotonically", () => {
    const unique = [...new Set(allMcs)];
    for (let i = 1; i < unique.length; i++) {
      expect(mcToProgress(unique[i])).toBeGreaterThan(
        mcToProgress(unique[i - 1]),
      );
      // Higher MC sits higher on the track (smaller Y).
      expect(trackY(mcToProgress(unique[i]), VH)).toBeLessThan(
        trackY(mcToProgress(unique[i - 1]), VH),
      );
    }
  });

  it("round-trips every marker MC through the same mapping", () => {
    for (const m of allMcs) {
      expect(progressToMc(mcToProgress(m))).toBeCloseTo(m, 0);
    }
  });

  it("progressToMc is strictly increasing across 0..1", () => {
    let prev = progressToMc(0);
    for (let i = 1; i <= 100; i++) {
      const next = progressToMc(i / 100);
      expect(next).toBeGreaterThan(prev);
      prev = next;
    }
  });

  it("places the current progress exactly at the reading point", () => {
    for (const p of [0, 0.25, 0.7, 1]) {
      const { timelineOffset } = deriveAscension(p, VH);
      expect(trackY(p, VH) + timelineOffset).toBeCloseTo(
        VH * ASCENSION_CONFIG.readingPoint,
        6,
      );
    }
  });

  it("starts the foreground at rest at $0", () => {
    expect(deriveAscension(0, VH).parallaxOffset).toBe(0);
  });

  it("compresses $0–$30K into a small share of the track, leaving most of it for $30K–$10M", () => {
    const lowShare = mcToProgress(30_000) - mcToProgress(0);
    expect(lowShare).toBeGreaterThan(0);
    expect(lowShare).toBeLessThan(0.1);
    // The track from $30K to $10M still spans the remainder (full range preserved).
    expect(mcToProgress(10_000_000) - mcToProgress(30_000)).toBeCloseTo(
      1 - lowShare,
      9,
    );
  });

  it("derives the foreground travel from the multiplier (default 6, scalable)", () => {
    const base = deriveAscension(0.5, VH).parallaxOffset;
    expect(ASCENSION_CONFIG.parallaxMultiplier).toBe(6);
    expect(base).toBeCloseTo(
      0.5 *
        VH *
        ASCENSION_CONFIG.trackViewports *
        ASCENSION_CONFIG.parallaxMultiplier,
      6,
    );
    expect(deriveAscension(0.5, VH, 8).parallaxOffset).toBeCloseTo(
      (base * 8) / 6,
      6,
    );
    expect(deriveAscension(0.5, VH, 1).parallaxOffset).toBeCloseTo(base / 6, 6);
  });
});

describe("progress store", () => {
  it("starts at 0 and clamps nudges at 0 and 1", () => {
    useAscensionStore.setState({ target: 0, progress: 0, debug: false });
    const s = useAscensionStore.getState();
    expect(s.target).toBe(0);
    expect(s.progress).toBe(0);
    s.nudge(-0.5);
    expect(useAscensionStore.getState().target).toBe(0);
    s.nudge(3);
    expect(useAscensionStore.getState().target).toBe(1);
    s.setProgress(2);
    expect(useAscensionStore.getState().progress).toBe(1);
  });
});
