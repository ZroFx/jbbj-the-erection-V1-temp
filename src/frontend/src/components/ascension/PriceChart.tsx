import { useMarketData } from "@/hooks/useMarketData";
import { useVisualSettings } from "@/lib/debug/visualSettings";
import { formatMarketCap, movingAverage } from "@/lib/market/marketMath";
import type { HistoryPoint } from "@/lib/market/types";
import {
  type PointerEvent as ReactPointerEvent,
  useEffect,
  useMemo,
  useState,
} from "react";
import { clamp01 } from "../../lib/ascension/scale";
import { markSceneReady } from "../../lib/ascension/sceneReady";

/** USD price with ~4 significant digits, also for tiny values. */
export function formatPrice(price: number): string {
  if (!Number.isFinite(price) || price <= 0) return "—";
  if (price >= 1) return `$${price.toFixed(price >= 100 ? 2 : 4)}`;
  const decimals = Math.min(
    20,
    Math.max(2, -Math.floor(Math.log10(price)) + 3),
  );
  return `$${price.toFixed(decimals)}`;
}

function formatDay(t: number): string {
  return new Date(t).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

const W = 520;
const H = 100;
const PAD_Y = 12;

interface Geometry {
  line: string;
  xs: number[];
  ys: number[];
}

function buildGeometry(history: HistoryPoint[]): Geometry {
  const smooth = movingAverage(history, 3);
  const min = Math.min(...smooth);
  const max = Math.max(...smooth);
  const span = max - min;
  const n = history.length;
  const xs = smooth.map((_, i) => (i / (n - 1)) * W);
  const ys = smooth.map((v) =>
    span > 0 ? PAD_Y + (1 - (v - min) / span) * (H - PAD_Y * 2) : H / 2,
  );
  const line = xs
    .map((x, i) => `${i === 0 ? "M" : "L"}${x.toFixed(2)} ${ys[i].toFixed(2)}`)
    .join(" ");
  return { line, xs, ys };
}

/** Fixed responsive chart height: 100px when there is room, smaller on short viewports. */
const CHART_HEIGHT = "clamp(48px, 13svh, 100px)";

/**
 * Minimalist 30-day price line in the hero lockup. It lives inside the hero's
 * parallax wrapper and opacity container, so it moves and fades with the logo.
 * It fades up with the hero logo once its history has settled, and reports
 * "chart" ready to the black-screen gate at that moment.
 */
export function PriceChart() {
  const { history, marketCapUsd, status, historyStatus } = useMarketData();
  const [hover, setHover] = useState<number | null>(null);
  const lineWidth = useVisualSettings((s) => s.chartLineWidth);
  const glow = useVisualSettings((s) => s.chartGlowIntensity);

  const usable = history !== null && history.length >= 5 ? history : null;
  const geo = useMemo(() => (usable ? buildGeometry(usable) : null), [usable]);
  // Usable history, or a settled failure/empty result: either way the gate may go.
  const settled = usable !== null || historyStatus !== "loading";

  useEffect(() => {
    if (settled) markSceneReady("chart");
  }, [settled]);

  const cap = formatMarketCap(marketCapUsd);
  const hovered =
    usable && geo && hover !== null && hover < usable.length ? hover : null;

  const onPointer = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!usable) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = clamp01((e.clientX - rect.left) / rect.width);
    setHover(Math.round(ratio * (usable.length - 1)));
  };

  return (
    <div
      data-testid="price-chart"
      data-ocid="price_chart.panel"
      aria-hidden={!settled}
      data-revealed={settled ? "true" : "false"}
      className="pointer-events-none absolute inset-x-0 top-full mt-5 flex justify-center md:mt-6"
    >
      <div
        className={`w-[min(90vw,520px)] ${settled ? "motion-safe:animate-fade-up" : "opacity-0"}`}
      >
        <div className="mb-1 flex items-baseline justify-between px-1 font-body text-[11px] uppercase tracking-[0.18em] text-foreground/70">
          <span>30D</span>
          <span data-testid="price-chart-cap" className="tabular-nums">
            {cap ?? (status === "loading" ? "—" : "— Unavailable")}
            {cap ? " MCAP" : ""}
          </span>
        </div>
        {geo && usable ? (
          <div
            className="pointer-events-auto relative w-full"
            style={{ height: CHART_HEIGHT }}
            onPointerMove={onPointer}
            onPointerDown={onPointer}
            onPointerLeave={() => setHover(null)}
            onPointerCancel={() => setHover(null)}
          >
            {glow > 0 && (
              <svg
                aria-hidden="true"
                viewBox={`0 0 ${W} ${H}`}
                preserveAspectRatio="none"
                className="absolute inset-0 h-full w-full overflow-visible"
                style={{
                  filter: "blur(5px)",
                  opacity: Math.min(1, 0.85 * glow),
                }}
              >
                <path
                  data-testid="price-chart-glow"
                  d={geo.line}
                  fill="none"
                  stroke="#F72578"
                  strokeWidth={4 * glow}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  vectorEffect="non-scaling-stroke"
                />
              </svg>
            )}
            <svg
              role="img"
              aria-label="JBBJ price, last 30 days"
              viewBox={`0 0 ${W} ${H}`}
              preserveAspectRatio="none"
              className="absolute inset-0 h-full w-full overflow-visible"
            >
              <path
                data-testid="price-chart-line"
                d={geo.line}
                fill="none"
                stroke="#FF73A0"
                strokeWidth={lineWidth}
                strokeLinecap="round"
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
              />
            </svg>
            {hovered !== null && (
              <>
                <span
                  aria-hidden="true"
                  className="absolute h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-primary"
                  style={{
                    left: `${(geo.xs[hovered] / W) * 100}%`,
                    top: `${(geo.ys[hovered] / H) * 100}%`,
                    boxShadow: "0 0 10px 2px #FF73A0",
                  }}
                />
                <div
                  data-ocid="price_chart.tooltip"
                  className="absolute -top-1 -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-md border border-border bg-card/85 px-2 py-1 text-center font-body text-[11px] leading-tight text-foreground"
                  style={{
                    left: `${Math.min(82, Math.max(18, (geo.xs[hovered] / W) * 100))}%`,
                  }}
                >
                  <div className="text-foreground/70">
                    {formatDay(usable[hovered].t)}
                  </div>
                  <div className="font-medium tabular-nums">
                    {formatPrice(usable[hovered].price)}
                  </div>
                </div>
              </>
            )}
          </div>
        ) : (
          <div
            data-testid="price-chart-unavailable"
            data-ocid="price_chart.empty_state"
            className="flex w-full items-center justify-center font-body text-sm text-foreground/70"
            style={{ height: CHART_HEIGHT }}
          >
            Price history unavailable
          </div>
        )}
      </div>
    </div>
  );
}
