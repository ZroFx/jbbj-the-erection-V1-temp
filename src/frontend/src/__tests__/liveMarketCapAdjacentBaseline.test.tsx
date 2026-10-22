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
import AscensionPage from "../pages/Ascension";
import {
  QueryWrapper,
  installDomShims,
  renderWithRouter,
  resetInfra,
} from "./mockInfra";
import {
  installMatchMedia,
  resetAscensionStore,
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
  resetInfra();
});
afterEach(() => cleanup());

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
      "layer-timeline",
      "layer-foreground",
      "nav-protection",
      "hero-title",
      "hero-logo",
    ]) {
      expect(screen.getByTestId(id)).toBeInTheDocument();
    }
    expect(screen.queryByTestId("hero-slogan")).toBeNull();
    expect(screen.getByTestId("layer-background").style.transform).toBe("");

    act(() => get().advance(0.6, 0.6));
    expect(screen.getByTestId("layer-background").style.transform).toBe("");
  });

  it("stacks background, timeline, foreground and nav protection in that DOM order, all click-through", async () => {
    await renderPage();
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

  it("keeps the hero (logo, scroll cue) at the top without a slogan and fades it out by 5% progress", async () => {
    await renderPage();
    const fg = screen.getByTestId("layer-foreground");
    expect(within(fg).getByTestId("hero-logo").tagName).toBe("IMG");
    expect(within(fg).queryByTestId("hero-slogan")).toBeNull();
    expect(within(fg).getByTestId("ascend-cue")).toHaveTextContent(
      "Scroll up to ascend",
    );
    expect(screen.queryByTestId("hero-subtitle")).toBeNull();

    act(() => get().advance(0.05, 0.05));
    let opacity = 1;
    for (
      let el: HTMLElement | null = screen.getByTestId("hero-title");
      el && el !== fg;
      el = el.parentElement
    ) {
      if (el.style.opacity !== "") opacity *= Number(el.style.opacity);
    }
    expect(opacity).toBe(0);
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

  it("keeps the readout visible while the timeline is hidden at the hero and after scrolling", async () => {
    await renderPage();
    expect(screen.getByTestId("layer-timeline")).not.toBeVisible();
    expect(screen.getByTestId("current-mc")).toBeVisible();
    act(() => get().advance(0.4, 0.4));
    expect(screen.getByTestId("current-mc")).toBeVisible();
    expect(screen.getByTestId("layer-timeline")).toBeVisible();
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
    await renderPage();
    act(() => get().advance(0.3, 0.3));
    const first = CHALLENGES.map((c) =>
      screen.queryByTestId(`challenge-marker-${c.id}`),
    ).find((el) => el !== null) as HTMLElement;
    expect(first).toBeTruthy();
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
