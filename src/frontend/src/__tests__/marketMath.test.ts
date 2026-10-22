import { describe, expect, it } from "vitest";
import {
  buildHistory,
  computeMarketCap,
  formatMarketCap,
  ledgerSupplyToNumber,
  movingAverage,
  parseOhlcvResponse,
  parseTokenResponse,
  toPositiveNumber,
} from "../lib/market/marketMath";
import { DAY_MS, MIN_HISTORY_POINTS } from "../lib/market/types";
import { DAY_SEC, dailyRows, ohlcvJson, tokenJson } from "./marketTestUtils";

/** Day-aligned "newest candle" (UTC midnight). */
const NEWEST_SEC = Math.floor(Date.UTC(2026, 9, 18) / 1000);
const NOW_MS = NEWEST_SEC * 1000 + 3_600_000;

describe("token response parsing", () => {
  it("reads price and normalized supply, and never the provider market_cap_usd", () => {
    const parsed = parseTokenResponse(tokenJson("0.05", "8000000"));
    expect(parsed).toEqual({ priceUsd: 0.05, normalizedSupply: 8_000_000 });
    expect(Object.values(parsed)).not.toContain(999_999_999);
  });

  it("returns nulls for missing, malformed or non-positive values", () => {
    const empty = { priceUsd: null, normalizedSupply: null };
    expect(parseTokenResponse(null)).toEqual(empty);
    expect(parseTokenResponse({})).toEqual(empty);
    expect(parseTokenResponse({ data: { attributes: "x" } })).toEqual(empty);
    expect(parseTokenResponse(tokenJson("abc", 0))).toEqual(empty);
    expect(parseTokenResponse(tokenJson(-1, ""))).toEqual(empty);
    expect(toPositiveNumber(Number.NaN)).toBeNull();
    expect(toPositiveNumber("  ")).toBeNull();
  });
});

describe("ledger supply and market cap", () => {
  it("scales the raw ledger supply by 8 decimals (bigint safe)", () => {
    expect(ledgerSupplyToNumber(800_000_000_000_000n, 8)).toBe(8_000_000);
    expect(ledgerSupplyToNumber(150_000_000n, 8)).toBe(1.5);
    // Beyond Number.MAX_SAFE_INTEGER as a raw amount, still scaled correctly.
    expect(ledgerSupplyToNumber(123_456_789_012_345_678n, 8)).toBeCloseTo(
      1_234_567_890.1234567,
      3,
    );
  });

  it("rejects zero, negative and nonsensical decimals", () => {
    expect(ledgerSupplyToNumber(0n, 8)).toBeNull();
    expect(ledgerSupplyToNumber(-5n, 8)).toBeNull();
    expect(ledgerSupplyToNumber(100n, -1)).toBeNull();
    expect(ledgerSupplyToNumber(100n, 1.5)).toBeNull();
    expect(ledgerSupplyToNumber(100n, 99)).toBeNull();
  });

  it("market cap is price x supply, and null if either is unusable", () => {
    expect(computeMarketCap(0.05, 8_000_000)).toBeCloseTo(400_000, 6);
    expect(computeMarketCap(2, 3)).toBe(6);
    expect(computeMarketCap(null, 3)).toBeNull();
    expect(computeMarketCap(2, null)).toBeNull();
    expect(computeMarketCap(0, 3)).toBeNull();
    expect(computeMarketCap(Number.POSITIVE_INFINITY, 3)).toBeNull();
  });
});

