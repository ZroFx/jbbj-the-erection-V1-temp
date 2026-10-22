/**
 * Unit coverage for the cursor attraction module: pointer tracking, touch/pen
 * ignoring, ref-counted listener attach/detach, leave handling and the
 * strength easing used by the swim scenes (reduced motion passes enabled=false).
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  ATTRACT_RADIUS_PX,
  CURSOR_FOLLOW_SECONDS,
  attachSpermPointer,
  easePointerStrength,
  spermPointer,
} from "../components/ascension/sperm/spermPointer";

function move(
  pointerType: string | undefined,
  x: number,
  y: number,
  target: EventTarget = window,
) {
  const e = new Event("pointermove", { bubbles: true });
  Object.assign(e, { pointerType, clientX: x, clientY: y });
  target.dispatchEvent(e);
}

function pointerOut(
  relatedTarget: EventTarget | null,
  x: number = window.innerWidth / 2,
  y: number = window.innerHeight / 2,
) {
  const e = new Event("pointerout", { bubbles: true });
  Object.assign(e, { relatedTarget, clientX: x, clientY: y });
  window.dispatchEvent(e);
}

let teardowns: Array<() => void> = [];
function attach() {
  const off = attachSpermPointer();
  teardowns.push(off);
  return off;
}

beforeEach(() => {
  spermPointer.x = 0;
  spermPointer.y = 0;
  spermPointer.active = false;
});
afterEach(() => {
  for (const off of teardowns) off();
  teardowns = [];
});

describe("cursor attraction radius", () => {
  it("is a finite, local radius (exact value is retunable)", () => {
    expect(Number.isFinite(ATTRACT_RADIUS_PX)).toBe(true);
    expect(ATTRACT_RADIUS_PX).toBeGreaterThan(0);
    expect(ATTRACT_RADIUS_PX).toBeLessThan(2000);
  });

  it("has a positive cursor-follow smoothing time constant", () => {
    expect(Number.isFinite(CURSOR_FOLLOW_SECONDS)).toBe(true);
    expect(CURSOR_FOLLOW_SECONDS).toBeGreaterThan(0);
    expect(CURSOR_FOLLOW_SECONDS).toBeLessThan(1);
  });
});

describe("attachSpermPointer", () => {
  it("tracks a mouse pointer's viewport position and marks it active", () => {
    attach();
    move("mouse", 320, 180);
    expect(spermPointer).toMatchObject({ x: 320, y: 180, active: true });
    move("mouse", 10, 20);
    expect(spermPointer).toMatchObject({ x: 10, y: 20, active: true });
  });

  it("treats an unknown pointer type like a mouse", () => {
    attach();
    move(undefined, 5, 6);
    expect(spermPointer).toMatchObject({ x: 5, y: 6, active: true });
  });

  it("ignores touch and pen pointers", () => {
    attach();
    move("touch", 100, 100);
    move("pen", 200, 200);
    expect(spermPointer).toMatchObject({ x: 0, y: 0, active: false });
  });

  it("does not let touch/pen move an already active mouse cursor", () => {
    attach();
    move("mouse", 50, 60);
    move("touch", 900, 900);
    expect(spermPointer).toMatchObject({ x: 50, y: 60, active: true });
  });

  it("deactivates only when the pointer leaves at the window edge (pointerout without a related target)", () => {
    attach();
    move("mouse", 50, 60);
    // Hopping between elements keeps the cursor active.
    pointerOut(document.body);
    expect(spermPointer.active).toBe(true);
    // A null related target in the window interior (iframe hop, removed node,
    // hit-test change while scrolling) is not a window exit.
    pointerOut(null);
    expect(spermPointer.active).toBe(true);
    // A null related target at any window edge is a real exit.
    for (const [x, y] of [
      [0, 100],
      [100, 0],
      [window.innerWidth, 100],
      [100, window.innerHeight],
    ] as const) {
      spermPointer.active = true;
      pointerOut(null, x, y);
      expect(spermPointer.active, `edge ${x},${y}`).toBe(false);
    }
  });

  it("does not deactivate on an edge pointerout that has a related target", () => {
    attach();
    move("mouse", 50, 60);
    pointerOut(document.body, 0, 0);
    expect(spermPointer.active).toBe(true);
  });

  it("deactivates on pointerleave of the document and on window blur", () => {
    attach();
    move("mouse", 1, 1);
    document.documentElement.dispatchEvent(new Event("pointerleave"));
    expect(spermPointer.active).toBe(false);
    move("mouse", 2, 2);
    expect(spermPointer.active).toBe(true);
    window.dispatchEvent(new Event("blur"));
    expect(spermPointer.active).toBe(false);
  });

  it("never prevents default (scroll, clicks and hover stay untouched)", () => {
    attach();
    const e = new Event("pointermove", { cancelable: true, bubbles: true });
    Object.assign(e, { pointerType: "mouse", clientX: 1, clientY: 1 });
    window.dispatchEvent(e);
    expect(e.defaultPrevented).toBe(false);
  });

  it("stops listening and clears the active flag after detaching", () => {
    const off = attach();
    move("mouse", 7, 8);
    expect(spermPointer.active).toBe(true);
    off();
    expect(spermPointer.active).toBe(false);
    move("mouse", 99, 99);
    expect(spermPointer).toMatchObject({ x: 7, y: 8, active: false });
  });

  it("shares one listener set across canvases: it stays live until the last one detaches", () => {
    const first = attach();
    const second = attach();
    move("mouse", 11, 12);
    first();
    move("mouse", 13, 14);
    expect(spermPointer).toMatchObject({ x: 13, y: 14, active: true });
    second();
    expect(spermPointer.active).toBe(false);
    move("mouse", 15, 16);
    expect(spermPointer.x).toBe(13);
  });

  it("makes a repeated teardown harmless (does not detach other users)", () => {
    const first = attach();
    attach();
    first();
    first();
    move("mouse", 21, 22);
    expect(spermPointer).toMatchObject({ x: 21, y: 22, active: true });
  });

  it("can be re-attached after full detach", () => {
    attach()();
    attach();
    move("mouse", 31, 32);
    expect(spermPointer).toMatchObject({ x: 31, y: 32, active: true });
  });
});

describe("easePointerStrength", () => {
  it("eases up toward 1 while the cursor is present and enabled", () => {
    spermPointer.active = true;
    let s = 0;
    const steps: number[] = [];
    for (let i = 0; i < 5; i++) {
      s = easePointerStrength(s, true, 1 / 60);
      steps.push(s);
    }
    expect(steps[0]).toBeGreaterThan(0);
    for (let i = 1; i < steps.length; i++)
      expect(steps[i]).toBeGreaterThan(steps[i - 1]);
    expect(steps[steps.length - 1]).toBeLessThan(1);
    for (let i = 0; i < 120; i++) s = easePointerStrength(s, true, 1 / 60);
    expect(s).toBeGreaterThan(0.99);
    expect(s).toBeLessThanOrEqual(1);
  });

  it("uses a 0.25s ease-in and a 0.8s ease-out time constant", () => {
    spermPointer.active = true;
    expect(easePointerStrength(0, true, 0.25)).toBeCloseTo(1 - Math.exp(-1), 9);
    spermPointer.active = false;
    expect(easePointerStrength(1, true, 0.8)).toBeCloseTo(Math.exp(-1), 9);
  });

  it("eases in faster than it eases out", () => {
    spermPointer.active = true;
    const up = easePointerStrength(0, true, 0.1);
    spermPointer.active = false;
    const down = 1 - easePointerStrength(1, true, 0.1);
    expect(up).toBeGreaterThan(down);
  });

  it("fades out and snaps to exactly 0 when the cursor leaves", () => {
    spermPointer.active = true;
    let s = 1;
    spermPointer.active = false;
    s = easePointerStrength(s, true, 0.05);
    expect(s).toBeGreaterThan(0);
    expect(s).toBeLessThan(1);
    for (let i = 0; i < 600 && s > 0; i++)
      s = easePointerStrength(s, true, 1 / 60);
    expect(s).toBe(0);
  });

  it("is disabled (fades to 0, never rises) when attraction is not enabled, as for touch or reduced motion", () => {
    spermPointer.active = true;
    expect(easePointerStrength(0, false, 0.5)).toBe(0);
    let s = 1;
    for (let i = 0; i < 600 && s > 0; i++)
      s = easePointerStrength(s, false, 1 / 60);
    expect(s).toBe(0);
  });

  it("stays put with no time elapsed", () => {
    spermPointer.active = true;
    expect(easePointerStrength(0.4, true, 0)).toBeCloseTo(0.4, 12);
  });
});
