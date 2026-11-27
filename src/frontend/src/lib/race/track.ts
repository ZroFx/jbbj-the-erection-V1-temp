import { LANE_HALF_WIDTH, TRACK_LENGTH_UNITS, fieldHalfWidth } from "./config";

/**
 * Deterministic obstacle track. Same (density, seed, halfWidth) always yields
 * the same track. Coordinates follow the contract in config.ts: x in
 * [-halfWidth, halfWidth], y in [0, 1] (progress); `halfW` is in x units,
 * `halfH` in y units.
 *
 * Every section has two lanes. The SAFE lane is a wide corridor kept free of
 * every obstacle, but it requires a longer lateral detour. The RISKY lane is a
 * shorter line (little steering from the previous section) that hazards cross.
 * Consecutive safe lanes are at most MAX_SHIFT apart and obstacles only occupy
 * the middle of a section, so a clear path always exists and density can never
 * make a section unpassable.
 */

export type ObstacleType = "blocker" | "drifter" | "barrier";

export interface Obstacle {
  id: number;
  type: ObstacleType;
  /** Centre x (barrier: the centre of its gap; drifter: the sweep centre). */
  x: number;
  /** Centre y (progress). */
  y: number;
  /** Half width in x units (barrier: half the play field width). */
  halfW: number;
  /** Half height in y units (progress). */
  halfH: number;
  /** Barrier only: half width of the gap. */
  gapHalfW: number;
  /** Drifter only: sweep amplitude (x units), period (s) and phase (rad). */
  driftAmp: number;
  driftPeriod: number;
  driftPhase: number;
}

export interface TrackSection {
  index: number;
  y0: number;
  y1: number;
  safeX: number;
  riskyX: number;
}

export interface Track {
  seed: number;
  density: number;
  /** Half-width of the play field (x units) the track was generated for. */
  halfWidth?: number;
  obstacles: Obstacle[];
  sections: TrackSection[];
  /** Largest obstacle halfH, for range queries. */
  maxHalfH: number;
}

export const DEFAULT_TRACK_SEED = 0x4a42424a;

const SECTION_START = 0.06;
const SECTION_END = 0.95;
const SECTION_COUNT = 16;
/** Half width of the corridor kept free around the safe lane. */
export const SAFE_CLEAR = 0.3;
/** Clearance between the safe lane centre and the field edge. */
const LANE_MARGIN = 0.25;
const MAX_SHIFT = 1;
/** Largest drifter sweep amplitude (x units), so wide fields stay fair. */
const MAX_DRIFT_AMP = 1;

