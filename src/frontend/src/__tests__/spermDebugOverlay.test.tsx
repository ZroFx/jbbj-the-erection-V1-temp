import "@testing-library/jest-dom/vitest";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { DebugOverlay } from "../components/ascension/DebugOverlay";
import { deriveAscension } from "../lib/ascension/scale";
import { useSpermSettings } from "../lib/sperm/spermSettings";
import { installMatchMedia, resetAscensionStore } from "./testUtils";

beforeEach(() => {
  // The TEMPORARY DIAGNOSTICS section reads matchMedia, which jsdom lacks.
  installMatchMedia(false);
  resetAscensionStore();
  act(() => {
    useSpermSettings.getState().reset();
    useSpermSettings.getState().setReadouts({ far: 0, mid: 0, total: 0 }, 0);
  });
});
afterEach(() => cleanup());

function renderOverlay(open = true) {
  return render(
    <DebugOverlay
      open={open}
      snapshot={deriveAscension(0, 800)}
      target={0}
      onToggle={() => {}}
    />,
  );
}

function setSlider(testId: string, value: number) {
  fireEvent.change(screen.getByTestId(testId), {
    target: { value: String(value) },
  });
}

describe("DebugOverlay swimmer controls", () => {
  it("is absent from the swimmer section while closed", () => {
    renderOverlay(false);
    expect(screen.queryByTestId("debug-swimmers")).toBeNull();
  });

  it("exposes every swimmer control and readout when open", () => {
    renderOverlay();
    for (const id of [
      "debug-sperm-density",
      "debug-sperm-pop-far",
      "debug-sperm-pop-mid",
      "debug-sperm-speed",
      "debug-sperm-size",
      "debug-sperm-parallax",
      "debug-sperm-pause",
      "debug-sperm-reset",
      "debug-sperm-count",
      "debug-sperm-count-far",
      "debug-sperm-count-mid",
      "debug-sperm-fps",
    ]) {
      expect(screen.getByTestId(id)).toBeInTheDocument();
    }
    expect(screen.getByTestId("debug-sperm-density-value")).toHaveTextContent(
      "1.00",
    );
  });

  it("drives useSpermSettings from the sliders and echoes the value", () => {
    renderOverlay();
    setSlider("debug-sperm-density", 1.5);
    setSlider("debug-sperm-pop-far", 0.5);
    setSlider("debug-sperm-pop-mid", 1.25);
    setSlider("debug-sperm-speed", 2);
    setSlider("debug-sperm-size", 1.5);
    setSlider("debug-sperm-parallax", 0.5);
    const s = useSpermSettings.getState();
    expect(s.densityMultiplier).toBe(1.5);
    expect(s.populations).toEqual({ far: 0.5, mid: 1.25 });
    expect(s.swimSpeed).toBe(2);
    expect(s.sizeScale).toBe(1.5);
    expect(s.parallaxStrength).toBe(0.5);
    expect(screen.getByTestId("debug-sperm-density-value")).toHaveTextContent(
      "1.50",
    );
    expect(screen.getByTestId("debug-sperm-pop-mid-value")).toHaveTextContent(
      "1.25",
    );
    expect(screen.getByTestId("debug-sperm-parallax-value")).toHaveTextContent(
      "0.50",
    );
  });

  it("toggles pause and resets all tunables to defaults", async () => {
    const user = userEvent.setup();
    renderOverlay();
    const pause = screen.getByTestId("debug-sperm-pause");
    expect(pause).toHaveAttribute("aria-pressed", "false");
    await user.click(pause);
    expect(useSpermSettings.getState().paused).toBe(true);
    expect(pause).toHaveAttribute("aria-pressed", "true");
    expect(pause).toHaveTextContent("Resume");

    setSlider("debug-sperm-density", 0.3);
    setSlider("debug-sperm-pop-mid", 0.2);
    await user.click(screen.getByTestId("debug-sperm-reset"));
    const s = useSpermSettings.getState();
    expect(s.paused).toBe(false);
    expect(s.densityMultiplier).toBe(1);
    expect(s.populations).toEqual({ far: 1, mid: 0.7 });
    expect(s.swimSpeed).toBe(0.6);
    expect(screen.getByTestId("debug-sperm-pause")).toHaveTextContent("Pause");
  });

  it("shows the swimmer count (total and per layer) and FPS from the store", () => {
    renderOverlay();
    expect(screen.getByTestId("debug-sperm-count")).toHaveTextContent("0");
    act(() => {
      useSpermSettings
        .getState()
        .setReadouts({ far: 300, mid: 160, total: 460 }, 59.6);
    });
    expect(screen.getByTestId("debug-sperm-count")).toHaveTextContent("460");
    expect(screen.getByTestId("debug-sperm-count-far")).toHaveTextContent(
      "300",
    );
    expect(screen.getByTestId("debug-sperm-count-mid")).toHaveTextContent(
      "160",
    );
    expect(screen.queryByTestId("debug-sperm-count-near")).toBeNull();
    expect(screen.queryByTestId("debug-sperm-pop-near")).toBeNull();
    expect(screen.getByTestId("debug-sperm-fps")).toHaveTextContent("60");
  });

  it("keeps the existing ascension readouts and parallax slider working", () => {
    renderOverlay();
    expect(screen.getByTestId("debug-progress")).toHaveTextContent("0.0000");
    expect(screen.getByTestId("debug-mc")).toHaveTextContent("$0");
    expect(screen.getByTestId("debug-parallax-multiplier")).toBeInTheDocument();
  });
});
