/** Shared types and constants for the live JBBJ market data layer. */

export const TOKEN_LEDGER_ID = "ffi64-ziaaa-aaaam-qbg2q-cai";
export const POOL_ID = "dfc7w-kqaaa-aaaag-qm74a-cai";
export const GECKO_BASE = "https://api.geckoterminal.com/api/v2";
export const GECKO_ACCEPT = "application/json;version=20230302";
export const IC_HOST = "https://icp-api.io";

export const TOKEN_URL = `${GECKO_BASE}/networks/icp/tokens/${TOKEN_LEDGER_ID}`;
export const OHLCV_URL = `${GECKO_BASE}/networks/icp/pools/${POOL_ID}/ohlcv/day?aggregate=1&limit=31&currency=usd`;

export const DAY_MS = 86_400_000;
export const HISTORY_DAYS = 30;
export const MIN_HISTORY_POINTS = 5;

export type MarketStatus = "loading" | "live" | "stale" | "unavailable";
export type SupplySource = "ledger" | "geckoterminal";

export interface HistoryPoint {
  /** Day start, milliseconds since epoch (UTC). */
  t: number;
  /** Daily CLOSE price in USD. */
  price: number;
}

export interface MarketSnapshot {
  status: MarketStatus;
  priceUsd: number | null;
  /** Ledger total supply (the ICRC-1 minting account holds nothing). */
  circulatingSupply: number | null;
  marketCapUsd: number | null;
  /**
   * LIMITATION: no maximum supply is known, so FDV is the same figure as
   * `marketCapUsd` (price x total supply). Kept as a separate field so a real
   * max supply can be introduced later without touching consumers.
   */
  fdvUsd: number | null;
  supplySource: SupplySource | null;
  history: HistoryPoint[] | null;
  historyStatus: MarketStatus;
  /** Epoch ms of the last successful price/supply update. */
  updatedAt: number | null;
  error?: string;
}

/** Parsed GeckoTerminal token attributes; null when absent or invalid. */
export interface TokenAttributes {
  priceUsd: number | null;
  normalizedSupply: number | null;
}

export interface LedgerSupply {
  totalSupply: bigint;
  decimals: number;
}

/** Network access, injectable for tests. Every method must honour `signal`. */
export interface MarketClient {
  fetchTokenJson(signal: AbortSignal): Promise<unknown>;
  fetchOhlcvJson(signal: AbortSignal): Promise<unknown>;
  fetchLedgerSupply(signal: AbortSignal): Promise<LedgerSupply>;
}
