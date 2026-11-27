import "@testing-library/jest-dom/vitest";
import { act, cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { HeroBranding } from "../components/ascension/HeroBranding";
import { TimelineLayer } from "../components/ascension/TimelineLayer";
import {
  ASCENSION_CONFIG as C,
  TIMELINE_COLORS as TC,
} from "../lib/ascension/config";
import { mcToProgress, trackY } from "../lib/ascension/scale";
import { useSpatialNavStore } from "../lib/ui/spatialNavStore";
import { resetSpatialNav } from "./testUtils";

afterEach(() => {
  cleanup();
  resetSpatialNav();
});

const noop = () => {};

function renderTimeline(
  viewportHeight: number,
  currentMc?: number | null,
): void {
  render(
    <TimelineLayer
      viewportHeight={viewportHeight}
      entries={[]}
      selectedId={null}
      onSelect={noop}
      onKeyboardFocus={noop}
      currentMc={currentMc}
    />,
  );
}

const px = (el: HTMLElement, prop: "top" | "height"): number =>
  Number.parseFloat(el.style[prop]);

describe("hero logo image", () => {
  it("renders the title as a PNG logo image with the exact accessible name", () => {
    render(<HeroBranding progress={0} />);
    const title = screen.getByTestId("hero-title");
    expect(title).toHaveAccessibleName("JBBJ: THE ERECTION");

    const logo = within(title).getByRole("img", { name: "JBBJ: THE ERECTION" });
    expect(logo.tagName).toBe("IMG");
    expect(logo.getAttribute("src")).toMatch(/\.png$/i);
  });

  it("renders no scroll cue and no slogan next to the logo", () => {
    render(<HeroBranding progress={0} />);
    expect(screen.queryByTestId("hero-slogan")).toBeNull();
    expect(screen.queryByText("HOW HARD R U?")).toBeNull();
    // The tagline subtitle was intentionally removed from the hero.
    expect(screen.queryByTestId("hero-subtitle")).toBeNull();
    expect(screen.queryByTestId("ascend-cue")).toBeNull();
  });

  it("fades the logo out together with the hero root (non-JBBJ tabs)", () => {
    // The JBBJ tab ignores the scroll fade, so check it on another tab.
    act(() => useSpatialNavStore.getState().setSection("mission"));
    const { container, rerender } = render(<HeroBranding progress={0} />);
    const root = container.firstElementChild as HTMLElement;
    expect(Number(root.style.opacity)).toBe(1);
    // title and logo live under the one fading root.
    for (const id of ["hero-title", "hero-logo"]) {
      expect(root).toContainElement(screen.getByTestId(id));
    }

    rerender(<HeroBranding progress={0.025} />);
    expect(Number(root.style.opacity)).toBeCloseTo(0.5, 6);

    rerender(<HeroBranding progress={0.05} />);
    expect(Number(root.style.opacity)).toBe(0);
  });
});

describe("market-cap rail segments (live market cap)", () => {
  const LIVE_MC = 650_000;

  it("config keeps the $0..$10M scale", () => {
    expect(C.minMc).toBe(0);
    expect(C.maxMc).toBe(10_000_000);
  });

  it.each([600, 900])(
    "tiles the rail from $0 to $10M with a single boundary at the live market cap (viewport %ipx)",
    (vh) => {
      renderTimeline(vh, LIVE_MC);
      const current = screen.getByTestId("rail-segment-current");
      const top = screen.getByTestId("rail-segment-top");

      const yOf = (mc: number) => trackY(mcToProgress(mc), vh);
      const hereY = yOf(LIVE_MC);
      const bottomY = yOf(C.minMc); // $0
      const topY = yOf(C.maxMc); // $10M

      // $0 -> live MC
      expect(px(current, "top")).toBeCloseTo(hereY, 3);
      expect(px(current, "top") + px(current, "height")).toBeCloseTo(
        bottomY,
        3,
      );
      // live MC -> $10M
      expect(px(top, "top")).toBeCloseTo(topY, 3);
      expect(px(top, "top") + px(top, "height")).toBeCloseTo(hereY, 3);

      for (const seg of [current, top]) {
        expect(px(seg, "height")).toBeGreaterThan(0);
      }
      expect(px(current, "height") + px(top, "height")).toBeCloseTo(
        bottomY - topY,
        3,
      );
    },
  );

  it("has no ATH segment, ATH tick or demo-data pill, with or without a live value", () => {
    for (const mc of [LIVE_MC, null, undefined]) {
      renderTimeline(800, mc);
      expect(screen.queryByTestId("rail-segment-ath")).toBeNull();
      expect(screen.queryByTestId("ath-tick")).toBeNull();
      expect(screen.queryByTestId("demo-data-label")).toBeNull();
      expect(screen.queryByText(/ATH/)).toBeNull();
      expect(screen.queryByText(/demo data/i)).toBeNull();
      cleanup();
    }
  });

  it("colours the segments hot pink (below the live MC) and cream (above) from bottom to top", () => {
    renderTimeline(800, LIVE_MC);
    expect(screen.getByTestId("rail-segment-current")).toHaveStyle({
      backgroundColor: TC.hotPink,
    });
    expect(screen.getByTestId("rail-segment-top")).toHaveStyle({
      backgroundColor: TC.creamWhite,
    });
  });

  it("places the pink JBBJ-is-here marker at the live market cap with a formatted label", () => {
    renderTimeline(800, LIVE_MC);
    const marker = screen.getByTestId("jbbj-here-marker");
    expect(marker).toHaveTextContent(/JBBJ is here/i);
    expect(
      within(marker).queryByTestId("demo-data-label"),
    ).not.toBeInTheDocument();
    const hereY = Number.parseFloat(marker.style.top);
    expect(hereY).toBeCloseTo(trackY(mcToProgress(LIVE_MC), 800), 3);
    // Marker boundary matches the pink segment's top edge.
    expect(hereY).toBeCloseTo(
      px(screen.getByTestId("rail-segment-current"), "top"),
      3,
    );
    expect(screen.getByTestId("jbbj-here-label")).toHaveTextContent("$650.0K");
  });

  it("keeps the major ticks rendered alongside the new rail elements", () => {
    renderTimeline(800, LIVE_MC);
    expect(screen.getByTestId("tick-0")).toHaveTextContent("$0");
    expect(screen.getByTestId("tick-10000000")).toHaveTextContent("$10M");
  });
});
