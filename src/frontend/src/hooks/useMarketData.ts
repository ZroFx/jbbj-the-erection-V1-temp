import {
  getMarketSnapshot,
  startMarketPolling,
  subscribeMarket,
} from "@/lib/market/marketStore";
import type { MarketSnapshot } from "@/lib/market/types";
import { useEffect, useSyncExternalStore } from "react";

export { formatMarketCap } from "@/lib/market/marketMath";

/** Live market snapshot; starts (ref-counted) polling while mounted. */
export function useMarketData(): MarketSnapshot {
  const snap = useSyncExternalStore(
    subscribeMarket,
    getMarketSnapshot,
    getMarketSnapshot,
  );
  useEffect(() => startMarketPolling(), []);
  return snap;
}
