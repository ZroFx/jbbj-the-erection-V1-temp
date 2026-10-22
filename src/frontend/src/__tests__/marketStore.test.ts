import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  POLL_INTERVAL_MS,
  getMarketSnapshot,
  refreshMarket,
  resetMarketStore,
  startMarketPolling,
  subscribeMarket,
} from "../lib/market/marketStore";
import {
  type FakeClient,
  dailyRows,
  forceRefresh,
  installFakeClient,
  makeFakeClient,
  ohlcvJson,
  tokenJson,
} from "./marketTestUtils";

const LEDGER_8M = { totalSupply: 800_000_000_000_000n, decimals: 8 };

function liveClient(): FakeClient {
  return makeFakeClient({
    token: tokenJson("0.05"),
    ledger: LEDGER_8M,
    ohlcv: ohlcvJson(
      dailyRows(31, Math.floor(Date.now() / 86_400_000) * 86_400),
    ),
  });
}

afterEach(() => {
  resetMarketStore();
  vi.useRealTimers();
});

describe("market store: live values", () => {
  it("starts in a loading state with no numbers", () => {
    resetMarketStore();
    const s = getMarketSnapshot();
    expect(s.status).toBe("loading");
    expect(s.marketCapUsd).toBeNull();
    expect(s.priceUsd).toBeNull();
    expect(s.history).toBeNull();
  });

  it("marketCap = GeckoTerminal price x ledger supply; FDV equals it", async () => {
    const client = liveClient();
    installFakeClient(client);
    await forceRefresh();
    const s = getMarketSnapshot();
    expect(s.status).toBe("live");
    expect(s.priceUsd).toBe(0.05);
    expect(s.circulatingSupply).toBe(8_000_000);
    expect(s.supplySource).toBe("ledger");
    expect(s.marketCapUsd).toBeCloseTo(400_000, 6);
    expect(s.fdvUsd).toBe(s.marketCapUsd);
    // The bogus provider market_cap_usd (999999999) is never displayed.
    expect(s.marketCapUsd).not.toBe(999_999_999);
    expect(s.error).toBeUndefined();
    expect(s.updatedAt).not.toBeNull();
  });

  it("loads a 30-day history of closes, oldest first", async () => {
    installFakeClient(liveClient());
    await forceRefresh();
    const s = getMarketSnapshot();
    expect(s.historyStatus).toBe("live");
    expect(s.history).toHaveLength(30);
    const hist = s.history ?? [];
    expect(hist[0].t).toBeLessThan(hist[hist.length - 1].t);
  });

  it("falls back to GeckoTerminal's normalized supply when the ledger fails", async () => {
    installFakeClient(
      makeFakeClient({
        token: tokenJson("0.1", "2000000"),
        ledger: new Error("ledger down"),
      }),
    );
    await forceRefresh();
    const s = getMarketSnapshot();
    expect(s.status).toBe("live");
    expect(s.supplySource).toBe("geckoterminal");
    expect(s.marketCapUsd).toBeCloseTo(200_000, 6);
  });

  it("notifies subscribers and stops after unsubscribe", async () => {
    installFakeClient(liveClient());
    const listener = vi.fn();
    const off = subscribeMarket(listener);
    await forceRefresh();
    expect(listener).toHaveBeenCalled();
    const n = listener.mock.calls.length;
    off();
    await forceRefresh();
    expect(listener.mock.calls.length).toBe(n);
  });
});

