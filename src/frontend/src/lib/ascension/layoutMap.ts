/**
 * The single market-cap ↔ track mapping.
 *
 * The baseline is the non-linear exponential curve in `config.ts`. On top of it
 * the timeline inserts extra vertical space where challenge cards would
 * otherwise collide, as a piecewise-linear "warp" of the track. The warp is
 * computed by `TimelineLayer` and published here; `progressToMc` /
 * `mcToProgress` in `scale.ts` read it, so every consumer (ticks, labels,
 * cards, connectors, the live marker, the HUD reading and scroll-to-MC) shares
 * one mapping. With no warp published the mapping is exactly the baseline.
 *
 * Distances are measured in px upward from the bottom of the track ($0).
 */
import { useSyncExternalStore } from "react";
import { ASCENSION_CONFIG as C } from "./config";

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

/** Baseline curve: progress (0..1) → market cap. */
export function baseProgressToMc(progress: number): number {
  const p = clamp01(progress);
  const k = C.scaleCurve;
  const span = C.maxMc - C.minMc;
  if (k === 0) return C.minMc + span * p;
  return C.minMc + (span * (Math.exp(k * p) - 1)) / (Math.exp(k) - 1);
}

/** Baseline curve: market cap → progress (inverse of `baseProgressToMc`). */
export function baseMcToProgress(mc: number): number {
  const k = C.scaleCurve;
  const span = C.maxMc - C.minMc;
  const t = Math.min(Math.max((mc - C.minMc) / span, 0), 1);
  if (k === 0) return t;
  return clamp01(Math.log(1 + t * (Math.exp(k) - 1)) / k);
}

export interface LayoutWarp {
  viewportHeight: number;
  /** Baseline track length (px). */
  baseLength: number;
  /** Track length including the added spacing (px). */
  totalLength: number;
  /** Strictly increasing knots: baseline distance from the bottom … */
  base: readonly number[];
  /** … and the matching expanded distance (slope >= 1 between knots). */
  expanded: readonly number[];
}

/** Baseline distances closer than this (px) are the same position. */
const TIE_PX = 0.01;
/** Float slack so a constraint met exactly is not re-violated by rounding. */
const EPS = 0.5;

export interface WarpInput {
  viewportHeight: number;
  /** Target market caps of every card on the timeline. */
  mcs: readonly number[];
  /** Default card height (px), used where `heights` has no entry. */
  cardHeight: number;
  /** Optional per-card heights, parallel to `mcs` (cards without media are shorter). */
  heights?: readonly number[];
  /** Extra px between stacked cards. */
  gap: number;
  /** Live market cap needing its own clear band, or null. */
  liveMc: number | null;
  /** Centre-to-centre clearance between the live marker and any card centre. */
  liveClear: number;
}

export function identityWarp(viewportHeight: number): LayoutWarp {
  const length = viewportHeight * C.trackViewports;
  return {
    viewportHeight,
    baseLength: length,
    totalLength: length,
    base: [0, length],
    expanded: [0, length],
  };
}

interface Node {
  d0: number;
  /** Cards sharing this position (0 for the live marker). */
  count: number;
  /** Tallest card at this position (px). */
  height: number;
  live: boolean;
}

/**
 * Deterministic spacing pass. Cards alternate rail sides, so consecutive cards
 * need half a card pitch between their centres (same-side neighbours then sit a
 * full pitch apart). Cards sharing one position stack downward, which needs
 * extra room below them. The live marker keeps `liveClear` from card centres on
 * both sides. Spacing is only ever added: the baseline distance between two
 * positions is a lower bound, so the baseline curve stays the foundation.
 */
