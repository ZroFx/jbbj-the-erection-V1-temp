import "@testing-library/jest-dom/vitest";
import {
  act,
  cleanup,
  fireEvent,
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
import { snapCamera } from "../lib/ascension/cameraController";
import { CHALLENGES } from "../lib/ascension/challenges";
import { ASCENSION_CONFIG } from "../lib/ascension/config";
import {
  deriveAscension,
  formatFrame,
  mcToProgress,
  trackY,
} from "../lib/ascension/scale";
import { useAscensionStore } from "../lib/ascension/store";
import { getMarketSnapshot, resetMarketStore } from "../lib/market/marketStore";
import { goToSection } from "../lib/ui/spatialNavStore";
import AscensionPage from "../pages/Ascension";
import TimelineHarness from "./TimelineHarness";
import {
  installFakeClient,
  makeFakeClient,
  tokenJson,
} from "./marketTestUtils";
import { installDomShims, renderWithRouter, resetInfra } from "./mockInfra";
import {
  expectCssDrivenOverlay,
  installMatchMedia,
  resetAscensionStore,
  resetSpatialNav,
  touch,
  translateY,
} from "./testUtils";

vi.mock(
  "@caffeineai/core-infrastructure",
  async () => (await import("./mockInfra")).infraModule,
);

/** The page now reads pledges via react-query and uses router Links. */
async function renderAscension() {
  const result = renderWithRouter(AscensionPage);
  await screen.findByTestId("layer-foreground");
  return result;
}

/** Timeline cards moved off the centre plane: cover them via the harness. */
async function renderHarness() {
  const result = renderWithRouter(TimelineHarness);
  await screen.findByTestId("layer-timeline");
  return result;
}

/** The timeline lives on the ERECTION tab: navigate there to mount it. */
async function showMission() {
  act(() => goToSection("erection"));
  // ERECTION scroll input only reaches the MC scroll once the camera has
  // arrived in the upper slot.
  act(() => snapCamera("upper"));
  await screen.findByTestId("layer-timeline");
  // The tab's saved scroll position is restored midway through the crossfade
  // (TAB_FADE_MS / 2); wait it out so it cannot overwrite test scrolling.
  await act(async () => {
    await new Promise((r) => setTimeout(r, 260));
  });
}

const mc = () => screen.getByTestId("current-mc").textContent;
const progress = () => useAscensionStore.getState().progress;
/**
 * Layer 1 is a static full-bleed image (the placeholder's frame counter,
 * percentage and progress bar are gone). The image is the observable contract;
 * the concrete asset is intentionally swappable, so its src is not pinned here.
 */
const backgroundImage = () =>
  screen.getByTestId("layer-background").querySelector<HTMLImageElement>("img");

/** One raw wheel event (the controller clamps it to ±wheelMaxDelta). */
function wheel(deltaY: number) {
  act(() => {
    fireEvent.wheel(window, { deltaY });
  });
}

/** Lets a couple of real animation frames run so the wheel pool can drain. */
async function frames(ms = 24) {
  await act(async () => {
    await new Promise((r) => setTimeout(r, ms));
  });
}

/**
 * Total wheel travel in px, delivered as repeated events that each stay within
 * the per-event clamp (a single event can move at most wheelMaxDelta). Events
 * are spread over frames like a real wheel: a burst with no frames in between
 * is capped by the pending pool (wheelMaxPending) on purpose.
 */
async function wheelPx(totalDeltaY: number) {
  const max = ASCENSION_CONFIG.wheelMaxDelta;
  let remaining = totalDeltaY;
  while (Math.abs(remaining) > 1e-9) {
    const step = Math.sign(remaining) * Math.min(Math.abs(remaining), max);
    wheel(step);
    remaining -= step;
    await frames();
  }
}

/** Wheel input worth `p` progress units (up ascends), derived from config. */
async function wheelBy(p: number) {
  await wheelPx(-p * ASCENSION_CONFIG.totalScrollDistance);
}

/** The wheel pool is dropped below 1e-6, so a settled value is within ~5e-6. */
async function settled(expectedTarget: number) {
  await waitFor(
    () =>
      expect(useAscensionStore.getState().progress).toBeCloseTo(
        expectedTarget,
        5,
      ),
    { timeout: 4_000 },
  );
}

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
  resetMarketStore();
});

