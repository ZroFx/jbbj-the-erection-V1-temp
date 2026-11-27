import { type RefObject, useEffect, useLayoutEffect, useState } from "react";

/**
 * Shared horizontal scene offset driven by the chat drawer and the spatial
 * section (MISSION left, JBBJ/ERECTION centre, PROFILE right). The one
 * continuous aquarium is never resized or regenerated: every layer reads both
 * springs each frame and writes ONE translate3d.
 *
 * Two spring-damped values live here (drawer openness 0..1, section position
 * -1..1) and share one rAF loop. Every scene layer reads both each frame and
 * writes ONE translate3d: -(openness * drawerWidth / 2 + section * viewport) *
 * its depth factor. The aquarium is never resized: layers only translate (and
 * canvases are over-scanned on both sides so no strip is ever uncovered).
 */

/** Viewport width (px) from which the drawer is a side column and the scene shifts. */
export const DRAWER_BREAKPOINT = 768;
const DRAWER_FRACTION = 0.33;
const DRAWER_MIN_PX = 320;

/** Depth factors: 1.0 is the logo, which ends centered in the left 67%. */
export const SCENE_DEPTH = {
  background: 0.35,
  far: 0.6,
  timeline: 0.85,
  hero: 1,
  mid: 1.15,
} as const;

/** Spring tuning: ~0.75s to settle, damping just under critical (no visible bounce). */
const OMEGA = 6.2;
const ZETA = 0.85;
const STEP = 1 / 240;
const MAX_FRAME = 1 / 20;
const REST_EPSILON = 0.0005;
/** Reduced motion: very short, critically damped section spring (~0.1s). */
const OMEGA_REDUCED = 45;
/** Widest canvas (CSS px) a swimmer layer may reach, to stay under GPU limits. */
const MAX_CANVAS_PX = 10000;

/** Drawer width in px: ~33% of the viewport on desktop, full width below md. */
export function drawerWidthPx(viewportWidth: number): number {
  if (viewportWidth < DRAWER_BREAKPOINT) return viewportWidth;
  return Math.max(DRAWER_MIN_PX, Math.round(viewportWidth * DRAWER_FRACTION));
}

/** Shift (px) the logo undergoes at full openness; 0 on mobile (scene not offset). */
export function sceneShiftPx(viewportWidth: number): number {
  if (viewportWidth < DRAWER_BREAKPOINT) return 0;
  return drawerWidthPx(viewportWidth) / 2;
}

interface Spring {
  value: number;
  velocity: number;
  target: number;
  omega: number;
  zeta: number;
  min: number;
  max: number;
}

/** Chat drawer openness, 0 (closed) .. 1 (open). */
const drawer: Spring = {
  value: 0,
  velocity: 0,
  target: 0,
  omega: OMEGA,
  zeta: ZETA,
  min: 0,
  max: 1,
};
/**
 * Section position: -1 (MISSION, one viewport left) .. 0 (JBBJ/ERECTION, the
 * centre) .. 1 (PROFILE, one viewport right). The spring is symmetric so the
 * scene pans left for MISSION and right for PROFILE by the same distance.
 */
const section: Spring = {
  value: 0,
  velocity: 0,
  target: 0,
  omega: OMEGA,
  zeta: ZETA,
  min: -1,
  max: 1,
};
const loop = { raf: 0, last: 0 };
const listeners = new Set<() => void>();

function notify() {
  for (const fn of listeners) fn();
}

function stepSpring(s: Spring, dt: number) {
  let remaining = dt;
  while (remaining > 0) {
    const h = Math.min(STEP, remaining);
    remaining -= h;
    const accel =
      s.omega * s.omega * (s.target - s.value) -
      2 * s.zeta * s.omega * s.velocity;
    s.velocity += accel * h;
    s.value += s.velocity * h;
  }
  s.value = Math.min(s.max, Math.max(s.min, s.value));
}

function isResting(s: Spring): boolean {
  return (
    Math.abs(s.target - s.value) < REST_EPSILON &&
    Math.abs(s.velocity) < REST_EPSILON
  );
}

function settle(s: Spring) {
  s.value = s.target;
  s.velocity = 0;
}

