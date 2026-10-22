import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { LiveMarketCap } from "../components/ascension/LiveMarketCap";
import { ReadingHud } from "../components/ascension/ReadingHud";
import type { MarketSnapshot } from "../lib/market/types";

/**
 * LiveMarketCap and ReadingHud (ERECTION LEVEL) must read as a matched pair:
 * jsdom does not load the Tailwind stylesheet, so the shared typography is
 * asserted through the typography utility classes of the label and the value.
 */

afterEach(() => cleanup());

const LIVE: MarketSnapshot = {
  status: "live",
  priceUsd: 0.05,
  circulatingSupply: 8_000_000,
  marketCapUsd: 400_000,
  fdvUsd: 400_000,
  supplySource: "ledger",
  history: null,
  historyStatus: "unavailable",
  updatedAt: 1,
};

// Font family, weight, size, tracking and numeric features. Line-height
// (`leading-*`) is deliberately not compared: LiveMarketCap pins `leading-none`
// to fit its fixed-height block, which is a layout choice rather than a font.
const TYPOGRAPHY =
  /^(?:[a-z]+:)*(?:text-(?:xs|sm|base|lg|[2-9]?xl|\[[^\]]+\])|font-[a-z]+|tracking-[^\s]+|tabular-nums|label-cine|uppercase)$/;

/** Typography utility classes of an element, order-independent. */
function typography(el: HTMLElement): string[] {
  return el.className
    .split(/\s+/)
    .filter((c) => TYPOGRAPHY.test(c))
    .sort();
}

function labelOf(text: string): HTMLElement {
  return screen.getByText(text);
}

describe("LiveMarketCap and ReadingHud share typography", () => {
  it("renders the market cap value and the timeline level reading with identical typography", () => {
    render(
      <>
        <LiveMarketCap market={LIVE} />
        <ReadingHud mc={250_000} progress={0.5} />
      </>,
    );
    const marketCap = screen.getByTestId("live-market-cap-value");
    const level = screen.getByTestId("current-mc");
    expect(marketCap).toHaveTextContent("$400.0K");
    expect(level).toHaveTextContent("$250,000");

    const marketCapType = typography(marketCap);
    expect(marketCapType.length).toBeGreaterThan(0);
    expect(typography(level)).toEqual(marketCapType);
  });

  it("renders both labels with identical typography", () => {
    render(
      <>
        <LiveMarketCap market={LIVE} />
        <ReadingHud mc={250_000} progress={0.5} />
      </>,
    );
    const marketCapLabel = labelOf("JBBJ Market Cap");
    const levelLabel = labelOf("ERECTION LEVEL");
    expect(typography(levelLabel)).toEqual(typography(marketCapLabel));
    expect(typography(levelLabel).length).toBeGreaterThan(0);
  });

  it("keeps the shared typography when the market cap is unavailable", () => {
    render(
      <>
        <LiveMarketCap
          market={{
            ...LIVE,
            status: "unavailable",
            priceUsd: null,
            circulatingSupply: null,
            marketCapUsd: null,
            fdvUsd: null,
            supplySource: null,
          }}
        />
        <ReadingHud mc={0} progress={0} />
      </>,
    );
    expect(screen.getByTestId("live-market-cap-value")).toHaveTextContent(
      "Unavailable",
    );
    expect(typography(screen.getByTestId("current-mc"))).toEqual(
      typography(screen.getByTestId("live-market-cap-value")),
    );
  });
});
