import { useEffect } from "react";
import { ASCENSION_CONFIG as C } from "../ascension/config";
import { clamp01 } from "../ascension/scale";
import { useAscensionStore } from "../ascension/store";
import { useSpatialNavStore } from "../ui/spatialNavStore";
import {
  createCollisionState,
  isInvulnerable,
  overlapsObstacle,
  slowMultiplier,
  stepCollision,
} from "./collision";
import {
  COUNTDOWN_GO_SEC,
  COUNTDOWN_START,
  COUNTDOWN_STEP_SEC,
  FIXED_DT,
  HUD_PUBLISH_HZ,
  LANE_HALF_WIDTH,
  MAX_FRAME_DT,
} from "./config";
import {
  type PlayerInput,
  blendPlayers,
  consumeFrameTime,
  createPlayer,
  cruiseSpeed,
  laneLimit,
  stepPlayer,
} from "./physics";
import { useRaceSettings } from "./raceSettings";
import {
  type RaceInputState,
  isRaceActive,
  raceFrame,
  useRaceStore,
} from "./raceStore";
import { DEFAULT_TRACK_SEED, generateTrack, quantizeHalfWidth } from "./track";

const sim = {
  runId: -1,
  player: createPlayer(),
  prev: createPlayer(),
  collision: createCollisionState(),
  remainder: 0,
  /** Fixed-step race clock (seconds). */
  t: 0,
  countdownT: 0,
  lastHud: 0,
  last: 0,
  /** Camera hand-over: progress the race started from, ease clock, last write. */
  camFrom: 0,
  easeT: 0,
  camPrev: 0,
  /** Smoothed camera velocity (progress/s) published to the store. */
  vSmooth: 0,
  /** Frame time (s, capped) of the current tick. */
  dt: 0,
  /** True while this loop owns the camera (set at start, cleared on release). */
  held: false,
};

/** Seconds to ease the camera from where browsing left it to the race camera. */
const CAMERA_EASE_SEC = 0.7;

const axis = (neg: boolean, pos: boolean, touch: number) =>
  Math.max(-1, Math.min(1, (pos ? 1 : 0) - (neg ? 1 : 0) + touch));

function toInput(i: RaceInputState): PlayerInput {
  return {
    x: axis(i.left, i.right, i.touchX),
    y: axis(i.down, i.up, i.touchY),
    boost: i.boost || i.touchBoost,
  };
}

/**
 * Writes the race camera through the shared store. For the first
 * CAMERA_EASE_SEC it blends from the progress the race started at, so there is
 * no jump. Velocity comes from the actual camera rate; blur is always 0.
 */
function writeCamera(cam: number): void {
  const dt = sim.dt;
  let c = clamp01(cam);
  if (sim.easeT < CAMERA_EASE_SEC) {
    sim.easeT = Math.min(CAMERA_EASE_SEC, sim.easeT + dt);
    const u = sim.easeT / CAMERA_EASE_SEC;
    c = sim.camFrom + (c - sim.camFrom) * u * u * (3 - 2 * u);
  }
  if (dt > 0) {
    sim.vSmooth +=
      ((c - sim.camPrev) / dt - sim.vSmooth) *
      (1 - Math.exp(-dt / C.velocitySmoothing));
    if (Math.abs(sim.vSmooth) < 1e-5) sim.vSmooth = 0;
  }
  sim.camPrev = c;
  useAscensionStore.getState().advance(c, c, sim.vSmooth, 0, 0);
}

/** Race over or abandoned: keep the camera where it is, at rest (target = progress). */
function releaseCamera(): void {
  sim.held = false;
  sim.vSmooth = 0;
  const store = useAscensionStore.getState();
  store.advance(store.progress, store.progress, 0, 0, 0);
}

