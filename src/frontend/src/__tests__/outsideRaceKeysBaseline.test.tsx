import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAscensionController } from "../hooks/useAscensionController";
import { ASCENSION_CONFIG as C } from "../lib/ascension/config";
import { useAscensionStore } from "../lib/ascension/store";
import {
  type FrameClock,
  enterErectionNav,
  installFrameClock,
  installMatchMedia,
  resetAscensionStore,
  resetSpatialNav,
} from "./testUtils";

/**
 * Characterization baseline: outside a race, only the scroll keys drive the
 * MC track, "D" toggles the debug window, Escape and typing in fields are
 * left alone, and the letter / modifier keys that a racer will steer with do
 * not move the market-cap target. The race itself is intentionally new and is
 * not characterized here.
 */

const get = () => useAscensionStore.getState();

function key(init: KeyboardEventInit): boolean {
  let notPrevented = true;
  act(() => {
    notPrevented = fireEvent.keyDown(window, { cancelable: true, ...init });
  });
  return notPrevented;
}

describe("keyboard input outside a race (characterized baseline)", () => {
  let clock: FrameClock;
  beforeEach(() => {
    clock = installFrameClock();
    installMatchMedia(true);
    resetAscensionStore();
    enterErectionNav();
    renderHook(() => useAscensionController());
  });
  afterEach(() => {
    cleanup();
    resetSpatialNav();
    vi.unstubAllGlobals();
  });

  it("scroll keys move the MC target and are default-prevented", () => {
    expect(key({ key: "ArrowUp" })).toBe(false);
    expect(get().target).toBeCloseTo(C.arrowStep, 10);
    expect(key({ key: "ArrowDown" })).toBe(false);
    expect(get().target).toBeCloseTo(0, 10);
    clock.runUntilIdle();
    expect(get().progress).toBeCloseTo(0, 10);
  });

  it("W, A, S, Shift and Space do not move the MC target", () => {
    for (const k of ["w", "a", "s", "W", "A", "S", "Shift", " "]) {
      key({ key: k });
      key({ key: k, shiftKey: true });
    }
    clock.runUntilIdle();
    expect(get().target).toBe(0);
    expect(get().progress).toBe(0);
  });

  it("D toggles the debug window on and off", () => {
    expect(get().debug).toBe(false);
    key({ key: "d" });
    expect(get().debug).toBe(true);
    key({ key: "D" });
    expect(get().debug).toBe(false);
  });

  it("ignores scroll keys combined with Ctrl, Meta or Alt", () => {
    key({ key: "ArrowUp", ctrlKey: true });
    key({ key: "PageUp", metaKey: true });
    key({ key: "End", altKey: true });
    expect(get().target).toBe(0);
  });

  it("ignores scroll keys and D while typing in a text field", () => {
    const input = document.createElement("input");
    document.body.appendChild(input);
    try {
      act(() => {
        fireEvent.keyDown(input, { key: "ArrowUp" });
        fireEvent.keyDown(input, { key: "d" });
      });
      expect(get().target).toBe(0);
      expect(get().debug).toBe(false);
    } finally {
      input.remove();
    }
  });
});
