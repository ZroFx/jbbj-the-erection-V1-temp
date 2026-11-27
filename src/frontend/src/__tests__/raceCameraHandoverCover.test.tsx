import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAscensionStore } from "../lib/ascension/store";
import { useRaceStore } from "../lib/race";
import { raceFrame } from "../lib/race/raceStore";
import { useRaceLoop } from "../lib/race/useRaceLoop";
import { useSpatialNavStore } from "../lib/ui/spatialNavStore";
import { resetAscensionStore, resetSpatialNav } from "./testUtils";

/**
 * Shared-camera hand-over: the race loop starts from where browsing left the
 * camera (no snap to zero) and leaves it where it ended (no snap on exit).
 * The rAF clock is driven manually; stores are real, no DOM rendering.
 */

let queue: FrameRequestCallback[] = [];
let clock = 1000;

function frame(ms = 16) {
  clock += ms;
  const cbs = queue;
  queue = [];
  act(() => {
    for (const cb of cbs) cb(clock);
  });
}

const progress = () => useAscensionStore.getState().progress;

beforeEach(() => {
  queue = [];
  clock = 1000;
  vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
    queue.push(cb);
    return queue.length;
  });
  vi.stubGlobal("cancelAnimationFrame", () => {});
  resetAscensionStore();
  act(() => useRaceStore.getState().exitRace());
});
afterEach(() => {
  cleanup();
  act(() => useRaceStore.getState().exitRace());
  vi.unstubAllGlobals();
});

describe("race camera hand-over", () => {
  it("starting a race from a browsed position does not snap the camera to zero", () => {
    act(() => useAscensionStore.setState({ progress: 0.4, target: 0.4 }));
    renderHook(() => useRaceLoop());
    act(() => useRaceStore.getState().startRace());

    let prev = progress();
    expect(prev).toBeCloseTo(0.4, 5);
    // The first frames of the countdown stay at (or ease away from) 0.4.
    for (let i = 0; i < 6; i++) {
      frame();
      const now = progress();
      expect(now).toBeGreaterThan(0.3);
      expect(Math.abs(now - prev)).toBeLessThan(0.05);
      prev = now;
    }
  });

  it("ending a race keeps the camera where it was, at rest", () => {
    act(() => useAscensionStore.setState({ progress: 0.25, target: 0.25 }));
    renderHook(() => useRaceLoop());
    act(() => useRaceStore.getState().startRace());
    for (let i = 0; i < 4; i++) frame();
    const before = progress();

    act(() => useRaceStore.getState().exitRace());
    // The loop may already have a frame queued; one tick releases the camera.
    frame();
    const s = useAscensionStore.getState();
    expect(s.progress).toBeCloseTo(before, 5);
    expect(s.target).toBeCloseTo(s.progress, 9);
    expect(s.progress).toBeGreaterThan(0);
  });
});

describe("race world progress advances while the camera follows", () => {
  it("advances the playable swimmer's world progress and the camera together once racing", () => {
    // The race only runs while MISSION is the active tab.
    act(() =>
      useSpatialNavStore.setState({
        mainSection: "mission",
        section: "mission",
      }),
    );
    renderHook(() => useRaceLoop());
    act(() => useRaceStore.getState().startRace());

    // Run the countdown out (3-2-1 then GO) so the race is actually racing.
    for (
      let i = 0;
      i < 300 && useRaceStore.getState().status !== "racing";
      i++
    ) {
      frame(50);
    }
    expect(useRaceStore.getState().status).toBe("racing");

    const startY = raceFrame.y;
    const startCamera = useAscensionStore.getState().progress;
    // Advance a couple of seconds of race time.
    for (let i = 0; i < 120; i++) frame(16);

    // The playable swimmer's world progress advanced ...
    expect(raceFrame.y).toBeGreaterThan(startY);
    // ... and the camera followed it (the race writes the shared progress).
    expect(useAscensionStore.getState().progress).toBeGreaterThan(startCamera);
    // The camera tracks the racer's progress (within the surge lead).
    expect(useAscensionStore.getState().progress).toBeCloseTo(
      Math.min(1, raceFrame.y),
      2,
    );
  });
});

describe("race pause and resume across tabs", () => {
  const setMain = (mainSection: "mission" | "jbbj" | "erection") =>
    act(() =>
      useSpatialNavStore.setState({ mainSection, section: mainSection }),
    );

  beforeEach(() => setMain("mission"));
  afterEach(() => resetSpatialNav());

  it("freezes a running race when leaving MISSION and resumes on return", () => {
    renderHook(() => useRaceLoop());
    act(() => useRaceStore.getState().startRace());
    for (let i = 0; i < 4; i++) frame();
    expect(useRaceStore.getState().paused).toBe(false);

    setMain("jbbj");
    expect(useRaceStore.getState().paused).toBe(true);
    // The race itself is kept, not reset or exited.
    expect(useRaceStore.getState().status).not.toBe("idle");
    const frozen = useRaceStore.getState().countdown;
    // A queued frame drains and the loop stops rescheduling itself.
    frame();
    frame(500);
    expect(queue).toHaveLength(0);
    expect(useRaceStore.getState().countdown).toBe(frozen);

    setMain("mission");
    expect(useRaceStore.getState().paused).toBe(false);
    expect(queue.length).toBeGreaterThan(0);
  });

  it("also pauses when moving from MISSION to ERECTION", () => {
    renderHook(() => useRaceLoop());
    act(() => useRaceStore.getState().startRace());
    setMain("erection");
    expect(useRaceStore.getState().paused).toBe(true);
    setMain("mission");
    expect(useRaceStore.getState().paused).toBe(false);
  });
});
