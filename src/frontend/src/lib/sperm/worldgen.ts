/**
 * Deterministic swimmer generation + analytic swim math.
 *
 * See config.ts for the 16-float attribute layout (FIELD, FIELD_COUNT).
 *
 * ## Generation
 * Each chunk (layer, cx, cy) yields N *candidate* swimmers (N depends only on
 * the chunk and the layer config, never on density settings). Candidate i has
 * an ascending threshold t_i in [0,1) (stratified: t_i = (i + u) / N). A
 * swimmer is shown when t_i < multiplier / MAX_DENSITY_FACTOR, so the shown
 * set is always the first K candidates; changing density only adds or removes
 * swimmers at the tail and never reshuffles the rest. Each candidate is drawn
 * from its own PRNG seeded by hash(worldSeed, layer, cx, cy, i), so values are
 * independent of the count.
 *
 * ## Swim model (stateless, bounded, continuous travel)
 * With swimTime t (seconds, integrated by the renderer as
 * dt * swimSpeed * motionScale so speed changes never pop) the swimmer's
 * *velocity* is a sum of three rotating vectors (complex notation):
 *
 *   w0 = curveRate (signed), w1 = ratio1 * w0, w2 = ratio2 * w0
 *   th0 = w0 t + heading,  th1 = w1 t + phase,  th2 = w2 t + phase2
 *   vel = speed * (e^{i th0} + amp1 e^{i th1} + amp2 e^{i th2})
 *
 * The first component dominates (1 > amp1 + amp2, so speed stays within
 * 0.42..1.58 x speed and never reaches zero); it sweeps the heading slowly
 * around a long arc of radius speed/|w0|, while the two incommensurate faster
 * components add left/right meanders (and S-bends when a ratio is negative).
 * The position is the exact integral, so there is no drift or accumulation:
 *
 *   x = home.x + speed * (sin th0 / w0 + amp1 sin th1 / w1 + amp2 sin th2 / w2)
 *   y = home.y - speed * (cos th0 / w0 + amp1 cos th1 / w1 + amp2 cos th2 / w2)
 *   heading = atan2(vel.y, vel.x)
 *
 * The swimmer therefore always faces its actual direction of travel, turns
 * smoothly, and moves through a bounded travel domain of radius
 * <= PATH_EXTENT_FACTOR * speed/|w0| around its home. Because homes are a
 * uniform Poisson-like field, positions at any time are uniform as well, so
 * the on-screen density is stable while every swimmer keeps travelling.
 *
 * ## Schooling (far layer only)
 * The plane is split into SCHOOL_GROUP_CELL cells, one school per cell with a
 * jittered centre. ~85% of far swimmers adopt their cell's school: the home is
 * squeezed into a compact disc (~70-115px) around the school centre and the
 * heading, turn direction, speed, arc rate and meander shape (amp/ratio) are
 * the school's, plus small per-member jitter in heading, speed and phase. All
 * members therefore trace near-identical paths and travel together through
 * world space. School parameters come from the cell hash and smooth regional
 * lattice noise at the centre, drawn from a separate hash stream so the
 * per-candidate rng() order is unchanged. Arc radii stay inside the layer's
 * path radius range, so reach and chunk padding stay valid.
 *
 * ## Tail
 * s in [0,1] runs from the neck (0) to the tail tip (1). With tailTime tt
 * (seconds, integrated separately from swimTime):
 *   lateral(s) = size * tailAmp * pow(s, TAIL_ENV_POWER)
 *                * sin(2*PI * tailWaves * s - tailFreq * tt + TAIL_PHASE_MUL * phase)
 * in the swimmer's local frame (+x toward the head, lateral along local y).
 */

import {
  FIELD,
  FIELD_COUNT,
  LAYER_CONFIGS,
  type LayerName,
  MAX_DENSITY_FACTOR,
  REFERENCE_AREA,
  SCHOOL_CELL,
  SCHOOL_CELL_LARGE,
  SCHOOL_GROUP_CELL,
} from "./config";
import { clamp, hashInts, lerp, mulberry32 } from "./rng";

const TAU = Math.PI * 2;

export const SWIM_CONSTANTS = {
  TAIL_ENV_POWER: 1.5,
  TAIL_PHASE_MUL: 2.0,
} as const;

const K = SWIM_CONSTANTS;

/**
 * Turn follow-through (shared by the ambient swimmers and the racer). The tail
 * trails the head on the outside of a turn: a lateral offset that grows with the
 * tail envelope power and a soft-saturated turn rate, never exceeding
 * `maxFraction` of the swimmer length.
 */
