import type { LayerName } from "../../../lib/sperm/config";

/**
 * Module-level swim/tail clock shared by every SpermField canvas so that the
 * far and mid canvases always compute the same pose at the same moment (no
 * mount-time drift). It integrates absolute wall time, so whichever canvas
 * ticks first in a frame advances it and the other simply reads the new value.
 */
export const spermClock = { swim: 0, tail: 0, last: -1 };

/**
 * Swim-seconds that pass per wall-second at swimSpeed 1. The configured
 * speedMin..speedMax are px per swim-second, so this is exactly the on-screen
 * path-speed multiplier. It scales only the swim clock: the tail clock, path
 * shape, schooling and world-space layout are untouched. 0.1 is 1/20 of the
 * previous rate of 2.
 */
export const SWIM_TIME_RATE = 0.1;

/** Multiplier on the tail-wiggle clock rate (half the previous wiggle speed). */
export const TAIL_TIME_RATE = 0.5;

/** Per-layer visible counts reported by whichever canvas owns the layer. */
const visibleByLayer: Record<LayerName, number> = { far: 0, mid: 0 };

export function advanceSpermClock(
  nowMs: number,
  swimRate: number,
  tailRate: number,
): void {
  const dt =
    spermClock.last < 0 ? 0 : Math.min((nowMs - spermClock.last) / 1000, 0.1);
  spermClock.last = nowMs;
  spermClock.swim += dt * swimRate;
  spermClock.tail += dt * tailRate;
}

/** Records a canvas's visible counts and returns the merged readout. */
export function mergeVisible(
  layers: readonly LayerName[],
  visible: Record<LayerName, number>,
): { far: number; mid: number; total: number } {
  for (const layer of layers) visibleByLayer[layer] = visible[layer];
  return {
    far: visibleByLayer.far,
    mid: visibleByLayer.mid,
    total: visibleByLayer.far + visibleByLayer.mid,
  };
}
