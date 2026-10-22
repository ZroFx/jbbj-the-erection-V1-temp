import "@testing-library/jest-dom/vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { TimelineLayer } from "../components/ascension/TimelineLayer";
import { milestoneEntries } from "../lib/ascension/challenges";
import { MAJOR_TICKS } from "../lib/ascension/config";
import {
  formatMcShort,
  progressToTimelineOffset,
} from "../lib/ascension/scale";
import { useAscensionStore } from "../lib/ascension/store";
import { QueryWrapper, installDomShims, resetInfra } from "./mockInfra";
import {
  installMatchMedia,
  resetAscensionStore,
  translateY,
} from "./testUtils";

// The timeline cards now carry admin Edit/Delete controls (useIsAdmin ->
// useActor), so they need the infra mock and a QueryClient.
vi.mock(
  "@caffeineai/core-infrastructure",
  async () => (await import("./mockInfra")).infraModule,
);

/**
 * Characterization of the market-cap timeline that must survive the change
 * "scroll motion blur applies only to swimmers". It deliberately says nothing
 * about whether a filter exists on the timeline (that is the behavior being
 * changed): it pins what the timeline still contains and how it moves while the
 * page scrolls fast, and that interactive markers are never filtered.
 * Component/integration coverage in jsdom; nothing here is a browser paint.
 */

const VH = 800;
const get = () => useAscensionStore.getState();
const noop = () => {};

beforeAll(() => {
  installMatchMedia(true);
  installDomShims();
});
beforeEach(() => {
  resetAscensionStore();
  resetInfra();
});
afterEach(() => cleanup());

function renderTimeline() {
  return render(
    <TimelineLayer
      viewportHeight={VH}
      entries={milestoneEntries}
      selectedId={null}
      onSelect={noop}
      onKeyboardFocus={noop}
    />,
    { wrapper: QueryWrapper },
  );
}

function hasFilteredAncestorOrSelf(el: Element): boolean {
  for (let n: Element | null = el; n; n = n.parentElement) {
    if (n instanceof HTMLElement && n.style.filter !== "") return true;
  }
  return false;
}

/** Everything the timeline shows, by stable test id / visible text. */
function contentSnapshot() {
  return {
    rails: ["rail-segment-current", "rail-segment-top"].map(
      (id) => screen.queryByTestId(id) !== null,
    ),
    ticks: MAJOR_TICKS.map((mc) => screen.queryByTestId(`tick-${mc}`) !== null),
    here: screen.queryByTestId("jbbj-here-marker") !== null,
    hereLabel: screen.queryByTestId("jbbj-here-label")?.textContent,
    buttons: screen.getByTestId("layer-timeline").querySelectorAll("button")
      .length,
  };
}

describe("timeline content is intact whatever the scroll speed", () => {
  it("shows the rail, every major tick label, the current-level indicator and the milestone markers (no ATH tick, no demo pill)", () => {
    renderTimeline();
    act(() => get().advance(0.3, 0.3));

    for (const id of [
      "rail-segment-current",
      "rail-segment-top",
      "jbbj-here-marker",
    ]) {
      expect(screen.getByTestId(id)).toBeInTheDocument();
    }
    for (const id of ["rail-segment-ath", "ath-tick", "demo-data-label"]) {
      expect(screen.queryByTestId(id)).toBeNull();
    }
    for (const mc of MAJOR_TICKS) {
      expect(screen.getByTestId(`tick-${mc}`)).toHaveTextContent(
        formatMcShort(mc),
      );
    }
    expect(screen.getByTestId("jbbj-here-marker")).toHaveTextContent(
      "JBBJ is here",
    );
    expect(
      screen.getByTestId("layer-timeline").querySelectorAll("button").length,
    ).toBeGreaterThan(0);
  });

  it("renders the same content at rest and during a fast scroll", () => {
    renderTimeline();
    act(() => get().advance(0.3, 0.3));
    const atRest = contentSnapshot();

    act(() => get().advance(0.45, 0.6, 0.9, 1));
    expect(contentSnapshot()).toEqual(atRest);

    act(() => get().advance(0.2, 0.1, -0.9, 1));
    expect(contentSnapshot()).toEqual(atRest);
  });

  it("moves the track and the markers together from progress alone, independent of velocity and blur", () => {
    renderTimeline();
    const track = screen.getByTestId("timeline-track");
    const markersWrap = screen
      .getByTestId("timeline-shift")
      .querySelector<HTMLElement>(":scope > div:last-child") as HTMLElement;

    act(() => get().advance(0.4, 0.4));
    const resting = translateY(track);
    expect(resting).toBeCloseTo(progressToTimelineOffset(0.4, VH), 3);

    // Same progress with a high velocity and full blur: identical placement.
    act(() => get().advance(0.4, 0.8, 1, 1));
    expect(translateY(track)).toBeCloseTo(resting, 6);
    expect(translateY(markersWrap)).toBeCloseTo(resting, 6);
  });

  it("never places an interactive marker button or the current-level indicator inside a filtered ancestor", () => {
    renderTimeline();
    act(() => get().advance(0.4, 0.5, 0.9, 1));
    const buttons = Array.from(
      screen.getByTestId("layer-timeline").querySelectorAll("button"),
    );
    expect(buttons.length).toBeGreaterThan(0);
    for (const b of buttons) expect(hasFilteredAncestorOrSelf(b)).toBe(false);
    expect(
      hasFilteredAncestorOrSelf(screen.getByTestId("layer-timeline")),
    ).toBe(false);
  });

  it("keeps the reveal over the first 5% of progress regardless of blur", () => {
    renderTimeline();
    const layer = screen.getByTestId("layer-timeline");
    expect(layer.style.visibility).toBe("hidden");
    act(() => get().advance(0.025, 0.025, 0.5, 1));
    expect(layer.style.visibility).toBe("visible");
    expect(Number(layer.style.opacity)).toBeCloseTo(0.5, 6);
    act(() => get().advance(0.3, 0.3, 0.5, 1));
    expect(Number(layer.style.opacity)).toBe(1);
  });
});
