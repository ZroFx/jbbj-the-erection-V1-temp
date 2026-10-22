/**
 * Module-level external store for live market data. No React Query, no
 * provider: components read it with useSyncExternalStore (see
 * hooks/useMarketData.ts) so it also works in tests without an actor.
 *
 * Failure policy: a failed refresh never blanks the last good values, it only
 * marks them "stale". With no good value ever, numeric fields stay null.
 * Nothing in here throws or leaves an unhandled rejection.
 */
import { defaultMarketClient } from "./marketApi";
import {
  buildHistory,
  computeMarketCap,
  ledgerSupplyToNumber,
  parseOhlcvResponse,
  parseTokenResponse,
} from "./marketMath";
import type {
  HistoryPoint,
  MarketClient,
  MarketSnapshot,
  MarketStatus,
  SupplySource,
} from "./types";

export const POLL_INTERVAL_MS = 60_000;
export const CACHE_MS = 15_000;
export const HISTORY_INTERVAL_MS = 10 * 60_000;
/** After a failed history fetch, retry on the (cheap) polling cadence. */
export const HISTORY_RETRY_MS = 60_000;
export const FETCH_TIMEOUT_MS = 10_000;

const INITIAL: MarketSnapshot = {
  status: "loading",
  priceUsd: null,
  circulatingSupply: null,
  marketCapUsd: null,
  fdvUsd: null,
  supplySource: null,
  history: null,
  historyStatus: "loading",
  updatedAt: null,
};

let snapshot: MarketSnapshot = INITIAL;
let client: MarketClient = defaultMarketClient;
const listeners = new Set<() => void>();

let generation = 0;
let refCount = 0;
let timer: ReturnType<typeof setInterval> | null = null;
let visibilityBound = false;
let inflight: Promise<void> | null = null;

let goodPrice: number | null = null;
let goodSupply: number | null = null;
let goodSource: SupplySource | null = null;
let goodHistory: HistoryPoint[] | null = null;
let lastRefreshAt = 0;
let lastHistoryAt = 0;
let lastHistoryOk = false;

function commit(patch: Partial<MarketSnapshot>): void {
  snapshot = { ...snapshot, ...patch };
  for (const l of [...listeners]) {
    try {
      l();
    } catch {
      // a misbehaving subscriber must not break the store
    }
  }
}

function withTimeout<T>(fn: (signal: AbortSignal) => Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const ctl = new AbortController();
    const t = setTimeout(() => {
      ctl.abort();
      reject(new Error("Request timed out"));
    }, FETCH_TIMEOUT_MS);
    let p: Promise<T>;
    try {
      p = fn(ctl.signal);
    } catch (e) {
      clearTimeout(t);
      reject(e);
      return;
    }
    p.then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      (e) => {
        clearTimeout(t);
        reject(e);
      },
    );
  });
}

async function refreshPriceAndSupply(gen: number): Promise<void> {
  const c = client;
  lastRefreshAt = Date.now(); // attempt time: failures are cached too
  const [tokenR, ledgerR] = await Promise.allSettled([
    withTimeout((s) => c.fetchTokenJson(s)),
    withTimeout((s) => c.fetchLedgerSupply(s)),
  ]);
  if (gen !== generation) return;

  const token =
    tokenR.status === "fulfilled" ? parseTokenResponse(tokenR.value) : null;
  const ledgerSupply =
    ledgerR.status === "fulfilled"
      ? ledgerSupplyToNumber(ledgerR.value.totalSupply, ledgerR.value.decimals)
      : null;

  const price = token?.priceUsd ?? null;
  let supply: number | null = null;
  let source: SupplySource | null = null;
  if (ledgerSupply !== null) {
    supply = ledgerSupply;
    source = "ledger";
  } else if (token?.normalizedSupply != null) {
    supply = token.normalizedSupply;
    source = "geckoterminal";
  }

  if (price !== null) goodPrice = price;
  if (supply !== null) {
    goodSupply = supply;
    goodSource = source;
  }

  const complete = price !== null && supply !== null;
  const anyGood = goodPrice !== null || goodSupply !== null;
  const status: MarketStatus = complete
    ? "live"
    : anyGood
      ? "stale"
      : "unavailable";

  let error: string | undefined;
  if (!complete) {
    const missing = [
      price === null ? "price" : null,
      supply === null ? "supply" : null,
    ].filter(Boolean);
    error = `Live ${missing.join(" and ")} unavailable`;
  }

  const marketCap = computeMarketCap(goodPrice, goodSupply);
  const next: MarketSnapshot = {
    ...snapshot,
    status,
    priceUsd: goodPrice,
    circulatingSupply: goodSupply,
    marketCapUsd: marketCap,
    // No max supply is known: FDV equals market cap (see types.ts).
    fdvUsd: marketCap,
    supplySource: goodSource,
    updatedAt:
      price !== null || supply !== null ? Date.now() : snapshot.updatedAt,
  };
  commit({ ...next, error });
}

