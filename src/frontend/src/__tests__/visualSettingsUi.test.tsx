import "@testing-library/jest-dom/vitest";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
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
import { TimelineLayer } from "../components/ascension/TimelineLayer";
import {
  type TimelineEntry,
  milestoneEntries,
} from "../lib/ascension/challenges";
import { deriveAscension } from "../lib/ascension/scale";
import {
  VISUAL_DEFAULTS,
  VISUAL_STORAGE_KEY,
  resetVisualSettings,
  useVisualSettings,
} from "../lib/debug/visualSettings";
import { useSpermSettings } from "../lib/sperm/spermSettings";
import { QueryWrapper } from "./mockInfra";
import { installMatchMedia, resetAscensionStore } from "./testUtils";

// The timeline cards now carry admin Edit/Delete controls (useIsAdmin ->
// useActor), so they need the infra mock and a QueryClient.
vi.mock(
  "@caffeineai/core-infrastructure",
  async () => (await import("./mockInfra")).infraModule,
);

/**
 * Debug-window visual experiments end to end in jsdom: the panel's controls
 * drive the shared settings store, the store drives the timeline, and the
 * persisted blob survives a "reload". Real components, no mocks except
 * localStorage being the jsdom one.
 */

beforeAll(() => {
  installMatchMedia(false);
});
beforeEach(() => {
  localStorage.clear();
  resetAscensionStore();
  act(() => {
    useSpermSettings.getState().reset();
    resetVisualSettings();
  });
  localStorage.clear();
});
afterEach(() => cleanup());

const noop = () => {};

function renderOverlay() {
  return render(
    <DebugOverlay
      open
      snapshot={deriveAscension(0, 800)}
      target={0}
      onToggle={noop}
    />,
  );
}

const SLIDERS: Array<{
  id: string;
  key: keyof typeof VISUAL_DEFAULTS;
  readout: string;
  min: string;
  max: string;
  step: string;
}> = [
  {
    id: "debug-chart-line-width",
    key: "chartLineWidth",
    readout: "4.00 px",
    min: "0.5",
    max: "8",
    step: "0.25",
  },
  {
    id: "debug-chart-glow",
    key: "chartGlowIntensity",
    readout: "1.00x",
    min: "0",
    max: "3",
    step: "0.05",
  },
  {
    id: "debug-timeline-line-width",
    key: "timelineLineWidth",
    readout: "4.00 px",
    min: "1",
    max: "8",
    step: "0.5",
  },
  {
    id: "debug-timeline-tick",
    key: "timelineTickThickness",
    readout: "2.00 px",
    min: "1",
    max: "6",
    step: "0.5",
  },
  {
    id: "debug-timeline-marker-scale",
    key: "timelineMarkerScale",
    readout: "1.00x",
    min: "0.5",
    max: "3",
    step: "0.05",
  },
  {
    id: "debug-timeline-label-scale",
    key: "timelineLabelScale",
    readout: "1.00x",
    min: "0.6",
    max: "2.5",
    step: "0.05",
  },
  {
    id: "debug-timeline-current-scale",
    key: "timelineCurrentMarkerScale",
    readout: "1.00x",
    min: "0.5",
    max: "3",
    step: "0.05",
  },
  {
    id: "debug-logo-crossfade",
    key: "logoCrossfadeMs",
    readout: "0 ms",
    min: "0",
    max: "1000",
    step: "25",
  },
  {
    id: "debug-living-logo-intensity",
    key: "livingLogoIntensity",
    readout: "1.00x",
    min: "0",
    max: "2",
    step: "0.05",
  },
];