export function computeWarp(input: WarpInput): LayoutWarp {
  const baseLength = input.viewportHeight * C.trackViewports;
  const gap = input.gap;
  const distance = (mc: number) => baseMcToProgress(mc) * baseLength;

  const cards = input.mcs
    .map((mc, i) => ({
      d0: distance(mc),
      height: input.heights?.[i] ?? input.cardHeight,
    }))
    .sort((a, b) => a.d0 - b.d0);
  const nodes: Node[] = [];
  for (const { d0, height } of cards) {
    const last = nodes[nodes.length - 1];
    if (last && !last.live && d0 - last.d0 < TIE_PX) {
      last.count += 1;
      last.height = Math.max(last.height, height);
    } else nodes.push({ d0, count: 1, height, live: false });
  }
  if (input.liveMc !== null) {
    const d0 = distance(input.liveMc);
    let at = nodes.findIndex((n) => n.d0 > d0);
    if (at === -1) at = nodes.length;
    nodes.splice(at, 0, { d0, count: 0, height: 0, live: true });
  }

  const base: number[] = [0];
  const expanded: number[] = [0];
  let prevD0 = 0;
  let prevP = 0;
  let lastCardP: number | null = null;
  let lastCardH = 0;
  let liveP: number | null = null;

  for (const node of nodes) {
    let p = prevP + (node.d0 - prevD0);
    if (node.live) {
      if (lastCardP !== null)
        p = Math.max(p, lastCardP + input.liveClear + EPS);
      liveP = p;
    } else {
      const pitch = node.height + gap;
      const stack = (Math.ceil(node.count / 2) - 1) * pitch;
      // Half the average pitch of the two neighbours (uniform heights: pitch / 2).
      const step = (lastCardH + gap + pitch) / 4;
      if (lastCardP !== null) p = Math.max(p, lastCardP + step + stack + EPS);
      if (liveP !== null) p = Math.max(p, liveP + input.liveClear + EPS);
      lastCardP = p;
      lastCardH = node.height;
      liveP = null;
    }
    const prevBase = base[base.length - 1] ?? 0;
    if (node.d0 > prevBase) {
      base.push(node.d0);
      expanded.push(p);
    } else {
      // Defensive: a position at or below the last knot cannot add a knot.
      expanded[expanded.length - 1] = Math.max(
        expanded[expanded.length - 1] ?? 0,
        p,
      );
    }
    prevD0 = node.d0;
    prevP = p;
  }

  const lastBase = base[base.length - 1] ?? 0;
  const lastExpanded = expanded[expanded.length - 1] ?? 0;
  const totalLength = baseLength + (lastExpanded - lastBase);
  if (lastBase < baseLength) {
    base.push(baseLength);
    expanded.push(totalLength);
  }
  return {
    viewportHeight: input.viewportHeight,
    baseLength,
    totalLength,
    base,
    expanded,
  };
}

/** Index i of the segment [i, i+1] containing x in a sorted knot list. */
function segment(knots: readonly number[], x: number): number {
  let lo = 0;
  let hi = knots.length - 2;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if ((knots[mid] ?? 0) <= x) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

function interpolate(
  from: readonly number[],
  to: readonly number[],
  x: number,
): number {
  if (from.length < 2) return x;
  const first = from[0] ?? 0;
  const last = from[from.length - 1] ?? 0;
  if (x <= first) return (to[0] ?? 0) + (x - first);
  if (x >= last) return (to[to.length - 1] ?? 0) + (x - last);
  const i = segment(from, x);
  const a = from[i] ?? 0;
  const b = from[i + 1] ?? a;
  const ta = to[i] ?? 0;
  const tb = to[i + 1] ?? ta;
  return b === a ? ta : ta + ((x - a) / (b - a)) * (tb - ta);
}

/** Expanded distance (px from the track bottom) of a market cap. */
export function warpDistance(warp: LayoutWarp, mc: number): number {
  const d0 = baseMcToProgress(mc) * warp.baseLength;
  return interpolate(warp.base, warp.expanded, d0);
}

/** Y (px from the top of the track) of a market cap under the warp. */
export function warpTrackY(warp: LayoutWarp, mc: number): number {
  return warp.totalLength - warpDistance(warp, mc);
}

export function warpMcToProgress(warp: LayoutWarp, mc: number): number {
  return warp.totalLength <= 0
    ? 0
    : clamp01(warpDistance(warp, mc) / warp.totalLength);
}

export function warpProgressToMc(warp: LayoutWarp, progress: number): number {
  const d = clamp01(progress) * warp.totalLength;
  const d0 = interpolate(warp.expanded, warp.base, d);
  return baseProgressToMc(warp.baseLength <= 0 ? 0 : d0 / warp.baseLength);
}

// ---- module-level registry --------------------------------------------------

let current: LayoutWarp | null = null;
const listeners = new Set<() => void>();

/** Publish the warp every mapping consumer should use (null = baseline). */
export function publishLayoutWarp(warp: LayoutWarp | null): void {
  if (warp === current) return;
  current = warp;
  for (const l of [...listeners]) l();
}

/** Clear the registry, but only if `warp` is still the published one. */
export function clearLayoutWarp(warp: LayoutWarp): void {
  if (current === warp) publishLayoutWarp(null);
}

export function getLayoutWarp(): LayoutWarp | null {
  return current;
}

export function subscribeLayoutWarp(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Re-renders the caller whenever the published warp changes. */
export function useLayoutWarp(): LayoutWarp | null {
  return useSyncExternalStore(subscribeLayoutWarp, getLayoutWarp);
}
