import { act, cleanup, fireEvent, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  stepScrollFrame,
  useAscensionController,
} from "../hooks/useAscensionController";
import { ASCENSION_CONFIG as C } from "../lib/ascension/config";
import {
  progressVelocityToPxPerSec,
  scrollBlurFromSpeed,
  trackLength,
} from "../lib/ascension/scale";
import { useAscensionStore } from "../lib/ascension/store";
import { installMatchMedia, resetAscensionStore } from "./testUtils";

/**
 * Cover for the single-spring wheel controller, the per-frame snapshot
 * (progress, target, signed velocity, blur) and the blur helpers. Hook-level
 * component coverage in jsdom under a hand-driven requestAnimationFrame clock;
 * no real browser, no GPU, no backend.
 */

const get = () => useAscensionStore.getState();
const NOTCH_PX = 150;
const NOTCH = NOTCH_PX / C.totalScrollDistance;

interface Sample {
  progress: number;
  target: number;
  velocity: number;
  blur: number;
}

function wheel(init: WheelEventInit) {
  act(() => {
    fireEvent.wheel(window, init);
  });
}

/** Deterministic rAF harness: each step() runs the queued callbacks at the next frame time. */
function installFrameClock(periodMs = 1000 / 60) {
  let frames: Array<(t: number) => void> = [];
  let now = 1_000;
  vi.stubGlobal("requestAnimationFrame", (cb: (t: number) => void) => {
    frames.push(cb);
    return frames.length;
  });
  vi.stubGlobal("cancelAnimationFrame", () => {});
  const clock = {
    pending: () => frames.length,
    now: () => now,
    /** Runs one queued frame; returns false (and samples nothing) when asleep. */
    step(advanceMs = periodMs): Sample | null {
      const queued = frames;
      if (queued.length === 0) return null;
      frames = [];
      now += advanceMs;
      act(() => {
        for (const cb of queued) cb(now);
      });
      const s = get();
      return {
        progress: s.progress,
        target: s.target,
        velocity: s.velocity,
        blur: s.blur,
      };
    },
    runUntilIdle(maxFrames = 4_000): Sample[] {
      const trace: Sample[] = [];
      for (let i = 0; i < maxFrames; i++) {
        const s = clock.step();
        if (!s) break;
        trace.push(s);
      }
      return trace;
    },
    /** One notch every `every` frames, `count` notches; samples every frame. */
    stream(count: number, deltaY: number, every = 1): Sample[] {
      const trace: Sample[] = [];
      for (let i = 0; i < count; i++) {
        wheel({ deltaY });
        for (let f = 0; f < every; f++) {
          const s = clock.step();
          if (s) trace.push(s);
        }
      }
      return trace;
    },
  };
  return clock;
}

/** Frame-to-frame progress distances, starting from `from`. */
function deltas(trace: Sample[], from = 0): number[] {
  let prev = from;
  return trace.map((s) => {
    const d = s.progress - prev;
    prev = s.progress;
    return d;
  });
}

/** Direction changes in a sequence of deltas (zeros ignored). */
function signChanges(ds: number[]): number {
  let last = 0;
  let changes = 0;
  for (const d of ds) {
    if (Math.abs(d) < 1e-12) continue;
    const s = Math.sign(d);
    if (last !== 0 && s !== last) changes++;
    last = s;
  }
  return changes;
}

