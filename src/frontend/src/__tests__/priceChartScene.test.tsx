import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, screen } from "@testing-library/react";
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { resetSceneReady } from "../lib/ascension/sceneReady";
import { useAscensionStore } from "../lib/ascension/store";
import { resetMarketStore } from "../lib/market/marketStore";
import type { MarketClient } from "../lib/market/types";
import AscensionPage from "../pages/Ascension";
import {
  dailyRows,
  installFakeClient,
  makeFakeClient,
  ohlcvJson,
  tokenJson,
} from "./marketTestUtils";
import { installDomShims, renderWithRouter, resetInfra } from "./mockInfra";
import {
  installMatchMedia,
  resetAscensionStore,
  translateY,
} from "./testUtils";

/**
 * Ascension page integration for the price chart: it renders in the foreground
 * layer and the opening black gate waits for it as the fifth ready part, but
 * never forever. jsdom has no WebGL,
 * so the swimmer parts release on mount; background and hero images are driven
 * by hand. Market data comes from an injected client (no network).
 */

vi.mock(
  "@caffeineai/core-infrastructure",
  async () => (await import("./mockInfra")).infraModule,
);

const TODAY_SEC = Math.floor(Date.now() / 86_400_000) * 86_400;
const LEDGER_8M = { totalSupply: 800_000_000_000_000n, decimals: 8 };

beforeAll(() => {
  installMatchMedia(true);
  installDomShims();
});
beforeEach(() => {
  resetAscensionStore();
  resetInfra();
  resetSceneReady();
});
afterEach(() => {
  cleanup();
  resetMarketStore();
  resetSceneReady();
});

const gate = () => screen.queryByTestId("scene-gate");

function loaded(img: HTMLImageElement) {
  Object.defineProperty(img, "complete", { configurable: true, value: true });
  Object.defineProperty(img, "naturalWidth", {
    configurable: true,
    value: 640,
  });
  Object.defineProperty(img, "decode", {
    configurable: true,
    value: undefined,
  });
  fireEvent.load(img);
}

function loadImages() {
  const bg = screen
    .getByTestId("layer-background")
    .querySelector<HTMLImageElement>("img");
  const hero = screen.getByTestId("hero-logo") as HTMLImageElement;
  if (!bg) throw new Error("background image missing");
  act(() => {
    loaded(bg);
    loaded(hero);
  });
}

async function renderAscension() {
  const result = renderWithRouter(AscensionPage);
  await screen.findByTestId("layer-foreground");
  return result;
}

describe("price chart on the Ascension page", () => {
  it("renders inside the foreground layer, revealed at the landing position with its line and market cap", async () => {
    installFakeClient(
      makeFakeClient({
        token: tokenJson("0.05"),
        ledger: LEDGER_8M,
        ohlcv: ohlcvJson(dailyRows(31, TODAY_SEC, (i) => 0.001 * (1 + i))),
      }),
    );
    await renderAscension();
    const chart = await screen.findByTestId("price-chart-line");
    const root = screen.getByTestId("price-chart");
    expect(chart).toBeInTheDocument();
    expect(screen.getByTestId("layer-foreground")).toContainElement(root);
    expect(root).toHaveAttribute("data-revealed", "true");
    expect(root).toHaveAttribute("aria-hidden", "false");
    expect(screen.getByTestId("price-chart-cap")).toHaveTextContent("MCAP");
  });

  describe("chart moves and fades with the hero logo", () => {
    const depth = (id: string) =>
      screen
        .getByTestId("layer-foreground")
        .querySelector<HTMLElement>(`[data-depth="${id}"]`) as HTMLElement;

    function setProgress(p: number) {
      act(() => {
        useAscensionStore.setState({ target: p, progress: p });
      });
    }

    async function renderWithChart() {
      installFakeClient(
        makeFakeClient({
          token: tokenJson("0.05"),
          ledger: LEDGER_8M,
          ohlcv: ohlcvJson(dailyRows(31, TODAY_SEC, (i) => 0.001 * (1 + i))),
        }),
      );
      await renderAscension();
      await screen.findByTestId("price-chart-line");
      return screen.getByTestId("price-chart");
    }

    it("sits in the hero group under the logo, not as an independent foreground child", async () => {
      const chart = await renderWithChart();
      const group = screen.getByTestId("hero-group");
      expect(group).toContainElement(chart);
      expect(group).toContainElement(screen.getByTestId("hero-logo"));
      expect(
        screen.getByTestId("hero-logo").compareDocumentPosition(chart) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
      expect(chart.parentElement).not.toBe(
        screen.getByTestId("layer-foreground"),
      );
    });

    it("lives in the same parallax wrapper as the logo and travels with it", async () => {
      const chart = await renderWithChart();
      const near = depth("near");
      expect(near).toContainElement(chart);
      expect(near).toContainElement(screen.getByTestId("hero-logo"));
      for (const other of ["far", "mid"]) {
        expect(depth(other)).not.toContainElement(chart);
      }

      const before = translateY(near);
      setProgress(0.03);
      const after = translateY(near);
      expect(after).toBeGreaterThan(before);
      // Still the very same wrapper holding both after the move.
      expect(near).toContainElement(chart);
      expect(near).toContainElement(screen.getByTestId("hero-logo"));
    });

    it("shares the hero's opacity: chart and logo have the same fading ancestor", async () => {
      const chart = await renderWithChart();
      const logo = screen.getByTestId("hero-logo");
      const fader = chart.closest("[style*='opacity']") as HTMLElement;
      expect(fader).not.toBeNull();
      expect(fader).toBe(logo.closest("[style*='opacity']"));
      expect(Number(fader.style.opacity)).toBe(1);

      setProgress(0.025);
      expect(Number(fader.style.opacity)).toBeCloseTo(0.5, 6);
      setProgress(0.05);
      expect(Number(fader.style.opacity)).toBe(0);
      setProgress(0.5);
      expect(Number(fader.style.opacity)).toBe(0);

      setProgress(0);
      expect(Number(fader.style.opacity)).toBe(1);
    });
  });

  it("holds the opening gate until the chart's history settles, then starts the fade", async () => {
    let settle!: (json: unknown) => void;
    const ohlcv = new Promise<unknown>((resolve) => {
      settle = resolve;
    });
    const client: MarketClient = {
      fetchTokenJson: () => Promise.resolve(tokenJson("0.05")),
      fetchLedgerSupply: () => Promise.resolve(LEDGER_8M),
      fetchOhlcvJson: () => ohlcv,
    };
    installFakeClient(client);
    await renderAscension();

    loadImages();
    // Background, hero and both swimmer parts are ready; only the chart is not.
    expect(gate()).toHaveAttribute("data-phase", "waiting");

    await act(async () => {
      settle(ohlcvJson(dailyRows(31, TODAY_SEC, (i) => 0.001 * (1 + i))));
    });
    await screen.findByTestId("price-chart-line");
    expect(gate()).toHaveAttribute("data-phase", "revealing");
  });

  it("does not hold the gate when price history is unavailable", async () => {
    installFakeClient(makeFakeClient());
    await renderAscension();
    loadImages();
    await screen.findByTestId("price-chart-unavailable");
    expect(gate()).toHaveAttribute("data-phase", "revealing");
  });
});