describe("Ascension page", () => {
  it("loads at $0 MC with branding, cues, a static background image and three layers", async () => {
    await renderAscension();
    expect(mc()).toBe("$0");
    expect(progress()).toBe(0);
    expect(backgroundImage()).not.toBeNull();
    expect(screen.getByTestId("hero-title")).toHaveAccessibleName(
      "JBBJ: THE ERECTION",
    );
    // The racing game is disabled: no RACE NOW entry is mounted.
    expect(screen.queryByTestId("race-now-button")).toBeNull();
    // The landing tagline and the permanent controls hint are removed.
    expect(screen.queryByTestId("race-tagline")).toBeNull();
    expect(screen.queryByTestId("race-controls-hint")).toBeNull();
    expect(screen.queryByText(/don't come second/i)).toBeNull();
    // The old scroll cue is replaced by the race call to action.
    expect(screen.queryByText("Scroll up to ascend")).toBeNull();
    expect(screen.getByTestId("layer-background")).toBeInTheDocument();
    expect(screen.getByTestId("layer-foreground")).toBeInTheDocument();
  });

  it("THE ERECTION plane shows no market-cap line, ticks, marker or cards", async () => {
    await renderAscension();
    expect(screen.queryByTestId("layer-timeline")).toBeNull();
    expect(screen.queryByTestId("timeline-track")).toBeNull();
    expect(screen.queryByTestId("tick-0")).toBeNull();
    expect(screen.queryByTestId("jbbj-here-marker")).toBeNull();
    expect(document.querySelector("[data-timeline-card]")).toBeNull();
    expect(
      document.querySelector('[data-testid^="challenge-marker-"]'),
    ).toBeNull();
    // The live HUD stays independent of the timeline.
    expect(screen.getByTestId("live-market-cap-value")).toBeInTheDocument();
  });

  it("MISSION plane shows the original timeline with its existing milestone cards", async () => {
    await renderAscension();
    await showMission();
    expect(screen.getByTestId("layer-timeline")).toBeInTheDocument();
    expect(screen.getByTestId("tick-0")).toHaveTextContent("$0");
    expect(screen.getByTestId("tick-10000000")).toHaveTextContent("$10M");
    for (const c of CHALLENGES) {
      expect(
        await screen.findByTestId(`challenge-marker-${c.id}`),
      ).toBeInTheDocument();
    }
  });

  it("wheel up advances, wheel down reverses, and stopping freezes", async () => {
    await renderAscension();
    await showMission(); // scrolling is only live on the ERECTION tab
    await wheelBy(0.1); // up → +0.1
    await settled(0.1);
    expect(progress()).toBeCloseTo(0.1, 5);
    expect(mc()).not.toBe("$0");

    await wheelBy(0.1);
    await settled(0.2);
    expect(progress()).toBeCloseTo(0.2, 5);

    await wheelBy(-0.05); // down → -0.05
    await settled(0.15);
    expect(progress()).toBeCloseTo(0.15, 5);
    await frames(400); // let the spring finish settling
    const frozen = mc() ?? "";
    const frozenProgress = progress();

    // No further input: nothing changes. The settling spring's tail may still
    // creep within the wheel-pool drop threshold (~5e-6 progress, a few dollars
    // on a ~$75K readout), so compare the readout numerically with a tolerance
    // far below any real input step instead of demanding byte-identical text.
    await new Promise((r) => setTimeout(r, 50));
    const dollars = (text: string) => Number(text.replace(/[^0-9.]/g, ""));
    const frozenDollars = dollars(frozen);
    expect(frozenDollars).toBeGreaterThan(0);
    expect(
      Math.abs(dollars(mc() ?? "") - frozenDollars) / frozenDollars,
    ).toBeLessThan(1e-3);
    // Tolerance stays orders of magnitude below any real input step (>= 0.01).
    expect(Math.abs(progress() - frozenProgress)).toBeLessThan(1e-4);
    expect(progress()).toBeCloseTo(0.15, 5);
  }, 20_000);

  it("clamps at 100% and at 0%", async () => {
    await renderAscension();
    await showMission();
    await wheelPx(-ASCENSION_CONFIG.totalScrollDistance * 1.2);
    await settled(1);
    await waitFor(() => expect(mc()).toBe("$10,000,000"));

    await wheelPx(ASCENSION_CONFIG.totalScrollDistance * 1.5);
    await settled(0);
    await waitFor(() => expect(mc()).toBe("$0"));
  }, 20_000);

  it("reaches the same progress regardless of input speed", async () => {
    await renderAscension();
    await showMission();
    for (let i = 0; i < 10; i++) {
      await wheelBy(0.01); // many slow steps → 0.1
      await frames(40);
    }
    await settled(0.1);
    const slow = progress();

    await wheelPx(ASCENSION_CONFIG.totalScrollDistance);
    await settled(0);
    await wheelBy(0.1); // few large (clamped) steps → 0.1
    await settled(0.1);
    // Both runs settle within the wheel-pool drop threshold (~5e-6 each) of
    // 0.1, so they can differ by up to ~1e-5; precision 4 (5e-5) keeps the
    // intent (same endpoint regardless of input speed) without timing flake.
    expect(progress()).toBeCloseTo(slow, 4);
    expect(mc()).not.toBe("$0");
  }, 20_000);

  it("supports keyboard Arrow/Page/Home/End", async () => {
    const user = userEvent.setup();
    await renderAscension();
    await showMission();
    await user.keyboard("{End}");
    await settled(1);
    await waitFor(() => expect(mc()).toBe("$10,000,000"));
    await user.keyboard("{PageDown}");
    await settled(0.9);
    await user.keyboard("{ArrowDown}");
    await settled(0.88);
    await user.keyboard("{ArrowUp}");
    await settled(0.9);
    await user.keyboard("{Home}");
    await settled(0);
    await waitFor(() => expect(mc()).toBe("$0"));
    await user.keyboard("{PageUp}");
    await settled(0.1);
  }, 20_000);

  it("touch swipe up ascends and swipe down descends", async () => {
    await renderAscension();
    await showMission();
    touch("touchstart", 600);
    touch("touchmove", 300); // finger moves up 300px
    touch("touchend");
    const expected =
      (300 * ASCENSION_CONFIG.touchMultiplier) /
      ASCENSION_CONFIG.totalScrollDistance;
    await settled(expected);
    expect(progress()).toBeCloseTo(expected, 5);

    touch("touchstart", 300);
    touch("touchmove", 600); // swipe down
    touch("touchend");
    await settled(0);
    // The HUD text is published on the next frame after the store settles.
    await waitFor(() => expect(mc()).toBe("$0"));
  }, 20_000);

  it("keeps Layer 1 fixed while the timeline moves down and the foreground moves faster", async () => {
    await renderAscension();
    await showMission();
    const bg = screen.getByTestId("layer-background");
    const track = screen.getByTestId("timeline-track");
    const fg = screen
      .getByTestId("layer-foreground")
      .querySelector<HTMLElement>('[style*="translate3d"]') as HTMLElement;
    const t0 = translateY(track);
    const f0 = translateY(fg);

    act(() => {
      useAscensionStore.setState({ target: 0.3, progress: 0.3 });
    });

    expect(bg.style.transform).toBe("");
    const t1 = translateY(track);
    const f1 = translateY(fg);
    expect(t1).toBeGreaterThan(t0); // timeline moves downward
    expect(f1 - f0).toBeGreaterThan(t1 - t0); // foreground faster
  });

  it("renders timeline labels from $0 to $10M with more spacing at low values", async () => {
    await renderAscension();
    await showMission();
    expect(screen.getByTestId("tick-0")).toHaveTextContent("$0");
    expect(screen.getByTestId("tick-10000000")).toHaveTextContent("$10M");
    const top = (mcValue: number) =>
      Number.parseFloat(screen.getByTestId(`tick-${mcValue}`).style.top);
    const low = top(0) - top(500_000);
    const high = top(7_500_000) - top(10_000_000);
    expect(low).toBeGreaterThan(high);
  });

  it("places JBBJ IS HERE at the live market cap (price x ledger supply), with no demo pill", async () => {
    // 0.05 USD x 8,000,000 tokens (ledger raw supply, 8 decimals) = $400,000.
    installFakeClient(
      makeFakeClient({
        token: tokenJson("0.05"),
        ledger: { totalSupply: 800_000_000_000_000n, decimals: 8 },
      }),
    );
    await renderAscension();
    await showMission();
    const marker = await screen.findByTestId("jbbj-here-marker");
    expect(marker).toHaveTextContent(/JBBJ is here/i);
    expect(screen.queryByTestId("demo-data-label")).toBeNull();
    expect(screen.queryByTestId("ath-tick")).toBeNull();
    const expectedTop = trackY(mcToProgress(400_000), window.innerHeight);
    expect(Number.parseFloat(marker.style.top)).toBeCloseTo(expectedTop, 3);
    expect(screen.getByTestId("live-market-cap-value")).toHaveTextContent(
      "$400.0K",
    );
  });

  it("shows no marker and an 'MC unavailable' note when the market APIs fail", async () => {
    installFakeClient(makeFakeClient());
    await renderAscension();
    await showMission();
    await waitFor(() => expect(getMarketSnapshot().status).toBe("unavailable"));
    expect(screen.queryByTestId("jbbj-here-marker")).toBeNull();
    expect(screen.getByTestId("jbbj-here-unavailable")).toHaveTextContent(
      "MC unavailable",
    );
    expect(screen.getByTestId("live-market-cap-value")).toHaveTextContent(
      "Unavailable",
    );
  });

  it("shows completed challenges below the demo MC as stars and others locked", async () => {
    await renderHarness();
    expect(screen.getByTestId("challenge-marker-first-light")).toHaveAttribute(
      "data-status",
      "completed",
    );
    expect(screen.getByTestId("challenge-marker-the-mark")).toHaveAttribute(
      "data-status",
      "completed",
    );
    expect(screen.getByTestId("challenge-marker-billboard")).toHaveAttribute(
      "data-status",
      "locked",
    );
    expect(screen.getByTestId("challenge-marker-the-erection")).toHaveAttribute(
      "data-status",
      "locked",
    );
  });

  it("opens and closes challenge details from a marker and a completed star", async () => {
    const user = userEvent.setup();
    await renderHarness();
    expect(screen.queryByTestId("challenge-details-panel")).toBeNull();

    await user.click(screen.getByTestId("challenge-marker-billboard"));
    const panel = await screen.findByTestId("challenge-details-panel");
    expect(panel).toHaveTextContent("Above the Square");
    expect(panel).toHaveTextContent("$1,000,000");
    expect(within(panel).getByTestId("details-status")).toHaveTextContent(
      "Locked",
    );

    await user.click(screen.getByTestId("details-close-button"));
    await waitFor(() =>
      expect(screen.queryByTestId("challenge-details-panel")).toBeNull(),
    );

    await user.click(screen.getByTestId("challenge-marker-cold-plunge"));
    const starPanel = await screen.findByTestId("challenge-details-panel");
    expect(starPanel).toHaveTextContent("The Cold Plunge");
    expect(within(starPanel).getByTestId("details-status")).toHaveTextContent(
      "Completed",
    );
    await user.keyboard("{Escape}");
    await waitFor(() =>
      expect(screen.queryByTestId("challenge-details-panel")).toBeNull(),
    );
  });

  it("keeps the foreground input-transparent and puts no challenge cards on the centre plane", async () => {
    await renderAscension();
    expect(screen.getByTestId("layer-foreground")).toHaveClass(
      "pointer-events-none",
    );
    expect(document.querySelector("[data-timeline-card]")).toBeNull();
    expect(
      document.querySelector('[data-testid^="challenge-marker-"]'),
    ).toBeNull();
  });

  it("keeps timeline cards opted back into pointer input (harness)", async () => {
    await renderHarness();
    const card = screen
      .getByTestId("challenge-marker-summit")
      .closest<HTMLElement>("article[data-timeline-card]");
    expect(card).not.toBeNull();
    expect(card).toHaveClass("pointer-events-auto");
  });

  it("toggles the debug overlay by button and D key with live values", async () => {
    const user = userEvent.setup();
    await renderAscension();
    await showMission();
    expect(screen.queryByTestId("debug-overlay")).toBeNull();

    await user.click(screen.getByTestId("debug-toggle"));
    expect(screen.getByTestId("debug-overlay")).toBeInTheDocument();
    expect(screen.getByTestId("debug-progress")).toHaveTextContent("0.0000");
    expect(screen.getByTestId("debug-frame")).toHaveTextContent("0000");
    expect(screen.getByTestId("debug-mc")).toHaveTextContent("$0");
    const parallax0 = screen.getByTestId("debug-parallax-offset").textContent;
    const timeline0 = screen.getByTestId("debug-timeline-offset").textContent;

    await wheelBy(0.5);
    await settled(0.5);
    expect(screen.getByTestId("debug-progress")).toHaveTextContent("0.5000");
    expect(screen.getByTestId("debug-frame")).toHaveTextContent(
      formatFrame(deriveAscension(progress(), window.innerHeight).frame),
    );
    expect(screen.getByTestId("debug-mc")).toHaveTextContent(mc() ?? "");
    expect(screen.getByTestId("debug-parallax-offset").textContent).not.toBe(
      parallax0,
    );
    expect(screen.getByTestId("debug-timeline-offset").textContent).not.toBe(
      timeline0,
    );

    await user.click(screen.getByTestId("debug-toggle"));
    expect(screen.queryByTestId("debug-overlay")).toBeNull();

    await user.keyboard("d");
    expect(screen.getByTestId("debug-overlay")).toBeInTheDocument();
    await user.keyboard("D");
    expect(screen.queryByTestId("debug-overlay")).toBeNull();
  });
});

describe("Ascension homepage rework", () => {
  const depth = (id: string) =>
    screen
      .getByTestId("layer-foreground")
      .querySelector<HTMLElement>(`[data-depth="${id}"]`) as HTMLElement;

  function setProgress(p: number) {
    act(() => {
      useAscensionStore.setState({ target: p, progress: p });
    });
  }

  it("renders the title in one hero block with no slogan", async () => {
    await renderAscension();
    const title = screen.getByTestId("hero-title");
    const fg = screen.getByTestId("layer-foreground");
    expect(fg).toContainElement(title);
    expect(screen.queryByTestId("hero-slogan")).toBeNull();
    // The hero block (group) wraps the title and sits inside the foreground.
    const block = screen.getByTestId("hero-group");
    expect(block).not.toBe(fg);
    expect(fg).toContainElement(block);
    expect(block).toContainElement(title);
    // The tagline subtitle was intentionally removed from the hero.
    expect(screen.queryByTestId("hero-subtitle")).toBeNull();
  });

  it("builds the foreground from three depth sub-layers moving at ordered speeds", async () => {
    await renderAscension();
    const ids = Array.from(
      screen
        .getByTestId("layer-foreground")
        .querySelectorAll<HTMLElement>("[data-depth]"),
    ).map((el) => el.dataset.depth);
    expect([...ids].sort()).toEqual(["far", "mid", "near"]);

    // The near (hero) wrapper is pinned on the JBBJ tab, so use another tab.
    act(() => goToSection("mission"));
    setProgress(0.5);
    const near = translateY(depth("near"));
    const mid = translateY(depth("mid"));
    const far = translateY(depth("far"));
    expect(near).toBeGreaterThan(mid);
    expect(mid).toBeGreaterThan(far);
    expect(far).toBeGreaterThan(0);

    const [slow, normal, fast] = ASCENSION_CONFIG.parallaxDepthSpeeds;
    expect(mid / near).toBeCloseTo(normal / fast, 6);
    expect(far / near).toBeCloseTo(slow / fast, 6);

    // The fastest sub-layer matches the shared snapshot's parallax offset.
    const expected = deriveAscension(
      0.5,
      window.innerHeight,
      ASCENSION_CONFIG.parallaxMultiplier,
    ).parallaxOffset;
    expect(near).toBeCloseTo(expected, 3);
  });

  it("defaults the parallax multiplier to 6 within a 1..8 range", () => {
    expect(ASCENSION_CONFIG.parallaxMultiplier).toBe(6);
    expect(ASCENSION_CONFIG.parallaxMultiplierMin).toBe(1);
    expect(ASCENSION_CONFIG.parallaxMultiplierMax).toBe(8);
    expect(useAscensionStore.getState().parallaxMultiplier).toBe(6);

    const { setParallaxMultiplier } = useAscensionStore.getState();
    setParallaxMultiplier(6.5);
    expect(useAscensionStore.getState().parallaxMultiplier).toBe(6.5);
    setParallaxMultiplier(0);
    expect(useAscensionStore.getState().parallaxMultiplier).toBe(1);
    setParallaxMultiplier(99);
    expect(useAscensionStore.getState().parallaxMultiplier).toBe(8);
  });

  it("exposes a debug slider that retunes the foreground travel live", async () => {
    const user = userEvent.setup();
    await renderAscension();
    await user.click(screen.getByTestId("debug-toggle"));

    const slider = screen.getByTestId("debug-parallax-multiplier");
    expect(slider).toHaveAttribute("type", "range");
    expect(slider).toHaveAttribute("min", "1");
    expect(slider).toHaveAttribute("max", "8");
    expect(slider).toHaveValue("6");
    expect(
      screen.getByTestId("debug-parallax-multiplier-value"),
    ).toHaveTextContent("6.00");

    // The near (hero) wrapper is pinned on the JBBJ tab, so use another tab.
    act(() => goToSection("mission"));
    setProgress(0.5);
    const offsetAtDefault = translateY(depth("near"));
    expect(offsetAtDefault).toBeGreaterThan(0);

    fireEvent.change(slider, { target: { value: "8" } });
    expect(useAscensionStore.getState().parallaxMultiplier).toBe(8);
    expect(
      screen.getByTestId("debug-parallax-multiplier-value"),
    ).toHaveTextContent("8.00");
    expect(translateY(depth("near"))).toBeCloseTo((offsetAtDefault * 8) / 6, 3);
    expect(
      Number.parseFloat(
        screen.getByTestId("debug-parallax-offset").textContent ?? "",
      ),
    ).toBeCloseTo((offsetAtDefault * 8) / 6, 0);

    fireEvent.change(slider, { target: { value: "1" } });
    expect(translateY(depth("near"))).toBeCloseTo(offsetAtDefault / 6, 3);
  });

  it("keeps slider input from driving the scroll engine", async () => {
    await renderAscension();
    act(() => useAscensionStore.getState().toggleDebug());
    const slider = screen.getByTestId("debug-parallax-multiplier");
    fireEvent.wheel(slider, { deltaY: -200 });
    fireEvent.keyDown(slider, { key: "End" });
    fireEvent.keyDown(slider, { key: "ArrowUp" });
    expect(useAscensionStore.getState().target).toBe(0);
  });

  it("keeps Layer 1 CSS-only and static: only the uniform scrim overlays the image, no vignette", async () => {
    await renderAscension();
    const bg = screen.getByTestId("layer-background");
    const scrim = bg.querySelector<HTMLElement>(".bg-scrim");
    expect(scrim).not.toBeNull();
    expect(bg.querySelector(".bg-top-fade")).toBeNull();
    expect(bg.querySelector(".bg-top-blur")).toBeNull();
    expect(bg.querySelector(".bg-vignette")).toBeNull();
    expectCssDrivenOverlay(scrim as HTMLElement);
    expect(scrim).toHaveAttribute("aria-hidden", "true");

    // Still no motion style after the scroll progress changes.
    setProgress(0.7);
    expectCssDrivenOverlay(scrim as HTMLElement);
    expect(bg.style.transform).toBe("");
  });
});
