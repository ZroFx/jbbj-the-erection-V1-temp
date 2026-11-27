import { type RefObject, useLayoutEffect, useSyncExternalStore } from "react";
import { CAMERA_PARALLAX, CAMERA_CONFIG as K } from "./config";

/**
 * The ONE shared vertical camera controller.
 *
 * The aquarium is a single continuous vertical world measured in SCREENS (1 =
 * one viewport height) with the camera looking at `getCameraY()`. Named anchors
 * (CAMERA_ANCHORS):
 *
 *   upper (-1)  the slot above JBBJ, shared by MISSION and ERECTION content
 *    jbbj  (0)  the JBBJ landing (title) - the centre anchor
 *    info  (1)  the JBBJ information section below the title
 *
 * Camera Y grows downward: moving the camera down (larger Y) moves world
 * content up the screen. A layer with parallax factor `f` whose content lives
 * at world anchor `a` is drawn `(a - cameraY) * viewportHeight * f` px from its
 * home position (see `cameraOffsetPx` / `useCameraOffset`). Factors are named
 * constants in CAMERA_PARALLAX (config.ts): static background 0, FAR swimmers
 * slowest, the content plane (ERECTION timeline, MISSION race plane) at 1,
 * NEAR swimmers fastest, the HUD 0.
 *
 * Motion: a critically damped spring ("smooth damp") with an enforced maximum
 * velocity. It is frame-rate independent (dt is clamped, so a stalled frame
 * slows the motion instead of leaping), never overshoots, and settles within a
 * small epsilon instead of creeping or jittering. Re-targeting mid-flight
 * keeps the current velocity, so there are no snaps or teleports.
 *
 * API for page and race tasks:
 *   getCameraY() / getCameraTarget() / getCameraVelocity()  current state
 *   isCameraTravelling() / isCameraAt(anchor)               travel status
 *   goToCameraTarget(anchorOrScreens, { source })           glide there
 *   interruptCamera()                                       stop travelling (decelerates)
 *   snapCamera(anchorOrScreens)                             jump (initial load only)
 *   setCameraLock(locked) / isCameraLocked()                lock USER-INPUT travel
 *   subscribeCamera(fn) / useCameraY()                      observe (useCameraY
 *                                                           re-renders per frame:
 *                                                           prefer subscribeCamera
 *                                                           or useCameraOffset)
 *   cameraOffsetPx(factor, anchor) / useCameraOffset(ref, factor, anchor)
 *                                                           DOM layers (CSS `translate`)
 *   cameraScrollPx(factor, viewportHeight)                  canvas layers (scroll px)
 *   stepCamera(now)                                         idempotent per frame; the
 *                                                           internal rAF loop and the
 *                                                           WebGL canvases both call it
 *
 * Later tasks: the race loop and the challenges index call
 * `goToCameraTarget(CAMERA_ANCHORS.upper)` (or a number of screens) and read
 * `isCameraAt` to know when the camera arrived. Navigation by section goes
 * through spatialNavStore's goToSection, which routes here.
 */

export const CAMERA_ANCHORS = { upper: -1, jbbj: 0, info: 1 } as const;
export type CameraAnchorName = keyof typeof CAMERA_ANCHORS;
export type CameraTarget = CameraAnchorName | number;

/** Who asked for the travel: "nav" (tabs, titles, index) or "input" (wheel, touch, keys). */
export interface CameraTravelOptions {
  source?: "nav" | "input";
}

interface CameraState {
  y: number;
  v: number;
  target: number;
  moving: boolean;
  locked: boolean;
  raf: number;
  last: number;
  frame: number;
}

const cam: CameraState = {
  y: 0,
  v: 0,
  target: 0,
  moving: false,
  locked: false,
  raf: 0,
  last: 0,
  frame: Number.NEGATIVE_INFINITY,
};
const listeners = new Set<() => void>();

function notify() {
  for (const fn of listeners) fn();
}

function resolve(target: CameraTarget): number {
  return typeof target === "number" ? target : CAMERA_ANCHORS[target];
}

function reducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

/** Camera Y in screens (0 = JBBJ title, -1 = upper slot, 1 = info section). */
export function getCameraY(): number {
  return cam.y;
}

/** The Y (screens) the camera is travelling to, or resting at. */
export function getCameraTarget(): number {
  return cam.target;
}

/** Camera velocity in screens per second. */
export function getCameraVelocity(): number {
  return cam.v;
}

/** True while an automatic travel is in progress. */
export function isCameraTravelling(): boolean {
  return cam.moving;
}

/** True when the camera has arrived at (and is resting on) `target`. */
export function isCameraAt(target: CameraTarget): boolean {
  return !cam.moving && Math.abs(cam.y - resolve(target)) <= K.arrivedTolerance;
}

