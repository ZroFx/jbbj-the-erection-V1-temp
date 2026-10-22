import { act, cleanup, fireEvent, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAscensionController } from "../hooks/useAscensionController";
import { ASCENSION_CONFIG as C } from "../lib/ascension/config";
import { useAscensionStore } from "../lib/ascension/store";
import {
  type FrameClock,
  installFrameClock,
  installMatchMedia,
  resetAscensionStore,
} from "./testUtils";

/**
 * Cover for middle-click autoscroll in useAscensionController. The page
 * itself is not mounted: events are dispatched at the real window/document
 * listeners the hook registers, under a hand-driven rAF clock. jsdom has no
 * real middle button, so the events are synthetic (button 1, pointerType
 * "mouse").
 */

const get = () => useAscensionStore.getState();
const FRAME_DT = 1 / 60;

let clock: FrameClock;
let created: HTMLElement[] = [];

function pointerEvent(
  type: string,
  init: { button?: number; x?: number; y?: number; pointerType?: string } = {},
): Event {
  const e = new MouseEvent(type, {
    bubbles: true,
    cancelable: true,
    button: init.button ?? 0,
    clientX: init.x ?? 0,
    clientY: init.y ?? 0,
  });
  Object.defineProperty(e, "pointerType", {
    value: init.pointerType ?? "mouse",
  });
  return e;
}

/** Dispatches on `target` and reports whether the default was prevented. */
function fire(
  target: EventTarget,
  type: string,
  init: Parameters<typeof pointerEvent>[1] = {},
): boolean {
  const e = pointerEvent(type, init);
  act(() => {
    target.dispatchEvent(e);
  });
  return e.defaultPrevented;
}

const middleDown = (target: EventTarget = document.body, y = 300) =>
  fire(target, "pointerdown", { button: 1, x: 500, y });
const move = (y: number) => fire(window, "pointermove", { x: 500, y });

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, string> = {},
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  document.body.appendChild(node);
  created.push(node);
  return node;
}

function startAt(targetProgress: number) {
  act(() => get().setTarget(targetProgress));
  clock.runUntilIdle();
  expect(get().progress).toBe(targetProgress);
}

beforeEach(() => {
  clock = installFrameClock();
  installMatchMedia(false);
  resetAscensionStore();
  document.body.style.cursor = "";
  renderHook(() => useAscensionController());
});
afterEach(() => {
  cleanup();
  for (const n of created) n.remove();
  created = [];
  vi.unstubAllGlobals();
  document.body.style.cursor = "";
});

describe("autoscroll config", () => {
  it("pins the 12px dead zone, 220px full-speed offset and 0.22 progress/s ceiling", () => {
    expect(C.autoscrollDeadZone).toBe(12);
    expect(C.autoscrollFullOffset).toBe(220);
    expect(C.autoscrollMaxSpeed).toBe(0.22);
  });
});

describe("starting and stopping", () => {
  it("starts on a middle-button pointerdown, consumes it and anchors at the cursor", () => {
    const prevented = middleDown();
    expect(prevented).toBe(true);
    expect(get().autoscroll).toEqual({
      active: true,
      anchorX: 500,
      anchorY: 300,
      offsetY: 0,
    });
    expect(document.body.style.cursor).toBe("ns-resize");
  });

  it("does not start for left or right buttons, or for touch/pen pointers", () => {
    expect(fire(document.body, "pointerdown", { button: 0 })).toBe(false);
    expect(fire(document.body, "pointerdown", { button: 2 })).toBe(false);
    expect(
      fire(document.body, "pointerdown", { button: 1, pointerType: "touch" }),
    ).toBe(false);
    expect(
      fire(document.body, "pointerdown", { button: 1, pointerType: "pen" }),
    ).toBe(false);
    expect(get().autoscroll.active).toBe(false);
    expect(document.body.style.cursor).toBe("");
  });

  it("stops on a second middle click, which is consumed too, and restores the cursor", () => {
    middleDown();
    expect(get().autoscroll.active).toBe(true);
    const prevented = middleDown();
    expect(prevented).toBe(true);
    expect(get().autoscroll).toMatchObject({ active: false, offsetY: 0 });
    expect(document.body.style.cursor).toBe("");
  });

  it("stops on any other click (left button) without consuming it", () => {
    middleDown();
    const prevented = fire(document.body, "pointerdown", { button: 0 });
    expect(prevented).toBe(false);
    expect(get().autoscroll.active).toBe(false);
  });

  it("stops on Escape", () => {
    middleDown();
    act(() => {
      fireEvent.keyDown(window, { key: "Escape" });
    });
    expect(get().autoscroll.active).toBe(false);
    expect(document.body.style.cursor).toBe("");
  });

  it("ignores Escape when autoscroll is not running", () => {
    act(() => {
      fireEvent.keyDown(window, { key: "Escape" });
    });
    expect(get().autoscroll.active).toBe(false);
  });

  it("stops when the window loses focus (blur)", () => {
    middleDown();
    act(() => {
      fireEvent.blur(window);
    });
    expect(get().autoscroll.active).toBe(false);
    expect(document.body.style.cursor).toBe("");
  });

  it("stops when the pointer leaves the document", () => {
    middleDown();
    act(() => {
      fireEvent.mouseLeave(document.documentElement);
    });
    expect(get().autoscroll.active).toBe(false);
  });

  it("stops and restores the cursor when the controller unmounts, and stops listening", () => {
    cleanup(); // unmount the hook rendered in beforeEach
    const { unmount } = renderHook(() => useAscensionController());
    middleDown();
    expect(get().autoscroll.active).toBe(true);
    unmount();
    expect(get().autoscroll.active).toBe(false);
    expect(document.body.style.cursor).toBe("");
    expect(middleDown()).toBe(false);
    expect(get().autoscroll.active).toBe(false);
  });
});

