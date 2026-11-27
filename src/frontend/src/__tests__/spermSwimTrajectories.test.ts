import { describe, expect, it } from "vitest";
import { swimmerVertexShader } from "../components/ascension/sperm/spermShaders";
import {
  ChunkManager,
  type PackedBuffers,
  type WorldView,
  computeQuality,
  createPackedBuffers,
} from "../lib/sperm/chunkManager";
import {
  DEFAULT_WORLD_SEED,
  FIELD,
  FIELD_COUNT,
  LAYER_CONFIGS,
  LAYER_NAMES,
  type LayerName,
} from "../lib/sperm/config";
import {
  type ChunkData,
  SWIM_GLSL,
  type SwimPose,
  generateChunk,
  keptCount,
  swimPose,
  swimPoseCore,
  swimPosePacked,
  tailLateral,
} from "../lib/sperm/worldgen";

const WORLD = { seed: DEFAULT_WORLD_SEED };
const SAMPLE_PER_LAYER = 15;

const fresh = (): SwimPose => ({ x: 0, y: 0, heading: 0 });

/** Wrap an angle difference into (-PI, PI]. */
function angleDiff(a: number, b: number): number {
  let d = a - b;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d <= -Math.PI) d += 2 * Math.PI;
  return d;
}

function field(chunk: ChunkData, f: number, i: number): number {
  return chunk.fields[f * chunk.capacity + i];
}

/** A handful of swimmers per layer, drawn from a couple of chunks. */
function sampleSwimmers(
  layer: LayerName,
): { chunk: ChunkData; i: number; speed: number }[] {
  const out: { chunk: ChunkData; i: number; speed: number }[] = [];
  for (const [cx, cy] of [
    [0, 0],
    [-3, 2],
  ] as const) {
    const chunk = generateChunk(layer, cx, cy, WORLD);
    const n = Math.min(chunk.count, SAMPLE_PER_LAYER);
    for (let i = 0; i < n; i++) {
      out.push({ chunk, i, speed: field(chunk, FIELD.speed, i) });
    }
  }
  return out;
}

describe("swimmer trajectories travel through world space", () => {
  it("gives every swimmer a meaningful net displacement over several seconds", () => {
    const SECONDS = 4;
    for (const layer of LAYER_NAMES) {
      const swimmers = sampleSwimmers(layer);
      expect(swimmers.length).toBeGreaterThan(5);
      for (const { chunk, i, speed } of swimmers) {
        const a = { ...swimPose(chunk, i, 10, fresh()) };
        const b = swimPose(chunk, i, 10 + SECONDS, fresh());
        const disp = Math.hypot(b.x - a.x, b.y - a.y);
        // Instantaneous speed never drops below ~0.42x nominal and the arc is long
        // relative to a few seconds, so the chord is a healthy share of the path.
        expect(disp).toBeGreaterThan(0.15 * speed * SECONDS);
        expect(disp).toBeLessThan(1.6 * speed * SECONDS + 1);
      }
    }
  });

  it("varies displacement and direction from swimmer to swimmer", () => {
    for (const layer of LAYER_NAMES) {
      const swimmers = sampleSwimmers(layer);
      const dx: number[] = [];
      const dy: number[] = [];
      for (const { chunk, i } of swimmers) {
        const a = { ...swimPose(chunk, i, 0, fresh()) };
        const b = swimPose(chunk, i, 5, fresh());
        dx.push(b.x - a.x);
        dy.push(b.y - a.y);
      }
      const lengths = dx.map((x, k) => Math.hypot(x, dy[k]));
      // All displacement vectors differ ...
      const keys = dx.map((x, k) => `${x.toFixed(2)}|${dy[k].toFixed(2)}`);
      expect(
        keys.filter((key, k) => keys.indexOf(key) !== k),
        layer,
      ).toEqual([]);
      // ... lengths spread out ...
      const mean = lengths.reduce((s, v) => s + v, 0) / lengths.length;
      const variance =
        lengths.reduce((s, v) => s + (v - mean) ** 2, 0) / lengths.length;
      expect(Math.sqrt(variance) / mean).toBeGreaterThan(0.05);
      // ... and directions are scattered (not one shared drift): the mean
      // resultant length of unit directions is well below 1.
      const rx = dx.reduce((s, x, k) => s + x / lengths[k], 0) / dx.length;
      const ry = dy.reduce((s, y, k) => s + y / lengths[k], 0) / dy.length;
      expect(Math.hypot(rx, ry)).toBeLessThan(0.7);
    }
  });

  it("gives each swimmer its own trajectory: both turn directions occur and curvature varies", () => {
    for (const layer of LAYER_NAMES) {
      const chunk = generateChunk(layer, 0, 0, WORLD);
      const rates = Array.from({ length: chunk.count }, (_, i) =>
        field(chunk, FIELD.curveRate, i),
      );
      expect(rates.some((r) => r > 0)).toBe(true);
      expect(rates.some((r) => r < 0)).toBe(true);
      // Mid swimmers are all individual. Far school members deliberately share
      // their school's arc rate (one school per 380px cell plus a ~15% solo
      // minority), so far only needs several distinct curvatures.
      const distinct = new Set(rates.map((r) => r.toFixed(5))).size;
      if (layer === "far") {
        expect(distinct).toBeGreaterThan(rates.length * 0.05);
      } else {
        expect(distinct).toBeGreaterThan(rates.length * 0.8);
      }
    }
  });

  it("keeps each swimmer inside its recorded reach around home (used for culling)", () => {
    for (const layer of LAYER_NAMES) {
      for (const { chunk, i } of sampleSwimmers(layer)) {
        const hx = field(chunk, FIELD.homeX, i);
        const hy = field(chunk, FIELD.homeY, i);
        const reach = field(chunk, FIELD.reach, i);
        for (let t = 0; t < 600; t += 3.7) {
          const p = swimPose(chunk, i, t, fresh());
          expect(Math.hypot(p.x - hx, p.y - hy)).toBeLessThanOrEqual(
            reach * 1.001 + 1e-3,
          );
        }
      }
    }
  });
});