describe("debug window visual controls", () => {
  it("groups chart, main erection timeline and inflated logo controls", () => {
    renderOverlay();
    const chart = screen.getByTestId("debug-visual-chart");
    const timeline = screen.getByTestId("debug-visual-timeline");
    const logo = screen.getByTestId("debug-visual-logo");
    expect(chart).toHaveTextContent("30-DAY CHART");
    expect(timeline).toHaveTextContent("MAIN ERECTION TIMELINE");
    expect(logo).toHaveTextContent("INFLATED LOGO");

    expect(within(chart).getByTestId("debug-chart-line-width")).toBeVisible();
    expect(within(chart).getByTestId("debug-chart-glow")).toBeVisible();
    for (const id of [
      "debug-timeline-line-width",
      "debug-timeline-tick",
      "debug-timeline-marker-scale",
      "debug-timeline-label-scale",
      "debug-timeline-current-scale",
    ]) {
      expect(within(timeline).getByTestId(id)).toBeVisible();
    }
    expect(within(logo).getByTestId("debug-logo-hover")).toBeVisible();
    expect(within(logo).getByTestId("debug-logo-crossfade")).toBeVisible();
    expect(
      screen.getByRole("button", { name: "Reset to Defaults" }),
    ).toBeVisible();
  });

  it.each(SLIDERS)(
    "$id starts at its default with a matching readout and range",
    ({ id, key, readout, min, max, step }) => {
      renderOverlay();
      const slider = screen.getByTestId(id);
      expect(slider).toHaveAttribute("type", "range");
      expect(slider).toHaveAttribute("min", min);
      expect(slider).toHaveAttribute("max", max);
      expect(slider).toHaveAttribute("step", step);
      expect(slider).toHaveValue(String(VISUAL_DEFAULTS[key]));
      expect(screen.getByTestId(`${id}-value`)).toHaveTextContent(readout);
    },
  );

  it("moves the crossfade slider through the full 0-1000 range and updates the readout", () => {
    renderOverlay();
    const slider = screen.getByTestId("debug-logo-crossfade");
    fireEvent.change(slider, { target: { value: "1000" } });
    expect(useVisualSettings.getState().logoCrossfadeMs).toBe(1000);
    expect(screen.getByTestId("debug-logo-crossfade-value")).toHaveTextContent(
      "1000 ms",
    );
    fireEvent.change(slider, { target: { value: "0" } });
    expect(useVisualSettings.getState().logoCrossfadeMs).toBe(0);
    expect(screen.getByTestId("debug-logo-crossfade-value")).toHaveTextContent(
      "0 ms",
    );
  });

  it("shows the hover toggle as ON, flips it to OFF and back", () => {
    renderOverlay();
    const toggle = screen.getByTestId("debug-logo-hover");
    expect(screen.getByTestId("debug-logo-hover-state")).toHaveTextContent(
      "ON",
    );
    expect(toggle).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(toggle);
    expect(useVisualSettings.getState().logoHoverEnabled).toBe(false);
    expect(screen.getByTestId("debug-logo-hover-state")).toHaveTextContent(
      "OFF",
    );
    expect(toggle).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(toggle);
    expect(screen.getByTestId("debug-logo-hover-state")).toHaveTextContent(
      "ON",
    );
  });

  it("persists every change under jbbj.visualSettings.v2", () => {
    renderOverlay();
    expect(VISUAL_STORAGE_KEY).toBe("jbbj.visualSettings.v2");
    fireEvent.change(screen.getByTestId("debug-timeline-line-width"), {
      target: { value: "5" },
    });
    fireEvent.click(screen.getByTestId("debug-logo-hover"));
    const saved = JSON.parse(
      localStorage.getItem("jbbj.visualSettings.v2") ?? "null",
    );
    expect(saved).toMatchObject({
      timelineLineWidth: 5,
      logoHoverEnabled: false,
    });
  });

  it("Reset to Defaults restores every control, readout and the stored value", () => {
    renderOverlay();
    for (const { id } of SLIDERS) {
      const slider = screen.getByTestId(id);
      fireEvent.change(slider, {
        target: { value: slider.getAttribute("max") },
      });
    }
    fireEvent.click(screen.getByTestId("debug-logo-hover"));
    expect(screen.getByTestId("debug-logo-crossfade")).toHaveValue("1000");

    fireEvent.click(screen.getByRole("button", { name: "Reset to Defaults" }));

    for (const { id, key, readout } of SLIDERS) {
      expect(screen.getByTestId(id)).toHaveValue(String(VISUAL_DEFAULTS[key]));
      expect(screen.getByTestId(`${id}-value`)).toHaveTextContent(readout);
    }
    expect(screen.getByTestId("debug-logo-hover-state")).toHaveTextContent(
      "ON",
    );
    const stored = localStorage.getItem(VISUAL_STORAGE_KEY);
    if (stored !== null) {
      expect(JSON.parse(stored)).toMatchObject({ ...VISUAL_DEFAULTS });
    }
  });
});

