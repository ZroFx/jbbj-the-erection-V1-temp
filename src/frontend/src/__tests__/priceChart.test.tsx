import "@testing-library/jest-dom/vitest";
import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
} from "@testing-library/react";
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { PriceChart, formatPrice } from "../components/ascension/PriceChart";
import {
  markSceneReady,
  resetSceneReady,
  useSceneReveal,
} from "../lib/ascension/sceneReady";
import { useAscensionStore } from "../lib/ascension/store";
import {
  resetVisualSettings,
  setVisualSetting,
} from "../lib/debug/visualSettings";
import { getMarketSnapshot, resetMarketStore } from "../lib/market/marketStore";
import type { MarketClient } from "../lib/market/types";
import {
  dailyRows,
  forceRefresh,
  installFakeClient,
  makeFakeClient,
  ohlcvJson,
  tokenJson,
} from "./marketTestUtils";
import { installMatchMedia, resetAscensionStore, touch } from "./testUtils";

/**
 * Component/integration coverage of the hero price chart in jsdom, driven
 * through the market store's client seam (no network). It asserts visibility,
 * scene-gate readiness and content; it does not render real pixels.
 */

const TODAY_SEC = Math.floor(Date.now() / 86_400_000) * 86_400;
const LEDGER_8M = { totalSupply: 800_000_000_000_000n, decimals: 8 };

beforeAll(() => {
  installMatchMedia(true);
  // Older jsdom builds have no PointerEvent, which would drop clientX.
  if (typeof globalThis.PointerEvent === "undefined") {
    class PointerEventShim extends MouseEvent {}
    Object.defineProperty(globalThis, "PointerEvent", {
      configurable: true,
      writable: true,
      value: PointerEventShim,
    });
  }
});
beforeEach(() => {
  resetAscensionStore();
  resetSceneReady();
});
afterEach(() => {
  cleanup();
  resetMarketStore();
  resetSceneReady();
  vi.restoreAllMocks();
});

function setProgress(p: number): void {
  act(() => {
    useAscensionStore.setState({ target: p, progress: p });
  });
}

async function renderChart(opts: { history?: boolean } = {}) {
  const withHistory = opts.history !== false;
  installFakeClient(
    makeFakeClient({
      token: tokenJson("0.05"),
      ledger: LEDGER_8M,
      ohlcv: withHistory
        ? ohlcvJson(dailyRows(31, TODAY_SEC, (i) => 0.001 * (1 + i)))
        : new Error("no history"),
    }),
  );
  await forceRefresh();
  return render(
    <div>
      <PriceChart />
    </div>,
  );
}

const revealed = () =>
  screen.getByTestId("price-chart").getAttribute("data-revealed") === "true";

/** The other four scene parts, so the chart is the only thing the gate waits on. */
function markOtherPartsReady(): void {
  act(() => {
    markSceneReady("background");
    markSceneReady("hero");
    markSceneReady("swimmers-far");
    markSceneReady("swimmers-mid");
  });
}

describe("PriceChart stays visible while and after scrolling", () => {
  it("is visible at the landing position without any scroll intent", async () => {
    await renderChart();
    const root = screen.getByTestId("price-chart");
    expect(revealed()).toBe(true);
    expect(root).toHaveAttribute("aria-hidden", "false");
    expect(screen.getByTestId("price-chart-line")).toBeInTheDocument();
  });

  it("stays visible while scrolling down, far past the old 2% hide threshold, and back", async () => {
    await renderChart();
    for (const p of [0.005, 0.015, 0.03, 0.2, 0.5, 1, 0.5, 0.02, 0]) {
      setProgress(p);
      expect(revealed()).toBe(true);
      expect(screen.getByTestId("price-chart")).toHaveAttribute(
        "aria-hidden",
        "false",
      );
      expect(screen.getByTestId("price-chart-line")).toBeInTheDocument();
    }
  });

  it("has no opacity fade bound to scroll progress", async () => {
    await renderChart();
    const root = screen.getByTestId("price-chart");
    const before = root.style.opacity;
    for (const p of [0, 0.03, 0.5, 1]) {
      setProgress(p);
      expect(root.style.opacity).toBe(before);
    }
    expect(Number(root.style.opacity || 1)).toBeGreaterThan(0);
  });

  it("ignores wheel, key and swipe intent: it is neither revealed nor hidden by them", async () => {
    await renderChart();
    fireEvent.wheel(window, { deltaY: -100 });
    fireEvent.keyDown(window, { key: "ArrowUp" });
    fireEvent.keyDown(window, { key: "PageUp" });
    touch("touchstart", 300);
    touch("touchmove", 600);
    touch("touchend");
    expect(revealed()).toBe(true);
    fireEvent.wheel(window, { deltaY: 100 });
    fireEvent.keyDown(window, { key: "ArrowDown" });
    expect(revealed()).toBe(true);
  });

  it("never blocks scrolling: no preventDefault on the intent events", async () => {
    await renderChart();
    const wheel = new WheelEvent("wheel", { deltaY: 100, cancelable: true });
    window.dispatchEvent(wheel);
    const key = new KeyboardEvent("keydown", {
      key: "ArrowDown",
      cancelable: true,
    });
    window.dispatchEvent(key);
    expect(wheel.defaultPrevented).toBe(false);
    expect(key.defaultPrevented).toBe(false);
  });
});

