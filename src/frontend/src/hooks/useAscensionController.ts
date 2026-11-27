import { useEffect, useLayoutEffect, useState } from "react";
import {
  CAMERA_ANCHORS,
  getCameraTarget,
  goToCameraTarget,
} from "../lib/ascension/cameraController";
import { ASCENSION_CONFIG as C, CAMERA_CONFIG } from "../lib/ascension/config";
import {
  addOverscrollInput,
  isOverscrollResting,
  resetOverscroll,
  stepOverscroll,
} from "../lib/ascension/overscroll";
import { clamp01 } from "../lib/ascension/scale";
import { useAscensionStore } from "../lib/ascension/store";
import { useRaceStore } from "../lib/race/raceStore";
import { useSpatialNavStore } from "../lib/ui/spatialNavStore";

const LINE_HEIGHT_PX = 16;

/** Elements whose middle-click must keep working (fields, links, buttons, open panels). */
const AUTOSCROLL_IGNORE =
  'input, textarea, select, button, a[href], [contenteditable=""], [contenteditable="true"], [role="dialog"], [role="button"], [data-ocid="challenge.dialog"], [data-ocid="debug.panel"], [data-ocid="timeline.cluster.list"]';

/** Timeline preview cards are buttons, but middle-click autoscroll must still start over them. */
const AUTOSCROLL_EXEMPT = "[data-timeline-card]";

function ignoresAutoscroll(el: EventTarget | null): boolean {
  if (!(el instanceof Element)) return false;
  if (el.closest(AUTOSCROLL_EXEMPT) !== null) return false;
  return el.closest(AUTOSCROLL_IGNORE) !== null;
}

function isEditable(el: EventTarget | null): boolean {
  if (!(el instanceof HTMLElement)) return false;
  return (
    el.isContentEditable ||
    el.tagName === "INPUT" ||
    el.tagName === "TEXTAREA" ||
    el.tagName === "SELECT"
  );
}

/**
 * The one spring integrator. Wheel/touch/keys only move `target`; this chases
 * it with a single damped spring in fixed sub-steps and publishes ONE snapshot
 * per displayed frame (progress, target, smoothed velocity). There is no motion
 * blur: the published blur is always 0.
 * Every consumer (DOM layers via store subscriptions, both swimmer canvases in
 * their frame callbacks) reads that snapshot, so they all show the same
 * progress. `stepScrollFrame` is idempotent per frame timestamp: whichever
 * frame callback runs first (the controller's rAF or the canvases' global
 * effect) advances the simulation, the rest reuse the result.
 */
const sim = {
  active: false,
  /** Spring velocity (progress/s). */
  v: 0,
  /** Low-passed signed velocity published to the store. */
  vSmooth: 0,
  /** Wheel impulses (progress units, signed) not yet released into the target. */
  pending: 0,
  /** Middle-click autoscroll running, and the cursor offset (px) it follows. */
  autoOn: false,
  autoOffset: 0,
  /** Offset last published to the store. */
  autoPublished: 0,
  /** Timestamp (ms) of the previous step; 0 = asleep. */
  last: 0,
  /** Timestamp (ms) of the frame already stepped. */
  frame: Number.NEGATIVE_INFINITY,
};

/**
 * True while a race exists AND MISSION is shown (counting down, running or
 * showing its result): the race loop owns the camera, so the browse controller
 * ignores all input and never writes progress. A race paused on another tab
 * does not drive the camera, so ERECTION can still be browsed.
 */
function raceOwnsCamera(): boolean {
  return (
    useRaceStore.getState().status !== "idle" &&
    useSpatialNavStore.getState().mainSection === "mission"
  );
}

function resetSim() {
  sim.active = false;
  sim.v = 0;
  sim.vSmooth = 0;
  sim.pending = 0;
  sim.autoOn = false;
  sim.autoOffset = 0;
  sim.autoPublished = 0;
  sim.last = 0;
  sim.frame = Number.NEGATIVE_INFINITY;
  resetOverscroll();
}