function beginRun(runId: number): void {
  sim.runId = runId;
  sim.player = createPlayer();
  sim.prev = sim.player;
  sim.collision = createCollisionState();
  sim.remainder = 0;
  sim.t = 0;
  sim.countdownT = 0;
  sim.lastHud = 0;
  raceFrame.track = generateTrack(
    useRaceSettings.getState().obstacleDensity,
    DEFAULT_TRACK_SEED,
    quantizeHalfWidth(raceFrame.halfWidth),
  );
  sim.camFrom = useAscensionStore.getState().progress;
  sim.camPrev = sim.camFrom;
  sim.easeT = 0;
  sim.vSmooth = 0;
  sim.held = true;
}

/**
 * The viewport width changed mid-run (resize / orientation): rebuild the
 * track for the new half-width (deterministic for seed + width), keep the
 * racer inside the new field and give a short grace if a freshly placed
 * obstacle overlaps the racer, so there is no jump or unfair hit.
 */
function syncFieldWidth(): void {
  const track = raceFrame.track;
  const width = quantizeHalfWidth(raceFrame.halfWidth);
  if (!track || (track.halfWidth ?? LANE_HALF_WIDTH) === width) return;
  const next = generateTrack(track.density, track.seed, width);
  raceFrame.track = next;
  const limit = laneLimit(raceFrame.halfWidth);
  const clampX = (x: number) => Math.max(-limit, Math.min(limit, x));
  if (Math.abs(sim.player.x) > limit) {
    const x = clampX(sim.player.x);
    sim.player = {
      ...sim.player,
      x,
      vx: x === sim.player.x ? sim.player.vx : 0,
    };
  }
  if (Math.abs(sim.prev.x) > limit)
    sim.prev = { ...sim.prev, x: clampX(sim.prev.x) };
  const y = Math.min(1, sim.player.y + sim.player.lead);
  if (overlapsObstacle(next, sim.player.x, y, sim.t)) {
    sim.collision = {
      ...sim.collision,
      invulnUntil: Math.max(sim.collision.invulnUntil, sim.t + 0.5),
    };
  }
}

function publishFrame(now: number, alpha: number): void {
  const p = blendPlayers(sim.prev, sim.player, alpha);
  const settings = useRaceSettings.getState();
  const cruise = cruiseSpeed(settings.raceDurationSec);
  const invulnerable = isInvulnerable(sim.collision, sim.t);
  raceFrame.x = p.x;
  raceFrame.vx = p.vx;
  raceFrame.y = Math.min(1, p.y + p.lead);
  raceFrame.heading = p.heading;
  raceFrame.speed = p.vf / cruise;
  raceFrame.camera = Math.min(1, p.y);
  raceFrame.time = sim.t;
  raceFrame.boosting = p.boostActive;
  raceFrame.invulnerable = invulnerable;
  raceFrame.hits = sim.collision.hits;
  writeCamera(raceFrame.camera);
  if (now - sim.lastHud >= 1000 / HUD_PUBLISH_HZ) {
    sim.lastHud = now;
    useRaceStore.getState().publishHud({
      elapsed: sim.t,
      progress: raceFrame.camera,
      boost: p.boost,
      boostActive: p.boostActive,
      speed: raceFrame.speed,
      invulnerable,
    });
  }
}

function stepRacing(now: number, dt: number): void {
  const store = useRaceStore.getState();
  const settings = useRaceSettings.getState();
  const input = toInput(store.input);
  const { steps, remainder } = consumeFrameTime(sim.remainder, dt);
  sim.remainder = remainder;
  const track = raceFrame.track;

  for (let i = 0; i < steps; i++) {
    sim.prev = sim.player;
    const slow = slowMultiplier(sim.collision, sim.t);
    sim.player = stepPlayer(
      sim.player,
      input,
      settings,
      slow,
      FIXED_DT,
      raceFrame.halfWidth,
    );
    const before = sim.t;
    sim.t += FIXED_DT;

    if (sim.player.y >= 1) {
      const span = sim.player.y - sim.prev.y;
      const frac = span > 0 ? (1 - sim.prev.y) / span : 1;
      sim.player = { ...sim.player, y: 1 };
      sim.remainder = 0;
      publishFrame(now, 1);
      useRaceStore.getState().finish(before + FIXED_DT * frac);
      return;
    }

    if (track) {
      const next = stepCollision(
        sim.collision,
        track,
        sim.player.x,
        Math.min(1, sim.player.y + sim.player.lead),
        sim.t,
      );
      if (next !== sim.collision) {
        sim.collision = next;
        raceFrame.hitAt = performance.now();
        useRaceStore.getState().registerHit(next.hits, raceFrame.hitAt);
      }
    }
  }
  publishFrame(now, sim.remainder / FIXED_DT);
}

