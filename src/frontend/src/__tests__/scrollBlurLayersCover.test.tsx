import "@testing-library/jest-dom/vitest";
import { QueryClientProvider } from "@tanstack/react-query";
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
import App from "../App";
import { ForegroundLayer } from "../components/ascension/ForegroundLayer";
import { TimelineLayer } from "../components/ascension/TimelineLayer";
import { milestoneEntries } from "../lib/ascension/challenges";
import { ASCENSION_CONFIG as C } from "../lib/ascension/config";
import {
  progressToParallaxOffset,
  progressToTimelineOffset,
} from "../lib/ascension/scale";
import { useAscensionStore } from "../lib/ascension/store";
import { goToSection } from "../lib/ui/spatialNavStore";
import {
  QueryWrapper,
  installDomShims,
  makeQueryClient,
  resetInfra,
} from "./mockInfra";
import {
  installMatchMedia,
  resetAscensionStore,
  resetSpatialNav,
  translateY,
} from "./testUtils";

vi.mock(
  "@caffeineai/core-infrastructure",
  async () => (await import("./mockInfra")).infraModule,
);

/**
 * Cover for the DOM layers that now move from the shared scroll snapshot via
 * refs (no props per frame) and for where the scroll blur is allowed to land.
 * Component/integration coverage in jsdom: it checks inline styles written by
 * the layers, not what a browser paints.
 */

const VH = 800;
const get = () => useAscensionStore.getState();
const noop = () => {};

beforeAll(() => {
  installMatchMedia(true); // the snapshot is written by hand below
  installDomShims();
});
beforeEach(() => {
  resetAscensionStore();
  resetSpatialNav();
  resetInfra();
});
afterEach(() => {
  cleanup();
  resetSpatialNav();
});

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

/** Every element carrying an inline CSS filter. */
function filtered(root: ParentNode = document): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>("*")).filter(
    (el) => el.style.filter !== "",
  );
}

function hasFilteredAncestorOrSelf(el: Element): boolean {
  for (let n: Element | null = el; n; n = n.parentElement) {
    if (n instanceof HTMLElement && n.style.filter !== "") return true;
  }
  return false;
}

describe("TimelineLayer follows the shared snapshot through refs", () => {
  it("takes only marker props and positions the track and markers from progress", () => {
    renderTimeline();
    const track = screen.getByTestId("timeline-track");
    expect(translateY(track)).toBeCloseTo(progressToTimelineOffset(0, VH), 3);

    act(() => get().advance(0.3, 0.3));
    expect(translateY(track)).toBeCloseTo(progressToTimelineOffset(0.3, VH), 3);

    act(() => get().advance(0.62, 0.7));
    expect(translateY(track)).toBeCloseTo(
      progressToTimelineOffset(0.62, VH),
      3,
    );
    // The markers share the very same translation as the decorative track.
    // (the last child of the horizontal drawer-shift wrapper).
    const markersWrap = screen
      .getByTestId("timeline-shift")
      .querySelector<HTMLElement>(":scope > div:last-child");
    expect(markersWrap).not.toBeNull();
    expect(translateY(markersWrap as HTMLElement)).toBeCloseTo(
      translateY(track),
      6,
    );
  });

  it("reveals the ruler over the first 5% of progress", () => {
    renderTimeline();
    const layer = screen.getByTestId("layer-timeline");
    expect(layer.style.visibility).toBe("hidden");
    act(() => get().advance(0.025, 0.025));
    expect(layer.style.visibility).toBe("visible");
    expect(Number(layer.style.opacity)).toBeCloseTo(0.5, 6);
    act(() => get().advance(0.3, 0.3));
    expect(Number(layer.style.opacity)).toBe(1);
  });
});