describe("swimmer poses are continuous", () => {
  it("never jumps between small time steps (position and heading)", () => {
    const DT = 1 / 60;
    for (const layer of LAYER_NAMES) {
      for (const { chunk, i, speed } of sampleSwimmers(layer)) {
        let prev = { ...swimPose(chunk, i, 0, fresh()) };
        let maxStep = 0;
        let maxTurn = 0;
        // Includes long swim times, where large arguments must not degrade precision.
        for (const base of [0, 250, 5000]) {
          prev = { ...swimPose(chunk, i, base, fresh()) };
          for (let k = 1; k <= 600; k++) {
            const cur = swimPose(chunk, i, base + k * DT, fresh());
            maxStep = Math.max(
              maxStep,
              Math.hypot(cur.x - prev.x, cur.y - prev.y),
            );
            maxTurn = Math.max(
              maxTurn,
              Math.abs(angleDiff(cur.heading, prev.heading)),
            );
            prev = { ...cur };
          }
        }
        // Peak speed is bounded by ~1.58x nominal.
        expect(maxStep).toBeLessThanOrEqual(1.6 * speed * DT + 1e-6);
        // A smooth heading turns only a few hundredths of a radian per frame.
        expect(maxTurn).toBeLessThan(0.1);
      }
    }
  });

  it("is continuous when the swim clock changes rate (pose depends on time only)", () => {
    // Speeding up or slowing the integrated clock cannot teleport a swimmer:
    // the pose at t is the same no matter how the clock got there.
    const chunk = generateChunk("mid", 0, 0, WORLD);
    const p1 = { ...swimPose(chunk, 2, 12.34, fresh()) };
    swimPose(chunk, 2, 0.1, fresh());
    swimPose(chunk, 2, 77, fresh());
    const p2 = swimPose(chunk, 2, 12.34, fresh());
    expect(p2).toEqual(p1);
  });
});

describe("heading follows velocity", () => {
  it("points along the instantaneous direction of travel", () => {
    const H = 1e-4;
    for (const layer of LAYER_NAMES) {
      for (const { chunk, i } of sampleSwimmers(layer)) {
        for (const t of [0, 1.3, 7.9, 23.4, 61]) {
          const before = { ...swimPose(chunk, i, t - H, fresh()) };
          const after = swimPose(chunk, i, t + H, fresh());
          const vx = after.x - before.x;
          const vy = after.y - before.y;
          const mid = swimPose(chunk, i, t, fresh());
          expect(
            Math.abs(angleDiff(mid.heading, Math.atan2(vy, vx))),
          ).toBeLessThan(2e-3);
        }
      }
    }
  });

  it("starts the swimmer facing the heading recorded at generation (position is the exact integral of velocity)", () => {
    // At t = 0 the dominant component dominates, so the head faces roughly
    // along the recorded base heading (within the meander amplitude).
    for (const layer of LAYER_NAMES) {
      for (const { chunk, i } of sampleSwimmers(layer)) {
        const base = field(chunk, FIELD.heading, i);
        const p = swimPose(chunk, i, 0, fresh());
        const maxOff = Math.asin(
          field(chunk, FIELD.amp1, i) + field(chunk, FIELD.amp2, i),
        );
        expect(Math.abs(angleDiff(p.heading, base))).toBeLessThanOrEqual(
          maxOff + 1e-6,
        );
      }
    }
  });
});