export const TURN_LAG = {
  /** Max lateral offset at the tail tip, fraction of size. */
  maxFraction: 0.08,
  /** Turn rate (rad/s) at which the offset reaches about half of its maximum. */
  refRate: 0.6,
} as const;

/**
 * GLSL port of swimPose/tailLateral. Prepend to a vertex shader; feed vec4 A..C,E
 * from the instance attributes (see config.ts) and the swimTime / tailTime
 * uniforms. pose = (worldOffsetX, worldOffsetY, heading) relative to home.
 */
export const SWIM_GLSL = /* glsl */ `
const float TAIL_ENV_POWER = ${K.TAIL_ENV_POWER.toFixed(1)};
const float TAIL_PHASE_MUL = ${K.TAIL_PHASE_MUL.toFixed(1)};
const float TAU = 6.28318530718;
const float TURN_LAG_MAX = ${TURN_LAG.maxFraction.toFixed(4)};
const float TURN_LAG_REF = ${TURN_LAG.refRate.toFixed(4)};

// Turn rate (rad per swim second) of the path heading, written by swimPose from
// the sin/cos it already computes (no extra trig), read by the vertex shader.
float gPathTurn = 0.0;

// A = (homeX, homeY, size, heading); B = (speed, phase, phase2, curveRate);
// C = (amp1, tailFreq, tailAmp, tailWaves); E = (amp2, ratio1, ratio2, reach).
// Returns (dx, dy, heading).
vec3 swimPose(vec4 A, vec4 B, vec4 C, vec4 E, float t) {
  float speed = B.x;
  float w0 = B.w;
  float w1 = E.y * w0;
  float w2 = E.z * w0;
  float th0 = w0 * t + A.w;
  float th1 = w1 * t + B.y;
  float th2 = w2 * t + B.z;
  float a1 = C.x;
  float a2 = E.x;
  float s0 = sin(th0); float c0 = cos(th0);
  float s1 = sin(th1); float c1 = cos(th1);
  float s2 = sin(th2); float c2 = cos(th2);
  vec2 off = speed * vec2(
    s0 / w0 + a1 * s1 / w1 + a2 * s2 / w2,
    -(c0 / w0 + a1 * c1 / w1 + a2 * c2 / w2)
  );
  float vx = c0 + a1 * c1 + a2 * c2;
  float vy = s0 + a1 * s1 + a2 * s2;
  float heading = atan(vy, vx);
  // d(heading)/dt = (vx * ay - vy * ax) / |v|^2 for the unit-speed path velocity.
  float ax = -(w0 * s0 + a1 * w1 * s1 + a2 * w2 * s2);
  float ay = w0 * c0 + a1 * w1 * c1 + a2 * w2 * c2;
  gPathTurn = (vx * ay - vy * ax) / max(vx * vx + vy * vy, 0.05);
  return vec3(off, heading);
}

// s in [0,1] from neck to tail tip. Returns lateral offset in px (local y).
float tailLateral(float s, float tailTime, vec4 A, vec4 B, vec4 C) {
  return A.z * C.z * pow(s, TAIL_ENV_POWER)
    * sin(TAU * C.w * s - C.y * tailTime + TAIL_PHASE_MUL * B.y);
}

// Turn follow-through: lateral tail offset (px, local y) opposite the turn.
// turn = signed heading rate in rad/s (positive = clockwise on screen). Zero at
// the neck, grows with the tail envelope power, soft-saturates so the bend
// stays under TURN_LAG_MAX * size and relaxes to 0 when the turn ends.
float turnLag(float s, float size, float turn) {
  float x = turn / TURN_LAG_REF;
  float n = x / (1.0 + abs(x));
  return -n * TURN_LAG_MAX * size * pow(s, TAIL_ENV_POWER);
}
`;

/** One generated chunk: struct-of-arrays inside a single Float32Array. */
export interface ChunkData {
  layer: LayerName;
  cx: number;
  cy: number;
  /** Candidate swimmers stored (<= capacity). */
  count: number;
  /** Per-field stride of `fields`: field f, swimmer i at f * capacity + i. */
  capacity: number;
  fields: Float32Array;
  /** Free for the owner (chunk manager LRU). */
  lastUsed: number;
}

export interface WorldParams {
  /** World seed; identical seeds give identical worlds. */
  seed: number;
}

