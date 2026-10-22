/**
 * Unit coverage for the opening loading-gate store (lib/ascension/sceneReady):
 * five readiness keys, forced reveal (timeout fallback), finish, reset, the
 * subscribed hook, and image-decode readiness.
 */
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  type ReadyKey,
  finishSceneReveal,
  forceSceneReveal,
  markImageReady,
  markSceneReady,
  resetSceneReady,
  useSceneReveal,
} from "../lib/ascension/sceneReady";

const ALL: ReadyKey[] = [
  "background",
  "hero",
  "swimmers-far",
  "swimmers-mid",
  "chart",
];

function phase() {
  return renderHook(() => useSceneReveal());
}

beforeEach(() => resetSceneReady());
afterEach(() => resetSceneReady());

interface ImgOptions {
  complete?: boolean;
  naturalWidth?: number;
  decode?: (() => Promise<void>) | null;
}

function fakeImage({
  complete = true,
  naturalWidth = 100,
  decode,
}: ImgOptions = {}): HTMLImageElement {
  const img = document.createElement("img");
  Object.defineProperty(img, "complete", { value: complete });
  Object.defineProperty(img, "naturalWidth", { value: naturalWidth });
  Object.defineProperty(img, "decode", {
    value: decode === null ? undefined : decode,
    configurable: true,
  });
  return img;
}

describe("scene gate phases", () => {
  it("starts opaque (waiting)", () => {
    const { result } = phase();
    expect(result.current).toBe("waiting");
  });

  it("has five ready keys, the chart being the fifth", () => {
    expect(ALL).toHaveLength(5);
    expect(ALL).toContain("chart");
  });

  it("reveals only once all five parts (background, hero, far and mid swimmers, chart) are ready", () => {
    const { result } = phase();
    for (const key of ALL.slice(0, 4)) {
      act(() => markSceneReady(key));
      expect(result.current).toBe("waiting");
    }
    act(() => markSceneReady(ALL[4]));
    expect(result.current).toBe("revealing");
  });

  it("keeps waiting for the chart when the other four parts are ready", () => {
    const { result } = phase();
    for (const key of ALL.filter((k) => k !== "chart"))
      act(() => markSceneReady(key));
    expect(result.current).toBe("waiting");
    act(() => markSceneReady("chart"));
    expect(result.current).toBe("revealing");
  });

  it("does not count a repeated key twice", () => {
    const { result } = phase();
    for (let i = 0; i < 5; i++) act(() => markSceneReady("hero"));
    expect(result.current).toBe("waiting");
  });

  it("reveals in any order of readiness", () => {
    const { result } = phase();
    for (const key of [...ALL].reverse()) act(() => markSceneReady(key));
    expect(result.current).toBe("revealing");
  });

  it("forceSceneReveal (timeout fallback) starts the fade with parts still missing", () => {
    const { result } = phase();
    act(() => markSceneReady("background"));
    act(() => forceSceneReveal());
    expect(result.current).toBe("revealing");
  });

  it("finishSceneReveal completes the fade and the gate never returns", () => {
    const { result } = phase();
    act(() => forceSceneReveal());
    act(() => finishSceneReveal());
    expect(result.current).toBe("done");
    // Late readiness, repeated forcing: still done.
    act(() => forceSceneReveal());
    for (const key of ALL) act(() => markSceneReady(key));
    expect(result.current).toBe("done");
  });

  it("forceSceneReveal is a no-op once revealing or done (does not restart or regress)", () => {
    const { result } = phase();
    act(() => forceSceneReveal());
    act(() => forceSceneReveal());
    expect(result.current).toBe("revealing");
    act(() => finishSceneReveal());
    act(() => forceSceneReveal());
    expect(result.current).toBe("done");
  });

  it("resetSceneReady restores the opaque gate and forgets earlier readiness", () => {
    const { result } = phase();
    for (const key of ALL) act(() => markSceneReady(key));
    expect(result.current).toBe("revealing");
    act(() => resetSceneReady());
    expect(result.current).toBe("waiting");
    // Previously ready keys no longer count: four of five still waits.
    for (const key of ALL.slice(0, 4)) act(() => markSceneReady(key));
    expect(result.current).toBe("waiting");
    act(() => markSceneReady(ALL[4]));
    expect(result.current).toBe("revealing");
  });

  it("rerenders subscribers only when the phase changes", () => {
    let renders = 0;
    renderHook(() => {
      renders++;
      return useSceneReveal();
    });
    const initial = renders;
    act(() => markSceneReady("background"));
    act(() => markSceneReady("hero"));
    expect(renders).toBe(initial);
    act(() => forceSceneReveal());
    expect(renders).toBe(initial + 1);
    act(() => forceSceneReveal());
    expect(renders).toBe(initial + 1);
  });
});

describe("markImageReady", () => {
  it("ignores a missing element", () => {
    const { result } = phase();
    markImageReady(null, "hero");
    act(() => {
      for (const key of ALL.filter((k) => k !== "hero")) markSceneReady(key);
    });
    expect(result.current).toBe("waiting");
  });

  it("waits while the image has not completed loading", () => {
    const { result } = phase();
    const decode = vi.fn(() => Promise.resolve());
    markImageReady(fakeImage({ complete: false, decode }), "hero");
    expect(decode).not.toHaveBeenCalled();
    act(() => {
      for (const key of ALL.filter((k) => k !== "hero")) markSceneReady(key);
    });
    expect(result.current).toBe("waiting");
  });

  it("marks ready once the image decodes", async () => {
    const { result } = phase();
    const decode = vi.fn(() => Promise.resolve());
    await act(async () => {
      markImageReady(fakeImage({ decode }), "hero");
      for (const key of ALL.filter((k) => k !== "hero")) markSceneReady(key);
    });
    expect(decode).toHaveBeenCalledTimes(1);
    expect(result.current).toBe("revealing");
  });

  it("does not block on a decode failure", async () => {
    const { result } = phase();
    await act(async () => {
      markImageReady(
        fakeImage({ decode: () => Promise.reject(new Error("bad image")) }),
        "background",
      );
      for (const key of ALL.filter((k) => k !== "background"))
        markSceneReady(key);
    });
    expect(result.current).toBe("revealing");
  });

  it("does not block on an image that loaded with an error (complete, zero width)", () => {
    const { result } = phase();
    act(() => {
      markImageReady(fakeImage({ naturalWidth: 0 }), "hero");
      for (const key of ALL.filter((k) => k !== "hero")) markSceneReady(key);
    });
    expect(result.current).toBe("revealing");
  });

  it("marks immediately where image.decode is unsupported", () => {
    const { result } = phase();
    act(() => {
      markImageReady(fakeImage({ decode: null }), "hero");
      for (const key of ALL.filter((k) => k !== "hero")) markSceneReady(key);
    });
    expect(result.current).toBe("revealing");
  });

  it("skips work for a key that is already ready", () => {
    const decode = vi.fn(() => Promise.resolve());
    markSceneReady("hero");
    markImageReady(fakeImage({ decode }), "hero");
    expect(decode).not.toHaveBeenCalled();
  });
});