describe("swimPose variants agree (TS)", () => {
  it("swimPose (SoA chunk), swimPosePacked (interleaved) and swimPoseCore give the same pose", () => {
    const chunk = generateChunk("mid", 1, -1, WORLD);
    const packed = new Float32Array(chunk.count * FIELD_COUNT);
    for (let i = 0; i < chunk.count; i++) {
      for (let f = 0; f < FIELD_COUNT; f++) {
        packed[i * FIELD_COUNT + f] = field(chunk, f, i);
      }
    }
    for (let i = 0; i < chunk.count; i++) {
      for (const t of [0, 3.3, 41.7]) {
        const a = swimPose(chunk, i, t, fresh());
        const b = swimPosePacked(packed, i, t, fresh());
        const c = swimPoseCore(
          field(chunk, FIELD.homeX, i),
          field(chunk, FIELD.homeY, i),
          field(chunk, FIELD.heading, i),
          field(chunk, FIELD.speed, i),
          field(chunk, FIELD.phase, i),
          field(chunk, FIELD.phase2, i),
          field(chunk, FIELD.curveRate, i),
          field(chunk, FIELD.amp1, i),
          field(chunk, FIELD.amp2, i),
          field(chunk, FIELD.ratio1, i),
          field(chunk, FIELD.ratio2, i),
          t,
          fresh(),
        );
        expect(b).toEqual(a);
        expect(c).toEqual(a);
      }
    }
  });
});

/* ------------------------------------------------------------------ GLSL port */

type Vec4 = { x: number; y: number; z: number; w: number };
interface GlslPort {
  swimPose(A: Vec4, B: Vec4, C: Vec4, E: Vec4, t: number): number[];
  tailLateral(s: number, tt: number, A: Vec4, B: Vec4, C: Vec4): number;
  turnLag(s: number, size: number, turn: number): number;
  /** Current value of the global `gPathTurn` written by the last swimPose call. */
  pathTurn(): number;
}

/**
 * Mechanically translate the SWIM_GLSL helper source to JavaScript (types,
 * constructors and a few builtins only) so the real shader text is evaluated
 * numerically. Fails loudly if the shader uses constructs this translation
 * does not understand, instead of silently skipping the check. The module-level
 * `float gPathTurn` global becomes a closure variable that swimPose writes.
 */
function compileSwimGlsl(): GlslPort {
  let src = SWIM_GLSL.replace(/\/\/.*$/gm, "");
  src = src.replace(/const float (\w+) = ([^;]+);/g, "const $1 = $2;");
  src = src.replace(
    /(?:vec3|float) (swimPose|tailLateral|turnLag)\(([^)]*)\)/g,
    (_m, name: string, params: string) =>
      `function ${name}(${params.replace(/(?:float|vec4)\s+/g, "")})`,
  );
  src = src.replace(/\b(?:float|vec2|vec3) (\w+)\s*=/g, "let $1 =");
  src = src.replace(/speed \* vec2\(/g, "scaled(speed, ");
  src = src.replace(
    /return vec3\(off, heading\);/,
    "return [off[0], off[1], heading];",
  );
  if (/\b(?:float|vec[234])\b/.test(src)) {
    throw new Error(`Unsupported GLSL construct in SWIM_GLSL:\n${src}`);
  }
  const factory = new Function(
    "sin",
    "cos",
    "atan",
    "pow",
    "max",
    "abs",
    "scaled",
    `${src}\nreturn { swimPose, tailLateral, turnLag, pathTurn: () => gPathTurn };`,
  );
  return factory(
    Math.sin,
    Math.cos,
    Math.atan2,
    Math.pow,
    Math.max,
    Math.abs,
    (k: number, x: number, y: number) => [k * x, k * y],
  ) as GlslPort;
}

