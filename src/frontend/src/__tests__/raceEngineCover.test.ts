import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createCollisionState,
  isInvulnerable,
  slowMultiplier,
  stepCollision,
} from "../lib/race/collision";
import {
  COLLISION,
  COUNTDOWN_START,
  FIXED_DT,
  LANE_HALF_WIDTH,
  MIN_HALF_WIDTH,
  RACE_DEFAULTS,
  RACE_PB_STORAGE_KEY,
  RACE_SETTING_LIMITS,
  RACE_STORAGE_KEY,
  type RaceSettingKey,
  type RaceSettings,
} from "../lib/race/config";
import {
  type PlayerInput,
  type PlayerState,
  consumeFrameTime,
  createPlayer,
  laneLimit,
  stepPlayer,
} from "../lib/race/physics";
import { type Obstacle, type Track, generateTrack } from "../lib/race/track";

/**
 * Pure race engine coverage: physics, track, collision, boost, the race state
 * machine with its localStorage personal best, and the clamped, persisted
 * race settings. No DOM rendering and no backend involved.
 */

const settings: RaceSettings = { ...RACE_DEFAULTS };

/** Runs the player for `seconds` of wall time delivered in frames of 1/fps. */
function simulate(
  fps: number,
  seconds: number,
  input: PlayerInput | ((t: number) => PlayerInput),
  params: RaceSettings = settings,
  start: PlayerState = createPlayer(),
): PlayerState {
  let p = start;
  let remainder = 0;
  const frames = Math.round(seconds * fps);
  for (let f = 0; f < frames; f++) {
    const t = f / fps;
    const inp = typeof input === "function" ? input(t) : input;
    const r = consumeFrameTime(remainder, 1 / fps);
    remainder = r.remainder;
    for (let i = 0; i < r.steps; i++)
      p = stepPlayer(p, inp, params, 1, FIXED_DT);
  }
  return p;
}

const RIGHT: PlayerInput = { x: 1, y: 0, boost: false };
const IDLE: PlayerInput = { x: 0, y: 0, boost: false };

describe("player physics", () => {
  it("is independent of the rendered frame rate (30 / 60 / 144 fps)", () => {
    const script = (t: number): PlayerInput => ({
      x: t < 1.5 ? 1 : -1,
      y: 0.5,
      boost: t > 2,
    });
    const a = simulate(30, 3, script);
    const b = simulate(60, 3, script);
    const c = simulate(144, 3, script);
    for (const p of [a, c]) {
      expect(Math.abs(p.x - b.x)).toBeLessThan(0.06);
      expect(Math.abs(p.y - b.y)).toBeLessThan(0.003);
      expect(Math.abs(p.boost - b.boost)).toBeLessThan(0.01);
    }
  });

  it("clamps a huge frame delta so a hidden tab cannot cause a catch-up spike", () => {
    const r = consumeFrameTime(0, 60);
    expect(r.steps).toBeLessThanOrEqual(24);
    expect(r.steps).toBeGreaterThan(0);
  });

  it("steers with inertia: velocity builds gradually and persists after release, then decays", () => {
    const early = simulate(60, 0.1, RIGHT);
    const later = simulate(60, 0.3, RIGHT);
    expect(early.vx).toBeGreaterThan(0);
    expect(later.vx).toBeGreaterThan(early.vx);
    const released = simulate(60, 0.1, IDLE, settings, later);
    expect(released.vx).toBeGreaterThan(0);
    expect(released.vx).toBeLessThan(later.vx);
    expect(released.x).toBeGreaterThan(later.x);
    const settled = simulate(60, 4, IDLE, settings, later);
    expect(Math.abs(settled.vx)).toBeLessThan(0.05);
  });

  it("turns the sperm toward its movement direction", () => {
    expect(simulate(60, 1, RIGHT).heading).toBeGreaterThan(0.05);
    expect(simulate(60, 1, { x: -1, y: 0, boost: false }).heading).toBeLessThan(
      -0.05,
    );
  });

  it("higher drag slows lateral motion", () => {
    const low = simulate(60, 0.4, RIGHT, { ...settings, drag: 0.4 });
    const high = simulate(60, 0.4, RIGHT, { ...settings, drag: 2.5 });
    expect(high.vx).toBeLessThan(low.vx);
    expect(high.x).toBeLessThan(low.x);
  });

  it("keeps the racer inside the lane bounds on both sides", () => {
    const right = simulate(60, 10, RIGHT);
    const left = simulate(60, 10, { x: -1, y: 0, boost: false });
    expect(right.x).toBeLessThanOrEqual(laneLimit() + 1e-9);
    expect(left.x).toBeGreaterThanOrEqual(-laneLimit() - 1e-9);
    expect(right.x).toBeCloseTo(laneLimit(), 5);
  });

  it("finishes an unsteered run at about the par duration", () => {
    const p = simulate(60, settings.raceDurationSec, IDLE);
    expect(p.y).toBeGreaterThan(0.9);
    expect(p.y).toBeLessThan(1.05);
  });
});

