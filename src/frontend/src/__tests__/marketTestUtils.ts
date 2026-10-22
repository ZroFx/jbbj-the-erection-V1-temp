/**
 * Test helpers for the live market layer. Everything goes through the store's
 * `setMarketClient` seam, so no test touches the network.
 */
import {
  refreshMarket,
  resetMarketStore,
  setMarketClient,
} from "../lib/market/marketStore";
import type { LedgerSupply, MarketClient } from "../lib/market/types";

export const DAY_SEC = 86_400;

/** GeckoTerminal token response with the given attribute values. */
export function tokenJson(
  priceUsd: string | number | null,
  normalizedSupply?: string | number | null,
): unknown {
  return {
    data: {
      attributes: {
        price_usd: priceUsd,
        normalized_total_supply: normalizedSupply ?? null,
        // A bogus provider figure the app must NOT display.
        market_cap_usd: "999999999",
      },
    },
  };
}

/** GeckoTerminal OHLCV response; rows are [tsSec, o, h, l, c, v]. */
export function ohlcvJson(rows: unknown[]): unknown {
  return { data: { attributes: { ohlcv_list: rows } } };
}

/** `n` consecutive daily rows ending at `endSec`, newest first (as the API does). */
export function dailyRows(
  n: number,
  endSec: number,
  closeOf: (i: number) => number = (i) => 1 + i,
): number[][] {
  const rows: number[][] = [];
  for (let i = n - 1; i >= 0; i--) {
    const ts = endSec - (n - 1 - i) * DAY_SEC;
    const close = closeOf(i);
    rows.push([ts, close, close, close, close, 100]);
  }
  return rows;
}

export interface FakeClientOptions {
  token?: unknown | Error;
  ledger?: LedgerSupply | Error;
  ohlcv?: unknown | Error;
}

export interface FakeClient extends MarketClient {
  calls: { token: number; ledger: number; ohlcv: number };
  set(next: FakeClientOptions): void;
}

function settle<T>(v: T | Error): Promise<T> {
  return v instanceof Error ? Promise.reject(v) : Promise.resolve(v);
}

/** A controllable MarketClient. Omitted sources reject (offline). */
export function makeFakeClient(opts: FakeClientOptions = {}): FakeClient {
  const offline = new Error("offline");
  const state: Required<FakeClientOptions> = {
    token: opts.token ?? offline,
    ledger: opts.ledger ?? offline,
    ohlcv: opts.ohlcv ?? offline,
  };
  const calls = { token: 0, ledger: 0, ohlcv: 0 };
  return {
    calls,
    set(next) {
      Object.assign(state, next);
    },
    fetchTokenJson: () => {
      calls.token += 1;
      return settle(state.token);
    },
    fetchLedgerSupply: () => {
      calls.ledger += 1;
      return settle(state.ledger);
    },
    fetchOhlcvJson: () => {
      calls.ohlcv += 1;
      return settle(state.ohlcv);
    },
  };
}

/** Pristine store wired to `client`. Pair with `resetMarketStore()` in afterEach. */
export function installFakeClient(client: MarketClient): void {
  resetMarketStore();
  setMarketClient(client);
}

/** Forces a refresh and waits for it to settle. */
export async function forceRefresh(): Promise<void> {
  await refreshMarket({ force: true });
}