describe("middle-button default suppression (capture phase)", () => {
  it.each(["mousedown", "mouseup", "auxclick"])(
    "prevents %s for button 1 before any target listener sees it",
    (type) => {
      const seen: boolean[] = [];
      const spy = (e: Event) => seen.push(e.defaultPrevented);
      document.body.addEventListener(type, spy); // bubble phase on the target
      try {
        expect(fire(document.body, type, { button: 1 })).toBe(true);
        expect(seen).toEqual([true]);
      } finally {
        document.body.removeEventListener(type, spy);
      }
    },
  );

  it.each(["mousedown", "mouseup", "auxclick"])(
    "leaves %s for other buttons alone",
    (type) => {
      expect(fire(document.body, type, { button: 0 })).toBe(false);
      expect(fire(document.body, type, { button: 2 })).toBe(false);
    },
  );

  it("prevents the pointerdown default before target listeners run", () => {
    const seen: boolean[] = [];
    const spy = (e: Event) => seen.push(e.defaultPrevented);
    document.body.addEventListener("pointerdown", spy);
    try {
      middleDown();
      expect(seen).toEqual([true]);
    } finally {
      document.body.removeEventListener("pointerdown", spy);
    }
  });
});

describe("elements that keep their own middle-click", () => {
  const cases: Array<[string, () => HTMLElement]> = [
    ["an input", () => el("input")],
    ["a textarea", () => el("textarea")],
    ["a link", () => el("a", { href: "/x" })],
    ["a button", () => el("button")],
    ["a role=button element", () => el("div", { role: "button" })],
    ["a dialog", () => el("div", { role: "dialog" })],
    ["the debug panel", () => el("div", { "data-ocid": "debug.panel" })],
    [
      "a child of the debug panel",
      () => {
        const panel = el("div", { "data-ocid": "debug.panel" });
        const child = document.createElement("span");
        panel.appendChild(child);
        return child;
      },
    ],
  ];

  it.each(cases)(
    "does not start autoscroll or swallow clicks on %s",
    (_n, make) => {
      const node = make();
      expect(middleDown(node)).toBe(false);
      expect(fire(node, "mousedown", { button: 1 })).toBe(false);
      expect(fire(node, "mouseup", { button: 1 })).toBe(false);
      expect(fire(node, "auxclick", { button: 1 })).toBe(false);
      expect(get().autoscroll.active).toBe(false);
    },
  );

  it("still starts on ordinary page content", () => {
    const div = el("div");
    expect(middleDown(div)).toBe(true);
    expect(get().autoscroll.active).toBe(true);
  });
});