/** Parks the camera where it is: target = progress, no velocity or overscroll. */
function restAtProgress() {
  const store = useAscensionStore.getState();
  store.advance(store.progress, store.progress, 0, 0, 0);
}

/**
 * Feeds the input a boundary discarded (progress units, signed: positive =
 * past $10M) into the visual-only elastic overscroll.
 */
function feedOverscroll(excess: number) {
  if (excess !== 0) addOverscrollInput(excess * C.totalScrollDistance);
}

/** Signed progress velocity (progress/s) for an autoscroll cursor offset. */
function autoscrollVelocity(offsetY: number): number {
  const t = clamp01(
    (Math.abs(offsetY) - C.autoscrollDeadZone) / C.autoscrollFullOffset,
  );
  // Cursor below the anchor descends (progress falls), above ascends.
  return -Math.sign(offsetY) * t ** 1.5 * C.autoscrollMaxSpeed;
}

/** The JBBJ tab (no overlay): wheel, touch and keys drive the shared vertical camera. */
function onJbbj(): boolean {
  return useSpatialNavStore.getState().section === "jbbj";
}

/** Keys that glide the camera on JBBJ: +1 toward the information section, -1 back. */
const JBBJ_KEY_DIRECTION: Record<string, 1 | -1> = {
  ArrowDown: 1,
  PageDown: 1,
  End: 1,
  ArrowUp: -1,
  PageUp: -1,
  Home: -1,
};

/**
 * JBBJ camera step: scrolling down glides to the information section, scrolling
 * up glides back to the title. Scrolling up from the title never enters the
 * MISSION/ERECTION slot. Input takes over from any automatic travel in
 * progress: an opposite direction re-targets from the current position and
 * velocity (no snap); the same direction keeps the glide running.
 */
function jbbjCameraStep(direction: 1 | -1) {
  const goal = direction > 0 ? CAMERA_ANCHORS.info : CAMERA_ANCHORS.jbbj;
  if (getCameraTarget() === goal) return;
  goToCameraTarget(goal, { source: "input" });
}

/** Advances the scroll simulation to the frame at `now` (ms); no-op if asleep. */
export function stepScrollFrame(now: number): void {
  if (!sim.active || now <= sim.frame + 0.5) return;
  if (raceOwnsCamera()) {
    // The race loop writes the camera; go to sleep instead of fighting it.
    resetSim();
    return;
  }
  sim.frame = now;
  const store = useAscensionStore.getState();
  const dt = Math.min(
    Math.max(sim.last ? (now - sim.last) / 1000 : 1 / 60, 0),
    C.springMaxDt,
  );
  sim.last = now;

  let t = store.target;
  let x = store.progress;
  let v = sim.v;

  // Wheel impulses drain exponentially into the target, so notches arriving
  // at any rate blend into one continuous motion the spring then smooths.
  if (sim.pending !== 0) {
    const release = sim.pending * (1 - Math.exp(-dt / C.wheelDrainTime));
    const next = t + release;
    const before = t;
    t = clamp01(next);
    // At a boundary the whole undeliverable pool (not just this frame's
    // share) is dropped, so all of it becomes overscroll input.
    if (next !== t) feedOverscroll(sim.pending - (t - before));
    sim.pending = next === t ? sim.pending - release : 0;
    if (Math.abs(sim.pending) < 1e-6) sim.pending = 0;
  }
  // Autoscroll moves the target at a rate set by the cursor offset.
  if (sim.autoOn) {
    const rawAuto = t + autoscrollVelocity(sim.autoOffset) * dt;
    t = clamp01(rawAuto);
    feedOverscroll(rawAuto - t);
  }

  const omega = C.springFrequency;
  const zeta = C.springDamping;
  const steps = Math.max(1, Math.ceil(dt / C.springSubStep));
  const h = dt / steps;
  for (let i = 0; i < steps; i++) {
    v += (omega * omega * (t - x) - 2 * zeta * omega * v) * h;
    x += v * h;
    if (x < 0) {
      x = 0;
      if (v < 0) v = 0;
    } else if (x > 1) {
      x = 1;
      if (v > 0) v = 0;
    }
  }

  // Published velocity: low-passed so it eases in and out.
  sim.vSmooth += (v - sim.vSmooth) * (1 - Math.exp(-dt / C.velocitySmoothing));

  const overscroll = stepOverscroll(dt);

  const settled =
    sim.pending === 0 &&
    !sim.autoOn &&
    isOverscrollResting() &&
    Math.abs(t - x) < C.springRestDelta &&
    Math.abs(v) < C.springRestVelocity;
  if (settled) {
    x = t;
    v = 0;
    sim.vSmooth = 0;
    sim.active = false;
    sim.last = 0;
  }
  sim.v = v;
  store.advance(x, t, sim.vSmooth, 0, overscroll);
  publishAutoOffset();
}

