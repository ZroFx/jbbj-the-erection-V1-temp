import { formatMarketCap } from "../../hooks/useMarketData";
import type { MarketSnapshot } from "../../lib/market/types";

/**
 * Always-visible live JBBJ market cap (price x circulating supply), directly
 * above the timeline-level readout. Independent of scroll progress.
 */
export function LiveMarketCap({ market }: { market: MarketSnapshot }) {
  const formatted = formatMarketCap(market.marketCapUsd);
  const live = market.status === "live";
  return (
    <div
      data-testid="live-market-cap"
      data-ocid="hud.live_market_cap.panel"
      data-status={market.status}
      aria-label="JBBJ market cap, price x circulating supply"
      title="JBBJ market cap, price x circulating supply"
      className="pointer-events-none fixed inset-0 z-30"
    >
      <div className="absolute left-[max(1.25rem,env(safe-area-inset-left,0px))] top-[calc(3.75rem+env(safe-area-inset-top,0px))] flex h-12 flex-col justify-between md:left-[max(3.5rem,env(safe-area-inset-left,0px))] md:top-[calc(4.5rem+env(safe-area-inset-top,0px))]">
        <span className="flex items-center gap-2">
          <span className="relative flex h-2 w-2 items-center justify-center">
            {live && (
              <span className="absolute inset-0 rounded-full bg-primary motion-safe:animate-marker-ping" />
            )}
            <span
              data-testid="live-market-cap-dot"
              className={`h-2 w-2 rounded-full ${live ? "bg-primary" : "bg-muted-foreground/50"}`}
            />
          </span>
          <span className="label-cine text-[10px] text-muted-foreground">
            JBBJ Market Cap
          </span>
        </span>
        <span
          data-testid="live-market-cap-value"
          className="flex items-baseline gap-2 font-body text-xl font-semibold leading-none tracking-wider text-foreground tabular-nums md:text-2xl"
        >
          {formatted ?? (
            <>
              <span aria-hidden="true">—</span>
              <span className="text-xs font-medium uppercase tracking-[0.2em] text-muted-foreground">
                Unavailable
              </span>
            </>
          )}
        </span>
      </div>
    </div>
  );
}