describe("boost meter", () => {
  it("drains while active and speeds the sperm up", () => {
    const plain = simulate(60, 2, IDLE);
    const boosted = simulate(60, 2, { x: 0, y: 0, boost: true });
    expect(boosted.boost).toBeLessThan(1);
    expect(boosted.boostActive).toBe(true);
    expect(boosted.y).toBeGreaterThan(plain.y);
    expect(plain.boost).toBe(1);
  });

  it("regenerates gradually after release", () => {
    const drained = simulate(60, 2, { x: 0, y: 0, boost: true });
    const soon = simulate(60, 1, IDLE, settings, drained);
    const later = simulate(60, 4, IDLE, settings, drained);
    expect(soon.boost).toBeGreaterThan(drained.boost);
    expect(later.boost).toBeGreaterThan(soon.boost);
    expect(soon.boostActive).toBe(false);
  });

  it("has no effect when empty and stays locked until it recovers", () => {
    // Hold boost until the meter first runs dry.
    let emptied = createPlayer();
    for (let i = 0; i < 120 * 20 && !emptied.boostLocked; i++) {
      emptied = stepPlayer(
        emptied,
        { x: 0, y: 0, boost: true },
        settings,
        1,
        FIXED_DT,
      );
    }
    expect(emptied.boost).toBe(0);
    expect(emptied.boostActive).toBe(false);
    expect(emptied.boostLocked).toBe(true);

    const held = stepPlayer(
      emptied,
      { x: 0, y: 0, boost: true },
      settings,
      1,
      FIXED_DT,
    );
    expect(held.boostActive).toBe(false);
    // Forward target is the plain cruise target: no boost multiplier applied.
    const plainNext = stepPlayer(emptied, IDLE, settings, 1, FIXED_DT);
    expect(held.vf).toBeCloseTo(plainNext.vf, 12);
  });
});

describe("obstacle track", () => {
  it("is deterministic for the same density and seed", () => {
    expect(generateTrack(1, 7)).toEqual(generateTrack(1, 7));
  });

  it("offers about three obstacle types", () => {
    const types = new Set<string>();
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
      for (const o of generateTrack(1.5, seed).obstacles) types.add(o.type);
    }
    expect([...types].sort()).toEqual(["barrier", "blocker", "drifter"]);
  });

  it("density 0 has no obstacles and higher density adds obstacles", () => {
    expect(generateTrack(0).obstacles).toHaveLength(0);
    const counts = [0.5, 1, 2].map(
      (d) => generateTrack(d, 99).obstacles.length,
    );
    expect(counts[0]).toBeGreaterThan(0);
    expect(counts[2]).toBeGreaterThan(counts[0]);
  });

  it("keeps a collision-free path through every section at any density", () => {
    for (const density of [0.5, 1, 2]) {
      for (const seed of [1, 42, 1234, 99999]) {
        const track = generateTrack(density, seed);
        let state = createCollisionState();
        for (const s of track.sections) {
          for (let k = 0; k <= 40; k++) {
            const y = s.y0 + ((s.y1 - s.y0) * k) / 40;
            for (let t = 0; t < 12; t += 0.37) {
              state = stepCollision(state, track, s.safeX, y, t);
            }
          }
        }
        expect(state.hits).toBe(0);
      }
    }
  });
});