/** Track half-width for a live field half-width: floored to 0.1 steps. */
export function quantizeHalfWidth(halfWidth: number): number {
  return Math.floor(fieldHalfWidth(halfWidth) * 10 + 1e-6) / 10;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const clamp = (v: number, lo: number, hi: number) =>
  v < lo ? lo : v > hi ? hi : v;

/** Current x of an obstacle at race time `t` seconds (drifters sweep). */
export function obstacleX(o: Obstacle, t: number): number {
  if (o.type !== "drifter") return o.x;
  return (
    o.x +
    o.driftAmp * Math.sin((2 * Math.PI * t) / o.driftPeriod + o.driftPhase)
  );
}

export function generateTrack(
  density = 1,
  seed: number = DEFAULT_TRACK_SEED,
  halfWidth: number = LANE_HALF_WIDTH,
): Track {
  const half = fieldHalfWidth(halfWidth);
  const laneLimit = half - LANE_MARGIN;
  const blockerEdge = half - 0.08;
  const driftEdge = half - 0.12;
  /** Wider fields get proportionally more hazards (1 at half-width <= 1). */
  const spread = 1 + Math.max(0, half - 1) * 0.5;
  const d = clamp(Number.isFinite(density) ? density : 1, 0, 2);
  const rng = mulberry32(seed);
  const obstacles: Obstacle[] = [];
  const sections: TrackSection[] = [];
  let nextId = 1;
  let prevSafe = 0;
  const sectionLen = (SECTION_END - SECTION_START) / SECTION_COUNT;

  const make = (
    partial: Partial<Obstacle> &
      Pick<Obstacle, "type" | "x" | "y" | "halfW" | "halfH">,
  ) => {
    obstacles.push({
      id: nextId++,
      gapHalfW: 0,
      driftAmp: 0,
      driftPeriod: 1,
      driftPhase: 0,
      ...partial,
    });
  };

  for (let i = 0; i < SECTION_COUNT; i++) {
    const y0 = SECTION_START + i * sectionLen;
    const y1 = y0 + sectionLen;

    // Lanes: always consume the same random values.
    const riskyX = clamp(
      prevSafe + (rng() * 2 - 1) * 0.35,
      -laneLimit,
      laneLimit,
    );
    const coin = rng();
    const side = riskyX > 0.05 ? -1 : riskyX < -0.05 ? 1 : coin < 0.5 ? -1 : 1;
    const dist = 0.8 + rng() * 0.4;
    const safeX = clamp(
      clamp(riskyX + side * dist, prevSafe - MAX_SHIFT, prevSafe + MAX_SHIFT),
      -laneLimit,
      laneLimit,
    );
    sections.push({ index: i, y0, y1, safeX, riskyX });
    prevSafe = safeX;

    const pattern = rng();
    const base = 1 + Math.floor(rng() * 3);
    const present = rng() < Math.min(1, d);
    const sy = (u: number) => y0 + sectionLen * (0.2 + 0.6 * clamp(u, 0, 1));

    const addBlockers = (n: number) => {
      for (let k = 0; k < n; k++) {
        const r = 0.14 + rng() * 0.08;
        const aimed =
          k === 0
            ? riskyX + (rng() - 0.5) * 0.1
            : (rng() * 2 - 1) * blockerEdge;
        const jitter = (rng() - 0.5) * 0.08;
        if (
          Math.abs(aimed - safeX) < r + SAFE_CLEAR ||
          Math.abs(aimed) > half - r * 0.5
        ) {
          continue;
        }
        make({
          type: "blocker",
          x: aimed,
          y: sy((k + 0.5) / n + jitter),
          halfW: r,
          halfH: r / TRACK_LENGTH_UNITS,
        });
      }
    };

    const addDrifters = (n: number) => {
      const rad = 0.15;
      const hi = riskyX >= safeX ? driftEdge : safeX - SAFE_CLEAR - rad;
      const lo = riskyX >= safeX ? safeX + SAFE_CLEAR + rad : -driftEdge;
      for (let k = 0; k < n; k++) {
        const period = 3.2 + rng() * 1.8;
        const phase = rng() * Math.PI * 2;
        if (hi - lo < 0.5) continue;
        const room = (hi - lo) / 2;
        const amp = Math.min(room, MAX_DRIFT_AMP);
        const centre =
          room > MAX_DRIFT_AMP
            ? lo + amp + rng() * (hi - lo - 2 * amp)
            : (lo + hi) / 2;
        make({
          type: "drifter",
          x: centre,
          y: sy((k + 0.5) / n),
          halfW: rad,
          halfH: rad / TRACK_LENGTH_UNITS,
          driftAmp: amp,
          driftPeriod: period,
          driftPhase: phase,
        });
      }
    };

    const addBarriers = (n: number) => {
      for (let k = 0; k < n; k++) {
        make({
          type: "barrier",
          x: safeX,
          y: sy(n === 1 ? 0.5 : 0.25 + k * 0.5),
          halfW: half,
          halfH: 0.16 / TRACK_LENGTH_UNITS,
          gapHalfW: (k === 0 ? 0.5 : 0.42) - 0.05 * d,
        });
      }
    };

    if (!present || d === 0) continue;
    if (pattern < 0.45)
      addBlockers(Math.max(1, Math.round((base + 1) * d * spread)));
    else if (pattern < 0.7) addDrifters(Math.round((d > 1.3 ? 2 : 1) * spread));
    else addBarriers(d > 1.3 ? 2 : 1);
    if (d > 1 && rng() < d - 1) addBlockers(1);
  }

  obstacles.sort((a, b) => a.y - b.y);
  const maxHalfH = obstacles.reduce((m, o) => Math.max(m, o.halfH), 0);
  return { seed, density: d, halfWidth: half, obstacles, sections, maxHalfH };
}

/**
 * Index range [start, end) of obstacles whose centre y may overlap [yMin, yMax]
 * (obstacles are sorted by y). Allocation free; use for rendering and hit tests.
 */
export function obstacleRange(
  track: Track,
  yMin: number,
  yMax: number,
): [number, number] {
  const list = track.obstacles;
  const lo = yMin - track.maxHalfH;
  const hi = yMax + track.maxHalfH;
  let a = 0;
  let b = list.length;
  while (a < b) {
    const mid = (a + b) >> 1;
    if (list[mid].y < lo) a = mid + 1;
    else b = mid;
  }
  let end = a;
  while (end < list.length && list[end].y <= hi) end++;
  return [a, end];
}