/** Candidate count jitter around the expected value (+-10%). */
const COUNT_JITTER = 0.1;

/* ------------------------------------------------------------- schooling */

/** Share of far swimmers that belong to a school (the rest swim solo). */
const SCHOOL_ADOPT = 0.85;
/** Base +- heading deviation of a school member, radians (varies per swimmer 0.5x..1.5x). */
const SCHOOL_JITTER = 0.035;
/** +- relative speed deviation of a member (its arc rate stays the school's). */
const SCHOOL_SPEED_JITTER = 0.025;
/** +- phase deviation of a member's meander components, radians. */
const SCHOOL_PHASE_JITTER = 0.25;
/** +- spread of a school's heading around the regional heading field, radians. */
const SCHOOL_HEADING_SPREAD = 0.8;
/** Weight of the large heading octave versus the school-cell octave. */
const SCHOOL_LARGE_WEIGHT = 0.4;
/** School centre jitter (fraction of the group cell). */
const CLUSTER_CENTRE_JITTER = 0.12;
/** Compact school radius range (px): members' homes end up within this of the centre. */
const SCHOOL_RADIUS_MIN = 70;
const SCHOOL_RADIUS_MAX = 115;
/** Farthest a point of a group cell can lie from its (jittered) school centre. */
const SCHOOL_CELL_REACH =
  (0.5 + CLUSTER_CENTRE_JITTER) * SCHOOL_GROUP_CELL * Math.SQRT2;
// Max shift = SCHOOL_CELL_REACH - SCHOOL_RADIUS_MAX = ~218 < SCHOOL_MAX_SHIFT.

function latticeValue(salt: number, ix: number, iy: number): number {
  return hashInts(salt, ix, iy, 0x5c0) / 4294967296;
}

/** Bilinear smoothstep blend of `corner(i, j)` over the lattice of `cell` px. */
function latticeBlend(
  cell: number,
  x: number,
  y: number,
  corner: (ix: number, iy: number) => number,
): number {
  const gx = x / cell;
  const gy = y / cell;
  const ix = Math.floor(gx);
  const iy = Math.floor(gy);
  const fx = gx - ix;
  const fy = gy - iy;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const top = lerp(corner(ix, iy), corner(ix + 1, iy), sx);
  const bottom = lerp(corner(ix, iy + 1), corner(ix + 1, iy + 1), sx);
  return lerp(top, bottom, sy);
}

/**
 * Smooth value noise in [0,1) on the schooling lattices (two octaves), a pure
 * function of position so neighbouring swimmers agree.
 */
function schoolNoise(salt: number, x: number, y: number): number {
  const small = latticeBlend(SCHOOL_CELL, x, y, (i, j) =>
    latticeValue(salt, i, j),
  );
  const large = latticeBlend(SCHOOL_CELL_LARGE, x, y, (i, j) =>
    latticeValue(salt + 77, i, j),
  );
  return lerp(small, large, SCHOOL_LARGE_WEIGHT);
}

/** Group heading at (x, y): blended unit vectors of the lattice corners (two octaves). */
function schoolHeading(salt: number, x: number, y: number): number {
  let vx = 0;
  let vy = 0;
  const octaves: [number, number, number][] = [
    [SCHOOL_CELL, salt, 1 - SCHOOL_LARGE_WEIGHT],
    [SCHOOL_CELL_LARGE, salt + 77, SCHOOL_LARGE_WEIGHT],
  ];
  for (const [cell, s, weight] of octaves) {
    vx +=
      weight *
      latticeBlend(cell, x, y, (i, j) => Math.cos(latticeValue(s, i, j) * TAU));
    vy +=
      weight *
      latticeBlend(cell, x, y, (i, j) => Math.sin(latticeValue(s, i, j) * TAU));
  }
  return Math.atan2(vy, vx);
}

/** One compact school: a shared centre plus the parameters all members share. */
interface School {
  cx: number;
  cy: number;
  /** Compact radius of the members' homes around the centre. */
  radius: number;
  heading: number;
  turn: number;
  speed: number;
  /** Shared arc radius (curveRate = turn * speed / arcRadius for every member). */
  arcRadius: number;
  phase: number;
  phase2: number;
  amp1: number;
  amp2: number;
  ratio1: number;
  ratio2: number;
  /** Raw (unclustered) position relative to the centre. */
  dx: number;
  dy: number;
}