/** Publishes the autoscroll cursor offset at most once per frame, only on change. */
function publishAutoOffset() {
  if (!sim.autoOn || sim.autoOffset === sim.autoPublished) return;
  sim.autoPublished = sim.autoOffset;
  useAscensionStore.getState().setAutoscroll({ offsetY: sim.autoOffset });
}

/**
 * Wires wheel, touch and keyboard input into the single progress store and
 * runs the spring loop. The page itself never scrolls.
 */
export function useAscensionController() {
  useEffect(() => {
    const { nudge, setTarget, toggleDebug, setLastWheel, setAutoscroll } =
      useAscensionStore.getState();
    // The cinematic scroll (smooth wheel pool, spring, velocity and blur)
    // intentionally ignores the OS prefers-reduced-motion setting by explicit
    // product request.
    resetSim();

    let raf = 0;
    function tick(now: number) {
      raf = 0;
      stepScrollFrame(now);
      // A store write inside the step may already have rescheduled via start().
      if (sim.active && !raf) raf = requestAnimationFrame(tick);
    }
    const start = () => {
      sim.active = true;
      if (!raf) raf = requestAnimationFrame(tick);
    };
    // Any target change (wheel, touch, keys, Home/End, marker focus) wakes the loop.
    const unsubscribe = useAscensionStore.subscribe((s, prev) => {
      if (s.target !== prev.target && !raceOwnsCamera()) start();
    });

    // Race hand-over: drop any pending browse motion. The camera is never
    // snapped: the race loop eases it from the current progress at the start
    // and, at the end, the browse view resumes exactly where the race left it
    // (target = progress, zero velocity).
    useAscensionStore.getState().setRaceStarted(raceOwnsCamera());
    const unsubscribeRace = useRaceStore.subscribe((s, prev) => {
      if (s.status !== prev.status) {
        useAscensionStore.getState().setRaceStarted(s.status !== "idle");
      }
      const was = prev.status !== "idle";
      const now = s.status !== "idle";
      if (s.status === prev.status && s.runId === prev.runId) return;
      if (now && (!was || s.runId !== prev.runId)) {
        stopAutoscroll();
        resetSim();
        restAtProgress();
      } else if (!now && was) {
        resetSim();
        restAtProgress();
      }
    });

    // --- Wheel: up ascends, down descends. Each event is an impulse added to
    // the pending pool; the step loop drains the pool into the target and the
    // spring follows it. Line/page deltas are converted to pixels and single
    // events are clamped, so a physical movement travels the same distance for
    // mouse notches and trackpads. A reversal drops the leftover opposite
    // impulse so the turn-around is immediate (the spring adds the elasticity).
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const unit =
        e.deltaMode === 1
          ? LINE_HEIGHT_PX
          : e.deltaMode === 2
            ? window.innerHeight
            : 1;
      if (onJbbj()) {
        const raw = e.deltaY * unit;
        if (Math.abs(raw) >= CAMERA_CONFIG.wheelThresholdPx) {
          jbbjCameraStep(raw > 0 ? 1 : -1);
        }
        return;
      }
      if (raceOwnsCamera()) return;
      setLastWheel({
        deltaY: e.deltaY,
        deltaMode: e.deltaMode,
        px: e.deltaY * unit,
      });
      const px = Math.max(
        -C.wheelMaxDelta,
        Math.min(C.wheelMaxDelta, e.deltaY * unit),
      );
      const d = -px / C.totalScrollDistance;
      if (d === 0) return;
      if (sim.pending * d < 0) sim.pending = 0;
      sim.pending = Math.max(
        -C.wheelMaxPending,
        Math.min(C.wheelMaxPending, sim.pending + d),
      );
      start();
    };

    // --- Middle-click autoscroll: the cursor's vertical offset from the anchor
    // sets the target's velocity inside the same step loop as the wheel.
    const prevCursor = document.body.style.cursor;
    const stopAutoscroll = () => {
      if (!sim.autoOn) return;
      sim.autoOn = false;
      sim.autoOffset = 0;
      sim.autoPublished = 0;
      document.body.style.cursor = prevCursor;
      setAutoscroll({ active: false, offsetY: 0 });
    };
    const onPointerDown = (e: PointerEvent) => {
      if (raceOwnsCamera()) return;
      if (sim.autoOn) {
        // Any click ends autoscroll; a middle click is fully consumed.
        if (e.button === 1) e.preventDefault();
        stopAutoscroll();
        return;
      }
      if (e.button !== 1 || e.pointerType !== "mouse") return;
      if (ignoresAutoscroll(e.target)) return;
      e.preventDefault();
      sim.autoOn = true;
      sim.autoOffset = 0;
      sim.autoPublished = 0;
      document.body.style.cursor = "ns-resize";
      setAutoscroll({
        active: true,
        anchorX: e.clientX,
        anchorY: e.clientY,
        offsetY: 0,
      });
      start();
    };
    const onPointerMove = (e: PointerEvent) => {
      if (!sim.autoOn) return;
      sim.autoOffset =
        e.clientY - useAscensionStore.getState().autoscroll.anchorY;
    };
    const suppressMiddle = (e: MouseEvent) => {
      if (e.button !== 1 || ignoresAutoscroll(e.target)) return;
      e.preventDefault();
    };
    const onWindowLeave = () => stopAutoscroll();

    // --- Touch: swipe up ascends, swipe down descends ---
    // Nudges the target; whatever the boundary clamp discards feeds the
    // visual-only overscroll (and wakes the loop so it can spring back).
    const pushNudge = (delta: number) => {
      const raw = useAscensionStore.getState().target + delta;
      const excess = raw - clamp01(raw);
      nudge(delta);
      if (excess !== 0) {
        feedOverscroll(excess);
        start();
      }
    };
    let touchY: number | null = null;
    let touchStartY: number | null = null;
    let touchTriggered = false;
    const onTouchStart = (e: TouchEvent) => {
      touchY = null;
      touchTriggered = false;
      if (raceOwnsCamera() && !onJbbj()) return;
      touchY = e.touches[0]?.clientY ?? null;
      touchStartY = touchY;
    };
    const onTouchMove = (e: TouchEvent) => {
      if (onJbbj()) {
        // One swipe = one glide between the title and the information section.
        const y = e.touches[0]?.clientY;
        if (touchStartY === null || y === undefined) return;
        if (e.cancelable) e.preventDefault();
        if (
          !touchTriggered &&
          Math.abs(touchStartY - y) >= CAMERA_CONFIG.touchThresholdPx
        ) {
          touchTriggered = true;
          jbbjCameraStep(touchStartY - y > 0 ? 1 : -1);
        }
        return;
      }
      if (raceOwnsCamera()) {
        touchY = null;
        return;
      }
      const y = e.touches[0]?.clientY;
      if (touchY === null || y === undefined) return;
      if (e.cancelable) e.preventDefault();
      const delta = ((touchY - y) * C.touchMultiplier) / C.totalScrollDistance;
      pushNudge(delta);
      touchY = y;
    };
    const onTouchEnd = () => {
      touchY = null;
    };

    // --- Keyboard ---
    const onKey = (e: KeyboardEvent) => {
      if (raceOwnsCamera()) return;
      if (e.key === "Escape") {
        stopAutoscroll();
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey || isEditable(e.target)) return;
      if (onJbbj()) {
        const direction = JBBJ_KEY_DIRECTION[e.key];
        if (direction !== undefined) {
          jbbjCameraStep(direction);
          e.preventDefault();
          return;
        }
      }
      switch (e.key) {
        case "ArrowUp":
          pushNudge(C.arrowStep);
          break;
        case "PageUp":
          pushNudge(C.pageStep);
          break;
        case "ArrowDown":
          pushNudge(-C.arrowStep);
          break;
        case "PageDown":
          pushNudge(-C.pageStep);
          break;
        case "Home":
          setTarget(0);
          break;
        case "End":
          setTarget(1);
          break;
        case "d":
        case "D":
          toggleDebug();
          return;
        default:
          return;
      }
      e.preventDefault();
    };

    window.addEventListener("wheel", onWheel, { passive: false });
    window.addEventListener("touchstart", onTouchStart, { passive: true });
    window.addEventListener("touchmove", onTouchMove, { passive: false });
    window.addEventListener("touchend", onTouchEnd);
    window.addEventListener("touchcancel", onTouchEnd);
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onPointerDown, { capture: true });
    window.addEventListener("pointermove", onPointerMove, { passive: true });
    window.addEventListener("mousedown", suppressMiddle, { capture: true });
    window.addEventListener("mouseup", suppressMiddle, { capture: true });
    window.addEventListener("auxclick", suppressMiddle, { capture: true });
    window.addEventListener("blur", onWindowLeave);
    document.documentElement.addEventListener("mouseleave", onWindowLeave);

    return () => {
      stopAutoscroll();
      unsubscribe();
      unsubscribeRace();
      if (raf) cancelAnimationFrame(raf);
      sim.active = false;
      window.removeEventListener("wheel", onWheel);
      window.removeEventListener("touchstart", onTouchStart);
      window.removeEventListener("touchmove", onTouchMove);
      window.removeEventListener("touchend", onTouchEnd);
      window.removeEventListener("touchcancel", onTouchEnd);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerdown", onPointerDown, {
        capture: true,
      });
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("mousedown", suppressMiddle, {
        capture: true,
      });
      window.removeEventListener("mouseup", suppressMiddle, { capture: true });
      window.removeEventListener("auxclick", suppressMiddle, { capture: true });
      window.removeEventListener("blur", onWindowLeave);
      document.documentElement.removeEventListener("mouseleave", onWindowLeave);
    };
  }, []);
}

/** Tracks viewport height (offsets are proportional to it). */
export function useViewportHeight(): number {
  const [h, setH] = useState(() => window.innerHeight);
  useEffect(() => {
    const onResize = () => setH(window.innerHeight);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  return h;
}

/**
 * Runs `apply` with the shared scroll snapshot on mount and after every store
 * write (the controller's one write per frame). Use it to move DOM layers
 * imperatively through refs instead of waiting for a React re-render.
 */
export function useScrollFrame(
  apply: (state: ReturnType<typeof useAscensionStore.getState>) => void,
) {
  useLayoutEffect(() => {
    apply(useAscensionStore.getState());
    return useAscensionStore.subscribe(apply);
  }, [apply]);
}