describe("PriceChart scene-gate readiness", () => {
  /** A client whose price history can be settled by the test. */
  function pendingHistoryClient(): {
    client: MarketClient;
    settle: (json: unknown) => void;
    fail: (error: Error) => void;
  } {
    let settle!: (json: unknown) => void;
    let fail!: (error: Error) => void;
    const ohlcv = new Promise<unknown>((resolve, reject) => {
      settle = resolve;
      fail = reject;
    });
    const client: MarketClient = {
      fetchTokenJson: () => Promise.resolve(tokenJson("0.05")),
      fetchLedgerSupply: () => Promise.resolve(LEDGER_8M),
      fetchOhlcvJson: () => ohlcv,
    };
    return { client, settle, fail };
  }

  it("holds the gate and stays faded out while history is loading, then reports 'chart' ready and fades in", async () => {
    const { client, settle } = pendingHistoryClient();
    installFakeClient(client);
    const { result } = renderHook(() => useSceneReveal());
    markOtherPartsReady();
    render(<PriceChart />);

    expect(revealed()).toBe(false);
    expect(screen.getByTestId("price-chart")).toHaveAttribute(
      "aria-hidden",
      "true",
    );
    expect(result.current).toBe("waiting");

    await act(async () => {
      settle(ohlcvJson(dailyRows(31, TODAY_SEC, (i) => 0.001 * (1 + i))));
    });
    await screen.findByTestId("price-chart-line");
    expect(revealed()).toBe(true);
    expect(screen.getByTestId("price-chart")).toHaveAttribute(
      "aria-hidden",
      "false",
    );
    expect(result.current).toBe("revealing");
  });

  it("does not hang the gate when the history request fails", async () => {
    const { client, fail } = pendingHistoryClient();
    installFakeClient(client);
    const { result } = renderHook(() => useSceneReveal());
    markOtherPartsReady();
    render(<PriceChart />);
    expect(result.current).toBe("waiting");

    await act(async () => {
      fail(new Error("offline"));
    });
    await screen.findByTestId("price-chart-unavailable");
    expect(result.current).toBe("revealing");
  });

  it("does not hang the gate when every market source is unavailable", async () => {
    installFakeClient(makeFakeClient());
    await forceRefresh();
    const { result } = renderHook(() => useSceneReveal());
    markOtherPartsReady();
    render(<PriceChart />);
    expect(screen.getByTestId("price-chart-unavailable")).toBeInTheDocument();
    expect(result.current).toBe("revealing");
  });

  it("does not hang the gate for fewer than 5 history points", async () => {
    installFakeClient(
      makeFakeClient({
        token: tokenJson("0.05"),
        ledger: LEDGER_8M,
        ohlcv: ohlcvJson(dailyRows(4, TODAY_SEC)),
      }),
    );
    await forceRefresh();
    const { result } = renderHook(() => useSceneReveal());
    markOtherPartsReady();
    render(<PriceChart />);
    expect(screen.getByTestId("price-chart-unavailable")).toBeInTheDocument();
    expect(result.current).toBe("revealing");
  });
});