describe("collision", () => {
  const blocker: Obstacle = {
    id: 1,
    type: "blocker",
    x: 0,
    y: 0.5,
    halfW: 0.2,
    halfH: 0.2 / 80,
    gapHalfW: 0,
    driftAmp: 0,
    driftPeriod: 1,
    driftPhase: 0,
  };
  const track: Track = {
    seed: 1,
    density: 1,
    obstacles: [blocker],
    sections: [],
    maxHalfH: blocker.halfH,
  };

  it("registers a hit, grants short invulnerability and ignores hits meanwhile", () => {
    const fresh = createCollisionState();
    const hit = stepCollision(fresh, track, 0, 0.5, 10);
    expect(hit).not.toBe(fresh);
    expect(hit.hits).toBe(1);
    expect(isInvulnerable(hit, 10 + COLLISION.invulnSec / 2)).toBe(true);
    const during = stepCollision(
      hit,
      track,
      0,
      0.5,
      10 + COLLISION.invulnSec / 2,
    );
    expect(during).toBe(hit);
    expect(isInvulnerable(hit, 10 + COLLISION.invulnSec + 0.01)).toBe(false);
    const again = stepCollision(
      hit,
      track,
      0,
      0.5,
      10 + COLLISION.invulnSec + 0.01,
    );
    expect(again.hits).toBe(2);
  });

  it("does not register a hit when the racer is clear of the obstacle", () => {
    const fresh = createCollisionState();
    expect(stepCollision(fresh, track, 0.9, 0.5, 1)).toBe(fresh);
    expect(stepCollision(fresh, track, 0, 0.3, 1)).toBe(fresh);
  });

  it("slows forward speed after a hit, then recovers to full speed", () => {
    const hit = stepCollision(createCollisionState(), track, 0, 0.5, 5);
    expect(slowMultiplier(createCollisionState(), 5)).toBe(1);
    expect(slowMultiplier(hit, 5.1)).toBe(COLLISION.slowMultiplier);
    const mid = slowMultiplier(hit, 5 + COLLISION.slowHold + 0.5);
    expect(mid).toBeGreaterThan(COLLISION.slowMultiplier);
    expect(mid).toBeLessThan(1);
    expect(
      slowMultiplier(hit, 5 + COLLISION.slowHold + COLLISION.recoverSec + 1),
    ).toBe(1);
  });

  it("a slowed racer covers less ground than an unobstructed one", () => {
    let slow = createPlayer();
    let free = createPlayer();
    for (let i = 0; i < 240; i++) {
      slow = stepPlayer(
        slow,
        IDLE,
        settings,
        COLLISION.slowMultiplier,
        FIXED_DT,
      );
      free = stepPlayer(free, IDLE, settings, 1, FIXED_DT);
    }
    expect(slow.y).toBeLessThan(free.y);
  });
});