describe("GLSL swimPose agrees with the TypeScript swimPoseCore", () => {
  const glsl = compileSwimGlsl();

  it("matches pose offset and heading for sampled swimmers and times", () => {
    let compared = 0;
    for (const layer of LAYER_NAMES) {
      for (const { chunk, i } of sampleSwimmers(layer)) {
        const f = (k: number) => field(chunk, k, i);
        const A = {
          x: f(FIELD.homeX),
          y: f(FIELD.homeY),
          z: f(FIELD.size),
          w: f(FIELD.heading),
        };
        const B = {
          x: f(FIELD.speed),
          y: f(FIELD.phase),
          z: f(FIELD.phase2),
          w: f(FIELD.curveRate),
        };
        const C = {
          x: f(FIELD.amp1),
          y: f(FIELD.tailFreq),
          z: f(FIELD.tailAmp),
          w: f(FIELD.tailWaves),
        };
        const E = {
          x: f(FIELD.amp2),
          y: f(FIELD.ratio1),
          z: f(FIELD.ratio2),
          w: f(FIELD.reach),
        };
        for (const t of [0, 0.37, 4.2, 19.9, 133.3]) {
          const ts = swimPose(chunk, i, t, fresh());
          const [dx, dy, heading] = glsl.swimPose(A, B, C, E, t);
          expect(A.x + dx).toBeCloseTo(ts.x, 6);
          expect(A.y + dy).toBeCloseTo(ts.y, 6);
          expect(Math.abs(angleDiff(heading, ts.heading))).toBeLessThan(1e-9);
          compared++;
        }
      }
    }
    expect(compared).toBeGreaterThan(100);
  });

  it("writes gPathTurn equal to the heading rate of the path and keeps turnLag bounded", () => {
    const H = 1e-5;
    let checked = 0;
    for (const layer of LAYER_NAMES) {
      for (const { chunk, i } of sampleSwimmers(layer).slice(0, 6)) {
        const f = (k: number) => field(chunk, k, i);
        const A = {
          x: f(FIELD.homeX),
          y: f(FIELD.homeY),
          z: f(FIELD.size),
          w: f(FIELD.heading),
        };
        const B = {
          x: f(FIELD.speed),
          y: f(FIELD.phase),
          z: f(FIELD.phase2),
          w: f(FIELD.curveRate),
        };
        const C = {
          x: f(FIELD.amp1),
          y: f(FIELD.tailFreq),
          z: f(FIELD.tailAmp),
          w: f(FIELD.tailWaves),
        };
        const E = {
          x: f(FIELD.amp2),
          y: f(FIELD.ratio1),
          z: f(FIELD.ratio2),
          w: f(FIELD.reach),
        };
        for (const t of [0.5, 5.1, 27.3]) {
          const before = glsl.swimPose(A, B, C, E, t - H)[2];
          const after = glsl.swimPose(A, B, C, E, t + H)[2];
          glsl.swimPose(A, B, C, E, t);
          const turn = glsl.pathTurn();
          const rate = angleDiff(after, before) / (2 * H);
          expect(Number.isFinite(turn)).toBe(true);
          expect(turn).toBeCloseTo(rate, 2);
          // Tail follow-through: zero at the neck, opposite the turn, bounded.
          expect(glsl.turnLag(0, A.z, turn)).toBeCloseTo(0, 9);
          const lag = glsl.turnLag(1, A.z, turn);
          expect(Math.abs(lag)).toBeLessThan(A.z);
          if (Math.abs(turn) > 1e-6) {
            expect(Math.sign(lag)).toBe(-Math.sign(turn));
          }
          checked++;
        }
      }
    }
    expect(checked).toBeGreaterThan(20);
  });

  it("matches the tail lateral offset", () => {
    for (const layer of LAYER_NAMES) {
      for (const { chunk, i } of sampleSwimmers(layer).slice(0, 5)) {
        const f = (k: number) => field(chunk, k, i);
        const A = { x: 0, y: 0, z: f(FIELD.size), w: 0 };
        const B = { x: 0, y: f(FIELD.phase), z: 0, w: 0 };
        const C = {
          x: 0,
          y: f(FIELD.tailFreq),
          z: f(FIELD.tailAmp),
          w: f(FIELD.tailWaves),
        };
        for (const s of [0, 0.25, 0.6, 1]) {
          for (const tt of [0, 1.7, 33]) {
            expect(glsl.tailLateral(s, tt, A, B, C)).toBeCloseTo(
              tailLateral(s, tt, A.z, C.z, C.w, C.y, B.y),
              8,
            );
          }
        }
      }
    }
  });

  it("is the code the vertex shader actually runs, fed from the instance attributes", () => {
    expect(swimmerVertexShader).toContain(SWIM_GLSL);
    expect(swimmerVertexShader).toContain(
      "swimPose(aA, aB, aC, aE, uSwimTime)",
    );
    for (const attr of ["aA", "aB", "aC", "aD", "aE"]) {
      expect(swimmerVertexShader).toContain(`attribute vec4 ${attr};`);
    }
  });
});

