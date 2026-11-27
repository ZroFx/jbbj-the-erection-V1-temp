import "@testing-library/jest-dom/vitest";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { DebugOverlay } from "../components/ascension/DebugOverlay";
import { FinishPanel } from "../components/race/FinishPanel";
import { RaceEntry } from "../components/race/RaceEntry";
import { RaceHud } from "../components/race/RaceHud";
import { RaceLayer } from "../components/race/RaceLayer";
import { RacerSprite } from "../components/race/RacerSprite";
import { TrackMarkings } from "../components/race/TrackMarkings";
import { deriveAscension } from "../lib/ascension/scale";
import {
  RACE_DEFAULTS,
  RACE_SETTING_LIMITS,
  generateTrack,
  isRaceActive,
  resetRaceSettings,
  useRaceInput,
  useRaceLoop,
  useRaceSettings,
  useRaceStore,
} from "../lib/race";
import { installMatchMedia, resetAscensionStore } from "./testUtils";

/**
 * Component-level coverage (jsdom, real zustand stores, no backend): the
 * centre-plane entry, the finish panel and the debug window Race section.
 */

beforeEach(() => {
  installMatchMedia(false);
  resetAscensionStore();
  act(() => {
    useRaceStore.getState().exitRace();
    useRaceStore.setState({ personalBest: null });
    resetRaceSettings();
  });
});
afterEach(() => cleanup());

describe("RaceEntry (centre plane)", () => {
  it("shows a RACE NOW button with no tagline and no permanent controls hint", () => {
    render(<RaceEntry interactive />);
    expect(screen.getByRole("button", { name: /race now/i })).toBeEnabled();
    expect(screen.queryByTestId("race-tagline")).toBeNull();
    expect(screen.queryByTestId("race-controls-hint")).toBeNull();
    expect(screen.queryByText(/don't come second/i)).toBeNull();
    expect(screen.queryByText(/shift to boost/i)).toBeNull();
  });

  it("shows the personal best only when one exists", () => {
    render(<RaceEntry interactive />);
    expect(screen.queryByTestId("race-personal-best")).toBeNull();
    act(() => useRaceStore.setState({ personalBest: 62.5 }));
    expect(screen.getByTestId("race-personal-best")).toHaveTextContent(
      "1:02.50",
    );
  });

  it("RACE NOW starts the 3-2-1 countdown with no input and zero progress", () => {
    render(<RaceEntry interactive />);
    fireEvent.click(screen.getByRole("button", { name: /race now/i }));
    const s = useRaceStore.getState();
    expect(s.status).toBe("countdown");
    expect(s.countdown).toBe(3);
    expect(s.progress).toBe(0);
    expect(s.elapsed).toBe(0);
  });
});

describe("TrackMarkings (racing plane)", () => {
  it("draws no market-cap marker lines, labels or edge ticks", () => {
    const { container } = render(<TrackMarkings />);
    expect(screen.getByTestId("race.markings")).toBeEmptyDOMElement();
    expect(container.querySelector(".race-marker-wrap")).toBeNull();
    expect(container.querySelector(".race-tick-label")).toBeNull();
    expect(screen.queryByText(/\$\d/)).toBeNull();
  });
});

describe("FinishPanel", () => {
  function finishWith(time: number) {
    act(() => {
      const s = useRaceStore.getState();
      s.startRace();
      s.beginRacing();
      s.finish(time);
    });
  }

  it("shows the finish time, new personal best status, RACE AGAIN and Exit", () => {
    finishWith(75.25);
    render(<FinishPanel />);
    expect(screen.getByTestId("race.finish_time")).toHaveTextContent("1:15.25");
    expect(screen.getByTestId("race.new_best_badge")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /race again/i })).toBeVisible();
    expect(screen.getByRole("button", { name: /exit/i })).toBeVisible();
    localStorage.removeItem("jbbj.race.pb.v1");
  });

  it("shows the existing best instead of a badge when the time is slower", () => {
    act(() => useRaceStore.setState({ personalBest: 50 }));
    finishWith(80);
    render(<FinishPanel />);
    expect(screen.queryByTestId("race.new_best_badge")).toBeNull();
    expect(screen.getByTestId("race.personal_best")).toHaveTextContent(
      "0:50.00",
    );
  });

  it("RACE AGAIN starts a fresh race and Exit returns to idle", () => {
    finishWith(80);
    render(<FinishPanel />);
    fireEvent.click(screen.getByRole("button", { name: /race again/i }));
    expect(useRaceStore.getState().status).toBe("countdown");
    expect(useRaceStore.getState().progress).toBe(0);
    finishWith(81);
    fireEvent.click(screen.getByRole("button", { name: /exit/i }));
    expect(useRaceStore.getState().status).toBe("idle");
  });
});