describe("PriceChart content", () => {
  it("shows the 30D label, the live market cap and exactly one line (no ATH, no grid, no controls)", async () => {
    await renderChart();
    const root = screen.getByTestId("price-chart");
    expect(root).toHaveTextContent("30D");
    expect(screen.getByTestId("price-chart-cap")).toHaveTextContent(
      "$400.0K MCAP",
    );
    expect(screen.getAllByTestId("price-chart-line")).toHaveLength(1);
    expect(screen.queryByTestId("price-chart-unavailable")).toBeNull();
    expect(root).not.toHaveTextContent(/ATH/i);
    expect(root.querySelectorAll("button, select, input")).toHaveLength(0);
    expect(root.querySelectorAll("line, rect")).toHaveLength(0);
  });

  it("shows the raw price and UTC date of the hovered point in a tooltip", async () => {
    await renderChart();
    const hist = getMarketSnapshot().history ?? [];
    expect(hist).toHaveLength(30);

    // The pointer surface is the box that wraps the chart's SVG line.
    const surface = screen.getByTestId("price-chart-line").closest("svg")
      ?.parentElement as HTMLElement | null;
    expect(surface).not.toBeNull();
    if (!surface) return;
    vi.spyOn(surface, "getBoundingClientRect").mockReturnValue({
      left: 0,
      top: 0,
      right: 500,
      bottom: 100,
      width: 500,
      height: 100,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });

    expect(
      screen.getByTestId("price-chart").querySelector("[data-ocid$=tooltip]"),
    ).toBeNull();
    fireEvent.pointerMove(surface, { clientX: 500 });
    const tooltip = screen
      .getByTestId("price-chart")
      .querySelector<HTMLElement>('[data-ocid="price_chart.tooltip"]');
    expect(tooltip).not.toBeNull();
    const last = hist[hist.length - 1];
    const date = new Date(last.t).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      timeZone: "UTC",
    });
    expect(tooltip).toHaveTextContent(date);
    // Raw close, not the smoothed line value.
    expect(tooltip).toHaveTextContent(formatPrice(last.price));
    expect(last.price).toBeCloseTo(0.031, 10);

    fireEvent.pointerMove(surface, { clientX: 0 });
    expect(screen.getByTestId("price-chart")).toHaveTextContent(
      formatPrice(hist[0].price),
    );

    fireEvent.pointerLeave(surface);
    expect(
      screen.getByTestId("price-chart").querySelector("[data-ocid$=tooltip]"),
    ).toBeNull();
  });

  it("shows 'Price history unavailable' (no line, no fake data) when history fails", async () => {
    await renderChart({ history: false });
    expect(screen.getByTestId("price-chart-unavailable")).toHaveTextContent(
      "Price history unavailable",
    );
    expect(screen.queryByTestId("price-chart-line")).toBeNull();
    // Market cap is independent of the history request.
    expect(screen.getByTestId("price-chart-cap")).toHaveTextContent("$400.0K");
  });

  it("shows 'Price history unavailable' and an unavailable cap when every API fails", async () => {
    installFakeClient(makeFakeClient());
    await forceRefresh();
    render(<PriceChart />);
    expect(screen.getByTestId("price-chart-unavailable")).toHaveTextContent(
      "Price history unavailable",
    );
    expect(screen.getByTestId("price-chart-cap")).toHaveTextContent(
      "Unavailable",
    );
    expect(screen.getByTestId("price-chart-cap")).not.toHaveTextContent("$");
  });

  it("shows 'Price history unavailable' for fewer than 5 points", async () => {
    installFakeClient(
      makeFakeClient({
        token: tokenJson("0.05"),
        ledger: LEDGER_8M,
        ohlcv: ohlcvJson(dailyRows(4, TODAY_SEC)),
      }),
    );
    await forceRefresh();
    render(<PriceChart />);
    expect(screen.getByTestId("price-chart-unavailable")).toBeInTheDocument();
    expect(screen.queryByTestId("price-chart-line")).toBeNull();
  });
});

describe("PriceChart visual settings", () => {
  afterEach(() => {
    act(() => resetVisualSettings());
  });

  it("draws the line at 4px with the glow at full strength by default", async () => {
    await renderChart();
    expect(screen.getByTestId("price-chart-line")).toHaveAttribute(
      "stroke-width",
      "4",
    );
    expect(screen.getByTestId("price-chart-glow")).toHaveAttribute(
      "stroke-width",
      "4",
    );
  });

  it("applies line width and glow changes immediately", async () => {
    await renderChart();
    act(() => {
      setVisualSetting("chartLineWidth", 5);
      setVisualSetting("chartGlowIntensity", 2);
    });
    expect(screen.getByTestId("price-chart-line")).toHaveAttribute(
      "stroke-width",
      "5",
    );
    expect(screen.getByTestId("price-chart-glow")).toHaveAttribute(
      "stroke-width",
      "8",
    );
  });

  it("removes the glow at intensity 0 and restores it on reset", async () => {
    await renderChart();
    act(() => setVisualSetting("chartGlowIntensity", 0));
    expect(screen.queryByTestId("price-chart-glow")).toBeNull();
    expect(screen.getByTestId("price-chart-line")).toBeInTheDocument();
    act(() => resetVisualSettings());
    expect(screen.getByTestId("price-chart-glow")).toBeInTheDocument();
    expect(screen.getByTestId("price-chart-line")).toHaveAttribute(
      "stroke-width",
      "4",
    );
  });
});

describe("formatPrice", () => {
  it("keeps ~4 significant digits for tiny prices and dashes for bad values", () => {
    expect(formatPrice(0.031)).toBe("$0.03100");
    expect(formatPrice(1.5)).toBe("$1.5000");
    expect(formatPrice(250)).toBe("$250.00");
    expect(formatPrice(0)).toBe("—");
    expect(formatPrice(Number.NaN)).toBe("—");
  });
});
