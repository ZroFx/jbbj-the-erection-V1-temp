import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  CAMERA_ANCHORS,
  cameraOffsetPx,
  cameraScrollPx,
  getCameraTarget,
  getCameraY,
  goToCameraTarget,
  isCameraAt,
  isCameraTravelling,
  setCameraLock,
  snapCamera,
  stepCamera,
} from "../lib/ascension/cameraController";
import {
  CAMERA_PARALLAX,
  SWIMMER_CAMERA_PARALLAX,
} from "../lib/ascension/config";

/**
 * The shared vertical camera: glides between anchors without overshoot, settles
 * exactly on the anchor, and ignores locked user-input travel while navigation
 * still works. Frames are driven manually through stepCamera (no real rAF).
 */

// The camera's frame guard is module state, so the fake clock never goes back.
let clock = 1_000;

function frame(): void {
  clock += 1000 / 60;
  stepCamera(clock);
}

function runUntilRest(maxFrames = 2_000): number[] {
  const trace: number[] = [];
  for (let i = 0; i < maxFrames && isCameraTravelling(); i++) {
    frame();
    trace.push(getCameraY());
  }
  return trace;
}

beforeEach(() => {
  vi.stubGlobal("requestAnimationFrame", () => 1);
  vi.stubGlobal("cancelAnimationFrame", () => {});
  setCameraLock(false);
  snapCamera("jbbj");
});

afterEach(() => {
  setCameraLock(false);
  snapCamera("jbbj");
  vi.unstubAllGlobals();
});

describe("shared camera controller", () => {
  it("glides from the JBBJ landing to the upper slot and settles exactly on it", () => {
    expect(isCameraAt("jbbj")).toBe(true);
    goToCameraTarget("upper");
    expect(isCameraTravelling()).toBe(true);
    expect(getCameraTarget()).toBe(CAMERA_ANCHORS.upper);

    const trace = runUntilRest();
    expect(trace.length).toBeGreaterThan(5); // a glide, not a jump
    expect(trace.every((y) => y >= CAMERA_ANCHORS.upper && y <= 0)).toBe(true);
    for (let i = 1; i < trace.length; i++)
      expect(trace[i]).toBeLessThanOrEqual(trace[i - 1]); // monotonic: no overshoot
    expect(getCameraY()).toBe(CAMERA_ANCHORS.upper);
    expect(isCameraAt("upper")).toBe(true);
    expect(isCameraTravelling()).toBe(false);
  });

  it("glides down to the information section and back to the landing", () => {
    goToCameraTarget("info");
    runUntilRest();
    expect(getCameraY()).toBe(CAMERA_ANCHORS.info);
    goToCameraTarget("jbbj");
    runUntilRest();
    expect(getCameraY()).toBe(CAMERA_ANCHORS.jbbj);
  });

  it("ignores locked user-input travel but never blocks navigation", () => {
    setCameraLock(true);
    goToCameraTarget("info", { source: "input" });
    expect(isCameraTravelling()).toBe(false);
    expect(getCameraTarget()).toBe(CAMERA_ANCHORS.jbbj);

    goToCameraTarget("upper", { source: "nav" });
    expect(isCameraTravelling()).toBe(true);
    expect(getCameraTarget()).toBe(CAMERA_ANCHORS.upper);
  });

  it("re-targeting mid-flight continues from the current position without a jump", () => {
    goToCameraTarget("info");
    for (let i = 0; i < 10; i++) frame();
    const midY = getCameraY();
    expect(midY).toBeGreaterThan(0);
    expect(midY).toBeLessThan(CAMERA_ANCHORS.info);

    goToCameraTarget("jbbj", { source: "input" });
    expect(getCameraY()).toBe(midY);
    runUntilRest();
    expect(getCameraY()).toBe(CAMERA_ANCHORS.jbbj);
  });
});

describe("camera parallax depth ordering (FAR < plane < NEAR)", () => {
  it("orders the camera factors far < plane < near, with the static background and HUD fixed", () => {
    // The accepted depth order: FAR swimmers slowest, the content plane
    // (ERECTION timeline / MISSION race plane) intermediate, NEAR swimmers
    // fastest. The background and HUD never move.
    expect(CAMERA_PARALLAX.far).toBeGreaterThan(CAMERA_PARALLAX.background);
    expect(CAMERA_PARALLAX.far).toBeLessThan(CAMERA_PARALLAX.plane);
    expect(CAMERA_PARALLAX.plane).toBeLessThan(CAMERA_PARALLAX.near);
    expect(CAMERA_PARALLAX.background).toBe(0);
    expect(CAMERA_PARALLAX.hud).toBe(0);
    // The JBBJ hero shares the world-locked content plane.
    expect(CAMERA_PARALLAX.center).toBe(CAMERA_PARALLAX.plane);
  });

  it("maps the FAR swimmer layer to the far factor and the MID (NEAR) layer to the near factor", () => {
    expect(SWIMMER_CAMERA_PARALLAX.far).toBe(CAMERA_PARALLAX.far);
    expect(SWIMMER_CAMERA_PARALLAX.mid).toBe(CAMERA_PARALLAX.near);
    expect(SWIMMER_CAMERA_PARALLAX.far).toBeLessThan(
      SWIMMER_CAMERA_PARALLAX.mid,
    );
  });

  it("displaces a layer proportionally to its factor, so far < plane < near for the same camera travel", () => {
    // Move the camera one screen below the JBBJ anchor (y = 1): every layer is
    // then displaced by -y * viewportHeight * factor, and the ordering of the
    // magnitudes must match the depth order.
    snapCamera(1);
    const vh = 900;
    const far = Math.abs(cameraScrollPx(CAMERA_PARALLAX.far, vh));
    const plane = Math.abs(cameraScrollPx(CAMERA_PARALLAX.plane, vh));
    const near = Math.abs(cameraScrollPx(CAMERA_PARALLAX.near, vh));
    expect(far).toBeGreaterThan(0);
    expect(far).toBeLessThan(plane);
    expect(plane).toBeLessThan(near);
    // Linear in the factor: the travel ratio equals the factor ratio.
    expect(near / plane).toBeCloseTo(
      CAMERA_PARALLAX.near / CAMERA_PARALLAX.plane,
      6,
    );
    expect(plane / far).toBeCloseTo(
      CAMERA_PARALLAX.plane / CAMERA_PARALLAX.far,
      6,
    );
    // The static background never moves.
    expect(cameraScrollPx(CAMERA_PARALLAX.background, vh)).toBeCloseTo(0, 9);
  });

  it("keeps the DOM offset ordering identical to the canvas scroll ordering", () => {
    // cameraOffsetPx is the DOM-layer counterpart of cameraScrollPx; both must
    // preserve far < plane < near for the same camera position.
    snapCamera(1);
    const far = Math.abs(cameraOffsetPx(CAMERA_PARALLAX.far, 0));
    const plane = Math.abs(cameraOffsetPx(CAMERA_PARALLAX.plane, 0));
    const near = Math.abs(cameraOffsetPx(CAMERA_PARALLAX.near, 0));
    expect(far).toBeGreaterThan(0);
    expect(far).toBeLessThan(plane);
    expect(plane).toBeLessThan(near);
  });
});