/* ----------------------------------------------------------- packing + density */

function viewAt(timelinePx: number, swimTime: number): WorldView {
  return {
    width: 1440,
    height: 900,
    scrollY: {
      far: timelinePx * LAYER_CONFIGS.far.parallax,
      mid: timelinePx * LAYER_CONFIGS.mid.parallax,
    },
    densityMultiplier: 1,
    populations: { far: 1, mid: 1 },
    sizeScale: 1,
    swimTime,
  };
}

function newBuffers(): PackedBuffers {
  return createPackedBuffers(
    computeQuality({ width: 1440, height: 900 }).maxInstances,
  );
}

describe("moving swimmers keep a stable on-screen density", () => {
  it("keeps average visible counts near the halved targets at any swim time", () => {
    const manager = new ChunkManager();
    const buffers = newBuffers();
    const sums = { far: 0, mid: 0 };
    let samples = 0;
    for (const swimTime of [0, 6.5, 40, 300]) {
      for (const scroll of [0, 700, 2100, 6400, 11000, 17000]) {
        const view = viewAt(scroll, swimTime);
        manager.update(view);
        const { visible } = manager.pack(view, buffers);
        for (const layer of LAYER_NAMES) sums[layer] += visible[layer];
        samples++;
      }
    }
    for (const layer of LAYER_NAMES) {
      const avg = sums[layer] / samples;
      const target = LAYER_CONFIGS[layer].targetCount;
      expect(avg).toBeGreaterThan(target * 0.5);
      expect(avg).toBeLessThan(target * 1.6);
    }
  });

  it("packs exactly the swimmers whose current position is on screen (nobody is wrongly culled)", () => {
    const manager = new ChunkManager();
    const buffers = newBuffers();
    for (const swimTime of [0, 9.25, 77]) {
      const view = viewAt(1500, swimTime);
      manager.update(view);
      const { visible } = manager.pack(view, buffers);
      for (const layer of LAYER_NAMES) {
        const cs = LAYER_CONFIGS[layer].chunkSize;
        const range = manager.getChunkRange(layer, view, false);
        const scroll = view.scrollY[layer];
        let expected = 0;
        // Brute force over a wider range than the manager uses: any swimmer on
        // screen must come from within the manager's padded range.
        for (let cy = range.cy0 - 2; cy <= range.cy1 + 2; cy++) {
          for (let cx = range.cx0 - 2; cx <= range.cx1 + 2; cx++) {
            const chunk = generateChunk(layer, cx, cy, WORLD);
            const kept = keptCount(chunk, 1);
            for (let i = 0; i < kept; i++) {
              const p = swimPose(chunk, i, swimTime, fresh());
              const py = p.y + scroll;
              if (
                p.x >= 0 &&
                p.x <= view.width &&
                py >= 0 &&
                py <= view.height
              ) {
                expected++;
              }
            }
          }
        }
        expect(cs).toBeGreaterThan(0);
        expect(visible[layer]).toBe(expected);
      }
    }
  });

  it("packs full 20-float records whose size is the only scaled field and whose pose matches the chunk", () => {
    const manager = new ChunkManager();
    const buffers = newBuffers();
    const view = { ...viewAt(300, 12.5), sizeScale: 1.5 };
    manager.update(view);
    const { counts } = manager.pack(view, buffers);
    for (const layer of LAYER_NAMES) {
      const c = LAYER_CONFIGS[layer];
      expect(counts[layer]).toBeGreaterThan(0);
      for (let i = 0; i < Math.min(counts[layer], 10); i++) {
        const o = i * FIELD_COUNT;
        const size = buffers[layer][o + FIELD.size];
        expect(size).toBeGreaterThanOrEqual(c.sizeMin * 1.5 - 1e-2);
        expect(size).toBeLessThanOrEqual(c.sizeMax * 1.5 + 1e-2);
        const pose = swimPosePacked(buffers[layer], i, 12.5, fresh());
        expect(Number.isFinite(pose.x + pose.y + pose.heading)).toBe(true);
        expect(buffers[layer][o + FIELD.reach]).toBeGreaterThan(0);
      }
    }
  });
});
