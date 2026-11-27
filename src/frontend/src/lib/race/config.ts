/**
 * Race engine configuration.
 *
 * COORDINATE CONTRACT
 * -------------------
 * The track is a normalised world:
 *   - x spans the whole viewport width: x in [-halfWidth, halfWidth] where
 *     halfWidth = (viewportWidth / 2) / unit (see components/race/raceScale.ts)
 *     and 0 is the centre line. LANE_HALF_WIDTH (1) is the default half-width
 *     used when no viewport is known. The live value is `raceFrame.halfWidth`.
 *   - y in [0, 1] equals race progress: y = 0 is $0 and y = 1 is $10M, mapped
 *     with `progressToMc` (lib/ascension/scale.ts). The race progress is
 *     written straight to the ascension store, so the camera progress and the
 *     track y are the SAME number: a sprite at track y sits at the market-cap
 *     marker `progressToMc(y)`.
 *   - Renderers place a sprite relative to the camera by subtracting the camera
 *     progress: screenOffset = (obstacle.y - raceFrame.camera) * pxPerProgress,
 *     positive = ahead of the racer (further up the page).
 *   - Obstacle `halfW` is in x units; `halfH` is in y units
 *     (progress). One y unit = TRACK_LENGTH_UNITS x units, which is the
 *     isotropic scale physics and collision use internally.
 *
 * This module has no dependency on market-cap or challenge code.
 */

/** Length of the whole track measured in lane half-widths (isotropic scale). */
export const TRACK_LENGTH_UNITS = 80;
/** Default half-width of the play field in x units (before a viewport is known). */
export const LANE_HALF_WIDTH = 1;
/** Narrowest play field the engine supports (keeps a safe path possible). */
export const MIN_HALF_WIDTH = 0.8;

/** Sanitises a half-width in x units: finite and at least MIN_HALF_WIDTH. */
export function fieldHalfWidth(halfWidth: number = LANE_HALF_WIDTH): number {
  return Number.isFinite(halfWidth)
    ? Math.max(MIN_HALF_WIDTH, halfWidth)
    : LANE_HALF_WIDTH;
}

/** Fixed physics step (120 Hz) so behaviour is frame-rate independent. */
export const FIXED_DT = 1 / 120;
/** Largest frame time fed to the accumulator (tab switches, breakpoints). */
export const MAX_FRAME_DT = 0.1;
/** Hard cap on physics steps per rendered frame. */
export const MAX_STEPS_PER_FRAME = 24;
/** HUD-facing store publish rate. */
export const HUD_PUBLISH_HZ = 12;

export const COUNTDOWN_STEP_SEC = 1;
export const COUNTDOWN_GO_SEC = 0.6;
/** Countdown starts at this number; 0 means "GO". */
export const COUNTDOWN_START = 3;

export const RACE_STORAGE_KEY = "jbbj.raceSettings.v1";
export const RACE_PB_STORAGE_KEY = "jbbj.race.pb.v1";

export const PHYSICS = {
  /** Lateral acceleration per unit input at steeringSensitivity 1. */
  lateralAccel: 5.4,
  /** Lateral drag coefficient (1/s) at drag setting 1: terminal speed 1.8. */
  lateralDrag: 3,
  /** Forward speed multiplier when steering up (surge). */
  surge: 0.2,
  /** Forward speed multiplier reduction when steering down (ease off). */
  ease: 0.35,
  /** Forward speed response rate (1/s) at acceleration 1. */
  forwardResponse: 3,
  /** Max player lead ahead of the camera in y units at full surge. */
  leadMax: 0.012,
  leadResponse: 4,
  /** Heading smoothing rate (1/s) and clamp (radians, + = right). */
  headingResponse: 10,
  maxHeading: 0.6,
  /** Boost cannot re-engage after emptying until the meter reaches this. */
  boostRelock: 0.15,
  playerRadius: 0.1,
  /** Forgiving: the hit circle is smaller than the visual. */
  playerHitRadius: 0.07,
  /** Hit boxes/circles are this fraction of the visual size. */
  hitScale: 0.78,
} as const;

export const COLLISION = {
  /** Forward speed multiplier at the moment of a hit. */
  slowMultiplier: 0.45,
  /** Seconds the slow-down is held before it recovers. */
  slowHold: 0.25,
  /** Seconds from release of the hold to full speed. */
  recoverSec: 1.1,
  /** Seconds of invulnerability after a hit (hits never stack). */
  invulnSec: 1,
} as const;

export interface RaceSettings {
  /** Par duration of a no-input run in seconds. */
  raceDurationSec: number;
  acceleration: number;
  steeringSensitivity: number;
  drag: number;
  boostStrength: number;
  boostRegen: number;
  boostDrain: number;
  obstacleDensity: number;
}

export type RaceSettingKey = keyof RaceSettings;

export const RACE_DEFAULTS: Readonly<RaceSettings> = {
  raceDurationSec: 65,
  acceleration: 1,
  steeringSensitivity: 1,
  drag: 1,
  boostStrength: 0.5,
  boostRegen: 0.08,
  boostDrain: 0.28,
  obstacleDensity: 1,
};

export const RACE_SETTING_LIMITS: Readonly<
  Record<RaceSettingKey, { min: number; max: number; step: number }>
> = {
  raceDurationSec: { min: 30, max: 180, step: 1 },
  acceleration: { min: 0.4, max: 3, step: 0.05 },
  steeringSensitivity: { min: 0.4, max: 2.5, step: 0.05 },
  drag: { min: 0.4, max: 2.5, step: 0.05 },
  boostStrength: { min: 0.1, max: 1.5, step: 0.05 },
  boostRegen: { min: 0.02, max: 0.6, step: 0.01 },
  boostDrain: { min: 0.05, max: 1, step: 0.01 },
  obstacleDensity: { min: 0, max: 2, step: 0.1 },
};