describe("the market-cap timeline is never blurred", () => {
  it("applies no filter at rest", () => {
    renderTimeline();
    act(() => get().advance(0.3, 0.3));
    expect(filtered()).toHaveLength(0);
  });

  it("applies no filter, SVG blur node or trail at any scroll speed or boost", () => {
    renderTimeline();
    const layer = screen.getByTestId("layer-timeline");
    const track = screen.getByTestId("timeline-track");

    // advance(progress, target, velocity, blur): from a gentle drift to the
    // fastest possible scroll, in both directions, with and without the boost.
    for (const [velocity, blur] of [
      [0.05, 0.1],
      [0.2, 0.5],
      [0.5, 1],
      [-0.5, 1],
    ] as const) {
      act(() => get().advance(0.3, 0.4, velocity, blur));
      expect(filtered()).toHaveLength(0);
      expect(hasFilteredAncestorOrSelf(track)).toBe(false);
    }
    act(() => get().setBlurBoost(6));
    act(() => get().advance(0.35, 0.4, 0.5, 1));
    expect(filtered()).toHaveLength(0);

    // Nothing in the layer defines or references a blur filter.
    expect(layer.querySelector("feGaussianBlur")).toBeNull();
    expect(document.querySelector("feGaussianBlur")).toBeNull();
    expect(document.getElementById("timeline-vertical-blur")).toBeNull();
    expect(screen.queryByTestId("timeline-streak")).toBeNull();
  });

  it("keeps rail, labels, the here-marker and every interactive marker sharp while scrolling fast", () => {
    renderTimeline();
    act(() => get().advance(0.3, 0.4, 0.5, 1));
    const buttons = screen
      .getByTestId("layer-timeline")
      .querySelectorAll("button");
    expect(buttons.length).toBeGreaterThan(0);
    for (const b of Array.from(buttons)) {
      expect(hasFilteredAncestorOrSelf(b)).toBe(false);
    }
    expect(
      hasFilteredAncestorOrSelf(screen.getByTestId("jbbj-here-marker")),
    ).toBe(false);
    expect(screen.queryByTestId("ath-tick")).toBeNull();
  });

  it("still follows the scroll while sharp (position is unaffected by removing the blur)", () => {
    renderTimeline();
    const track = screen.getByTestId("timeline-track");
    act(() => get().advance(0.62, 0.7, 0.5, 1));
    expect(translateY(track)).toBeCloseTo(
      progressToTimelineOffset(0.62, VH),
      3,
    );
    expect(filtered()).toHaveLength(0);
  });
});

describe("ForegroundLayer depth wrappers follow the snapshot through refs", () => {
  it("takes only viewportHeight and moves each depth at its parallax ratio", () => {
    // The near (hero) wrapper is pinned on the JBBJ tab, so use another tab.
    act(() => goToSection("mission"));
    render(<ForegroundLayer viewportHeight={VH} />);
    const fg = screen.getByTestId("layer-foreground");
    const depth = (id: string) =>
      fg.querySelector<HTMLElement>(`[data-depth="${id}"]`) as HTMLElement;
    const speeds = C.parallaxDepthSpeeds; // near, far, mid by index 2, 0, 1
    const max = Math.max(...speeds);

    act(() => get().advance(0.3, 0.3));
    const full = progressToParallaxOffset(0.3, VH, C.parallaxMultiplier);
    expect(translateY(depth("near"))).toBeCloseTo(full * (speeds[2] / max), 3);
    expect(translateY(depth("far"))).toBeCloseTo(full * (speeds[0] / max), 3);
    expect(translateY(depth("mid"))).toBeCloseTo(full * (speeds[1] / max), 3);

    // Follows the next snapshot, including a runtime parallax multiplier change.
    act(() => {
      useAscensionStore.setState({ parallaxMultiplier: 2 });
      get().advance(0.5, 0.5);
    });
    const full2 = progressToParallaxOffset(0.5, VH, 2);
    expect(translateY(depth("near"))).toBeCloseTo(full2 * (speeds[2] / max), 3);
    expect(translateY(depth("far"))).toBeCloseTo(full2 * (speeds[0] / max), 3);
  });

  it("never filters anything, whatever the blur amount", () => {
    render(<ForegroundLayer viewportHeight={VH} />);
    act(() => get().advance(0.3, 0.5, 0.4, 1));
    expect(filtered()).toHaveLength(0);
    expect(screen.getByTestId("hero-title")).toBeInTheDocument();
  });
});

describe("navigation, hero text and buttons stay sharp during fast scrolling", () => {
  it("never places nav, hero, HUD or any button under a filtered element", async () => {
    render(
      <QueryClientProvider client={makeQueryClient()}>
        <App />
      </QueryClientProvider>,
    );
    const nav = await screen.findByRole("navigation", { name: "Primary" });
    // The timeline is mounted on the ERECTION tab only.
    await screen.findByTestId("current-mc");
    act(() => goToSection("erection"));
    await screen.findByTestId("layer-timeline");
    // At rest nothing is filtered at all.
    expect(filtered()).toHaveLength(0);

    act(() => get().advance(0.4, 0.5, 0.4, 1));
    // Even at full blur nothing in the DOM carries a CSS filter: swimmer blur
    // lives in the WebGL shader and the timeline is never blurred.
    expect(filtered()).toHaveLength(0);

    const sharp: Element[] = [
      nav,
      document.body,
      screen.getByTestId("hero-title"),
      screen.getByTestId("hero-logo"),
      screen.getByTestId("layer-foreground"),
      screen.getByTestId("layer-foreground-far"),
      screen.getByTestId("layer-background"),
      ...Array.from(document.querySelectorAll("a, button")),
    ];
    expect(sharp.length).toBeGreaterThan(5);
    for (const el of sharp) {
      expect(hasFilteredAncestorOrSelf(el)).toBe(false);
    }
    expect(
      screen.getByTestId("timeline-track").closest("[style*='filter']"),
    ).toBeNull();
  });
});
