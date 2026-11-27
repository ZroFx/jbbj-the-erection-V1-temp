/**
 * Journey coverage for the opening loading gate on the Ascension page: an
 * opaque black body-portalled overlay above the (still mounted) scene, the 6s
 * timeout fallback, the 1.5s fade, and release once every part has loaded.
 * jsdom has no WebGL, so the swimmer parts release on mount; the background
 * and hero images are the parts a test controls.
 */
import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, screen } from "@testing-library/react";
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { resetSceneReady } from "../lib/ascension/sceneReady";
import AscensionPage from "../pages/Ascension";
import { installDomShims, renderWithRouter, resetInfra } from "./mockInfra";
import { installMatchMedia, resetAscensionStore } from "./testUtils";

vi.mock(
  "@caffeineai/core-infrastructure",
  async () => (await import("./mockInfra")).infraModule,
);

const GATE_TIMEOUT_MS = 6000;
const FADE_MS = 1500;

/** Real setTimeout still runs; we also record each delay → callback pair. */
let timers: Array<{ delay: number | undefined; cb: () => void }> = [];

async function renderAscension() {
  const result = renderWithRouter(AscensionPage);
  await screen.findByTestId("layer-foreground");
  return result;
}

const gate = () => screen.queryByTestId("scene-gate");

function timerFor(delay: number) {
  return timers.filter((t) => t.delay === delay).at(-1);
}

function sceneImages() {
  const bg = screen
    .getByTestId("layer-background")
    .querySelector<HTMLImageElement>("img");
  const hero = screen.getByTestId("hero-logo") as HTMLImageElement;
  if (!bg) throw new Error("background image missing");
  return { bg, hero };
}

function loaded(img: HTMLImageElement) {
  Object.defineProperty(img, "complete", { configurable: true, value: true });
  Object.defineProperty(img, "naturalWidth", {
    configurable: true,
    value: 640,
  });
  Object.defineProperty(img, "decode", {
    configurable: true,
    value: undefined,
  });
  fireEvent.load(img);
}

beforeAll(() => {
  installMatchMedia(true);
  installDomShims();
});

beforeEach(() => {
  resetAscensionStore();
  resetInfra();
  resetSceneReady();
  timers = [];
  const real = window.setTimeout.bind(window);
  vi.spyOn(window, "setTimeout").mockImplementation(((
    cb: () => void,
    delay?: number,
    ...rest: unknown[]
  ) => {
    timers.push({ delay, cb });
    return real(cb, delay, ...rest);
  }) as unknown as typeof window.setTimeout);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  resetSceneReady();
});

describe("opening scene gate", () => {
  it("covers the page with an opaque black overlay portalled to the body, while the scene is mounted underneath", async () => {
    await renderAscension();
    const el = gate();
    expect(el).not.toBeNull();
    const overlay = el as HTMLElement;
    expect(overlay.parentElement).toBe(document.body);
    expect(screen.getByTestId("layer-foreground")).not.toContainElement(
      overlay,
    );
    expect(overlay).toHaveAttribute("aria-hidden", "true");
    expect(overlay).toHaveAttribute("data-phase", "waiting");
    expect(overlay).toHaveClass("scene-gate", "fixed", "inset-0");
    expect(overlay.style.backgroundColor).toBe("rgb(0, 0, 0)");
    expect(overlay.style.opacity).toBe("1");
    // Content is already mounted behind the gate (not deferred).
    expect(screen.getByTestId("hero-title")).toBeInTheDocument();
    expect(screen.getByTestId("layer-foreground")).toBeInTheDocument();
    expect(screen.getByTestId("current-mc")).toBeInTheDocument();
  });

  it("arms a 6s timeout fallback and, if the scene never finishes loading, fades then removes the gate", async () => {
    await renderAscension();
    expect(gate()).toHaveAttribute("data-phase", "waiting");
    const timeout = timerFor(GATE_TIMEOUT_MS);
    expect(timeout).toBeDefined();

    act(() => timeout?.cb());
    const fading = gate() as HTMLElement;
    expect(fading).toHaveAttribute("data-phase", "revealing");
    expect(fading.style.opacity).toBe("0");
    // The fading overlay never blocks input.
    expect(fading).toHaveClass("pointer-events-none");

    // Safety net a little after the 1.5s fade, in case transitionend is lost.
    const safety = timerFor(FADE_MS + 150);
    expect(safety).toBeDefined();
    act(() => safety?.cb());
    expect(gate()).toBeNull();
    // Content survives the gate's removal.
    expect(screen.getByTestId("hero-title")).toBeInTheDocument();
  });

  it("removes the gate when its own opacity transition ends, ignoring bubbled child events and the waiting phase", async () => {
    await renderAscension();
    const overlay = gate() as HTMLElement;
    // transitionend before the reveal starts must not dismiss the gate.
    fireEvent.transitionEnd(overlay);
    expect(gate()).not.toBeNull();

    act(() => timerFor(GATE_TIMEOUT_MS)?.cb());
    const child = document.createElement("span");
    (gate() as HTMLElement).appendChild(child);
    fireEvent.transitionEnd(child);
    expect(gate()).not.toBeNull();
    fireEvent.transitionEnd(gate() as HTMLElement);
    expect(gate()).toBeNull();
  });

  it("starts the fade without waiting for the timeout once the background and hero images have both loaded", async () => {
    await renderAscension();
    const { bg, hero } = sceneImages();
    expect(gate()).toHaveAttribute("data-phase", "waiting");

    act(() => loaded(bg));
    expect(gate()).toHaveAttribute("data-phase", "waiting");
    act(() => loaded(hero));
    expect(gate()).toHaveAttribute("data-phase", "revealing");
    expect((gate() as HTMLElement).style.opacity).toBe("0");
  });

  it("does not hold the gate for an image that fails to load", async () => {
    await renderAscension();
    const { bg, hero } = sceneImages();
    act(() => {
      fireEvent.error(bg);
      fireEvent.error(hero);
    });
    expect(gate()).toHaveAttribute("data-phase", "revealing");
  });

  it("never returns after the fade has finished (runs once per page load)", async () => {
    await renderAscension();
    act(() => timerFor(GATE_TIMEOUT_MS)?.cb());
    fireEvent.transitionEnd(gate() as HTMLElement);
    expect(gate()).toBeNull();
    // Late image loads cannot bring it back.
    const { bg, hero } = sceneImages();
    act(() => {
      loaded(bg);
      loaded(hero);
    });
    expect(gate()).toBeNull();
  });
});