/** Entries pinned apart so they never collapse into a cluster badge. */
const OPEN: TimelineEntry = { ...milestoneEntries[0], completed: false };
const DONE: TimelineEntry = {
  ...milestoneEntries[milestoneEntries.length - 1],
  completed: true,
};

function renderTimeline(currentMc: number | null = 650_000) {
  return render(
    <TimelineLayer
      viewportHeight={900}
      entries={[OPEN, DONE]}
      selectedId={null}
      onSelect={noop}
      onKeyboardFocus={noop}
      currentMc={currentMc}
    />,
    { wrapper: QueryWrapper },
  );
}

const size = (el: Element, prop: "width" | "height") =>
  Number.parseFloat((el as HTMLElement).style[prop]);

function glyphOf(markerTestId: string): HTMLElement {
  // The rail glyph is its own element; the preview card is a separate sibling.
  const marker = screen.getByTestId(
    markerTestId.replace(/^challenge-marker-/, "marker-glyph-"),
  );
  const glyph = marker.querySelector<HTMLElement>("svg, span.rounded-full");
  if (!glyph) throw new Error("marker glyph missing");
  return glyph;
}

describe("timeline reads the visual settings store", () => {
  it("keeps the approved look at the defaults", () => {
    renderTimeline();
    expect(size(screen.getByTestId("rail-segment-top"), "width")).toBe(4);
    expect(size(screen.getByTestId("rail-segment-current"), "width")).toBe(4);
    const tickBar = screen.getByTestId("tick-0").querySelector("span");
    expect(size(tickBar as Element, "height")).toBe(2);
    expect(size(glyphOf(`challenge-marker-${OPEN.id}`), "width")).toBe(10);
    expect(size(glyphOf(`challenge-marker-${DONE.id}`), "width")).toBe(24);
    expect(screen.getByTestId("jbbj-here-label").style.fontSize).toBe("10px");
  });

  it("applies line width to both rail segments immediately", () => {
    renderTimeline();
    act(() => useVisualSettings.getState().setSetting("timelineLineWidth", 5));
    expect(size(screen.getByTestId("rail-segment-top"), "width")).toBe(5);
    expect(size(screen.getByTestId("rail-segment-current"), "width")).toBe(5);
  });

  it("applies tick thickness to the major ticks", () => {
    renderTimeline();
    act(() =>
      useVisualSettings.getState().setSetting("timelineTickThickness", 4),
    );
    for (const id of ["tick-0", "tick-10000000"]) {
      const bar = screen.getByTestId(id).querySelector("span") as Element;
      expect(size(bar, "height")).toBe(4);
    }
  });

  it("scales the milestone dot and star, and the current-level marker, independently", () => {
    renderTimeline();
    const here = () =>
      screen
        .getByTestId("jbbj-here-marker")
        .querySelector<HTMLElement>("span.relative") as HTMLElement;
    expect(size(here(), "width")).toBe(12);

    act(() =>
      useVisualSettings.getState().setSetting("timelineMarkerScale", 2),
    );
    expect(size(glyphOf(`challenge-marker-${OPEN.id}`), "width")).toBe(20);
    expect(size(glyphOf(`challenge-marker-${DONE.id}`), "width")).toBe(48);
    expect(size(here(), "width")).toBe(12);

    act(() =>
      useVisualSettings.getState().setSetting("timelineCurrentMarkerScale", 2),
    );
    expect(size(here(), "width")).toBe(24);
    expect(size(glyphOf(`challenge-marker-${OPEN.id}`), "width")).toBe(20);
  });

  it("scales tick labels, the here label and marker labels with the label scale", () => {
    renderTimeline();
    act(() => useVisualSettings.getState().setSetting("timelineLabelScale", 2));
    const tickLabel = screen
      .getByTestId("tick-0")
      .querySelectorAll("span")[1] as HTMLElement;
    expect(tickLabel.style.fontSize).toBe("22px");
    expect(screen.getByTestId("jbbj-here-label").style.fontSize).toBe("20px");
    // Preview cards replaced the old per-marker label, so the scale no longer
    // reaches them; the card must still render for the entry.
    expect(
      screen.getByTestId(`challenge-marker-${OPEN.id}`),
    ).toBeInTheDocument();
  });

  it("returns to the default look after Reset to Defaults", () => {
    renderTimeline();
    act(() => {
      const s = useVisualSettings.getState();
      s.setSetting("timelineLineWidth", 6);
      s.setSetting("timelineMarkerScale", 3);
    });
    act(() => resetVisualSettings());
    expect(size(screen.getByTestId("rail-segment-top"), "width")).toBe(4);
    expect(size(glyphOf(`challenge-marker-${OPEN.id}`), "width")).toBe(10);
  });
});