function historyDue(): boolean {
  const wait = lastHistoryOk ? HISTORY_INTERVAL_MS : HISTORY_RETRY_MS;
  return lastHistoryAt === 0 || Date.now() - lastHistoryAt >= wait;
}

async function refreshHistory(gen: number): Promise<void> {
  const c = client;
  lastHistoryAt = Date.now();
  let points: HistoryPoint[] | null = null;
  try {
    const json = await withTimeout((s) => c.fetchOhlcvJson(s));
    points = buildHistory(parseOhlcvResponse(json));
  } catch {
    points = null;
  }
  if (gen !== generation) return;
  lastHistoryOk = points !== null;
  if (points) goodHistory = points;
  commit({
    history: goodHistory,
    historyStatus: points ? "live" : goodHistory ? "stale" : "unavailable",
  });
}

/**
 * Refreshes price/supply (cached for CACHE_MS unless `force`) and history (at
 * most every 10 minutes). Concurrent callers share one in-flight promise.
 * Always resolves.
 */
export function refreshMarket(opts: { force?: boolean } = {}): Promise<void> {
  if (inflight) return inflight;
  const fresh = lastRefreshAt !== 0 && Date.now() - lastRefreshAt < CACHE_MS;
  const doPrice = opts.force === true || !fresh;
  const doHistory = historyDue();
  if (!doPrice && !doHistory) return Promise.resolve();

  const gen = generation;
  const tasks: Array<Promise<void>> = [];
  if (doPrice) tasks.push(refreshPriceAndSupply(gen));
  if (doHistory) tasks.push(refreshHistory(gen));
  const run = Promise.all(tasks.map((t) => t.catch(() => undefined))).then(
    () => undefined,
  );
  const tracked: Promise<void> = run.finally(() => {
    if (inflight === tracked) inflight = null;
  });
  inflight = tracked;
  return tracked;
}

function armTimer(): void {
  if (timer !== null || refCount === 0) return;
  timer = setInterval(() => {
    void refreshMarket();
  }, POLL_INTERVAL_MS);
}

function disarmTimer(): void {
  if (timer !== null) {
    clearInterval(timer);
    timer = null;
  }
}

function onVisibilityChange(): void {
  if (refCount === 0) return;
  if (document.hidden) {
    disarmTimer();
    return;
  }
  void refreshMarket();
  armTimer();
}

function bindVisibility(): void {
  if (visibilityBound || typeof document === "undefined") return;
  document.addEventListener("visibilitychange", onVisibilityChange);
  visibilityBound = true;
}

function unbindVisibility(): void {
  if (!visibilityBound || typeof document === "undefined") return;
  document.removeEventListener("visibilitychange", onVisibilityChange);
  visibilityBound = false;
}

/** Ref-counted polling start. Returns an idempotent release function. */
export function startMarketPolling(): () => void {
  const startGen = generation;
  let released = false;
  refCount += 1;
  bindVisibility();
  const hidden = typeof document !== "undefined" && document.hidden;
  if (!hidden) {
    void refreshMarket();
    armTimer();
  }
  return () => {
    if (released || startGen !== generation) return;
    released = true;
    refCount = Math.max(0, refCount - 1);
    if (refCount === 0) {
      disarmTimer();
      unbindVisibility();
    }
  };
}

export function getMarketSnapshot(): MarketSnapshot {
  return snapshot;
}

export function subscribeMarket(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/* ---------------------------- testing seam ---------------------------- */

/** Replace the network client (pass null to restore the real one). */
export function setMarketClient(next: MarketClient | null): void {
  client = next ?? defaultMarketClient;
}

/** Restore the pristine store: stops polling, drops cached values and client. */
export function resetMarketStore(): void {
  generation += 1;
  disarmTimer();
  unbindVisibility();
  refCount = 0;
  inflight = null;
  goodPrice = null;
  goodSupply = null;
  goodSource = null;
  goodHistory = null;
  lastRefreshAt = 0;
  lastHistoryAt = 0;
  lastHistoryOk = false;
  client = defaultMarketClient;
  snapshot = INITIAL;
  for (const l of [...listeners]) {
    try {
      l();
    } catch {
      // ignore
    }
  }
}