function frame(now: number) {
  const dt = Math.min((now - loop.last) / 1000, MAX_FRAME);
  loop.last = now;
  stepSpring(drawer, dt);
  stepSpring(section, dt);
  const drawerRest = isResting(drawer);
  const sectionRest = isResting(section);
  if (drawerRest) settle(drawer);
  if (sectionRest) settle(section);
  notify();
  if (drawerRest && sectionRest) {
    loop.raf = 0;
    return;
  }
  loop.raf = requestAnimationFrame(frame);
}

/** Starts the shared rAF loop, or applies targets instantly without rAF. */
function wake() {
  if (typeof requestAnimationFrame !== "function") {
    settle(drawer);
    settle(section);
    notify();
    return;
  }
  if (loop.raf !== 0) return;
  loop.last = performance.now();
  loop.raf = requestAnimationFrame(frame);
}

/** Current drawer openness in 0..1. */
export function getOpenness(): number {
  return drawer.value;
}

/** Sends the spring toward open (1) or closed (0); closing mirrors opening. */
export function setDrawerTarget(open: boolean): void {
  drawer.target = open ? 1 : 0;
  wake();
}

/** Current section position: -1 (MISSION) .. 0 (centre) .. 1 (PROFILE). */
export function getSectionPosition(): number {
  return section.value;
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

/**
 * Sends the section spring toward `position` (-1 MISSION, 0 centre, 1 PROFILE).
 * Same feel as the drawer; under prefers-reduced-motion it is a very short,
 * critically damped spring that effectively snaps.
 */
export function setSectionTarget(position: number): void {
  const reduced = prefersReducedMotion();
  section.omega = reduced ? OMEGA_REDUCED : OMEGA;
  section.zeta = reduced ? 1 : ZETA;
  section.target = position;
  wake();
}

/** Jumps the section spring to `position` without animating (initial load). */
export function snapSection(position: number): void {
  section.target = position;
  settle(section);
  notify();
}

export function subscribeSceneOffset(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

/** Horizontal drawer offset (px, <= 0) for a layer at `depth` right now. */
export function drawerOffsetPx(depth: number): number {
  if (typeof window === "undefined") return 0;
  return -drawer.value * sceneShiftPx(window.innerWidth) * depth;
}

/** Horizontal profile-overlay offset (px, <= 0) for a layer at `depth` right now. */
export function sectionOffsetPx(depth: number): number {
  if (typeof window === "undefined") return 0;
  return -section.value * window.innerWidth * depth;
}

/** Total horizontal offset (px): drawer and section composed additively. */
export function sceneOffsetPx(depth: number): number {
  return drawerOffsetPx(depth) + sectionOffsetPx(depth);
}

function offsetTransform(depth: number): string {
  return `translate3d(${sceneOffsetPx(depth)}px, 0, 0)`;
}

/**
 * Writes the horizontal translate for `depth` onto the referenced element on
 * every spring frame and on resize. Put it on a wrapper whose own transform is
 * not written elsewhere (vertical scroll transforms live on child elements).
 */
export function useSceneOffset<T extends HTMLElement>(
  ref: RefObject<T | null>,
  depth: number,
): void {
  useLayoutEffect(() => {
    const apply = () => {
      const el = ref.current;
      if (el) el.style.transform = offsetTransform(depth);
    };
    apply();
    window.addEventListener("resize", apply);
    const off = subscribeSceneOffset(apply);
    return () => {
      window.removeEventListener("resize", apply);
      off();
    };
  }, [ref, depth]);
}

function overscanFor(depth: number): number {
  const w = window.innerWidth;
  const travel = Math.ceil((w + sceneShiftPx(w)) * depth);
  return Math.max(0, Math.min(travel, Math.floor((MAX_CANVAS_PX - w) / 2)));
}

/**
 * Pixels a layer at `depth` can travel in either direction (overlay shift of
 * one viewport plus the drawer shift, scaled by depth). Canvases and the
 * background extend this far past BOTH edges, so no edge shows at any
 * offset and the visible middle stays the viewport.
 */
export function useSceneOverscan(depth: number): number {
  const [px, setPx] = useState(() => overscanFor(depth));
  useEffect(() => {
    const onResize = () => setPx(overscanFor(depth));
    onResize();
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [depth]);
  return px;
}
