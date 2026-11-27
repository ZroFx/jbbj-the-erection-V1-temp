import type { CSSProperties } from "react";
import { ASCENSION_CONFIG as C } from "../../lib/ascension/config";
import { useLayoutWarp } from "../../lib/ascension/layoutMap";
import { formatMcFull, progressToMc } from "../../lib/ascension/scale";
import { useRaceStore } from "../../lib/race";
import { timelineReveal } from "./TimelineLayer";

/**
 * Fixed reading point: reticle on the line plus the live MC reading. When the
 * timeline has published its expanded layout the reading is derived from the
 * shared mapping (and re-derived when that layout changes); otherwise the
 * `mc` prop is shown.
 */
export function ReadingHud({ mc, progress }: { mc: number; progress: number }) {
  const warp = useLayoutWarp();
  const reading = warp ? progressToMc(progress) : mc;
  const vars = { "--reading": `${C.readingPoint * 100}%` } as CSSProperties;
  // Race progress is independent of real market cap: the reading below is
  // derived from the race's progress, and the reticle is hidden mid-race.
  const racing = useRaceStore((s) => s.status !== "idle");
  const reveal = racing ? 0 : timelineReveal(progress);
  return (
    <div className="pointer-events-none fixed inset-0 z-30" style={vars}>
      <div
        aria-hidden="true"
        className="absolute left-1/2 top-[var(--reading)] flex -translate-x-1/2 -translate-y-1/2 items-center gap-6"
        style={{
          opacity: reveal,
          visibility: reveal === 0 ? "hidden" : "visible",
        }}
      >
        <span className="h-px w-6 bg-gradient-to-l from-foreground/60 to-transparent md:w-10" />
        <span className="h-px w-6 bg-gradient-to-r from-foreground/60 to-transparent md:w-10" />
      </div>
      <div className="absolute left-[max(1.25rem,env(safe-area-inset-left,0px))] top-[calc(7.5rem+env(safe-area-inset-top,0px))] flex flex-col gap-1.5 md:left-[max(3.5rem,env(safe-area-inset-left,0px))] md:top-[calc(8.25rem+env(safe-area-inset-top,0px))]">
        <span className="label-cine text-[10px] text-muted-foreground">
          ERECTION LEVEL
        </span>
        <output
          data-testid="current-mc"
          data-ocid="hud.current_mc.panel"
          aria-label="Current market cap reading"
          className="font-body text-xl font-semibold tracking-wider text-foreground tabular-nums md:text-2xl"
        >
          {formatMcFull(reading)}
        </output>
      </div>
    </div>
  );
}
