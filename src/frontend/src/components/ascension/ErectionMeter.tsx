import { useCallback, useLayoutEffect, useRef } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";
import { useScrollFrame } from "../../hooks/useAscensionController";
import { useLayoutWarp } from "../../lib/ascension/layoutMap";
import {
  clamp01,
  formatMcFull,
  mcToProgress,
  progressToMc,
} from "../../lib/ascension/scale";
import { useAscensionStore } from "../../lib/ascension/store";
import { useVisualSettings } from "../../lib/debug/visualSettings";
import { useRaceStore } from "../../lib/race";

/** Touch drags on the meter must not also nudge the window-level scroll engine. */
const stopTouch = (e: { stopPropagation: () => void }) => e.stopPropagation();

type StoreState = ReturnType<typeof useAscensionStore.getState>;

/**
 * Left-side interactive erection meter. The pink fill shows the LIVE verified
 * market cap; the handle shows the visitor's own progress and scrubs the
 * timeline by writing `setTarget` (the single spring controller does the rest).
 * During a race (countdown/racing/finished) it becomes a read-only race
 * progress bar: fill and handle follow the race progress (0..1) and the rail
 * ignores pointer input.
 */
export function ErectionMeter({ liveMc }: { liveMc: number | null }) {
  const thickness = useVisualSettings((s) => s.meterThickness);
  const handleSize = useVisualSettings((s) => s.meterHandleSize);
  const opacity = useVisualSettings((s) => s.meterOpacity);
  const unfilledOpacity = useVisualSettings((s) => s.meterUnfilledOpacity);
  // Re-render when the timeline publishes a new layout so the live fill follows.
  useLayoutWarp();

  const laneRef = useRef<HTMLDivElement>(null);
  const handleRef = useRef<HTMLDivElement>(null);
  const fillRef = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);
  const racing = useRaceStore((s) => s.status !== "idle");

  const liveProgress =
    liveMc !== null && Number.isFinite(liveMc)
      ? clamp01(mcToProgress(liveMc))
      : 0;

  // Imperative per-frame update: no React re-render while scrolling.
  const apply = useCallback((state: StoreState) => {
    const handle = handleRef.current;
    if (!handle) return;
    const p = clamp01(state.progress);
    const fill = fillRef.current;
    if (fill && useRaceStore.getState().status !== "idle") {
      fill.style.height = `${p * 100}%`;
    }
    handle.style.top = `${(1 - p) * 100}%`;
    handle.setAttribute("aria-valuenow", String(Math.round(p * 100)));
    handle.setAttribute("aria-valuetext", formatMcFull(progressToMc(p)));
  }, []);
  useScrollFrame(apply);

  // Swap the fill between live market cap and race progress on mode changes.
  useLayoutEffect(() => {
    const fill = fillRef.current;
    if (!fill) return;
    const p = racing
      ? clamp01(useAscensionStore.getState().progress)
      : liveProgress;
    fill.style.height = `${p * 100}%`;
  }, [racing, liveProgress]);

  const progressFromPointer = (clientY: number): number | null => {
    const lane = laneRef.current;
    if (!lane) return null;
    const rect = lane.getBoundingClientRect();
    if (rect.height <= 0) return null;
    return clamp01(1 - (clientY - rect.top) / rect.height);
  };

  const steer = (clientY: number) => {
    const p = progressFromPointer(clientY);
    if (p !== null) useAscensionStore.getState().setTarget(p);
  };

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (racing) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    dragging.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    steer(e.clientY);
  };
  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (dragging.current && !racing) steer(e.clientY);
  };
  const endDrag = (e: ReactPointerEvent<HTMLDivElement>) => {
    dragging.current = false;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const backToLive = () => {
    if (racing || liveMc === null || !Number.isFinite(liveMc)) return;
    useAscensionStore.getState().setTarget(mcToProgress(liveMc));
  };

  const pad = handleSize / 2;
  const railWidth = Math.max(44, handleSize + 8);

  return (
    <div
      data-testid="erection-meter"
      data-ocid="hud.erection_meter.panel"
      className="pointer-events-none fixed bottom-[calc(5.5rem+env(safe-area-inset-bottom,0px))] left-[max(1.25rem,env(safe-area-inset-left,0px))] top-[calc(12.5rem+env(safe-area-inset-top,0px))] z-30 flex max-w-[40vw] flex-col items-start gap-2 md:bottom-[calc(5rem+env(safe-area-inset-bottom,0px))] md:left-[max(3.5rem,env(safe-area-inset-left,0px))] md:top-[calc(13.5rem+env(safe-area-inset-top,0px))] md:max-w-none"
    >
      <div
        className="flex min-h-0 flex-1 flex-col items-center"
        style={{ opacity, width: railWidth }}
      >
        <span className="label-cine text-[10px] leading-none text-muted-foreground">
          $10M
        </span>
        <div
          data-testid="erection-meter-rail"
          data-ocid="hud.erection_meter.drag_handle"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          onTouchStart={stopTouch}
          onTouchMove={stopTouch}
          className={`relative my-1 w-full min-h-[96px] flex-1 select-none touch-none ${racing ? "pointer-events-none" : "pointer-events-auto cursor-pointer"}`}
        >
          <div
            ref={laneRef}
            className="absolute inset-x-0"
            style={{ top: pad, bottom: pad }}
          >
            <div
              aria-hidden="true"
              className="absolute left-1/2 top-0 h-full -translate-x-1/2 overflow-hidden rounded-full"
              style={{ width: thickness }}
            >
              <div
                data-testid="erection-meter-track"
                className="absolute inset-0 bg-foreground"
                style={{ opacity: unfilledOpacity }}
              />
              <div
                ref={fillRef}
                data-testid="erection-meter-fill"
                className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-accent to-primary"
                style={{ height: `${liveProgress * 100}%` }}
              />
            </div>
            <div
              ref={handleRef}
              role="slider"
              tabIndex={racing ? -1 : 0}
              aria-label={
                racing
                  ? "Race progress"
                  : "Your position on the erection timeline"
              }
              aria-orientation="vertical"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={0}
              data-testid="erection-meter-handle"
              className="absolute left-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-foreground bg-primary shadow-md outline-none transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
              style={{ width: handleSize, height: handleSize, top: "100%" }}
            />
          </div>
        </div>
        <span className="label-cine text-[10px] leading-none text-muted-foreground">
          $0
        </span>
      </div>
      <button
        type="button"
        onClick={backToLive}
        disabled={racing || liveMc === null || !Number.isFinite(liveMc)}
        tabIndex={racing ? -1 : 0}
        aria-hidden={racing || undefined}
        data-testid="erection-meter-back"
        data-ocid="hud.back_to_current_mc.button"
        className={`${racing ? "invisible pointer-events-none" : "pointer-events-auto"} h-8 shrink-0 rounded-full border border-primary/40 bg-background/70 px-3 font-body text-[10px] font-semibold uppercase tracking-[0.14em] text-foreground outline-none backdrop-blur transition-colors hover:border-primary hover:bg-primary/20 hover:text-primary focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50`}
      >
        Back to current MC
      </button>
    </div>
  );
}