describe("DebugOverlay Race section", () => {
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

  it("exposes the race controls and says changes apply on the next race", () => {
    renderOverlay();
    expect(screen.getByTestId("debug-race")).toBeInTheDocument();
    expect(screen.getByTestId("debug-race-note")).toHaveTextContent(
      /next race/i,
    );
    for (const id of [
      "debug-race-duration",
      "debug-race-acceleration",
      "debug-race-steering",
      "debug-race-drag",
      "debug-race-boost-strength",
      "debug-race-boost-regen",
      "debug-race-boost-drain",
      "debug-race-obstacle-density",
    ]) {
      expect(screen.getByTestId(id)).toBeInTheDocument();
    }
  });

  it("changes a setting (clamped) and persists it, then Reset restores defaults", () => {
    renderOverlay();
    fireEvent.change(screen.getByTestId("debug-race-drag"), {
      target: { value: "2" },
    });
    expect(useRaceSettings.getState().drag).toBe(2);
    expect(localStorage.getItem("jbbj.raceSettings.v1")).toContain('"drag":2');

    fireEvent.change(screen.getByTestId("debug-race-drag"), {
      target: { value: "99" },
    });
    expect(useRaceSettings.getState().drag).toBeLessThanOrEqual(
      RACE_SETTING_LIMITS.drag.max,
    );

    fireEvent.click(screen.getByTestId("debug-race-reset"));
    expect(useRaceSettings.getState().drag).toBe(RACE_DEFAULTS.drag);
    expect(localStorage.getItem("jbbj.raceSettings.v1")).toBeNull();
  });
});

describe("RacerSprite white look (jsdom, SVG fallback without WebGL)", () => {
  it("renders the player decorative and styled white with a subtle white glow, never red", () => {
    render(<RacerSprite k={1} />);
    const player = screen.getByTestId("race.player");
    expect(player).toHaveAttribute("aria-hidden", "true");
    const css = player.querySelector("style")?.textContent ?? "";
    // White (cream) halo and boost glow overrides are present.
    expect(css).toContain("--race-cream");
    expect(css).toMatch(/drop-shadow\(0 0 \d+px oklch\(var\(--race-cream\)/);
    // No red/hot tint is applied by the white override.
    expect(css).not.toContain("--race-hot");
    expect(css).not.toContain("--race-boost");
  });
});

describe("racing source and assets are preserved (unused by the visible UI)", () => {
  it("keeps the racing components and engine modules importable", () => {
    // The racing game is disabled in the UI, but its source stays in the
    // project for later reactivation.
    for (const component of [RaceEntry, RaceHud, RaceLayer, FinishPanel]) {
      expect(typeof component).toBe("function");
    }
    for (const hook of [useRaceLoop, useRaceInput]) {
      expect(typeof hook).toBe("function");
    }
    expect(typeof generateTrack).toBe("function");
    expect(typeof isRaceActive).toBe("function");
    expect(isRaceActive("idle")).toBe(false);
    expect(isRaceActive("racing")).toBe(true);
  });
});
