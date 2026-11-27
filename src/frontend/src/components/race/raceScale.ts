import { MIN_HALF_WIDTH, TRACK_LENGTH_UNITS } from "@/lib/race";

/**
 * PIXEL MAPPING (shared by racer, obstacles, markers and the finish line)
 *
 *  - The whole viewport is the play field. Horizontal: one track x unit =
 *    `unit` px and x = 0 sits at the viewport centre `cx`, so the viewport
 *    spans x in [-halfWidthUnits, halfWidthUnits] with
 *    halfWidthUnits = (vw / 2) / unit. Viewport px for track x = cx + x * unit.
 *  - `unit` depends on the viewport height only (clamped), so obstacle, racer
 *    and vertical scale stay playable on desktop and mobile alike. Only on
 *    screens narrower than 2 * MIN_HALF_WIDTH * 90px is it reduced further.
 *  - Vertical: the engine space is isotropic, 1 progress unit =
 *    TRACK_LENGTH_UNITS x units, so pxPerProgress = TRACK_LENGTH_UNITS * unit.
 *  - Camera: the camera progress sits at `baseY` (65% from the top of the
 *    viewport). Screen y of progress p = baseY - (p - camera) * pxPerProgress,
 *    so the racer (y = camera + lead) floats just above that line.
 * Obstacle hit shapes use the engine sizes times these same scales.
 */
export interface RaceScale {
  vw: number;
  vh: number;
  /** Viewport centre x in px (track x = 0). */
  cx: number;
  /** Pixels per track x unit (isotropic). */
  unit: number;
  /** Half the viewport width in x units; the play field is +-this. */
  halfWidthUnits: number;
  baseY: number;
  pxPerProgress: number;
}

const MIN_UNIT = 90;
const MAX_UNIT = 190;

export function computeScale(vw: number, vh: number): RaceScale {
  const byHeight = Math.max(MIN_UNIT, Math.min(MAX_UNIT, vh * 0.22));
  // Safety net for extremely narrow screens only.
  const unit = Math.min(byHeight, vw / 2 / MIN_HALF_WIDTH);
  return {
    vw,
    vh,
    cx: vw / 2,
    unit,
    halfWidthUnits: vw / 2 / unit,
    baseY: vh * 0.65,
    pxPerProgress: TRACK_LENGTH_UNITS * unit,
  };
}

export function progressToScreenY(
  s: RaceScale,
  progress: number,
  camera: number,
): number {
  return s.baseY - (progress - camera) * s.pxPerProgress;
}

/** Viewport px for a track x coordinate. */
export function laneX(s: RaceScale, x: number): number {
  return s.cx + x * s.unit;
}
