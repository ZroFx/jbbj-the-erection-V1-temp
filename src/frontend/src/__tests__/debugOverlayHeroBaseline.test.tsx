import "@testing-library/jest-dom/vitest";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { DebugOverlay } from "../components/ascension/DebugOverlay";
import { HeroBranding } from "../components/ascension/HeroBranding";
import { deriveAscension } from "../lib/ascension/scale";
import { useAscensionStore } from "../lib/ascension/store";
import { useSpermSettings } from "../lib/sperm/spermSettings";
import { useSpatialNavStore } from "../lib/ui/spatialNavStore";
import {
  installMatchMedia,
  resetAscensionStore,
  resetSpatialNav,
} from "./testUtils";

/**
 * Characterization baseline, written before the chart / logo-hover / debug
 * persistence work. It protects adjacent behavior that must survive it:
 * the existing debug panel sections and input isolation, and the hero logo
 * element's own presentation. It deliberately says nothing about where the
 * price chart sits, nor about any new debug control or hover crossfade.
 */

beforeAll(() => {
  installMatchMedia(false);
});
beforeEach(() => {
  resetAscensionStore();
  act(() => {
    useSpermSettings.getState().reset();
  });
});
afterEach(() => {
  cleanup();
  resetSpatialNav();
});

function renderOverlay(open = true, onToggle: () => void = () => {}) {
  return render(
    <DebugOverlay
      open={open}
      snapshot={deriveAscension(0, 800)}
      target={0}
      onToggle={onToggle}
    />,
  );
}

describe("DebugOverlay existing behavior (characterized baseline)", () => {
  it("shows the toggle while closed and calls onToggle when pressed", () => {
    const onToggle = vi.fn();
    renderOverlay(false, onToggle);
    const toggle = screen.getByTestId("debug-toggle");
    expect(toggle).toHaveAttribute("aria-pressed", "false");
    expect(screen.queryByTestId("debug-overlay")).toBeNull();
    fireEvent.click(toggle);
    expect(onToggle).toHaveBeenCalledTimes(1);
  });

  it("keeps the diagnostics, ascension readouts, parallax slider and swimmer sections in one panel", () => {
    renderOverlay();
    const panel = screen.getByTestId("debug-overlay");
    for (const id of [
      "debug-diagnostics",
      "debug-progress",
      "debug-target",
      "debug-frame",
      "debug-mc",
      "debug-timeline-offset",
      "debug-parallax-offset",
      "debug-parallax-multiplier",
      "debug-swimmers",
      "debug-exaggerate-blur",
    ]) {
      expect(panel).toContainElement(screen.getByTestId(id));
    }
    expect(screen.getByTestId("debug-toggle")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("drives the shared parallax multiplier from its slider and echoes the value", () => {
    renderOverlay();
    fireEvent.change(screen.getByTestId("debug-parallax-multiplier"), {
      target: { value: "1.5" },
    });
    expect(useAscensionStore.getState().parallaxMultiplier).toBe(1.5);
    expect(
      screen.getByTestId("debug-parallax-multiplier-value"),
    ).toHaveTextContent("1.50");
  });

  it("toggles the exaggerated blur boost on and off", () => {
    renderOverlay();
    const button = screen.getByTestId("debug-exaggerate-blur");
    expect(button).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(button);
    expect(useAscensionStore.getState().blurBoost).toBeGreaterThan(1);
    expect(button).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(button);
    expect(useAscensionStore.getState().blurBoost).toBe(1);
  });

  it("keeps wheel, touch, pointer and key input inside the panel so the scroll engine never sees it", () => {
    renderOverlay();
    const panel = screen.getByTestId("debug-overlay");
    const seen: string[] = [];
    const types = [
      "wheel",
      "touchstart",
      "touchmove",
      "touchend",
      "pointerdown",
      "pointermove",
      "keydown",
    ];
    const listener = (e: Event) => seen.push(e.type);
    for (const t of types) window.addEventListener(t, listener);
    try {
      fireEvent.wheel(panel, { deltaY: 100 });
      fireEvent.touchStart(panel);
      fireEvent.touchMove(panel);
      fireEvent.touchEnd(panel);
      fireEvent.pointerDown(panel);
      fireEvent.pointerMove(panel);
      fireEvent.keyDown(panel, { key: "ArrowDown" });
    } finally {
      for (const t of types) window.removeEventListener(t, listener);
    }
    expect(seen).toEqual([]);
  });
});

describe("hero logo element presentation (characterized baseline)", () => {
  it("renders the logo with no glow, shadow, filter or background of its own", () => {
    render(<HeroBranding progress={0} />);
    const logo = screen.getByTestId("hero-logo");
    expect(logo.style.filter).toBe("");
    expect(logo.style.boxShadow).toBe("");
    expect(logo.style.background).toBe("");
    expect(logo.style.backgroundColor).toBe("");
    expect(logo.className).not.toMatch(/shadow|glow|drop-shadow/);
  });

  it("fades the whole hero out by 5% progress on non-JBBJ tabs and keeps the logo without a slogan", () => {
    // The JBBJ tab ignores the scroll fade, so check it on another tab.
    act(() => useSpatialNavStore.getState().setSection("mission"));
    const { rerender } = render(<HeroBranding progress={0} />);
    // The scroll fade lives on the outer root, above the JBBJ tab crossfade wrapper.
    const root = screen.getByTestId("jbbj-tab").parentElement as HTMLElement;
    expect(Number(root.style.opacity)).toBe(1);
    expect(screen.getByTestId("hero-title")).toHaveAttribute(
      "aria-label",
      "JBBJ: THE ERECTION",
    );
    expect(screen.queryByTestId("hero-slogan")).toBeNull();
    expect(screen.queryByText("HOW HARD R U?")).toBeNull();
    rerender(<HeroBranding progress={0.05} />);
    expect(Number(root.style.opacity)).toBe(0);
    rerender(<HeroBranding progress={0.025} />);
    const mid = Number(root.style.opacity);
    expect(mid).toBeGreaterThan(0);
    expect(mid).toBeLessThan(1);
  });

  it("still scales the logo through a transform at rest", () => {
    render(<HeroBranding progress={0} />);
    expect(screen.getByTestId("hero-logo").style.transform).toMatch(/^scale\(/);
  });
});
