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
import { ASCENSION_CONFIG } from "../lib/ascension/config";
import {
  deriveAscension,
  formatFrame,
  mcToProgress,
  trackY,
} from "../lib/ascension/scale";
import { useAscensionStore } from "../lib/ascension/store";
import { getMarketSnapshot, resetMarketStore } from "../lib/market/marketStore";
import AscensionPage from "../pages/Ascension";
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
});
afterEach(() => {
  cleanup();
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
    expect(screen.getByText("Scroll up to ascend")).toBeInTheDocument();
    expect(screen.getByTestId("layer-background")).toBeInTheDocument();
    expect(screen.getByTestId("layer-timeline")).toBeInTheDocument();
    expect(screen.getByTestId("layer-foreground")).toBeInTheDocument();
  });

  it("wheel up advances, wheel down reverses, and stopping freezes", async () => {
    await renderAscension();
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
    expect(Math.abs(progress() - frozenProgress)).toBeLessThan(1e-5);
    expect(progress()).toBeCloseTo(0.15, 5);
  }, 20_000);

  it("clamps at 100% and at 0%", async () => {
    await renderAscension();
    await wheelPx(-ASCENSION_CONFIG.totalScrollDistance * 1.2);
    await settled(1);
    await waitFor(() => expect(mc()).toBe("$10,000,000"));

    await wheelPx(ASCENSION_CONFIG.totalScrollDistance * 1.5);
    await settled(0);
    await waitFor(() => expect(mc()).toBe("$0"));
  }, 20_000);

  it("reaches the same progress regardless of input speed", async () => {
    await renderAscension();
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
    const bg = screen.getByTestId("layer-background");
    const track = screen.getByTestId("timeline-track");
    const fg = screen
      .getByTestId("layer-foreground")
      .querySelector<HTMLElement>('[style*="translate3d"]') as HTMLElement;
    const bgStyle = bg.getAttribute("style");
    const t0 = translateY(track);
    const f0 = translateY(fg);

    await wheelBy(0.3);
    await settled(0.3);

    expect(bg.getAttribute("style")).toBe(bgStyle);
    expect(bg.style.transform).toBe("");
    const t1 = translateY(track);
    const f1 = translateY(fg);
    expect(t1).toBeGreaterThan(t0); // timeline moves downward
    expect(f1 - f0).toBeGreaterThan(t1 - t0); // foreground faster
  });

  it("renders timeline labels from $0 to $10M with more spacing at low values", async () => {
    await renderAscension();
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
    await renderAscension();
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
    await renderAscension();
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

  it("keeps markers clickable beneath the foreground layer", async () => {
    await renderAscension();
    // Foreground never intercepts pointer input; markers opt back in.
    expect(screen.getByTestId("layer-foreground")).toHaveClass(
      "pointer-events-none",
    );
    // The marker's stretched button sits inside the card, which opts back in.
    const card = screen
      .getByTestId("challenge-marker-summit")
      .closest<HTMLElement>("article[data-timeline-card]");
    expect(card).not.toBeNull();
    expect(card).toHaveClass("pointer-events-auto");
  });

  it("toggles the debug overlay by button and D key with live values", async () => {
    const user = userEvent.setup();
    await renderAscension();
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

  it("keeps Layer 1 CSS-only: top darkening, blur and vignette overlays carry no inline style", async () => {
    await renderAscension();
    const bg = screen.getByTestId("layer-background");
    const fade = bg.querySelector<HTMLElement>(".bg-top-fade");
    const blur = bg.querySelector<HTMLElement>(".bg-top-blur");
    const vignette = bg.querySelector<HTMLElement>(".bg-vignette");
    expect(fade).not.toBeNull();
    expect(blur).not.toBeNull();
    expect(vignette).not.toBeNull();
    const overlays = [
      fade as HTMLElement,
      blur as HTMLElement,
      vignette as HTMLElement,
      ...Array.from((blur as HTMLElement).querySelectorAll<HTMLElement>("*")),
    ];
    expect(overlays.length).toBeGreaterThan(2);
    for (const el of overlays) {
      expectCssDrivenOverlay(el);
    }
    expect(fade).toHaveAttribute("aria-hidden", "true");
    expect(blur).toHaveAttribute("aria-hidden", "true");
    expect(vignette).toHaveAttribute("aria-hidden", "true");

    // Still no motion style after the scroll progress changes.
    setProgress(0.7);
    for (const el of overlays) {
      expectCssDrivenOverlay(el);
    }
    expect(bg.style.transform).toBe("");
  });
});
