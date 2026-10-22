import { useSyncExternalStore } from "react";

export type ReadyKey =
  | "background"
  | "hero"
  | "swimmers-far"
  | "swimmers-mid"
  | "chart";

const ALL_KEYS: readonly ReadyKey[] = [
  "background",
  "hero",
  "swimmers-far",
  "swimmers-mid",
  "chart",
];

/** Gate phases: `waiting` (opaque black) → `revealing` (1.5s fade) → `done`. */
export type SceneGatePhase = "waiting" | "revealing" | "done";

interface GateState {
  phase: SceneGatePhase;
}

const ready = new Set<ReadyKey>();
let state: GateState = { phase: "waiting" };
const listeners = new Set<() => void>();

function setPhase(phase: SceneGatePhase) {
  if (state.phase === phase) return;
  state = { phase };
  for (const listener of listeners) listener();
}

/** Report that one scene part has loaded (or failed and will never load). */
export function markSceneReady(key: ReadyKey): void {
  if (ready.has(key)) return;
  ready.add(key);
  if (ALL_KEYS.every((k) => ready.has(k))) forceSceneReveal();
}

/** Begin the fade even though some keys are missing (timeout fallback). */
export function forceSceneReveal(): void {
  if (state.phase === "waiting") setPhase("revealing");
}

/** The fade has finished; the gate never shows again this page load. */
export function finishSceneReveal(): void {
  setPhase("done");
}

/** Restore the initial black gate. Used by tests. */
export function resetSceneReady(): void {
  ready.clear();
  state = { phase: "waiting" };
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Subscribes to the gate phase only; rerenders solely when it changes. */
export function useSceneReveal(): SceneGatePhase {
  return useSyncExternalStore(
    subscribe,
    () => state.phase,
    () => state.phase,
  );
}

/**
 * Mark `key` ready once `img` is decoded (or has failed). Safe to call
 * repeatedly; later calls after the key is ready are no-ops.
 */
export function markImageReady(
  img: HTMLImageElement | null,
  key: ReadyKey,
): void {
  if (!img || ready.has(key)) return;
  if (!img.complete) return;
  if (img.naturalWidth === 0) {
    // Loaded-with-error images are "complete" with no pixels; don't block.
    markSceneReady(key);
    return;
  }
  if (typeof img.decode === "function") {
    img.decode().then(
      () => markSceneReady(key),
      () => markSceneReady(key),
    );
  } else {
    markSceneReady(key);
  }
}
