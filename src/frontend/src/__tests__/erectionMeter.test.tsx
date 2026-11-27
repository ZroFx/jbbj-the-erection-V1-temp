import "@testing-library/jest-dom/vitest";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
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
import { ErectionMeter } from "../components/ascension/ErectionMeter";
import {
  clamp01,
  deriveAscension,
  formatMcFull,
  mcToProgress,
  progressToMc,
} from "../lib/ascension/scale";
import { useAscensionStore } from "../lib/ascension/store";
import {
  VISUAL_DEFAULTS,
  VISUAL_SETTING_LIMITS,
  VISUAL_STORAGE_KEY,
  resetVisualSettings,
  setVisualSetting,
  useVisualSettings,
} from "../lib/debug/visualSettings";
import { resetMarketStore } from "../lib/market/marketStore";
import { goToSection } from "../lib/ui/spatialNavStore";
import AscensionPage from "../pages/Ascension";
import {
  installFakeClient,
  makeFakeClient,
  tokenJson,
} from "./marketTestUtils";
import { installDomShims, renderWithRouter, resetInfra } from "./mockInfra";
import { installMatchMedia, resetAscensionStore } from "./testUtils";

vi.mock(
  "@caffeineai/core-infrastructure",
  async () => (await import("./mockInfra")).infraModule,
);

/**
 * Component/store cover for the interactive ErectionMeter and its three debug
 * settings. jsdom has no layout or pointer capture, so the rail geometry and
 * capture calls are stubbed (rail lane: top 100px, height 400px). Real pointer
 * dragging in a browser is not exercised.
 */

const get = () => useAscensionStore.getState();
const LANE_TOP = 100;
const LANE_HEIGHT = 400;

const fillHeight = () => screen.getByTestId("erection-meter-fill").style.height;
const handle = () => screen.getByTestId("erection-meter-handle");
const rail = () => screen.getByTestId("erection-meter-rail");
const track = () => screen.getByTestId("erection-meter-fill").parentElement;
const yFor = (progress: number) => LANE_TOP + (1 - progress) * LANE_HEIGHT;

function press(clientY: number, init: PointerEventInit = {}) {
  fireEvent.pointerDown(rail(), {
    clientY,
    pointerId: 1,
    pointerType: "mouse",
    button: 0,
    ...init,
  });
}
const moveTo = (clientY: number) =>
  fireEvent.pointerMove(rail(), {
    clientY,
    pointerId: 1,
    pointerType: "mouse",
  });
const release = () =>
  fireEvent.pointerUp(rail(), { pointerId: 1, pointerType: "mouse" });

/** jsdom lacks PointerEvent; without it clientY / pointerId never reach React. */
class TestPointerEvent extends MouseEvent {
  pointerId: number;
  pointerType: string;
  constructor(type: string, init: PointerEventInit = {}) {
    super(type, init);
    this.pointerId = init.pointerId ?? 0;
    this.pointerType = init.pointerType ?? "mouse";
  }
}

beforeAll(() => {
  installMatchMedia(false);
  if (typeof window.PointerEvent === "undefined") {
    Object.defineProperty(window, "PointerEvent", {
      configurable: true,
      writable: true,
      value: TestPointerEvent,
    });
  }
});

let captured: Set<number>;

