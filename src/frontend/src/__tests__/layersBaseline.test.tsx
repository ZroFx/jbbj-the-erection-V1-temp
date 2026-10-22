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
import AscensionPage from "../pages/Ascension";
import { installDomShims, renderWithRouter, resetInfra } from "./mockInfra";
import {
  installMatchMedia,
  resetAscensionStore,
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
});
afterEach(() => cleanup());

async function renderAscension() {
  renderWithRouter(AscensionPage);
  await screen.findByTestId("layer-foreground");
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
    await renderAscension();
    for (const mc of MAJOR_TICKS) {
      const tick = screen.getByTestId(`tick-${mc}`);
      expect(Number.parseFloat(tick.style.top)).toBeCloseTo(yFor(mc), 3);
    }
  });

  it("positions the JBBJ IS HERE marker and milestone markers through that same mapping", async () => {
    await renderAscension();
    // The rail glyph sits at the exact milestone y; its preview card may be
    // displaced to avoid overlaps.
    for (const c of CHALLENGES) {
      const glyph = screen.getByTestId(`marker-glyph-${c.id}`);
      expect(Number.parseFloat(glyph.style.top)).toBeCloseTo(yFor(c.mc), 3);
    }
  });

  it("keeps all six demo milestones on the timeline", async () => {
    await renderAscension();
    for (const c of CHALLENGES) {
      expect(
        screen.getByTestId(`challenge-marker-${c.id}`),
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
    await renderAscension();
    const bg = screen.getByTestId("layer-background");
    const bgBefore = bg.style.transform;
    expect(bgBefore).toBe("");
    setProgress(0.6);
    expect(bg.style.transform).toBe("");
    expect(screen.getByTestId("layer-timeline")).toBeInTheDocument();
    expect(screen.getByTestId("layer-foreground")).toBeInTheDocument();
  });

  it("derives frame, timeline offset, foreground offset and readouts from the store's progress alone", async () => {
    await renderAscension();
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
    await renderAscension();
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

  it("fades the hero out once the ascent is well under way", async () => {
    await renderAscension();
    setProgress(0.5);
    const title = screen.getByTestId("hero-title");
    // Opacity lives on an ancestor inside the foreground layer.
    let el: HTMLElement | null = title;
    let opacity = 1;
    while (el && el !== screen.getByTestId("layer-foreground")) {
      if (el.style.opacity !== "") opacity *= Number(el.style.opacity);
      el = el.parentElement;
    }
    expect(opacity).toBe(0);
  });
});