function stepCountdown(dt: number): void {
  const store = useRaceStore.getState();
  sim.countdownT += Math.min(dt, MAX_FRAME_DT);
  const index = Math.floor(sim.countdownT / COUNTDOWN_STEP_SEC);
  if (index < COUNTDOWN_START) {
    store.setCountdown(COUNTDOWN_START - index);
    if (sim.easeT < CAMERA_EASE_SEC || sim.vSmooth !== 0) {
      writeCamera(0);
    }
  } else {
    // "GO" is shown by the HUD for COUNTDOWN_GO_SEC of race time.
    store.beginRacing();
  }
}

/** Seconds the HUD should keep showing "GO" after the race begins. */
export const GO_DISPLAY_SEC = COUNTDOWN_GO_SEC;

/**
 * Mount once. Runs a rAF loop only while a race is active: fixed-timestep
 * physics, collisions, and camera control through the ascension store.
 */
/** Pause while MISSION is not the active tab; otherwise run. */
function syncPaused(): void {
  const away = useSpatialNavStore.getState().mainSection !== "mission";
  useRaceStore.getState().setPaused(away);
}

/**
 * Mount once. Runs a rAF loop only while a race is active and not paused:
 * fixed-timestep physics, collisions, and camera control through the
 * ascension store. Leaving MISSION freezes the same race; returning resumes it.
 */
export function useRaceLoop(): void {
  useEffect(() => {
    let raf = 0;
    const tick = (now: number) => {
      const state = useRaceStore.getState();
      if (!isRaceActive(state.status)) {
        if (sim.held) releaseCamera();
        raf = 0;
        return;
      }
      if (state.paused) {
        // Frozen: timers, input and elapsed time stay put until resumed.
        sim.last = 0;
        raf = 0;
        return;
      }
      if (state.runId !== sim.runId) beginRun(state.runId);
      else syncFieldWidth();
      const dt = sim.last ? (now - sim.last) / 1000 : 0;
      sim.last = now;
      sim.dt = Math.min(dt, MAX_FRAME_DT);
      if (state.status === "countdown") stepCountdown(dt);
      else stepRacing(now, dt);
      raf = requestAnimationFrame(tick);
    };
    const kick = () => {
      if (raf) return;
      sim.last = 0;
      raf = requestAnimationFrame(tick);
    };
    const onRace = (s: ReturnType<typeof useRaceStore.getState>) => {
      // Gate scrolling into the race course until a race has started.
      const started = s.status !== "idle";
      const ascension = useAscensionStore.getState();
      if (ascension.raceStarted !== started) ascension.setRaceStarted(started);
      if (!isRaceActive(s.status)) {
        // Exited while frozen: no tick is pending, so hand the camera back here.
        if (sim.held) releaseCamera();
      } else {
        const away = useSpatialNavStore.getState().mainSection !== "mission";
        if (s.paused !== away) s.setPaused(away);
        else if (!s.paused) kick();
      }
    };
    const unsubscribe = useRaceStore.subscribe(onRace);
    const unsubscribeNav = useSpatialNavStore.subscribe(syncPaused);
    onRace(useRaceStore.getState());
    return () => {
      unsubscribe();
      unsubscribeNav();
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      useAscensionStore.getState().setRaceStarted(false);
    };
  }, []);
}
