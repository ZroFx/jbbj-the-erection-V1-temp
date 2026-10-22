import { ASCENSION_CONFIG as C } from "./config";

/**
 * Elastic end-of-timeline overscroll. Purely visual and non-persistent: input
 * that the clamped controller discards at $0 / $10M is fed in as signed pixels
 * (positive = tried to ascend past the top, content eases down; negative =
 * tried to descend past the bottom, content eases up). The accumulated pull is
 * mapped through a rubber-band curve for display, and once input stops it
 * returns to zero on a critically damped spring (no bounce). It never touches
 * progress or target; `stepScrollFrame` advances it once per frame.
 */
const state = {
  /** Input (px) received since the last step. */
  incoming: 0,
  /** Accumulated pull (px, signed) and its velocity (px/s). */
  pull: 0,
  velocity: 0,
};

const REST_PULL = 0.05;
const REST_VELOCITY = 0.5;

/** Rubber-band curve: ever-increasing resistance, asymptote at overscrollMaxPx. */
export function rubberBand(pull: number): number {
  const max = C.overscrollMaxPx;
  const abs = Math.abs(pull);
  return Math.sign(pull) * max * (1 - 1 / (abs / C.overscrollPullScale + 1));
}

/** Queues signed excess input (px) the controller could not apply at a boundary. */
export function addOverscrollInput(px: number): void {
  if (!C.overscrollEnabled || !Number.isFinite(px) || px === 0) return;
  state.incoming += px;
}

/** True when there is no pull, velocity or queued input left to animate. */
export function isOverscrollResting(): boolean {
  return state.incoming === 0 && state.pull === 0 && state.velocity === 0;
}

/** Clears all overscroll state (controller teardown). */
export function resetOverscroll(): void {
  state.incoming = 0;
  state.pull = 0;
  state.velocity = 0;
}

/** Advances the overscroll by `dt` seconds and returns the display offset in px. */
export function stepOverscroll(dt: number): number {
  if (!C.overscrollEnabled) return 0;
  if (state.incoming !== 0) {
    // Input flowing this frame: the pull follows the finger/wheel, no spring.
    const next = state.pull + state.incoming;
    state.pull = Math.max(
      -C.overscrollMaxPull,
      Math.min(C.overscrollMaxPull, next),
    );
    state.incoming = 0;
    state.velocity = 0;
  } else if (state.pull !== 0 || state.velocity !== 0) {
    // Closed-form critically damped return to zero (unconditionally stable).
    const w = C.overscrollFrequency;
    const e = Math.exp(-w * dt);
    const p0 = state.pull;
    const v0 = state.velocity;
    const b = v0 + w * p0;
    state.pull = (p0 + b * dt) * e;
    state.velocity = (v0 - w * b * dt) * e;
    if (
      Math.abs(state.pull) < REST_PULL &&
      Math.abs(state.velocity) < REST_VELOCITY
    ) {
      state.pull = 0;
      state.velocity = 0;
    }
  }
  return rubberBand(state.pull);
}