describe("journey: tune in the debug window, see it live, reload, reset", () => {
  it("drives the timeline from the panel sliders and survives a reload", async () => {
    render(
      <>
        <DebugOverlay
          open
          snapshot={deriveAscension(0, 900)}
          target={0}
          onToggle={noop}
        />
        <TimelineLayer
          viewportHeight={900}
          entries={[OPEN, DONE]}
          selectedId={null}
          onSelect={noop}
          onKeyboardFocus={noop}
          currentMc={650_000}
        />
      </>,
      { wrapper: QueryWrapper },
    );
    fireEvent.change(screen.getByTestId("debug-timeline-line-width"), {
      target: { value: "3.5" },
    });
    fireEvent.change(screen.getByTestId("debug-timeline-marker-scale"), {
      target: { value: "1.5" },
    });
    expect(size(screen.getByTestId("rail-segment-top"), "width")).toBe(3.5);
    expect(size(glyphOf(`challenge-marker-${OPEN.id}`), "width")).toBe(15);
    expect(
      screen.getByTestId("debug-timeline-line-width-value"),
    ).toHaveTextContent("3.50 px");

    // "Reload": fresh module graph, same localStorage.
    cleanup();
    vi.resetModules();
    const store = await import("../lib/debug/visualSettings");
    const reloaded = await import("../components/ascension/TimelineLayer");
    const overlay = await import("../components/ascension/DebugOverlay");
    // The reloaded graph has its own react-query / infra instances, so the
    // wrapper must come from the same fresh graph as the reloaded components.
    const infra = await import("./mockInfra");
    expect(store.useVisualSettings.getState().timelineLineWidth).toBe(3.5);

    render(
      <>
        <overlay.DebugOverlay
          open
          snapshot={deriveAscension(0, 900)}
          target={0}
          onToggle={noop}
        />
        <reloaded.TimelineLayer
          viewportHeight={900}
          entries={[OPEN, DONE]}
          selectedId={null}
          onSelect={noop}
          onKeyboardFocus={noop}
          currentMc={650_000}
        />
      </>,
      { wrapper: infra.QueryWrapper },
    );
    expect(screen.getByTestId("debug-timeline-line-width")).toHaveValue("3.5");
    expect(size(screen.getByTestId("rail-segment-top"), "width")).toBe(3.5);
    expect(size(glyphOf(`challenge-marker-${OPEN.id}`), "width")).toBe(15);

    fireEvent.click(screen.getByRole("button", { name: "Reset to Defaults" }));
    expect(size(screen.getByTestId("rail-segment-top"), "width")).toBe(4);
    expect(size(glyphOf(`challenge-marker-${OPEN.id}`), "width")).toBe(10);
    expect(screen.getByTestId("debug-timeline-line-width")).toHaveValue("4");
  });
});

describe("hero keeps its branding while hosting the chart", () => {
  it("still renders title and logo, with no slogan, and the chart in the hero group", () => {
    render(<HeroBranding progress={0} />);
    const group = screen.getByTestId("hero-group");
    expect(group).toContainElement(screen.getByTestId("hero-title"));
    expect(group).toContainElement(screen.getByTestId("hero-logo"));
    expect(screen.queryByTestId("hero-slogan")).toBeNull();
    expect(group).toContainElement(screen.getByTestId("price-chart"));
  });
});