describe("OHLCV history", () => {
  it("extracts the candle list, or [] for anything else", () => {
    const rows = [[1, 1, 1, 1, 1, 1]];
    expect(parseOhlcvResponse(ohlcvJson(rows))).toEqual(rows);
    expect(parseOhlcvResponse(null)).toEqual([]);
    expect(parseOhlcvResponse({ data: { attributes: {} } })).toEqual([]);
  });

  it("sorts oldest to newest and plots the CLOSE (not open/high/low)", () => {
    const base = NEWEST_SEC;
    const rows = [
      // newest first, as the API returns them; close is column 4
      [base, 5, 9, 1, 2, 10],
      [base - DAY_SEC, 5, 9, 1, 3, 10],
      [base - 2 * DAY_SEC, 5, 9, 1, 4, 10],
      [base - 3 * DAY_SEC, 5, 9, 1, 5, 10],
      [base - 4 * DAY_SEC, 5, 9, 1, 6, 10],
    ];
    const pts = buildHistory(rows, NOW_MS);
    expect(pts).not.toBeNull();
    expect(pts?.map((p) => p.price)).toEqual([6, 5, 4, 3, 2]);
    const ts = (pts ?? []).map((p) => p.t);
    expect(ts).toEqual([...ts].sort((a, b) => a - b));
    expect(ts[ts.length - 1]).toBe(base * 1000);
  });

  it("de-duplicates candles from the same UTC day, keeping the higher volume", () => {
    const rows = [
      ...dailyRows(5, NEWEST_SEC),
      // duplicate of the newest day with a smaller volume and a different close
      [NEWEST_SEC + 600, 7, 7, 7, 7, 1],
    ];
    const pts = buildHistory(rows, NOW_MS) ?? [];
    expect(pts).toHaveLength(5);
    expect(pts[pts.length - 1].price).toBe(5);
  });

  it("keeps only the last 30 days", () => {
    const pts = buildHistory(dailyRows(45, NEWEST_SEC), NOW_MS) ?? [];
    expect(pts).toHaveLength(30);
    expect(pts[0].t).toBe(NEWEST_SEC * 1000 - 29 * DAY_MS);
    expect(pts[pts.length - 1].t).toBe(NEWEST_SEC * 1000);
  });

  it("ignores malformed rows and returns null below the minimum point count", () => {
    expect(MIN_HISTORY_POINTS).toBe(5);
    const bad: unknown[] = [
      null,
      "x",
      [NEWEST_SEC, 0, 0, 0, 0, 1],
      [NEWEST_SEC - DAY_SEC, 1, 1, 1],
    ];
    expect(buildHistory([...dailyRows(4, NEWEST_SEC), ...bad], NOW_MS)).toBe(
      null,
    );
    expect(buildHistory([], NOW_MS)).toBeNull();
    expect(buildHistory(dailyRows(5, NEWEST_SEC), NOW_MS)).toHaveLength(5);
  });
});

describe("movingAverage", () => {
  const pts = [1, 2, 3, 4, 5].map((price, i) => ({ t: i, price }));

  it("is a centred 3-point window truncated at the edges, same length", () => {
    expect(movingAverage(pts, 3)).toEqual([1.5, 2, 3, 4, 4.5]);
  });

  it("window 1 is the identity; empty input gives empty output", () => {
    expect(movingAverage(pts, 1)).toEqual([1, 2, 3, 4, 5]);
    expect(movingAverage([], 3)).toEqual([]);
  });
});

describe("formatMarketCap", () => {
  it("formats compact tiers", () => {
    expect(formatMarketCap(912.4)).toBe("$912.40");
    expect(formatMarketCap(48_200)).toBe("$48.2K");
    expect(formatMarketCap(412_300)).toBe("$412.3K");
    expect(formatMarketCap(1_200_000)).toBe("$1.20M");
    expect(formatMarketCap(3_450_000_000)).toBe("$3.45B");
  });

  it("promotes a value that rounds up to the next tier", () => {
    expect(formatMarketCap(999_960)).toBe("$1.00M");
    expect(formatMarketCap(999.999)).toBe("$1.0K");
  });

  it("returns null (rendered as unavailable) for unusable values", () => {
    expect(formatMarketCap(null)).toBeNull();
    expect(formatMarketCap(0)).toBeNull();
    expect(formatMarketCap(-5)).toBeNull();
    expect(formatMarketCap(Number.NaN)).toBeNull();
    expect(formatMarketCap(Number.POSITIVE_INFINITY)).toBeNull();
  });
});