describe("full-viewport-width play field", () => {
  const WIDE = 2.4;

  it("defaults to the original lane and widens the lane limit with halfWidth", () => {
    expect(laneLimit()).toBe(laneLimit(LANE_HALF_WIDTH));
    expect(laneLimit(WIDE)).toBeGreaterThan(laneLimit());
    expect(laneLimit(WIDE) - laneLimit()).toBeCloseTo(
      WIDE - LANE_HALF_WIDTH,
      9,
    );
  });

  it("lets the racer reach both screen edges of a wide field and stop there", () => {
    const run = (x: number): PlayerState => {
      let p = createPlayer();
      for (let i = 0; i < 120 * 12; i++)
        p = stepPlayer(
          p,
          { x, y: 0, boost: false },
          settings,
          1,
          FIXED_DT,
          WIDE,
        );
      return p;
    };
    const right = run(1);
    const left = run(-1);
    expect(right.x).toBeCloseTo(laneLimit(WIDE), 5);
    expect(left.x).toBeCloseTo(-laneLimit(WIDE), 5);
    expect(right.x).toBeGreaterThan(laneLimit() + 0.5);
  });

  it("generates a deterministic track whose obstacles span the whole wide field", () => {
    const a = generateTrack(1, 7, WIDE);
    expect(a).toEqual(generateTrack(1, 7, WIDE));
    expect(a.halfWidth).toBeCloseTo(WIDE, 9);
    expect(a.obstacles.some((o) => Math.abs(o.x) > LANE_HALF_WIDTH)).toBe(true);
    for (const o of a.obstacles) {
      if (o.type !== "barrier") expect(Math.abs(o.x)).toBeLessThanOrEqual(WIDE);
      else expect(o.halfW).toBeCloseTo(WIDE, 9);
    }
  });

  it("keeps a collision-free path through every section on a wide field", () => {
    for (const seed of [1, 42, 1234]) {
      const track = generateTrack(1.5, seed, WIDE);
      let state = createCollisionState();
      for (const s of track.sections) {
        for (let k = 0; k <= 40; k++) {
          const y = s.y0 + ((s.y1 - s.y0) * k) / 40;
          for (let t = 0; t < 12; t += 0.37) {
            state = stepCollision(state, track, s.safeX, y, t);
          }
        }
      }
      expect(state.hits).toBe(0);
    }
  });

  it("barriers block the far edge of a wide field outside their gap", () => {
    const barrier: Obstacle = {
      id: 1,
      type: "barrier",
      x: 0,
      y: 0.5,
      halfW: WIDE,
      halfH: 0.16 / 80,
      gapHalfW: 0.4,
      driftAmp: 0,
      driftPeriod: 1,
      driftPhase: 0,
    };
    const track: Track = {
      seed: 1,
      density: 1,
      halfWidth: WIDE,
      obstacles: [barrier],
      sections: [],
      maxHalfH: barrier.halfH,
    };
    const edge = laneLimit(WIDE);
    expect(
      stepCollision(createCollisionState(), track, edge, 0.5, 1).hits,
    ).toBe(1);
    expect(
      stepCollision(createCollisionState(), track, -edge, 0.5, 1).hits,
    ).toBe(1);
    expect(stepCollision(createCollisionState(), track, 0, 0.5, 1).hits).toBe(
      0,
    );
  });

  it("publishes the field half-width through raceFrame, sanitised to a minimum", async () => {
    const { raceFrame, setRaceHalfWidth } = await import(
      "../lib/race/raceStore"
    );
    setRaceHalfWidth(2.2);
    expect(raceFrame.halfWidth).toBe(2.2);
    setRaceHalfWidth(0.1);
    expect(raceFrame.halfWidth).toBe(MIN_HALF_WIDTH);
    setRaceHalfWidth(LANE_HALF_WIDTH);
  });
});

describe("raceStore state machine and personal best", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.resetModules();
  });
  afterEach(() => {
    localStorage.clear();
  });

  async function freshStore() {
    return await import("../lib/race/raceStore");
  }

  it("runs idle -> countdown (3) -> racing -> finished -> idle", async () => {
    const { useRaceStore } = await freshStore();
    const s = () => useRaceStore.getState();
    expect(s().status).toBe("idle");
    s().startRace();
    expect(s().status).toBe("countdown");
    expect(s().countdown).toBe(COUNTDOWN_START);
    s().setCountdown(2);
    expect(s().countdown).toBe(2);
    s().beginRacing();
    expect(s().status).toBe("racing");
    s().finish(70);
    expect(s().status).toBe("finished");
    expect(s().finishTime).toBe(70);
    expect(s().progress).toBe(1);
    s().exitRace();
    expect(s().status).toBe("idle");
    expect(s().finishTime).toBeNull();
  });

  it("RACE AGAIN (restartRace) begins a fresh countdown from zero progress", async () => {
    const { useRaceStore } = await freshStore();
    const s = () => useRaceStore.getState();
    s().startRace();
    s().beginRacing();
    s().finish(70);
    const runBefore = s().runId;
    s().restartRace();
    expect(s().status).toBe("countdown");
    expect(s().runId).toBe(runBefore + 1);
    expect(s().progress).toBe(0);
    expect(s().elapsed).toBe(0);
    expect(s().finishTime).toBeNull();
  });

  it("ignores finish and HUD publishing unless racing", async () => {
    const { useRaceStore } = await freshStore();
    const s = () => useRaceStore.getState();
    s().finish(50);
    expect(s().status).toBe("idle");
    expect(s().personalBest).toBeNull();
    s().startRace();
    s().finish(50);
    expect(s().status).toBe("countdown");
    expect(localStorage.getItem(RACE_PB_STORAGE_KEY)).toBeNull();
  });

  it("stores only a better time as the personal best and keeps it after reload", async () => {
    const first = await freshStore();
    const s1 = () => first.useRaceStore.getState();
    s1().startRace();
    s1().beginRacing();
    s1().finish(70);
    expect(s1().isNewPersonalBest).toBe(true);
    expect(s1().personalBest).toBe(70);

    s1().restartRace();
    s1().beginRacing();
    s1().finish(80);
    expect(s1().isNewPersonalBest).toBe(false);
    expect(s1().personalBest).toBe(70);

    s1().restartRace();
    s1().beginRacing();
    s1().finish(62.5);
    expect(s1().isNewPersonalBest).toBe(true);
    expect(s1().personalBest).toBe(62.5);

    vi.resetModules();
    const reloaded = await freshStore();
    expect(reloaded.getPersonalBest()).toBe(62.5);
  });

  it("ignores a corrupt stored personal best", async () => {
    localStorage.setItem(RACE_PB_STORAGE_KEY, "{not json");
    const { getPersonalBest } = await freshStore();
    expect(getPersonalBest()).toBeNull();
  });

  it("formats race times as m:ss.cc", async () => {
    const { formatRaceTime } = await freshStore();
    expect(formatRaceTime(83.456)).toBe("1:23.45");
    expect(formatRaceTime(5)).toBe("0:05.00");
    expect(formatRaceTime(Number.NaN)).toBe("0:00.00");
  });
});