/**
 * The school owning the raw position (x, y): one school per group cell, with a
 * jittered centre and every swimming parameter derived from the cell hash and
 * the smooth regional fields at the centre. Pure function of the position.
 */
function schoolAt(
  salt: number,
  x: number,
  y: number,
  c: (typeof LAYER_CONFIGS)["far"],
): School {
  const ix = Math.floor(x / SCHOOL_GROUP_CELL);
  const iy = Math.floor(y / SCHOOL_GROUP_CELL);
  const h = (n: number) => hashInts(salt, ix, iy, 0xc100 + n) / 4294967296;
  const cx =
    (ix + 0.5 + (h(0) * 2 - 1) * CLUSTER_CENTRE_JITTER) * SCHOOL_GROUP_CELL;
  const cy =
    (iy + 0.5 + (h(1) * 2 - 1) * CLUSTER_CENTRE_JITTER) * SCHOOL_GROUP_CELL;
  const speed = lerp(
    c.speedMin * 1.04,
    c.speedMax * 0.96,
    0.5 * h(4) + 0.5 * schoolNoise(salt + 3, cx, cy),
  );
  const arcRadius = lerp(
    c.pathRadiusMin * 1.06,
    c.pathRadiusMax * 0.94,
    0.5 * h(5) + 0.5 * schoolNoise(salt + 2, cx, cy),
  );
  return {
    cx,
    cy,
    radius: lerp(SCHOOL_RADIUS_MIN, SCHOOL_RADIUS_MAX, h(2)),
    heading:
      schoolHeading(salt, cx, cy) + (h(3) * 2 - 1) * SCHOOL_HEADING_SPREAD,
    turn: h(6) < 0.5 ? -1 : 1,
    speed,
    arcRadius,
    phase: h(7) * TAU,
    phase2: h(8) * TAU,
    amp1: lerp(0.25, 0.4, h(9)),
    amp2: lerp(0.1, 0.18, h(10)),
    ratio1: (h(12) < 0.5 ? -1 : 1) * lerp(1.5, 3.2, h(11)),
    ratio2: (h(14) < 0.5 ? -1 : 1) * lerp(3, 5.5, h(13)),
    dx: x - cx,
    dy: y - cy,
  };
}

/**
 * Compact home of a school member: the radial profile r' = R u^1.25
 * (u = r / SCHOOL_CELL_REACH) squeezes the whole group cell into a disc of
 * radius R around the school centre, keeping each member's direction.
 */
function schoolHome(s: School): [number, number] {
  const r = Math.hypot(s.dx, s.dy);
  if (r <= 0) return [s.cx, s.cy];
  const u = Math.min(r / SCHOOL_CELL_REACH, 1);
  const scale = (s.radius * u ** 1.25) / r;
  return [s.cx + s.dx * scale, s.cy + s.dy * scale];
}

/** Candidates per chunk at the expected (un-jittered) maximum density. */
function expectedCandidates(layer: LayerName): number {
  const c = LAYER_CONFIGS[layer];
  const density = c.targetCount / REFERENCE_AREA;
  return density * c.chunkSize * c.chunkSize * MAX_DENSITY_FACTOR;
}

/** Fixed Float32Array capacity (swimmers) required for any chunk of a layer. */
export function chunkCapacity(layer: LayerName): number {
  return Math.ceil(expectedCandidates(layer) * (1 + COUNT_JITTER)) + 1;
}

/** Allocate a reusable chunk buffer for `layer` (FIELD_COUNT * capacity floats). */
export function allocChunkBuffer(layer: LayerName): Float32Array {
  return new Float32Array(chunkCapacity(layer) * FIELD_COUNT);
}

/**
 * Generate chunk (layer, cx, cy). Pure and deterministic. Pass `buffer`
 * (from allocChunkBuffer for the same layer) to reuse memory; it is fully
 * overwritten for the used range.
 */