export function subscribeCamera(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

/** React binding: re-renders on every camera frame. Prefer subscribeCamera for per-frame work. */
export function useCameraY(): number {
  return useSyncExternalStore(subscribeCamera, getCameraY, getCameraY);
}

/**
 * Advances the camera to the frame at `now` (ms). Idempotent per timestamp, so
 * the internal rAF loop and the canvases' frame callbacks can both call it and
 * every layer shows the same camera for the frame being drawn.
 */
export function stepCamera(now: number): void {
  if (!cam.moving || now <= cam.frame + 0.5) return;
  cam.frame = now;
  const dt = Math.min(
    Math.max(cam.last ? (now - cam.last) / 1000 : 1 / 60, 0),
    K.maxDt,
  );
  cam.last = now;
  if (dt === 0) return;

  const smooth = reducedMotion() ? K.reducedSmoothTime : K.smoothTime;
  const omega = 2 / smooth;
  const x = omega * dt;
  const decay = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
  // Limit the distance the spring is allowed to chase at once: this is what
  // enforces the maximum velocity on long trips.
  const maxChange = K.maxSpeed * smooth;
  const change = Math.min(maxChange, Math.max(-maxChange, cam.y - cam.target));
  const goal = cam.y - change;
  const temp = (cam.v + omega * change) * dt;
  cam.v = (cam.v - omega * temp) * decay;
  let next = goal + (change + temp) * decay;
  // Never overshoot the target.
  if (cam.target - cam.y > 0 === next > cam.target) {
    next = cam.target;
    cam.v = 0;
  }
  cam.y = next;

  if (
    Math.abs(cam.target - cam.y) < K.restDistance &&
    Math.abs(cam.v) < K.restSpeed
  ) {
    cam.y = cam.target;
    cam.v = 0;
    cam.moving = false;
    cam.last = 0;
  }
  notify();
}

function tick(now: number) {
  cam.raf = 0;
  stepCamera(now);
  if (cam.moving) cam.raf = requestAnimationFrame(tick);
}

function wake() {
  if (cam.moving) return;
  if (typeof requestAnimationFrame !== "function") {
    cam.y = cam.target;
    cam.v = 0;
    notify();
    return;
  }
  cam.moving = true;
  cam.last = 0;
  if (!cam.raf) cam.raf = requestAnimationFrame(tick);
}

/**
 * Glides the camera to an anchor name or a Y in screens. Re-targeting while
 * travelling keeps the current velocity. User-input travel is ignored while
 * the camera is locked (see setCameraLock); navigation is never blocked.
 */
export function goToCameraTarget(
  target: CameraTarget,
  options: CameraTravelOptions = {},
): void {
  if (options.source === "input" && cam.locked) return;
  const next = resolve(target);
  if (next === cam.target && (cam.moving || cam.y === next)) return;
  cam.target = next;
  if (cam.y === next && cam.v === 0) return;
  wake();
}

/**
 * Hands control to the user: stops the automatic travel, decelerating along
 * the same spring (no abrupt stop). Wheel, touch and key handlers call this
 * (directly or by re-targeting) before doing anything else.
 */
export function interruptCamera(): void {
  if (!cam.moving) return;
  const smooth = reducedMotion() ? K.reducedSmoothTime : K.smoothTime;
  cam.target = cam.y + (cam.v * smooth) / 2;
}

/** Jumps the camera without animating (initial load / direct links only). */
export function snapCamera(target: CameraTarget): void {
  cam.y = resolve(target);
  cam.target = cam.y;
  cam.v = 0;
  cam.moving = false;
  cam.last = 0;
  notify();
}

/** Locks (true) or unlocks USER-INPUT camera travel. Navigation still works. */
export function setCameraLock(locked: boolean): void {
  cam.locked = locked;
}

export function isCameraLocked(): boolean {
  return cam.locked;
}

/**
 * Vertical px a DOM layer with parallax `factor`, whose content lives at world
 * `anchor` (screens), is displaced from its home position right now.
 */
export function cameraOffsetPx(factor: number, anchor = 0): number {
  if (typeof window === "undefined") return 0;
  return (anchor - cam.y) * window.innerHeight * factor;
}

/**
 * Canvas layers (swimmers) live in an endless field: their scroll offset (px,
 * added to the layer's own scroll) for parallax `factor`.
 */
export function cameraScrollPx(factor: number, viewportHeight: number): number {
  return -cam.y * viewportHeight * factor;
}

/**
 * Writes the camera displacement onto the element's CSS `translate` property
 * (independent of `transform`, which the horizontal scene offset owns).
 */
export function useCameraOffset<T extends HTMLElement>(
  ref: RefObject<T | null>,
  factor: number,
  anchor = 0,
): void {
  useLayoutEffect(() => {
    const apply = () => {
      const el = ref.current;
      if (!el) return;
      const px = cameraOffsetPx(factor, anchor);
      el.style.translate = Math.abs(px) < 0.01 ? "" : `0px ${px.toFixed(2)}px`;
    };
    apply();
    window.addEventListener("resize", apply);
    const off = subscribeCamera(apply);
    return () => {
      window.removeEventListener("resize", apply);
      off();
    };
  }, [ref, factor, anchor]);
}

export { CAMERA_PARALLAX };