describe("race settings clamp, persist and reset", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.resetModules();
  });
  afterEach(() => {
    localStorage.clear();
  });

  async function freshSettings() {
    return await import("../lib/race/raceSettings");
  }

  it("clamps every setting to its limits and rejects non-finite values", async () => {
    const { setRaceSetting, getRaceSettings } = await freshSettings();
    for (const key of Object.keys(RACE_SETTING_LIMITS) as RaceSettingKey[]) {
      const { min, max } = RACE_SETTING_LIMITS[key];
      setRaceSetting(key, max * 100 + 1000);
      expect(getRaceSettings()[key]).toBe(max);
      setRaceSetting(key, -1000);
      expect(getRaceSettings()[key]).toBe(min);
      setRaceSetting(key, Number.NaN);
      expect(getRaceSettings()[key]).toBe(RACE_DEFAULTS[key]);
    }
  });

  it("persists changes and restores them after a reload", async () => {
    const first = await freshSettings();
    first.setRaceSetting("drag", 2);
    first.setRaceSetting("obstacleDensity", 1.5);
    expect(
      JSON.parse(localStorage.getItem(RACE_STORAGE_KEY) ?? "{}"),
    ).toMatchObject({
      drag: 2,
      obstacleDensity: 1.5,
    });
    vi.resetModules();
    const second = await freshSettings();
    expect(second.getRaceSettings().drag).toBe(2);
    expect(second.getRaceSettings().obstacleDensity).toBe(1.5);
  });

  it("clamps out-of-range persisted values on load", async () => {
    localStorage.setItem(
      RACE_STORAGE_KEY,
      JSON.stringify({ drag: 100, boostDrain: -4, acceleration: "fast" }),
    );
    const { getRaceSettings } = await freshSettings();
    const s = getRaceSettings();
    expect(s.drag).toBe(RACE_SETTING_LIMITS.drag.max);
    expect(s.boostDrain).toBe(RACE_SETTING_LIMITS.boostDrain.min);
    expect(s.acceleration).toBe(RACE_DEFAULTS.acceleration);
  });

  it("reset restores defaults and clears the stored copy", async () => {
    const { setRaceSetting, resetRaceSettings, getRaceSettings } =
      await freshSettings();
    setRaceSetting("drag", 2);
    setRaceSetting("raceDurationSec", 120);
    resetRaceSettings();
    expect(getRaceSettings()).toEqual(RACE_DEFAULTS);
    expect(localStorage.getItem(RACE_STORAGE_KEY)).toBeNull();
  });
});