describe("scroll speed follows the cursor offset", () => {
  /** Target change over exactly one nominal frame while the cursor is held at `y`. */
  function oneFrameDelta(anchorY: number, y: number, from = 0.5): number {
    startAt(from);
    middleDown(document.body, anchorY);
    move(y);
    clock.step();
    return get().target - from;
  }

  it("does not move inside the 12px dead zone, either direction", () => {
    expect(oneFrameDelta(300, 300)).toBe(0);
  });

  it("does not move at exactly the dead-zone edge", () => {
    expect(oneFrameDelta(300, 300 + C.autoscrollDeadZone)).toBeCloseTo(0, 12);
    act(() => {
      fireEvent.keyDown(window, { key: "Escape" });
    });
    expect(oneFrameDelta(300, 300 - C.autoscrollDeadZone)).toBeCloseTo(0, 12);
  });

  it("descends (progress falls) when the cursor is below the anchor", () => {
    const d = oneFrameDelta(300, 300 + 100);
    expect(d).toBeLessThan(0);
  });

  it("ascends (progress rises) when the cursor is above the anchor", () => {
    const d = oneFrameDelta(300, 300 - 100);
    expect(d).toBeGreaterThan(0);
  });

  it("reaches the 0.22 progress/s ceiling at the full-speed offset and never exceeds it", () => {
    const full = C.autoscrollDeadZone + C.autoscrollFullOffset;
    const expected = C.autoscrollMaxSpeed * FRAME_DT;
    expect(oneFrameDelta(300, 300 - full)).toBeCloseTo(expected, 9);
    act(() => {
      fireEvent.keyDown(window, { key: "Escape" });
    });
    expect(oneFrameDelta(600, 600 - 5_000)).toBeCloseTo(expected, 9);
    act(() => {
      fireEvent.keyDown(window, { key: "Escape" });
    });
    expect(oneFrameDelta(300, 300 + full, 0.5)).toBeCloseTo(-expected, 9);
  });

  it("ramps up smoothly between the dead zone and full speed", () => {
    const deltas = [20, 60, 100, 150, 200, 232].map((offset) => {
      const d = oneFrameDelta(500, 500 - offset);
      act(() => {
        fireEvent.keyDown(window, { key: "Escape" });
      });
      return d;
    });
    for (let i = 1; i < deltas.length; i++) {
      expect(deltas[i]).toBeGreaterThan(deltas[i - 1]);
    }
    expect(deltas[0]).toBeGreaterThan(0);
  });

  it("keeps scrolling continuously every frame while held, then reports the offset", () => {
    startAt(0.2);
    middleDown(document.body, 300);
    move(300 - 120); // above the anchor: ascend
    const targets: number[] = [];
    for (let i = 0; i < 20; i++) {
      clock.step();
      targets.push(get().target);
    }
    for (let i = 1; i < targets.length; i++) {
      expect(targets[i]).toBeGreaterThan(targets[i - 1]);
    }
    expect(get().progress).toBeGreaterThan(0.2);
    expect(clock.queued()).toBeGreaterThan(0); // the loop stays awake
    expect(get().autoscroll.offsetY).toBe(-120);
  });

  it("follows a changing cursor offset: reversing the cursor reverses the scroll", () => {
    startAt(0.5);
    middleDown(document.body, 300);
    move(200);
    for (let i = 0; i < 5; i++) clock.step();
    const high = get().target;
    expect(high).toBeGreaterThan(0.5);
    move(450);
    for (let i = 0; i < 5; i++) clock.step();
    expect(get().target).toBeLessThan(high);
  });

  it("clamps at the track ends while still running", () => {
    startAt(0.99);
    middleDown(document.body, 300);
    move(0);
    for (let i = 0; i < 60; i++) clock.step();
    expect(get().target).toBe(1);
    expect(get().progress).toBeLessThanOrEqual(1);
    expect(get().autoscroll.active).toBe(true);
  });

  it("ignores pointer movement while autoscroll is off", () => {
    startAt(0.5);
    move(0);
    expect(clock.step()).toBe(false);
    expect(get().target).toBe(0.5);
  });

  it("settles to rest after stopping: the loop goes idle on the final target", () => {
    startAt(0.3);
    middleDown(document.body, 300);
    move(100);
    for (let i = 0; i < 30; i++) clock.step();
    middleDown();
    const stopTarget = get().target;
    clock.runUntilIdle();
    expect(get().target).toBe(stopTarget);
    expect(get().progress).toBe(stopTarget);
    expect(get().velocity).toBe(0);
    expect(get().blur).toBe(0);
    expect(clock.queued()).toBe(0);
  });

  it("scrolls the same way with prefers-reduced-motion on", () => {
    cleanup();
    vi.unstubAllGlobals();
    clock = installFrameClock();
    installMatchMedia(true);
    resetAscensionStore();
    renderHook(() => useAscensionController());
    startAt(0.5);
    middleDown(document.body, 300);
    move(300 - 100);
    clock.step();
    expect(get().target).toBeGreaterThan(0.5);
  });
});