beforeEach(() => {
  localStorage.clear();
  act(() => resetVisualSettings());
  resetAscensionStore();
  captured = new Set();
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(
    () =>
      ({
        top: LANE_TOP,
        bottom: LANE_TOP + LANE_HEIGHT,
        height: LANE_HEIGHT,
        left: 0,
        right: 40,
        width: 40,
        x: 0,
        y: LANE_TOP,
        toJSON: () => ({}),
      }) as DOMRect,
  );
  Element.prototype.setPointerCapture = vi.fn((id: number) => {
    captured.add(id);
  });
  Element.prototype.hasPointerCapture = vi.fn((id: number) => captured.has(id));
  Element.prototype.releasePointerCapture = vi.fn((id: number) => {
    captured.delete(id);
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
  act(() => resetVisualSettings());
});

describe("ErectionMeter fill = live market cap", () => {
  it("renders the $10M / $0 labels, the slider handle and a disabled BACK TO CURRENT MC without a live cap", () => {
    render(<ErectionMeter liveMc={null} />);
    const meter = screen.getByTestId("erection-meter");
    expect(meter).toHaveTextContent("$10M");
    expect(meter).toHaveTextContent("$0");
    expect(meter.className).toContain("pointer-events-none");
    expect(rail().className).toContain("pointer-events-auto");
    expect(handle()).toHaveAttribute("role", "slider");
    expect(fillHeight()).toBe("0%");
    expect(screen.getByTestId("erection-meter-back")).toHaveTextContent(
      /back to current mc/i,
    );
    expect(screen.getByTestId("erection-meter-back")).toBeDisabled();
  });

  it("fills to the live MC position and ignores scroll progress", () => {
    render(<ErectionMeter liveMc={400_000} />);
    const expected = clamp01(mcToProgress(400_000)) * 100;
    expect(expected).toBeGreaterThan(0);
    expect(expected).toBeLessThan(100);
    expect(Number.parseFloat(fillHeight())).toBeCloseTo(expected, 6);

    act(() => get().advance(0.9, 0.9));
    expect(Number.parseFloat(fillHeight())).toBeCloseTo(expected, 6);
    act(() => get().advance(0, 0));
    expect(Number.parseFloat(fillHeight())).toBeCloseTo(expected, 6);
  });

  it("follows a changing live MC", () => {
    const { rerender } = render(<ErectionMeter liveMc={100_000} />);
    const low = Number.parseFloat(fillHeight());
    rerender(<ErectionMeter liveMc={2_000_000} />);
    const high = Number.parseFloat(fillHeight());
    expect(high).toBeGreaterThan(low);
    expect(high).toBeLessThan(100);
  });

  it("clamps the fill to 0..100% for out-of-range or invalid caps", () => {
    const { rerender } = render(<ErectionMeter liveMc={50_000_000} />);
    expect(fillHeight()).toBe("100%");
    rerender(<ErectionMeter liveMc={-5} />);
    expect(fillHeight()).toBe("0%");
    rerender(<ErectionMeter liveMc={Number.NaN} />);
    expect(fillHeight()).toBe("0%");
    expect(screen.getByTestId("erection-meter-back")).toBeDisabled();
    rerender(<ErectionMeter liveMc={Number.POSITIVE_INFINITY} />);
    expect(fillHeight()).toBe("0%");
    expect(screen.getByTestId("erection-meter-back")).toBeDisabled();
  });
});

describe("ErectionMeter handle = scroll progress", () => {
  it("sits at the bottom at $0 and the top at $10M, following store progress", () => {
    render(<ErectionMeter liveMc={400_000} />);
    expect(handle().style.top).toBe("100%");
    expect(handle()).toHaveAttribute("aria-valuenow", "0");

    act(() => get().advance(0.5, 0.5));
    expect(handle().style.top).toBe("50%");
    expect(handle()).toHaveAttribute("aria-valuenow", "50");
    expect(handle()).toHaveAttribute(
      "aria-valuetext",
      formatMcFull(progressToMc(0.5)),
    );

    act(() => get().advance(1, 1));
    expect(handle().style.top).toBe("0%");
    expect(handle()).toHaveAttribute("aria-valuenow", "100");
  });

  it("never leaves the rail while overscrolling (progress is clamped before display)", () => {
    render(<ErectionMeter liveMc={400_000} />);
    act(() => {
      useAscensionStore.setState({ progress: 1.3, overscroll: 50 });
    });
    expect(handle().style.top).toBe("0%");
    act(() => {
      useAscensionStore.setState({ progress: -0.4, overscroll: -50 });
    });
    expect(handle().style.top).toBe("100%");
    expect(handle()).toHaveAttribute("aria-valuenow", "0");
  });
});

describe("ErectionMeter navigation through the scroll store", () => {
  it("clicking the rail sets the store target (not progress) from the pointer position", () => {
    render(<ErectionMeter liveMc={400_000} />);
    press(yFor(0.25));
    expect(get().target).toBeCloseTo(0.25, 10);
    expect(get().progress).toBe(0);
    expect(captured.has(1)).toBe(true);
    release();
    expect(captured.has(1)).toBe(false);
  });

  it("dragging scrubs the target continuously and stops after release", () => {
    render(<ErectionMeter liveMc={400_000} />);
    press(yFor(0.2));
    moveTo(yFor(0.5));
    expect(get().target).toBeCloseTo(0.5, 10);
    moveTo(yFor(0.8));
    expect(get().target).toBeCloseTo(0.8, 10);
    release();
    moveTo(yFor(0.1));
    expect(get().target).toBeCloseTo(0.8, 10);
  });

  it("does not steer on pointer move without a press, nor on a non-primary mouse button", () => {
    render(<ErectionMeter liveMc={400_000} />);
    moveTo(yFor(0.7));
    expect(get().target).toBe(0);
    press(yFor(0.7), { button: 2 });
    expect(get().target).toBe(0);
  });

  it("clamps drags above and below the rail into [0,1]", () => {
    render(<ErectionMeter liveMc={400_000} />);
    press(LANE_TOP - 500);
    expect(get().target).toBe(1);
    moveTo(LANE_TOP + LANE_HEIGHT + 500);
    expect(get().target).toBe(0);
  });

  it("BACK TO CURRENT MC sends the target to the live cap's timeline position", () => {
    render(<ErectionMeter liveMc={400_000} />);
    act(() => get().setTarget(0.95));
    fireEvent.click(screen.getByTestId("erection-meter-back"));
    expect(get().target).toBeCloseTo(mcToProgress(400_000), 10);
    expect(get().target).toBeLessThan(0.95);

    act(() => get().setTarget(0));
    fireEvent.click(screen.getByTestId("erection-meter-back"));
    expect(get().target).toBeCloseTo(mcToProgress(400_000), 10);
  });

  it("BACK TO CURRENT MC leaves the target alone when the cap is unknown", () => {
    render(<ErectionMeter liveMc={null} />);
    act(() => get().setTarget(0.4));
    fireEvent.click(screen.getByTestId("erection-meter-back"));
    expect(get().target).toBe(0.4);
  });

  it("keeps touch drags on the meter away from the window-level scroll engine", () => {
    render(<ErectionMeter liveMc={400_000} />);
    const seen: string[] = [];
    const on = (e: Event) => seen.push(e.type);
    window.addEventListener("touchstart", on);
    window.addEventListener("touchmove", on);
    try {
      fireEvent.touchStart(rail(), { touches: [{ clientY: 300 }] });
      fireEvent.touchMove(rail(), { touches: [{ clientY: 200 }] });
      expect(seen).toEqual([]);
      fireEvent.touchMove(document.body, { touches: [{ clientY: 200 }] });
      expect(seen).toEqual(["touchmove"]);
    } finally {
      window.removeEventListener("touchstart", on);
      window.removeEventListener("touchmove", on);
    }
  });
});

describe("meter visual settings", () => {
  it("defaults to thickness 6, handle 16, opacity 0.9, unfilled opacity 0.2 with their limits", () => {
    expect(VISUAL_DEFAULTS).toMatchObject({
      meterThickness: 6,
      meterHandleSize: 16,
      meterOpacity: 0.9,
      meterUnfilledOpacity: 0.2,
    });
    expect(VISUAL_SETTING_LIMITS.meterUnfilledOpacity).toEqual({
      min: 0,
      max: 1,
      step: 0.05,
    });
    expect(VISUAL_SETTING_LIMITS.meterThickness).toEqual({
      min: 3,
      max: 16,
      step: 1,
    });
    expect(VISUAL_SETTING_LIMITS.meterHandleSize).toEqual({
      min: 10,
      max: 36,
      step: 1,
    });
    expect(VISUAL_SETTING_LIMITS.meterOpacity).toEqual({
      min: 0.2,
      max: 1,
      step: 0.05,
    });
  });

  it("the meter renders with the current settings and updates live", () => {
    render(<ErectionMeter liveMc={400_000} />);
    expect(track()?.style.width).toBe("6px");
    expect(handle().style.width).toBe("16px");
    expect(handle().style.height).toBe("16px");
    expect(rail().parentElement?.style.opacity).toBe("0.9");
    expect(screen.getByTestId("erection-meter-track").style.opacity).toBe(
      "0.2",
    );

    act(() => {
      setVisualSetting("meterThickness", 12);
      setVisualSetting("meterHandleSize", 30);
      setVisualSetting("meterOpacity", 0.5);
      setVisualSetting("meterUnfilledOpacity", 0.6);
    });
    expect(track()?.style.width).toBe("12px");
    expect(handle().style.width).toBe("30px");
    expect(handle().style.height).toBe("30px");
    expect(rail().parentElement?.style.opacity).toBe("0.5");
    expect(screen.getByTestId("erection-meter-track").style.opacity).toBe(
      "0.6",
    );
    // The pink fill is unaffected by the unfilled-track opacity.
    expect(screen.getByTestId("erection-meter-fill").style.opacity).toBe("");
    // Navigation still maps the pointer onto the lane after resizing.
    press(yFor(0.5));
    expect(get().target).toBeCloseTo(0.5, 10);
  });

  it("clamps and snaps values into limits", () => {
    act(() => {
      setVisualSetting("meterThickness", 99);
      setVisualSetting("meterHandleSize", 1);
      setVisualSetting("meterOpacity", 0.02);
    });
    const s = useVisualSettings.getState();
    expect(s.meterThickness).toBe(16);
    expect(s.meterHandleSize).toBe(10);
    expect(s.meterOpacity).toBe(0.2);
    act(() => setVisualSetting("meterUnfilledOpacity", 4));
    expect(useVisualSettings.getState().meterUnfilledOpacity).toBe(1);
    act(() => setVisualSetting("meterUnfilledOpacity", -1));
    expect(useVisualSettings.getState().meterUnfilledOpacity).toBe(0);
  });

  it("persists to localStorage on change", () => {
    act(() => setVisualSetting("meterThickness", 9));
    const saved = JSON.parse(
      localStorage.getItem(VISUAL_STORAGE_KEY) ?? "null",
    );
    expect(saved).toMatchObject({
      meterThickness: 9,
      meterHandleSize: 16,
      meterOpacity: 0.9,
      meterUnfilledOpacity: 0.2,
    });
  });

  it("restores saved meter values on reload and tolerates a blob with no meter keys", async () => {
    localStorage.setItem(
      VISUAL_STORAGE_KEY,
      JSON.stringify({
        meterThickness: 11,
        meterHandleSize: 22,
        meterOpacity: 0.6,
      }),
    );
    vi.resetModules();
    let m = await import("../lib/debug/visualSettings");
    expect(m.useVisualSettings.getState()).toMatchObject({
      meterThickness: 11,
      meterHandleSize: 22,
      meterOpacity: 0.6,
    });

    localStorage.setItem(
      VISUAL_STORAGE_KEY,
      JSON.stringify({ chartLineWidth: 3 }),
    );
    vi.resetModules();
    m = await import("../lib/debug/visualSettings");
    expect(m.useVisualSettings.getState()).toMatchObject({
      chartLineWidth: 3,
      meterThickness: 6,
      meterHandleSize: 16,
      meterOpacity: 0.9,
      meterUnfilledOpacity: 0.2,
    });
  });
});

describe("DebugOverlay erection meter controls", () => {
  function renderOverlay() {
    return render(
      <DebugOverlay
        open
        snapshot={deriveAscension(0, 800)}
        target={0}
        onToggle={() => {}}
      />,
    );
  }

  it("lists the three meter sliders with their ranges and current values", () => {
    renderOverlay();
    const group = screen.getByTestId("debug-visual-erection-meter");
    expect(group).toHaveTextContent("Erection meter");
    const thickness = screen.getByTestId("debug-meter-thickness");
    const size = screen.getByTestId("debug-meter-handle-size");
    const opacity = screen.getByTestId("debug-meter-opacity");
    for (const el of [thickness, size, opacity]) {
      expect(group).toContainElement(el);
      expect(el).toHaveAttribute("type", "range");
    }
    expect(thickness).toHaveAttribute("min", "3");
    expect(thickness).toHaveAttribute("max", "16");
    expect(thickness).toHaveValue("6");
    expect(size).toHaveAttribute("min", "10");
    expect(size).toHaveAttribute("max", "36");
    expect(size).toHaveValue("16");
    expect(opacity).toHaveAttribute("min", "0.2");
    expect(opacity).toHaveAttribute("max", "1");
    expect(opacity).toHaveValue("0.9");
    const unfilled = screen.getByTestId("debug-meter-unfilled-opacity");
    expect(group).toContainElement(unfilled);
    expect(group).toHaveTextContent("Unfilled Track Opacity");
    expect(unfilled).toHaveAttribute("type", "range");
    expect(unfilled).toHaveAttribute("min", "0");
    expect(unfilled).toHaveAttribute("max", "1");
    expect(unfilled).toHaveValue("0.2");
  });

  it("the Unfilled Track Opacity slider changes the meter track live", () => {
    render(
      <>
        <DebugOverlay
          open
          snapshot={deriveAscension(0, 800)}
          target={0}
          onToggle={() => {}}
        />
        <ErectionMeter liveMc={400_000} />
      </>,
    );
    expect(screen.getByTestId("erection-meter-track").style.opacity).toBe(
      "0.2",
    );
    fireEvent.change(screen.getByTestId("debug-meter-unfilled-opacity"), {
      target: { value: "0.7" },
    });
    expect(screen.getByTestId("erection-meter-track").style.opacity).toBe(
      "0.7",
    );
  });

  it("moving a slider updates the settings store and persists it; Reset to Defaults restores and clears storage", () => {
    renderOverlay();
    fireEvent.change(screen.getByTestId("debug-meter-thickness"), {
      target: { value: "14" },
    });
    fireEvent.change(screen.getByTestId("debug-meter-handle-size"), {
      target: { value: "30" },
    });
    fireEvent.change(screen.getByTestId("debug-meter-opacity"), {
      target: { value: "0.5" },
    });
    expect(useVisualSettings.getState()).toMatchObject({
      meterThickness: 14,
      meterHandleSize: 30,
      meterOpacity: 0.5,
    });
    expect(screen.getByTestId("debug-meter-thickness")).toHaveValue("14");
    expect(
      JSON.parse(localStorage.getItem(VISUAL_STORAGE_KEY) ?? "null"),
    ).toMatchObject({
      meterThickness: 14,
      meterHandleSize: 30,
      meterOpacity: 0.5,
    });

    fireEvent.click(screen.getByTestId("debug-reset-visual"));
    expect(screen.getByTestId("debug-reset-visual")).toHaveTextContent(
      "Reset to Defaults",
    );
    expect(useVisualSettings.getState()).toMatchObject({
      meterThickness: 6,
      meterHandleSize: 16,
      meterOpacity: 0.9,
      meterUnfilledOpacity: 0.2,
    });
    expect(screen.getByTestId("debug-meter-thickness")).toHaveValue("6");
    expect(screen.getByTestId("debug-meter-opacity")).toHaveValue("0.9");
    expect(localStorage.getItem(VISUAL_STORAGE_KEY)).toBeNull();
  });

  it("keeps meter slider input from driving the scroll engine", () => {
    renderOverlay();
    const seen: string[] = [];
    const on = (e: Event) => seen.push(e.type);
    window.addEventListener("wheel", on);
    try {
      fireEvent.wheel(screen.getByTestId("debug-meter-opacity"), {
        deltaY: -200,
      });
      expect(seen).toEqual([]);
    } finally {
      window.removeEventListener("wheel", on);
    }
  });
});

describe("ErectionMeter on the Ascension page", () => {
  beforeAll(() => {
    installDomShims();
  });
  beforeEach(() => {
    resetInfra();
    installFakeClient(
      makeFakeClient({
        token: tokenJson("0.05"),
        ledger: { totalSupply: 800_000_000_000_000n, decimals: 8 },
      }),
    );
  });
  afterEach(() => {
    resetMarketStore();
  });

  it("mounts with the live market cap fill and is not moved by scrolling; BACK TO CURRENT MC navigates the real store", async () => {
    renderWithRouter(AscensionPage);
    await waitFor(
      () =>
        expect(screen.getByTestId("live-market-cap-value")).toHaveTextContent(
          "$400.0K",
        ),
      { timeout: 3000 },
    );
    const meter = await screen.findByTestId("erection-meter");
    expect(meter).toBeInTheDocument();

    const expected = () => clamp01(mcToProgress(400_000)) * 100;
    await waitFor(() =>
      expect(Number.parseFloat(fillHeight())).toBeCloseTo(expected(), 4),
    );
    expect(Number.parseFloat(fillHeight())).toBeGreaterThan(0);

    act(() => get().advance(0.9, 0.9));
    expect(Number.parseFloat(fillHeight())).toBeCloseTo(expected(), 4);
    expect(Number.parseFloat(handle().style.top)).toBeCloseTo(10, 6);

    act(() => get().setTarget(0.95));
    fireEvent.click(screen.getByTestId("erection-meter-back"));
    expect(get().target).toBeCloseTo(mcToProgress(400_000), 6);
  });

  it("keeps the barometer in the persistent HUD, outside the plane shift, on MISSION, THE ERECTION and PROFILE", async () => {
    renderWithRouter(AscensionPage);
    const hud = await screen.findByTestId("persistent-hud");
    const meter = await screen.findByTestId("erection-meter");
    for (const section of ["mission", "erection", "profile"] as const) {
      act(() => goToSection(section));
      await waitFor(() => expect(hud).toHaveAttribute("data-section", section));
      // Same DOM node, still inside the HUD container that no plane shift touches.
      expect(screen.getByTestId("erection-meter")).toBe(meter);
      expect(hud).toContainElement(meter);
      expect(meter).toBeVisible();
      expect(hud.style.transform).toBe("");
    }
    act(() => goToSection("erection"));
  });
});
