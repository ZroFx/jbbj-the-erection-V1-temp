import {
  DAY_MS,
  HISTORY_DAYS,
  type HistoryPoint,
  MIN_HISTORY_POINTS,
  type TokenAttributes,
} from "./types";

/** Finite number > 0 from a number or numeric string, otherwise null. */
export function toPositiveNumber(value: unknown): number | null {
  const n =
    typeof value === "number"
      ? value
      : typeof value === "string" && value.trim() !== ""
        ? Number(value)
        : Number.NaN;
  return Number.isFinite(n) && n > 0 ? n : null;
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null;
}

/** Reads data.attributes from a GeckoTerminal response. Never uses market_cap_usd. */
export function parseTokenResponse(json: unknown): TokenAttributes {
  const data = isRecord(json) ? json.data : undefined;
  const attrs = isRecord(data) ? data.attributes : undefined;
  if (!isRecord(attrs)) return { priceUsd: null, normalizedSupply: null };
  return {
    priceUsd: toPositiveNumber(attrs.price_usd),
    normalizedSupply: toPositiveNumber(attrs.normalized_total_supply),
  };
}

/** bigint-safe `total / 10^decimals`; null when invalid or not positive. */
export function ledgerSupplyToNumber(
  totalSupply: bigint,
  decimals: number,
): number | null {
  if (typeof totalSupply !== "bigint" || totalSupply <= 0n) return null;
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 36) return null;
  const scale = 10n ** BigInt(decimals);
  const whole = totalSupply / scale;
  const frac = totalSupply % scale;
  const value = Number(whole) + Number(frac) / Number(scale);
  return Number.isFinite(value) && value > 0 ? value : null;
}

/** marketCapUsd = price x circulating supply; null if either is unusable. */
export function computeMarketCap(
  priceUsd: number | null,
  circulatingSupply: number | null,
): number | null {
  if (priceUsd === null || circulatingSupply === null) return null;
  if (!Number.isFinite(priceUsd) || !Number.isFinite(circulatingSupply)) {
    return null;
  }
  if (priceUsd <= 0 || circulatingSupply <= 0) return null;
  const cap = priceUsd * circulatingSupply;
  return Number.isFinite(cap) && cap > 0 ? cap : null;
}

/** Extracts data.attributes.ohlcv_list from a GeckoTerminal response (or []). */
export function parseOhlcvResponse(json: unknown): unknown[] {
  const data = isRecord(json) ? json.data : undefined;
  const attrs = isRecord(data) ? data.attributes : undefined;
  const list = isRecord(attrs) ? attrs.ohlcv_list : undefined;
  return Array.isArray(list) ? list : [];
}

interface Candle {
  ts: number;
  close: number;
  volume: number;
  index: number;
}

function toCandle(row: unknown, index: number): Candle | null {
  if (!Array.isArray(row) || row.length < 5) return null;
  const ts = Number(row[0]);
  if (!Number.isFinite(ts) || ts <= 0) return null;
  const prices = [row[1], row[2], row[3], row[4]].map(toPositiveNumber);
  if (prices.some((p) => p === null)) return null;
  const close = prices[3] as number;
  const vol = Number(row[5]);
  return {
    ts,
    close,
    volume: Number.isFinite(vol) && vol > 0 ? vol : 0,
    index,
  };
}

/**
 * Validates OHLCV rows [tsSec, o, h, l, c, v] (newest first, possible duplicate
 * days), de-duplicates per UTC day (higher volume wins, ties keep the row that
 * appears later in the list), sorts oldest -> newest, uses CLOSE as the price
 * and keeps the last 30 days. Returns null when fewer than 5 valid points.
 */
export function buildHistory(
  rows: unknown[],
  nowMs: number = Date.now(),
): HistoryPoint[] | null {
  const byDay = new Map<number, Candle>();
  rows.forEach((row, index) => {
    const c = toCandle(row, index);
    if (!c) return;
    const day = Math.floor(c.ts / 86_400);
    const prev = byDay.get(day);
    if (!prev || c.volume >= prev.volume) byDay.set(day, c);
  });

  const candles = [...byDay.values()].sort((a, b) => a.ts - b.ts);
  if (candles.length === 0) return null;

  const newestMs = candles[candles.length - 1].ts * 1000;
  const lowerBound = Math.max(
    newestMs - (HISTORY_DAYS - 1) * DAY_MS,
    nowMs - HISTORY_DAYS * DAY_MS,
  );
  const points = candles
    .map((c) => ({ t: c.ts * 1000, price: c.close }))
    .filter((p) => p.t >= lowerBound);

  return points.length >= MIN_HISTORY_POINTS ? points : null;
}

/**
 * Smoothed prices, same length as `points`. Centered window truncated at the
 * edges (window 3 -> previous, current, next).
 */
export function movingAverage(
  points: readonly HistoryPoint[],
  window = 3,
): number[] {
  const w = Math.max(1, Math.floor(window));
  const before = Math.floor((w - 1) / 2);
  const after = Math.floor(w / 2);
  return points.map((_, i) => {
    const start = Math.max(0, i - before);
    const end = Math.min(points.length - 1, i + after);
    let sum = 0;
    for (let j = start; j <= end; j++) sum += points[j].price;
    return sum / (end - start + 1);
  });
}

/**
 * Compact market cap: $912.40, $48.2K, $412.3K, $1.20M, $3.45B.
 * Returns null when the value is unavailable (null / non-finite / <= 0).
 */
export function formatMarketCap(value: number | null): string | null {
  if (value === null || !Number.isFinite(value) || value <= 0) return null;
  if (value < 1_000) {
    const s = value.toFixed(2);
    if (Number(s) < 1_000) return `$${s}`;
  }
  const tiers: Array<[number, string, number]> = [
    [1_000, "K", 1],
    [1_000_000, "M", 2],
    [1_000_000_000, "B", 2],
    [1_000_000_000_000, "T", 2],
  ];
  let i = 0;
  while (i < tiers.length - 1 && value >= tiers[i + 1][0]) i++;
  // Rounding can reach 1000 of the current tier (e.g. 999.96K): promote it.
  if (i < tiers.length - 1) {
    const [div, , digits] = tiers[i];
    if (Number((value / div).toFixed(digits)) >= 1_000) i++;
  }
  const [div, suffix, digits] = tiers[i];
  return `$${(value / div).toFixed(digits)}${suffix}`;
}
