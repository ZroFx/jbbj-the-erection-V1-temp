import { ASCENSION_CONFIG as C } from "./config";
import {
  baseMcToProgress,
  baseProgressToMc,
  getLayoutWarp,
  warpMcToProgress,
  warpProgressToMc,
} from "./layoutMap";

export const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

/** Standard easeInOutCubic; input is clamped to 0..1. */
export function easeInOutCubic(t: number): number {
  const x = clamp01(t);
  return x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2;
}

/** Hero composition scale: 1 at progress 0, easing down to 0.7 by 5% progress. */
export function heroScale(progress: number): number {
  return 1 - 0.3 * easeInOutCubic(clamp01(progress / 0.05));
}

/**
 * progress (0..1) → market cap. THE single mapping: the baseline exponential
 * curve plus any extra card spacing the timeline published to the layout
 * registry (see `layoutMap.ts`).
 */
export function progressToMc(progress: number): number {
  const warp = getLayoutWarp();
  return warp
    ? warpProgressToMc(warp, progress)
    : baseProgressToMc(clamp01(progress));
}

/**
 * market cap → progress (inverse of `progressToMc`). Use this for any
 * scroll-to-MC navigation, including the live market cap: it lands exactly on
 * the matching marker.
 */
export function mcToProgress(mc: number): number {
  const warp = getLayoutWarp();
  return warp ? warpMcToProgress(warp, mc) : baseMcToProgress(mc);
}

export function progressToFrame(progress: number): number {
  return Math.round(clamp01(progress) * (C.frameCount - 1));
}

export function trackLength(viewportHeight: number): number {
  return viewportHeight * C.trackViewports;
}

/** Y position (px from the top of the track) of a progress point. */
export function trackY(progress: number, viewportHeight: number): number {
  return (1 - clamp01(progress)) * trackLength(viewportHeight);
}

/**
 * Timeline track length (px) including the spacing added for crowded
 * market-cap ranges; the baseline length when no layout is published (or it
 * was computed for another viewport height). Progress 0..1 spans all of it.
 */
export function layoutTrackLength(viewportHeight: number): number {
  const warp = getLayoutWarp();
  return warp && warp.viewportHeight === viewportHeight
    ? warp.totalLength
    : trackLength(viewportHeight);
}

/** `trackY` for the expanded layout (used by the timeline layer only). */
export function layoutTrackY(progress: number, viewportHeight: number): number {
  return (1 - clamp01(progress)) * layoutTrackLength(viewportHeight);
}

/** `progressToTimelineOffset` for the expanded layout. */
export function layoutTimelineOffset(
  progress: number,
  viewportHeight: number,
): number {
  return (
    viewportHeight * C.readingPoint - layoutTrackY(progress, viewportHeight)
  );
}

/** Translation of the timeline so the current progress sits at the reading point. */
export function progressToTimelineOffset(
  progress: number,
  viewportHeight: number,
): number {
  return viewportHeight * C.readingPoint - trackY(progress, viewportHeight);
}

/**
 * Timeline speed (px/s) for a progress velocity (progress/s): the derivative of
 * `progressToTimelineOffset`, which is linear in progress.
 */
export function progressVelocityToPxPerSec(
  velocity: number,
  viewportHeight: number,
): number {
  return velocity * trackLength(viewportHeight);
}

/** Normalised blur target (0..1) for a timeline speed: dead zone, then smoothstep. */
export function scrollBlurFromSpeed(speedPxPerSec: number): number {
  const t = clamp01(
    (Math.abs(speedPxPerSec) - C.blurDeadZone) /
      (C.blurFullSpeed - C.blurDeadZone),
  );
  return t * t * (3 - 2 * t);
}

/** Layer 3 distance travelled; always faster than the timeline. */
export function progressToParallaxOffset(
  progress: number,
  viewportHeight: number,
  multiplier: number = C.parallaxMultiplier,
): number {
  return clamp01(progress) * trackLength(viewportHeight) * multiplier;
}

/** Height of the foreground's tall field so its deepest layer never runs out. */
export function parallaxFieldHeight(
  viewportHeight: number,
  multiplier: number,
): number {
  return (
    viewportHeight *
    C.trackViewports *
    Math.max(multiplier * Math.max(...C.parallaxDepthSpeeds), 1)
  );
}

export interface AscensionSnapshot {
  progress: number;
  frame: number;
  percent: number;
  mc: number;
  timelineOffset: number;
  parallaxOffset: number;
}

export function deriveAscension(
  progress: number,
  viewportHeight: number,
  multiplier: number = C.parallaxMultiplier,
): AscensionSnapshot {
  const p = clamp01(progress);
  return {
    progress: p,
    frame: progressToFrame(p),
    percent: p * 100,
    mc: progressToMc(p),
    timelineOffset: progressToTimelineOffset(p, viewportHeight),
    parallaxOffset: progressToParallaxOffset(p, viewportHeight, multiplier),
  };
}

export const formatFrame = (frame: number) => String(frame).padStart(4, "0");

export function formatMcShort(mc: number): string {
  if (mc >= 1_000_000) {
    const v = mc / 1_000_000;
    return `$${Number.isInteger(v) ? v : v.toFixed(1)}M`;
  }
  if (mc >= 1_000) {
    const v = mc / 1_000;
    return `$${Number.isInteger(v) ? v : v.toFixed(1)}K`;
  }
  return `$${Math.round(mc)}`;
}

export const formatMcFull = (mc: number) =>
  `$${Math.round(mc).toLocaleString("en-US")}`;