describe("blur helpers in scale.ts", () => {
  const vh = 800;

  it("converts progress velocity to timeline px/s linearly and keeps the sign", () => {
    expect(progressVelocityToPxPerSec(0, vh)).toBe(0);
    expect(progressVelocityToPxPerSec(0.5, vh)).toBeCloseTo(
      0.5 * trackLength(vh),
      9,
    );
    expect(progressVelocityToPxPerSec(-0.25, vh)).toBeCloseTo(
      -0.25 * trackLength(vh),
      9,
    );
    expect(progressVelocityToPxPerSec(1, vh)).toBe(C.trackViewports * vh);
  });

  it("has a dead zone: exactly 0 up to and including 20 px/s, either direction", () => {
    expect(C.blurDeadZone).toBe(20);
    for (const v of [0, 1, 15, 19.999, 20, -1, -20]) {
      expect(scrollBlurFromSpeed(v)).toBe(0);
    }
    expect(scrollBlurFromSpeed(21)).toBeGreaterThan(0);
  });

  it("rises monotonically and smoothly from the dead zone to 600 px/s, then is capped at 1", () => {
    expect(C.blurFullSpeed).toBe(600);
    let prev = 0;
    for (let v = 20; v <= 600; v += 10) {
      const b = scrollBlurFromSpeed(v);
      expect(b).toBeGreaterThanOrEqual(prev);
      expect(b - prev).toBeLessThan(0.07); // no jump between 10 px/s steps
      prev = b;
    }
    expect(scrollBlurFromSpeed(600)).toBe(1);
    // smoothstep midpoint
    expect(scrollBlurFromSpeed((20 + 600) / 2)).toBeCloseTo(0.5, 9);
    for (const v of [601, 2_000, 1e6]) expect(scrollBlurFromSpeed(v)).toBe(1);
  });

  it("is symmetric for upward and downward speeds", () => {
    for (const v of [40, 200, 465, 600, 900, 5_000]) {
      expect(scrollBlurFromSpeed(-v)).toBe(scrollBlurFromSpeed(v));
    }
  });

  it("pins the retuned blur strengths, wheel pool and spring constants", () => {
    expect(C.timelineBlurPx).toBe(10);
    expect(C.swimmerBlurPx).toEqual({ far: 16, mid: 48 });
    expect(C.springFrequency).toBe(10);
    expect(C.springDamping).toBe(0.8);
    expect(C.wheelDrainTime).toBe(0.07);
    expect(C.springMaxDt).toBeGreaterThan(0);
    expect(C.springSubStep).toBeGreaterThan(0);
    expect(C.wheelMaxPending).toBeGreaterThan(0);
  });
});

describe("store snapshot", () => {
  beforeEach(() => resetAscensionStore());

  it("starts with zero velocity and zero blur", () => {
    expect(get().velocity).toBe(0);
    expect(get().blur).toBe(0);
  });

  it("advance() publishes progress, target, velocity and blur in ONE store write", () => {
    const seen: Sample[] = [];
    const unsubscribe = useAscensionStore.subscribe((s) => {
      seen.push({
        progress: s.progress,
        target: s.target,
        velocity: s.velocity,
        blur: s.blur,
      });
    });
    get().advance(0.3, 0.5, -0.2, 0.7);
    unsubscribe();
    expect(seen).toEqual([
      { progress: 0.3, target: 0.5, velocity: -0.2, blur: 0.7 },
    ]);
  });

  it("advance() without velocity/blur resets them to 0 and clamps progress and target to 0..1", () => {
    get().advance(0.3, 0.5, 0.4, 0.9);
    get().advance(1.5, -2);
    expect(get().progress).toBe(1);
    expect(get().target).toBe(0);
    expect(get().velocity).toBe(0);
    expect(get().blur).toBe(0);
  });
});

