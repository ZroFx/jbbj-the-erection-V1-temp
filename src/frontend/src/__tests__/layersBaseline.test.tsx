import "@testing-library/jest-dom/vitest";
import { act, cleanup, screen, within } from "@testing-library/react";
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { CHALLENGES } from "../lib/ascension/challenges";
import { MAJOR_TICKS } from "../lib/ascension/config";
import {
  deriveAscension,
  formatMcFull,
  mcToProgress,
  trackY,
} from "../lib/ascension/scale";
import { useAscensionStore } from "../lib/ascension/store";
import { goToSection } from "../lib/ui/spatialNavStore";
import AscensionPage from "../pages/Ascension";
import TimelineHarness from "./TimelineHarness";
import { installDomShims, renderWithRouter, resetInfra } from "./mockInfra";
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

beforeAll(() => {
  installMatchMedia(true);
  installDomShims();
});
beforeEach(() => {
  resetAscensionStore();
  resetInfra();
  resetSpatialNav();
});
afterEach(() => {
  cleanup();
  resetSpatialNav();
});

async function renderAscension() {
  renderWithRouter(AscensionPage);
  await screen.findByTestId("layer-foreground");
}

/** The original timeline lives on the ERECTION tab, not on JBBJ. */
async function renderMission() {
  await renderAscension();
  act(() => goToSection("erection"));
  await screen.findByTestId("layer-timeline");
}

const yFor = (mc: number) => trackY(mcToProgress(mc), window.innerHeight);

function setProgress(p: number) {
  act(() => {
    useAscensionStore.setState({ target: p, progress: p });
  });
}

/**
 * Every vertically scrolled parallax depth wrapper inside the foreground layer
 * (the hero viewport inside them only carries the horizontal drawer offset).
 */
function foregroundMovers(): HTMLElement[] {
  return Array.from(
    screen
      .getByTestId("layer-foreground")
      .querySelectorAll<HTMLElement>('[data-depth][style*="translate3d"]'),
  );
}

describe("shared scale mapping across timeline elements (characterized baseline)", () => {
  it("positions every major tick through the same MC → track mapping", async () => {
    await renderMission();
    for (const mc of MAJOR_TICKS) {
      const tick = screen.getByTestId(`tick-${mc}`);
      expect(Number.parseFloat(tick.style.top)).toBeCloseTo(yFor(mc), 3);
    }
  });

  it("positions the JBBJ IS HERE marker and milestone markers through that same mapping", async () => {
    // Markers no longer mount on the centre plane; the reused TimelineLayer
    // still maps them through the shared scale (harness composition).
    renderWithRouter(TimelineHarness);
    // The rail glyph sits at the exact milestone y; its preview card may be
    // displaced to avoid overlaps.
    for (const c of CHALLENGES) {
      const glyph = await screen.findByTestId(`marker-glyph-${c.id}`);
      expect(Number.parseFloat(glyph.style.top)).toBeCloseTo(yFor(c.mc), 3);
    }
  });

  it("keeps all six demo milestones on the timeline", async () => {
    renderWithRouter(TimelineHarness);
    for (const c of CHALLENGES) {
      expect(
        await screen.findByTestId(`challenge-marker-${c.id}`),
      ).toBeInTheDocument();
    }
    expect(
      screen.queryByRole("button", { name: /challenges near/i }),
    ).toBeNull();
    expect(screen.getByTestId("tick-0")).toHaveTextContent("$0");
    expect(screen.getByTestId("tick-10000000")).toHaveTextContent("$10M");
  });
});

describe("one scroll-progress controller drives all three layers (characterized baseline)", () => {
  it("renders the three layers with Layer 1 never transformed", async () => {
    await renderMission();
    const bg = screen.getByTestId("layer-background");
    const bgBefore = bg.style.transform;
    expect(bgBefore).toBe("");
    setProgress(0.6);
    expect(bg.style.transform).toBe("");
    expect(screen.getByTestId("layer-timeline")).toBeInTheDocument();
    expect(screen.getByTestId("layer-foreground")).toBeInTheDocument();
  });

  it("derives frame, timeline offset, foreground offset and readouts from the store's progress alone", async () => {
    await renderMission();
    const vh = window.innerHeight;
    const track = screen.getByTestId("timeline-track");
    const t0 = translateY(track);

    setProgress(0.4);
    const snap = deriveAscension(0.4, vh);

    // Layer 1: the live MC reading follows the shared snapshot.
    expect(screen.getByTestId("current-mc")).toHaveTextContent(
      formatMcFull(snap.mc),
    );
    // Layer 2: position follows the shared snapshot.
    expect(translateY(track)).toBeCloseTo(snap.timelineOffset, 3);
    expect(translateY(track)).toBeGreaterThan(t0);
    // Layer 3: something in the foreground moved down with progress.
    const movers = foregroundMovers();
    expect(movers.length).toBeGreaterThan(0);
    expect(Math.max(...movers.map(translateY))).toBeGreaterThan(0);
  });

  it("returns every layer to its start state when progress returns to 0", async () => {
    await renderMission();
    const track = screen.getByTestId("timeline-track");
    const t0 = translateY(track);
    const f0 = foregroundMovers().map(translateY);

    setProgress(0.8);
    expect(translateY(track)).not.toBe(t0);

    setProgress(0);
    expect(translateY(track)).toBeCloseTo(t0, 6);
    expect(foregroundMovers().map(translateY)).toEqual(f0);
    expect(screen.getByTestId("current-mc")).toHaveTextContent("$0");
  });

  it("keeps the foreground out of the way of input", async () => {
    await renderAscension();
    expect(screen.getByTestId("layer-foreground")).toHaveClass(
      "pointer-events-none",
    );
    expect(screen.getByTestId("layer-background")).toHaveClass(
      "pointer-events-none",
    );
  });
});

describe("hero branding survives the homepage rework (characterized baseline)", () => {
  it("keeps the title and logo in the foreground without a slogan", async () => {
    await renderAscension();
    const fg = screen.getByTestId("layer-foreground");
    expect(within(fg).getByTestId("hero-title")).toBeInTheDocument();
    expect(within(fg).getByTestId("hero-logo")).toBeInTheDocument();
    // The standalone HOW HARD R U? slogan moved to the MISSION popup.
    expect(screen.queryByTestId("hero-slogan")).toBeNull();
    expect(within(fg).queryByText("HOW HARD R U?")).toBeNull();
    // The tagline subtitle was intentionally removed from the hero.
    expect(within(fg).queryByTestId("hero-subtitle")).toBeNull();
  });

  it("keeps the hero visible on JBBJ at any progress and fades it once the ascent is under way on other tabs", async () => {
    await renderAscension();
    const fg = screen.getByTestId("layer-foreground");
    const effectiveOpacity = () => {
      // Opacity lives on an ancestor inside the foreground layer.
      let el: HTMLElement | null = screen.getByTestId("hero-title");
      let opacity = 1;
      while (el && el !== fg) {
        if (el.style.opacity !== "") opacity *= Number(el.style.opacity);
        el = el.parentElement;
      }
      return opacity;
    };
    setProgress(0.5);
    expect(effectiveOpacity()).toBe(1);

    act(() => goToSection("mission"));
    expect(effectiveOpacity()).toBe(0);
  });
});
