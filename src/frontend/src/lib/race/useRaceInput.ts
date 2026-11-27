import { useEffect } from "react";
import { type RaceKey, isRaceActive, useRaceStore } from "./raceStore";

const KEY_MAP: Record<string, RaceKey> = {
  w: "up",
  W: "up",
  ArrowUp: "up",
  s: "down",
  S: "down",
  ArrowDown: "down",
  a: "left",
  A: "left",
  ArrowLeft: "left",
  d: "right",
  D: "right",
  ArrowRight: "right",
  Shift: "boost",
};

/** Keys whose default action is suppressed while a race is active. */
const SUPPRESSED = new Set([
  "ArrowUp",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
  " ",
  "Shift",
]);

function isEditable(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === "INPUT" ||
    tag === "TEXTAREA" ||
    tag === "SELECT" ||
    target.isContentEditable
  );
}

/**
 * Keyboard (WASD / arrows / Shift) input for the race. Mount once. Handlers
 * run in the capture phase so the page scroll controller does not also react
 * to the same keys while a race is active.
 */
export function useRaceInput(): void {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const store = useRaceStore.getState();
      if (!isRaceActive(store.status) || isEditable(e.target)) return;
      // Paused (MISSION not shown): keys belong to the page, not the racer.
      if (store.paused) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const key = KEY_MAP[e.key];
      const suppress = SUPPRESSED.has(e.key);
      if (!key && !suppress) return;
      if (suppress) e.preventDefault();
      e.stopImmediatePropagation();
      // Shift state is authoritative: it can change while another key is down.
      if (key) store.setKey(key, true);
      store.setKey("boost", e.shiftKey);
    };
    const onKeyUp = (e: KeyboardEvent) => {
      const store = useRaceStore.getState();
      const key = KEY_MAP[e.key];
      if (!key) return;
      if (e.key !== "Shift" && !e.shiftKey) store.setKey("boost", false);
      // Always release, even if the race just ended.
      store.setKey(key, false);
      if (isRaceActive(store.status) && !isEditable(e.target)) {
        if (SUPPRESSED.has(e.key)) e.preventDefault();
        e.stopImmediatePropagation();
      }
    };
    const onWheel = (e: WheelEvent) => {
      const { status, paused } = useRaceStore.getState();
      if (!isRaceActive(status) || paused) return;
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    const reset = () => useRaceStore.getState().resetInput();
    const onVisibility = () => {
      if (document.visibilityState !== "visible") reset();
    };

    window.addEventListener("keydown", onKeyDown, { capture: true });
    window.addEventListener("keyup", onKeyUp, { capture: true });
    window.addEventListener("wheel", onWheel, {
      capture: true,
      passive: false,
    });
    window.addEventListener("blur", reset);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("keydown", onKeyDown, { capture: true });
      window.removeEventListener("keyup", onKeyUp, { capture: true });
      window.removeEventListener("wheel", onWheel, { capture: true });
      window.removeEventListener("blur", reset);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);
}

/** Touch UI setters: steering vector (-1..1, y positive = surge) and boost. */
export function setRaceTouchVector(x: number, y: number): void {
  useRaceStore.getState().setTouchVector(x, y);
}

export function setRaceTouchBoost(pressed: boolean): void {
  useRaceStore.getState().setTouchBoost(pressed);
}