describe("stepScrollFrame (one simulation step per displayed frame)", () => {
  let clock: ReturnType<typeof installFrameClock>;

  beforeEach(() => {
    clock = installFrameClock();
    installMatchMedia(false);
    resetAscensionStore();
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("does nothing while the controller is asleep", () => {
    useAscensionStore.setState({ target: 0.5 });
    stepScrollFrame(5_000);
    expect(get().progress).toBe(0);
    expect(get().velocity).toBe(0);
    expect(get().blur).toBe(0);
  });

  it("is idempotent per frame timestamp: a repeated call adds no write and no movement", () => {
    renderHook(() => useAscensionController());
    act(() => get().setTarget(0.5));

    const writes: Sample[] = [];
    const unsubscribe = useAscensionStore.subscribe((s) => {
      writes.push({
        progress: s.progress,
        target: s.target,
        velocity: s.velocity,
        blur: s.blur,
      });
    });

    act(() => stepScrollFrame(2_000));
    const afterFirst = { ...get() };
    expect(writes).toHaveLength(1);
    expect(writes[0].progress).toBeGreaterThan(0);
    expect(writes[0].velocity).toBeGreaterThan(0);

    // Same rAF timestamp from another frame callback (e.g. the other canvas).
    act(() => {
      stepScrollFrame(2_000);
      stepScrollFrame(2_000);
      stepScrollFrame(2_000.3);
    });
    expect(writes).toHaveLength(1);
    expect(get().progress).toBe(afterFirst.progress);
    expect(get().velocity).toBe(afterFirst.velocity);
    expect(get().blur).toBe(afterFirst.blur);

    // A later timestamp advances exactly once.
    act(() => {
      stepScrollFrame(2_016);
      stepScrollFrame(2_016);
    });
    expect(writes).toHaveLength(2);
    expect(get().progress).toBeGreaterThan(afterFirst.progress);
    unsubscribe();
  });

  it("lets the controller's own rAF reuse a frame already stepped by another consumer", () => {
    renderHook(() => useAscensionController());
    act(() => get().setTarget(0.5));
    let writes = 0;
    const unsubscribe = useAscensionStore.subscribe(() => writes++);

    // Another consumer (the canvases' global effect) steps first at t...
    const t = clock.now() + 1000 / 60;
    act(() => stepScrollFrame(t));
    const p = get().progress;
    expect(writes).toBe(1);

    // ...then the controller's rAF callback runs for that same timestamp.
    clock.step(1000 / 60);
    // clock.step() stepped to the same t: still one write, same progress.
    expect(writes).toBe(1);
    expect(get().progress).toBe(p);
    unsubscribe();
  });

  it("caps a stalled frame at springMaxDt instead of leaping", () => {
    renderHook(() => useAscensionController());
    act(() => get().setTarget(1));
    act(() => stepScrollFrame(10_000)); // first step: nominal frame
    const first = get().progress;
    act(() => stepScrollFrame(10_000 + 60_000)); // a minute-long stall
    const jump = get().progress - first;
    // One capped 1/30 s step cannot cover more than ~a tenth of a full-track target.
    expect(jump).toBeGreaterThan(0);
    expect(jump).toBeLessThan(0.15);
    expect(get().progress).toBeLessThan(0.3);
  });

  it("is frame-rate independent: the same notch settles on the same value at 30, 60 and 144 Hz", () => {
    const finals: number[] = [];
    for (const period of [1000 / 30, 1000 / 60, 1000 / 144]) {
      cleanup();
      vi.unstubAllGlobals();
      clock = installFrameClock(period);
      resetAscensionStore();
      renderHook(() => useAscensionController());
      wheel({ deltaY: -NOTCH_PX });
      const trace = clock.runUntilIdle();
      expect(trace.length).toBeGreaterThan(5);
      finals.push(get().progress);
      // Peak under 5% overshoot at any frame rate (slightly underdamped spring).
      expect(Math.max(...trace.map((s) => s.progress))).toBeLessThan(
        NOTCH * 1.05,
      );
    }
    for (const f of finals) expect(f).toBeCloseTo(NOTCH, 5);
  });
});

describe("wheel notches glide continuously", () => {
  let clock: ReturnType<typeof installFrameClock>;

  beforeEach(() => {
    clock = installFrameClock();
    installMatchMedia(false);
    resetAscensionStore();
    renderHook(() => useAscensionController());
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("a notch fills the pool, then drains into the target and glides progress over many frames with no one-frame jump", () => {
    wheel({ deltaY: -NOTCH_PX });
    expect(get().target).toBe(0); // the notch only fills the pending pool
    expect(get().progress).toBe(0); // nothing visible has moved yet

    const trace = clock.runUntilIdle();
    const ds = deltas(trace);
    expect(trace.length).toBeGreaterThan(15);
    // Many frames carry motion, and no frame carries a large share of it.
    expect(ds.filter((d) => d > 1e-9).length).toBeGreaterThan(12);
    expect(Math.max(...ds.map(Math.abs))).toBeLessThan(NOTCH * 0.2);
    // The first frame has only just started to move.
    expect(ds[0]).toBeGreaterThan(0);
    expect(ds[0]).toBeLessThan(NOTCH * 0.1);
    // The target drains up to the notch distance without leaving 0..NOTCH.
    for (const s of trace) {
      expect(s.target).toBeGreaterThanOrEqual(0);
      expect(s.target).toBeLessThanOrEqual(NOTCH + 1e-9);
    }
    expect(trace[0].target).toBeLessThan(NOTCH);
    expect(get().target).toBeCloseTo(NOTCH, 5);
    // Settles exactly on the target and goes to sleep.
    expect(get().progress).toBe(get().target);
    expect(clock.pending()).toBe(0);
  });

  it("a steady stream of discrete notches moves a little on every frame (no stalls, no jumps)", () => {
    // One 150px notch every third frame, like a clicky wheel.
    const trace = clock.stream(12, -NOTCH_PX, 3);
    const ds = deltas(trace);
    // After the spin-up every frame advances, and no frame exceeds half a notch.
    for (const d of ds.slice(6)) expect(d).toBeGreaterThan(0);
    expect(Math.max(...ds.map(Math.abs))).toBeLessThan(NOTCH * 0.5);
    // Progress trails the target, never passes it while still being fed.
    for (const s of trace)
      expect(s.progress).toBeLessThanOrEqual(s.target + 1e-9);
  });

  it("keeps the lead of target over progress bounded and caps a huge burst at wheelMaxPending", () => {
    const trace = clock.stream(40, -220, 1);
    for (const s of trace) {
      expect(s.target - s.progress).toBeLessThanOrEqual(2 * C.wheelMaxPending);
    }
    clock.runUntilIdle();
    // A burst with no frames at all is capped at the maximum pending pool.
    resetAscensionStore();
    clock.runUntilIdle();
    for (let i = 0; i < 100; i++) wheel({ deltaY: -220 });
    expect(get().target).toBe(0);
    expect(get().progress).toBe(0);
    clock.runUntilIdle();
    expect(get().target).toBeCloseTo(C.wheelMaxPending, 5);
  });

  it("clamps progress to 0..1 at both ends while chasing an out-of-range burst", () => {
    act(() => get().setTarget(1));
    const up = [...clock.runUntilIdle(), ...clock.stream(10, -220, 1)];
    for (const s of up) {
      expect(s.progress).toBeLessThanOrEqual(1);
      expect(s.progress).toBeGreaterThanOrEqual(0);
    }
    expect(get().progress).toBe(1);
    act(() => get().setTarget(0));
    const down = [...clock.runUntilIdle(), ...clock.stream(10, 220, 1)];
    for (const s of down) expect(s.progress).toBeGreaterThanOrEqual(0);
    expect(get().progress).toBe(0);
  });
});

describe("rapid direction changes with discrete notches", () => {
  let clock: ReturnType<typeof installFrameClock>;

  beforeEach(() => {
    clock = installFrameClock();
    installMatchMedia(false);
    resetAscensionStore();
    renderHook(() => useAscensionController());
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("turns around with a brief springy carry, a small overshoot and no wobble", () => {
    clock.stream(10, -NOTCH_PX, 2); // ascend, moving
    const before = get().progress;
    expect(before).toBeGreaterThan(0.03);

    // Reverse immediately, again with discrete notches.
    const down = clock.stream(12, NOTCH_PX, 2);
    const tail = clock.runUntilIdle();
    const all = [...down, ...tail];
    const finalTarget = get().target;
    expect(finalTarget).toBeLessThan(before);
    expect(get().progress).toBe(finalTarget);

    // Brief carry: momentum takes progress slightly past where it was at the
    // reversal, but only a little and only for a few frames.
    const peakIdx = all.reduce(
      (best, s, i) => (s.progress > all[best].progress ? i : best),
      0,
    );
    expect(all[peakIdx].progress - before).toBeLessThan(0.05);
    expect(peakIdx).toBeLessThan(12);

    // Undershoot below the final settled value is slight.
    const lowest = Math.min(...all.map((s) => s.progress));
    expect(finalTarget - lowest).toBeLessThan(0.01);

    // Settling does not oscillate: after the last notch the approach changes
    // direction at most once (the single overshoot turn-around).
    const postLast = tail.length > 0 ? tail : [];
    expect(
      signChanges(deltas(postLast, down[down.length - 1].progress)),
    ).toBeLessThanOrEqual(1);
    expect(clock.pending()).toBe(0);
  });

  it("publishes a signed velocity that follows the direction of travel", () => {
    const up = clock.stream(5, -NOTCH_PX, 2);
    expect(Math.max(...up.map((s) => s.velocity))).toBeGreaterThan(0);
    expect(Math.min(...up.map((s) => s.velocity))).toBeGreaterThanOrEqual(0);
    const down = [...clock.stream(8, NOTCH_PX, 2), ...clock.runUntilIdle()];
    expect(Math.min(...down.map((s) => s.velocity))).toBeLessThan(0);
  });

  it("alternating notches every frame stay within 0..1 and settle without wobble once input stops", () => {
    clock.stream(10, -NOTCH_PX, 2);
    let trace: Sample[] = [];
    for (let i = 0; i < 6; i++) {
      trace = trace.concat(
        clock.stream(1, i % 2 === 0 ? NOTCH_PX : -NOTCH_PX, 1),
      );
    }
    const tail = clock.runUntilIdle();
    for (const s of [...trace, ...tail]) {
      expect(s.progress).toBeGreaterThanOrEqual(0);
      expect(s.progress).toBeLessThanOrEqual(1);
    }
    // Carried by momentum away from the final target, then back: at most the
    // turn-around plus one overshoot turn, never a ringing oscillation.
    const tailDeltas = deltas(tail, trace[trace.length - 1].progress);
    expect(signChanges(tailDeltas)).toBeLessThanOrEqual(2);
    // Whatever overshoot happens at the very end is tiny.
    const finalTarget = get().target;
    const lateTail = tail.slice(Math.floor(tail.length / 2));
    for (const s of lateTail) {
      expect(Math.abs(s.progress - finalTarget)).toBeLessThan(0.002);
    }
    expect(get().progress).toBe(finalTarget);
  });
});

describe("scroll blur and velocity over time", () => {
  let clock: ReturnType<typeof installFrameClock>;

  beforeEach(() => {
    clock = installFrameClock();
    installMatchMedia(false);
    resetAscensionStore();
    renderHook(() => useAscensionController());
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("is absent when idle: velocity and blur are exactly 0 and no frame is scheduled", () => {
    expect(get().velocity).toBe(0);
    expect(get().blur).toBe(0);
    expect(clock.pending()).toBe(0);
  });

  it("rises smoothly with speed, stays within 0..1, and fades to exactly 0 when scrolling stops", () => {
    const burst = clock.stream(8, -220, 1);
    const tail = clock.runUntilIdle();
    const blurs = [...burst, ...tail].map((s) => s.blur);

    expect(Math.max(...blurs)).toBeGreaterThan(0.3);
    for (const b of blurs) {
      expect(b).toBeGreaterThanOrEqual(0);
      expect(b).toBeLessThanOrEqual(1);
    }
    // Smooth: eased in and out, no frame-to-frame jump.
    let prev = 0;
    for (const b of blurs) {
      expect(Math.abs(b - prev)).toBeLessThan(0.3);
      prev = b;
    }
    // Rising while accelerating.
    const peak = blurs.indexOf(Math.max(...blurs));
    expect(peak).toBeGreaterThan(1);
    expect(blurs[1]).toBeGreaterThan(blurs[0]);
    // Fades out and lands on exactly zero with the loop asleep.
    expect(blurs[blurs.length - 1]).toBe(0);
    expect(get().blur).toBe(0);
    expect(get().velocity).toBe(0);
    expect(get().progress).toBe(get().target);
    expect(clock.pending()).toBe(0);
  });

  it("is capped: a full-track sprint never reports more than 1 and reaches most of it", () => {
    act(() => get().setTarget(1));
    const trace = clock.runUntilIdle();
    const blurs = trace.map((s) => s.blur);
    expect(Math.max(...blurs)).toBeLessThanOrEqual(1);
    expect(Math.max(...blurs)).toBeGreaterThan(0.9);
    expect(blurs[blurs.length - 1]).toBe(0);
  });

  it("stays at exactly 0 for movement below the dead zone", () => {
    // Peak timeline speed of a step this small (~15 px/s) is under the dead zone.
    act(() => get().setTarget(0.0005));
    const trace = clock.runUntilIdle();
    expect(trace.length).toBeGreaterThan(5);
    for (const s of trace) expect(s.blur).toBe(0);
    expect(get().progress).toBe(0.0005);
  });

  it("publishes the smoothed velocity with the same write as progress and target", () => {
    const states: Sample[] = [];
    const unsubscribe = useAscensionStore.subscribe((s) =>
      states.push({
        progress: s.progress,
        target: s.target,
        velocity: s.velocity,
        blur: s.blur,
      }),
    );
    act(() => get().setTarget(0.4));
    // setTarget itself is one write: velocity/blur untouched.
    expect(states).toHaveLength(1);
    expect(states[0]).toEqual({
      progress: 0,
      target: 0.4,
      velocity: 0,
      blur: 0,
    });
    const s1 = clock.step();
    // The frame produced exactly one more write containing all four fields.
    expect(states).toHaveLength(2);
    expect(states[1]).toEqual(s1);
    expect(states[1].velocity).toBeGreaterThan(0);
    unsubscribe();
  });
});

describe("reduced motion is ignored by the scroll feel (product decision)", () => {
  let clock: ReturnType<typeof installFrameClock>;

  beforeEach(() => {
    clock = installFrameClock();
    installMatchMedia(true);
    resetAscensionStore();
    renderHook(() => useAscensionController());
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("drains a wheel notch through the pool and spring instead of snapping the target", () => {
    wheel({ deltaY: -NOTCH_PX });
    expect(get().target).toBe(0); // nothing is applied until a frame runs
    const s = clock.step();
    expect(s?.target).toBeGreaterThan(0);
    expect(s?.target).toBeLessThan(NOTCH);
    expect(s?.progress).toBeLessThan(s?.target ?? 0);
    expect(clock.pending()).toBe(1); // still animating
    clock.runUntilIdle();
    expect(get().target).toBeCloseTo(NOTCH, 5);
    expect(get().progress).toBe(get().target);
  });

  it("still publishes velocity and blur while moving, and settles them to 0", () => {
    act(() => get().setTarget(0.3));
    const trace = clock.runUntilIdle();
    expect(trace.length).toBeGreaterThan(10);
    expect(Math.max(...trace.map((s) => s.velocity))).toBeGreaterThan(0);
    expect(Math.max(...trace.map((s) => s.blur))).toBeGreaterThan(0.5);
    expect(get().progress).toBe(0.3);
    expect(get().velocity).toBe(0);
    expect(get().blur).toBe(0);
  });

  it("reverses with the same springy carry as without reduced motion (progress lags the target)", () => {
    const trace: Sample[] = [];
    for (let i = 0; i < 6; i++) trace.push(...clock.stream(1, -NOTCH_PX, 1));
    for (let i = 0; i < 6; i++) trace.push(...clock.stream(1, NOTCH_PX, 1));
    expect(trace.length).toBeGreaterThan(8);
    expect(trace.some((s) => s.progress !== s.target)).toBe(true);
    const tail = clock.runUntilIdle();
    expect([...trace, ...tail].some((s) => s.velocity < 0)).toBe(true);
    expect(get().progress).toBe(get().target);
  });
});
