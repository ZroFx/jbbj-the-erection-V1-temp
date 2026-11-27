import "@testing-library/jest-dom/vitest";
import {
  act,
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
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
import {
  CHALLENGES,
  type TimelineEntry,
  milestoneEntries,
} from "../lib/ascension/challenges";
import { MAJOR_TICKS } from "../lib/ascension/config";
import {
  mcToProgress,
  progressToTimelineOffset,
  trackY,
} from "../lib/ascension/scale";
import { useAscensionStore } from "../lib/ascension/store";
import { goToSection } from "../lib/ui/spatialNavStore";
import AscensionPage from "../pages/Ascension";
import TimelineHarness from "./TimelineHarness";
import {
  QueryWrapper,
  installDomShims,
  renderWithRouter,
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
 * Characterization of behavior ADJACENT to the live-market-cap change. It
 * deliberately says nothing about the demo pill, the demo 420K marker, the demo
 * ATH tick, their colour split, or the scroll-derived HUD text: those are what
 * the change replaces. It pins what must survive: the page's layer composition,
 * the market-cap -> track mapping of ticks and milestone markers, how the track
 * moves with scroll progress, marker keyboard focus and details, and the HUD
 * readout keeping its label and accessible role.
 * Component/integration coverage in jsdom; nothing here is a browser paint.
 */

const VH = 800;
const noop = () => {};
const get = () => useAscensionStore.getState();

beforeAll(() => {
  installMatchMedia(true);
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

async function renderPage() {
  const result = renderWithRouter(AscensionPage);
  await screen.findByTestId("layer-foreground");
  return result;
}

function renderTimeline(
  entries: TimelineEntry[] = milestoneEntries,
  onKeyboardFocus: (mc: number) => void = noop,
) {
  return render(
    <TimelineLayer
      viewportHeight={VH}
      entries={entries}
      selectedId={null}
      onSelect={noop}
      onKeyboardFocus={onKeyboardFocus}
    />,
    { wrapper: QueryWrapper },
  );
}

describe("page composition survives the live market cap rework", () => {
  it("keeps the page heading and every layer mounted, with the background never transformed", async () => {
    await renderPage();
    expect(
      screen.getByRole("heading", {
        level: 1,
        name: "JBBJ: THE ERECTION — market-cap ascension",
      }),
    ).toBeInTheDocument();
    for (const id of [
      "layer-background",
      "layer-foreground",
      "nav-protection",
      "hero-title",
      "hero-logo",
    ]) {
      expect(screen.getByTestId(id)).toBeInTheDocument();
    }
    // The timeline lives on the MISSION plane only.
    expect(screen.queryByTestId("layer-timeline")).toBeNull();
    expect(screen.queryByTestId("hero-slogan")).toBeNull();
    expect(screen.getByTestId("layer-background").style.transform).toBe("");

    act(() => get().advance(0.6, 0.6));
    expect(screen.getByTestId("layer-background").style.transform).toBe("");
  });

  it("stacks background, timeline, foreground and nav protection in that DOM order, all click-through", async () => {
    await renderPage();
    act(() => goToSection("erection"));
    const order = [
      "layer-background",
      "layer-foreground-far",
      "layer-timeline",
      "layer-foreground",
      "nav-protection",
    ].map((id) => screen.getByTestId(id));
    for (let i = 1; i < order.length; i++) {
      expect(
        order[i - 1].compareDocumentPosition(order[i]) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    }
    for (const el of order) expect(el).toHaveClass("pointer-events-none");
  });

  it("keeps the hero (animated logo) at the top without a slogan, opaque on JBBJ and faded out by 5% progress elsewhere", async () => {
    await renderPage();
    const fg = screen.getByTestId("layer-foreground");
    expect(within(fg).getByTestId("hero-logo").tagName).toBe("IMG");
    expect(within(fg).queryByTestId("hero-slogan")).toBeNull();
    // The scroll cue moved out of the JBBJ tab, which is just the animated logo.
    expect(within(fg).queryByTestId("ascend-cue")).toBeNull();
    expect(screen.queryByTestId("hero-subtitle")).toBeNull();

    const heroOpacity = () => {
      let opacity = 1;
      for (
        let el: HTMLElement | null = screen.getByTestId("hero-title");
        el && el !== fg;
        el = el.parentElement
      ) {
        if (el.style.opacity !== "") opacity *= Number(el.style.opacity);
      }
      return opacity;
    };

    // JBBJ (the default tab): the logo stays fully visible whatever the camera does.
    act(() => get().advance(0.05, 0.05));
    expect(heroOpacity()).toBe(1);
    act(() => get().advance(0.6, 0.6));
    expect(heroOpacity()).toBe(1);

    // Other tabs keep the progress based fade (and hide the JBBJ content).
    for (const section of ["mission", "erection"] as const) {
      act(() => goToSection(section));
      expect(heroOpacity()).toBe(0);
    }

    // Returning to JBBJ brings the logo back even though the camera is far along.
    act(() => goToSection("jbbj"));
    expect(heroOpacity()).toBe(1);
  });
});

describe("HUD readout keeps its identity", () => {
  it("labels the scroll readout 'ERECTION LEVEL' and keeps a labelled status output, click-through", async () => {
    await renderPage();
    expect(screen.getByText("ERECTION LEVEL")).toBeInTheDocument();
    expect(screen.queryByText("Timeline level")).toBeNull();
    expect(screen.queryByText(/Altitude/)).toBeNull();
    const readout = screen.getByRole("status", {
      name: "Current market cap reading",
    });
    expect(readout).toBe(screen.getByTestId("current-mc"));
    expect(readout).toBeVisible();
    // The HUD root never intercepts input meant for the scene.
    let root: HTMLElement | null = readout;
    while (root && !root.classList.contains("fixed")) root = root.parentElement;
    expect(root).toHaveClass("pointer-events-none");
  });

  it("keeps the readout visible on the centre plane, which has no timeline, and after scrolling", async () => {
    await renderPage();
    expect(screen.queryByTestId("layer-timeline")).toBeNull();
    expect(screen.getByTestId("current-mc")).toBeVisible();
    act(() => get().advance(0.4, 0.4));
    expect(screen.getByTestId("current-mc")).toBeVisible();
    expect(screen.queryByTestId("layer-timeline")).toBeNull();
  });
});

describe("timeline scale and markers survive the live market cap rework", () => {
  it("draws every major tick at its market-cap position, ordered with higher caps higher up", () => {
    renderTimeline();
    const ys = MAJOR_TICKS.map((mc) => {
      const y = Number.parseFloat(screen.getByTestId(`tick-${mc}`).style.top);
      expect(y).toBeCloseTo(trackY(mcToProgress(mc), VH), 3);
      return y;
    });
    for (let i = 1; i < ys.length; i++) expect(ys[i]).toBeLessThan(ys[i - 1]);
  });

  it("places every milestone marker through the same mapping and leaves them in place while the track scrolls", () => {
    renderTimeline();
    // Rail glyphs keep the exact milestone y (preview cards may be displaced).
    const placed = CHALLENGES.map((c) => {
      const el = screen.queryByTestId(`marker-glyph-${c.id}`);
      return el ? ([c.mc, el] as const) : null;
    }).filter((x): x is NonNullable<typeof x> => x !== null);
    expect(placed.length).toBe(CHALLENGES.length);
    for (const [mc, el] of placed) {
      expect(Number.parseFloat(el.style.top)).toBeCloseTo(
        trackY(mcToProgress(mc), VH),
        3,
      );
    }

    const track = screen.getByTestId("timeline-track");
    const before = placed.map(([, el]) => el.style.top);
    act(() => get().advance(0.5, 0.5));
    expect(translateY(track)).toBeCloseTo(progressToTimelineOffset(0.5, VH), 3);
    expect(placed.map(([, el]) => el.style.top)).toEqual(before);
  });

  it("moves the track back to its start offset when progress returns to 0", () => {
    renderTimeline();
    const track = screen.getByTestId("timeline-track");
    act(() => get().advance(0, 0));
    const start = translateY(track);
    act(() => get().advance(0.7, 0.7));
    expect(translateY(track)).not.toBeCloseTo(start, 3);
    act(() => get().advance(0, 0));
    expect(translateY(track)).toBeCloseTo(start, 6);
  });

  it("jumps the scroll target to a marker's market cap when it receives keyboard focus", async () => {
    const user = userEvent.setup();
    const onKeyboardFocus = vi.fn<(mc: number) => void>();
    renderTimeline(milestoneEntries, onKeyboardFocus);
    act(() => get().advance(0.3, 0.3));

    await user.tab();
    const focused = document.activeElement as HTMLElement;
    const owner = CHALLENGES.find(
      (c) => focused.dataset.testid === `challenge-marker-${c.id}`,
    );
    expect(owner).toBeDefined();
    expect(onKeyboardFocus).toHaveBeenCalledWith(owner?.mc);
  });

  it("opens a marker's details panel on the page and closes it again", async () => {
    const user = userEvent.setup();
    // Timeline cards/markers no longer mount on the centre plane (challenges
    // live in MISSION), so the reused timeline + modal run in the harness.
    renderWithRouter(TimelineHarness);
    await screen.findByTestId("layer-timeline");
    act(() => get().advance(0.3, 0.3));
    const first = (await waitFor(() => {
      const el = CHALLENGES.map((c) =>
        screen.queryByTestId(`challenge-marker-${c.id}`),
      ).find((e) => e !== null);
      expect(el).toBeTruthy();
      return el;
    })) as HTMLElement;
    expect(first).toHaveAttribute("aria-pressed", "false");

    await user.click(first);
    const panel = await screen.findByTestId("challenge-details-panel");
    expect(panel).toBeInTheDocument();
    expect(first).toHaveAttribute("aria-pressed", "true");

    await user.click(within(panel).getByRole("button", { name: /close/i }));
    await waitFor(() =>
      expect(screen.queryByTestId("challenge-details-panel")).toBeNull(),
    );
  });
});