export function generateChunk(
  layer: LayerName,
  cx: number,
  cy: number,
  params: WorldParams,
  buffer?: Float32Array,
): ChunkData {
  const c = LAYER_CONFIGS[layer];
  const capacity = chunkCapacity(layer);
  const fields = buffer ?? new Float32Array(capacity * FIELD_COUNT);
  const chunkSeed = hashInts(params.seed, c.index, cx, cy);
  const countRng = mulberry32(chunkSeed ^ 0x9e3779b9);
  const jitter = 1 + (countRng() * 2 - 1) * COUNT_JITTER;
  const count = Math.min(
    capacity,
    Math.max(1, Math.round(expectedCandidates(layer) * jitter)),
  );
  const x0 = cx * c.chunkSize;
  const y0 = cy * c.chunkSize;

  for (let i = 0; i < count; i++) {
    const rng = mulberry32(hashInts(chunkSeed, i, 0x5a17));
    let homeX = x0 + rng() * c.chunkSize;
    let homeY = y0 + rng() * c.chunkSize;
    const size = lerp(c.sizeMin, c.sizeMax, rng() ** 1.4);
    let heading = rng() * TAU;
    let speed = lerp(c.speedMin, c.speedMax, rng());
    let radius = lerp(c.pathRadiusMin, c.pathRadiusMax, rng());
    let turn = rng() < 0.5 ? -1 : 1;
    let phase = rng() * TAU;
    let phase2 = rng() * TAU;
    let amp1 = lerp(0.25, 0.4, rng());
    const tailFreq = lerp(c.tailFreqMin, c.tailFreqMax, rng());
    const tailAmp = lerp(c.tailAmpMin, c.tailAmpMax, rng());
    const tailWaves = lerp(1.1, 1.9, rng());
    const seed = rng();
    const tint = rng();
    const gloss = lerp(0.2, 1, rng());
    const threshold = (i + rng()) / count;
    // Appended draws keep the original per-candidate rng() call order intact.
    let amp2 = lerp(0.1, 0.18, rng());
    let ratio1 = (rng() < 0.5 ? -1 : 1) * lerp(1.5, 3.2, rng());
    let ratio2 = (rng() < 0.5 ? -1 : 1) * lerp(3, 5.5, rng());
    if (layer === "far") {
      // Stateless schooling from a separate hash stream (the draws above are
      // untouched): adopters join the school of their group cell, gather in
      // a compact disc around its centre and share its heading, speed, arc
      // rate and meander shape (so the whole school travels coherently), with
      // small per-member jitter. The rest stay scattered solo swimmers.
      const salt = params.seed ^ 0x5c001;
      const srng = mulberry32(hashInts(chunkSeed, i, 0x5c01));
      const adopt = srng() < SCHOOL_ADOPT;
      const jitter = (srng() * 2 - 1) * SCHOOL_JITTER * (0.5 + srng());
      if (adopt) {
        const school = schoolAt(salt + 9, homeX, homeY, c);
        [homeX, homeY] = schoolHome(school);
        heading = school.heading + jitter;
        turn = school.turn;
        speed = school.speed * (1 + (srng() * 2 - 1) * SCHOOL_SPEED_JITTER);
        radius = (school.arcRadius * speed) / school.speed;
        phase = school.phase + (srng() * 2 - 1) * SCHOOL_PHASE_JITTER;
        phase2 = school.phase2 + (srng() * 2 - 1) * SCHOOL_PHASE_JITTER;
        amp1 = school.amp1;
        amp2 = school.amp2;
        ratio1 = school.ratio1;
        ratio2 = school.ratio2;
      }
    }
    const curveRate = (turn * speed) / radius;
    const reach =
      radius * (1 + amp1 / Math.abs(ratio1) + amp2 / Math.abs(ratio2));

    fields[FIELD.homeX * capacity + i] = homeX;
    fields[FIELD.homeY * capacity + i] = homeY;
    fields[FIELD.size * capacity + i] = size;
    fields[FIELD.heading * capacity + i] = heading;
    fields[FIELD.speed * capacity + i] = speed;
    fields[FIELD.phase * capacity + i] = phase;
    fields[FIELD.phase2 * capacity + i] = phase2;
    fields[FIELD.curveRate * capacity + i] = curveRate;
    fields[FIELD.amp1 * capacity + i] = amp1;
    fields[FIELD.tailFreq * capacity + i] = tailFreq;
    fields[FIELD.tailAmp * capacity + i] = tailAmp;
    fields[FIELD.tailWaves * capacity + i] = tailWaves;
    fields[FIELD.seed * capacity + i] = seed;
    fields[FIELD.tint * capacity + i] = tint;
    fields[FIELD.gloss * capacity + i] = gloss;
    fields[FIELD.threshold * capacity + i] = threshold;
    fields[FIELD.amp2 * capacity + i] = amp2;
    fields[FIELD.ratio1 * capacity + i] = ratio1;
    fields[FIELD.ratio2 * capacity + i] = ratio2;
    fields[FIELD.reach * capacity + i] = reach;
  }
  return { layer, cx, cy, count, capacity, fields, lastUsed: 0 };
}

