import "@testing-library/jest-dom/vitest";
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
import { LiveMarketCap } from "../components/ascension/LiveMarketCap";
import { useAscensionStore } from "../lib/ascension/store";
import { resetMarketStore } from "../lib/market/marketStore";
import type { MarketSnapshot } from "../lib/market/types";
import AscensionPage from "../pages/Ascension";
import {
  installFakeClient,
  makeFakeClient,
  tokenJson,
} from "./marketTestUtils";
import { installDomShims, renderWithRouter, resetInfra } from "./mockInfra";
import { installMatchMedia, resetAscensionStore } from "./testUtils";

vi.mock(
  "@caffeineai/core-infrastructure",
  async () => (await import("./mockInfra")).infraModule,
);

function snap(patch: Partial<MarketSnapshot> = {}): MarketSnapshot {
  return {
    status: "live",
    priceUsd: 0.05,
    circulatingSupply: 8_000_000,
    marketCapUsd: 400_000,
    fdvUsd: 400_000,
    supplySource: "ledger",
    history: null,
    historyStatus: "unavailable",
    updatedAt: 1,
    ...patch,
  };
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

describe("LiveMarketCap block", () => {
  it("shows the label and the compact market cap with a live status", () => {
    render(<LiveMarketCap market={snap()} />);
    expect(screen.getByText("JBBJ Market Cap")).toBeInTheDocument();
    expect(screen.getByTestId("live-market-cap-value")).toHaveTextContent(
      "$400.0K",
    );
    expect(screen.getByTestId("live-market-cap")).toHaveAttribute(
      "data-status",
      "live",
    );
    expect(screen.getByTestId("live-market-cap-dot")).toHaveClass("bg-primary");
  });

  it("shows an em dash and 'Unavailable' (never a number) without a market cap", () => {
    render(
      <LiveMarketCap
        market={snap({
          status: "unavailable",
          priceUsd: null,
          circulatingSupply: null,
          marketCapUsd: null,
          fdvUsd: null,
          supplySource: null,
          updatedAt: null,
        })}
      />,
    );
    const value = screen.getByTestId("live-market-cap-value");
    expect(value).toHaveTextContent("—");
    expect(value).toHaveTextContent("Unavailable");
    expect(value).not.toHaveTextContent("$");
    expect(screen.getByTestId("live-market-cap")).toHaveAttribute(
      "data-status",
      "unavailable",
    );
    expect(screen.getByTestId("live-market-cap-dot")).not.toHaveClass(
      "bg-primary",
    );
  });

  it("keeps showing the last good value when stale, with a muted dot", () => {
    render(<LiveMarketCap market={snap({ status: "stale" })} />);
    expect(screen.getByTestId("live-market-cap-value")).toHaveTextContent(
      "$400.0K",
    );
    expect(screen.getByTestId("live-market-cap")).toHaveAttribute(
      "data-status",
      "stale",
    );
    expect(screen.getByTestId("live-market-cap-dot")).not.toHaveClass(
      "bg-primary",
    );
  });

  it("is click-through and does not depend on a scroll prop", () => {
    render(<LiveMarketCap market={snap()} />);
    expect(screen.getByTestId("live-market-cap")).toHaveClass(
      "pointer-events-none",
    );
  });
});

describe("LiveMarketCap on the Ascension page", () => {
  async function renderPage(): Promise<void> {
    renderWithRouter(AscensionPage);
    await screen.findByTestId("layer-foreground");
  }

  it("displays price x ledger supply and does not change with scroll progress", async () => {
    installFakeClient(
      makeFakeClient({
        token: tokenJson("0.05"),
        ledger: { totalSupply: 800_000_000_000_000n, decimals: 8 },
      }),
    );
    await renderPage();
    const value = await screen.findByText("$400.0K", {
      selector: '[data-testid="live-market-cap-value"]',
    });
    expect(value).toBeVisible();

    for (const p of [0, 0.3, 0.9]) {
      act(() => {
        useAscensionStore.setState({ target: p, progress: p });
      });
      expect(screen.getByTestId("live-market-cap-value")).toHaveTextContent(
        "$400.0K",
      );
      expect(screen.getByTestId("live-market-cap-value")).toBeVisible();
      expect(screen.getByText("JBBJ Market Cap")).toBeVisible();
    }
  });

  it("shows Unavailable on the page when the APIs fail, while the HUD keeps working", async () => {
    installFakeClient(makeFakeClient());
    await renderPage();
    expect(screen.getByTestId("live-market-cap-value")).toHaveTextContent(
      "Unavailable",
    );
    expect(screen.getByText("ERECTION LEVEL")).toBeInTheDocument();
    expect(screen.getByTestId("current-mc")).toBeVisible();
  });
});
