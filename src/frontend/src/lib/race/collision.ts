import { COLLISION, PHYSICS, TRACK_LENGTH_UNITS } from "./config";
import { type Obstacle, type Track, obstacleRange, obstacleX } from "./track";

/**
 * Collision in the isotropic track space (x units, y * TRACK_LENGTH_UNITS).
 * Hit shapes are smaller than the visuals, a hit slows the racer with a
 * recovery, grants a short invulnerability window and never ends the race.
 */

/** Extra clearance applied to barrier walls beside their gap. */
const GAP_FORGIVENESS = 0.04;
/** Barrier walls reach this far past their half-width, so they cover the edge. */
const WALL_OVERSHOOT = 0.5;

export function circleHitsCircle(
  ax: number,
  ay: number,
  ar: number,
  bx: number,
  by: number,
  br: number,
): boolean {
  const dx = ax - bx;
  const dy = ay - by;
  const r = ar + br;
  return dx * dx + dy * dy < r * r;
}

export function circleHitsBox(
  cx: number,
  cy: number,
  r: number,
  minX: number,
  minY: number,
  maxX: number,
  maxY: number,
): boolean {
  const nx = cx < minX ? minX : cx > maxX ? maxX : cx;
  const ny = cy < minY ? minY : cy > maxY ? maxY : cy;
  const dx = cx - nx;
  const dy = cy - ny;
  return dx * dx + dy * dy < r * r;
}

/** Does a racer at lane x / track y (progress) touch the obstacle at time t? */
export function obstacleHit(
  o: Obstacle,
  x: number,
  y: number,
  t: number,
): boolean {
  const py = y * TRACK_LENGTH_UNITS;
  const oy = o.y * TRACK_LENGTH_UNITS;
  const r = PHYSICS.playerHitRadius;
  if (o.type !== "barrier") {
    return circleHitsCircle(
      x,
      py,
      r,
      obstacleX(o, t),
      oy,
      o.halfW * PHYSICS.hitScale,
    );
  }
  const hy = o.halfH * TRACK_LENGTH_UNITS * PHYSICS.hitScale;
  const gapLeft = o.x - o.gapHalfW - GAP_FORGIVENESS;
  const gapRight = o.x + o.gapHalfW + GAP_FORGIVENESS;
  const extent = o.halfW + WALL_OVERSHOOT;
  return (
    circleHitsBox(x, py, r, -extent, oy - hy, gapLeft, oy + hy) ||
    circleHitsBox(x, py, r, gapRight, oy - hy, extent, oy + hy)
  );
}

export interface CollisionState {
  /** Race time of the last hit; -Infinity when none yet. */
  lastHitT: number;
  invulnUntil: number;
  hits: number;
}

export function createCollisionState(): CollisionState {
  return { lastHitT: Number.NEGATIVE_INFINITY, invulnUntil: 0, hits: 0 };
}

/** Forward-speed multiplier: held low briefly after a hit, then recovers. */
export function slowMultiplier(state: CollisionState, t: number): number {
  const since = t - state.lastHitT;
  if (since <= COLLISION.slowHold) return COLLISION.slowMultiplier;
  const k = (since - COLLISION.slowHold) / COLLISION.recoverSec;
  if (k >= 1) return 1;
  const s = k * k * (3 - 2 * k);
  return COLLISION.slowMultiplier + (1 - COLLISION.slowMultiplier) * s;
}

export function isInvulnerable(state: CollisionState, t: number): boolean {
  return t < state.invulnUntil;
}

/**
 * Tests the racer against nearby obstacles. Returns the same state object when
 * nothing was hit (identity check = "no hit"), otherwise a new state.
 */
export function stepCollision(
  state: CollisionState,
  track: Track,
  x: number,
  y: number,
  t: number,
): CollisionState {
  if (isInvulnerable(state, t)) return state;
  const margin = 1.5 / TRACK_LENGTH_UNITS;
  const [start, end] = obstacleRange(track, y - margin, y + margin);
  for (let i = start; i < end; i++) {
    if (obstacleHit(track.obstacles[i], x, y, t)) {
      return {
        lastHitT: t,
        invulnUntil: t + COLLISION.invulnSec,
        hits: state.hits + 1,
      };
    }
  }
  return state;
}

/** True when the racer currently touches any obstacle (no state change). */
export function overlapsObstacle(
  track: Track,
  x: number,
  y: number,
  t: number,
): boolean {
  const margin = 1.5 / TRACK_LENGTH_UNITS;
  const [start, end] = obstacleRange(track, y - margin, y + margin);
  for (let i = start; i < end; i++) {
    if (obstacleHit(track.obstacles[i], x, y, t)) return true;
  }
  return false;
}