/**
 * Number of leading candidates shown for an effective multiplier
 * (density x layer override). Stable: raising the multiplier only appends.
 */
export function keptCount(chunk: ChunkData, multiplier: number): number {
  const limit = clamp(multiplier, 0, MAX_DENSITY_FACTOR) / MAX_DENSITY_FACTOR;
  const { fields, capacity, count } = chunk;
  const base = FIELD.threshold * capacity;
  let n = Math.min(count, Math.floor(limit * count) + 1);
  while (n > 0 && fields[base + n - 1] >= limit) n--;
  while (n < count && fields[base + n] < limit) n++;
  return n;
}

/** Output of swimPose. Reuse one object to avoid allocation. */
export interface SwimPose {
  /** Absolute world position (home + offset). */
  x: number;
  y: number;
  /** Heading of the head, radians. */
  heading: number;
}

/** Core analytic swim math (see file header). Mutates and returns `out`. */
export function swimPoseCore(
  homeX: number,
  homeY: number,
  heading0: number,
  speed: number,
  phase: number,
  phase2: number,
  curveRate: number,
  amp1: number,
  amp2: number,
  ratio1: number,
  ratio2: number,
  swimTime: number,
  out: SwimPose,
): SwimPose {
  const w0 = curveRate;
  const w1 = ratio1 * w0;
  const w2 = ratio2 * w0;
  const th0 = w0 * swimTime + heading0;
  const th1 = w1 * swimTime + phase;
  const th2 = w2 * swimTime + phase2;
  const s0 = Math.sin(th0);
  const c0 = Math.cos(th0);
  const s1 = Math.sin(th1);
  const c1 = Math.cos(th1);
  const s2 = Math.sin(th2);
  const c2 = Math.cos(th2);
  out.x = homeX + speed * (s0 / w0 + (amp1 * s1) / w1 + (amp2 * s2) / w2);
  out.y = homeY - speed * (c0 / w0 + (amp1 * c1) / w1 + (amp2 * c2) / w2);
  out.heading = Math.atan2(
    s0 + amp1 * s1 + amp2 * s2,
    c0 + amp1 * c1 + amp2 * c2,
  );
  return out;
}

/** swimPose for swimmer `i` of a chunk (SoA layout). */
export function swimPose(
  chunk: ChunkData,
  i: number,
  swimTime: number,
  out: SwimPose,
): SwimPose {
  const f = chunk.fields;
  const n = chunk.capacity;
  return swimPoseCore(
    f[FIELD.homeX * n + i],
    f[FIELD.homeY * n + i],
    f[FIELD.heading * n + i],
    f[FIELD.speed * n + i],
    f[FIELD.phase * n + i],
    f[FIELD.phase2 * n + i],
    f[FIELD.curveRate * n + i],
    f[FIELD.amp1 * n + i],
    f[FIELD.amp2 * n + i],
    f[FIELD.ratio1 * n + i],
    f[FIELD.ratio2 * n + i],
    swimTime,
    out,
  );
}

/** swimPose for instance `i` of a packed (interleaved) instance buffer. */
export function swimPosePacked(
  buffer: Float32Array,
  i: number,
  swimTime: number,
  out: SwimPose,
): SwimPose {
  const o = i * FIELD_COUNT;
  return swimPoseCore(
    buffer[o + FIELD.homeX],
    buffer[o + FIELD.homeY],
    buffer[o + FIELD.heading],
    buffer[o + FIELD.speed],
    buffer[o + FIELD.phase],
    buffer[o + FIELD.phase2],
    buffer[o + FIELD.curveRate],
    buffer[o + FIELD.amp1],
    buffer[o + FIELD.amp2],
    buffer[o + FIELD.ratio1],
    buffer[o + FIELD.ratio2],
    swimTime,
    out,
  );
}

/**
 * Tail lateral offset in px at body parameter s (0 neck .. 1 tip).
 * Arguments mirror the packed attributes (size, tailAmp, tailWaves, tailFreq, phase).
 */
export function tailLateral(
  s: number,
  tailTime: number,
  size: number,
  tailAmp: number,
  tailWaves: number,
  tailFreq: number,
  phase: number,
): number {
  return (
    size *
    tailAmp *
    s ** K.TAIL_ENV_POWER *
    Math.sin(
      TAU * tailWaves * s - tailFreq * tailTime + K.TAIL_PHASE_MUL * phase,
    )
  );
}