describe("market store: failures never fake a value", () => {
  it("is unavailable, with null values and no exception, when every API fails", async () => {
    installFakeClient(makeFakeClient());
    await expect(forceRefresh()).resolves.toBeUndefined();
    const s = getMarketSnapshot();
    expect(s.status).toBe("unavailable");
    expect(s.priceUsd).toBeNull();
    expect(s.circulatingSupply).toBeNull();
    expect(s.marketCapUsd).toBeNull();
    expect(s.fdvUsd).toBeNull();
    expect(s.history).toBeNull();
    expect(s.historyStatus).toBe("unavailable");
    expect(s.error).toBeTruthy();
  });

  it("treats malformed payloads as unavailable too", async () => {
    installFakeClient(
      makeFakeClient({
        token: { nope: true },
        ledger: { totalSupply: 0n, decimals: 8 },
        ohlcv: "garbage",
      }),
    );
    await forceRefresh();
    const s = getMarketSnapshot();
    expect(s.status).toBe("unavailable");
    expect(s.marketCapUsd).toBeNull();
    expect(s.historyStatus).toBe("unavailable");
  });

  it("has no market cap with a supply but no price (stale, never invented)", async () => {
    installFakeClient(makeFakeClient({ ledger: LEDGER_8M }));
    await forceRefresh();
    const s = getMarketSnapshot();
    expect(s.status).toBe("stale");
    expect(s.circulatingSupply).toBe(8_000_000);
    expect(s.marketCapUsd).toBeNull();
  });

  it("history with fewer than 5 points is unavailable", async () => {
    installFakeClient(
      makeFakeClient({
        token: tokenJson("0.05"),
        ledger: LEDGER_8M,
        ohlcv: ohlcvJson(
          dailyRows(3, Math.floor(Date.now() / 86_400_000) * 86_400),
        ),
      }),
    );
    await forceRefresh();
    const s = getMarketSnapshot();
    expect(s.status).toBe("live");
    expect(s.history).toBeNull();
    expect(s.historyStatus).toBe("unavailable");
  });

  it("keeps the last good values, marked stale, when a later refresh fails", async () => {
    const client = liveClient();
    installFakeClient(client);
    await forceRefresh();
    const good = getMarketSnapshot();
    expect(good.status).toBe("live");

    client.set({
      token: new Error("429"),
      ledger: new Error("down"),
      ohlcv: new Error("down"),
    });
    await forceRefresh();
    const s = getMarketSnapshot();
    expect(s.status).toBe("stale");
    expect(s.priceUsd).toBe(good.priceUsd);
    expect(s.circulatingSupply).toBe(good.circulatingSupply);
    expect(s.marketCapUsd).toBe(good.marketCapUsd);
    expect(s.error).toBeTruthy();
  });

  it("returns to live once the APIs recover", async () => {
    const client = makeFakeClient();
    installFakeClient(client);
    await forceRefresh();
    expect(getMarketSnapshot().status).toBe("unavailable");
    client.set({ token: tokenJson("0.2"), ledger: LEDGER_8M });
    await forceRefresh();
    const s = getMarketSnapshot();
    expect(s.status).toBe("live");
    expect(s.marketCapUsd).toBeCloseTo(1_600_000, 4);
  });

  it("never throws or rejects with the real client and no network", async () => {
    resetMarketStore(); // default client; global fetch rejects (setup.ts)
    await expect(refreshMarket({ force: true })).resolves.toBeUndefined();
    const s = getMarketSnapshot();
    expect(s.status).toBe("unavailable");
    expect(s.marketCapUsd).toBeNull();
  }, 20_000);
});

describe("market store: refresh cadence", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  it("refreshes every 60s while polling and stops when released", async () => {
    expect(POLL_INTERVAL_MS).toBe(60_000);
    const client = liveClient();
    installFakeClient(client);
    const stop = startMarketPolling();
    await vi.advanceTimersByTimeAsync(0);
    expect(client.calls.token).toBe(1);

    await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS);
    expect(client.calls.token).toBe(2);
    await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS);
    expect(client.calls.token).toBe(3);
    // History is far cheaper to keep: not refetched every minute.
    expect(client.calls.ohlcv).toBe(1);

    stop();
    await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS * 3);
    expect(client.calls.token).toBe(3);
  });

  it("is ref-counted: a second consumer shares the timer", async () => {
    const client = liveClient();
    installFakeClient(client);
    const stopA = startMarketPolling();
    const stopB = startMarketPolling();
    await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS);
    expect(client.calls.token).toBe(2); // not doubled

    stopA();
    stopA(); // idempotent
    await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS);
    expect(client.calls.token).toBe(3); // still polling for B

    stopB();
    await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS * 2);
    expect(client.calls.token).toBe(3);
  });

  it("serves repeated unforced refreshes from a short cache", async () => {
    const client = liveClient();
    installFakeClient(client);
    await refreshMarket();
    await refreshMarket();
    expect(client.calls.token).toBe(1);
  });

  it("keeps polling after failures without throwing", async () => {
    const client = makeFakeClient();
    installFakeClient(client);
    startMarketPolling();
    await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS * 2);
    expect(client.calls.token).toBe(3);
    expect(getMarketSnapshot().status).toBe("unavailable");
  });
});
