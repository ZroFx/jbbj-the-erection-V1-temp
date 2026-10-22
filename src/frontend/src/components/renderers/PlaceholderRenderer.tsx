import { formatFrame } from "../../lib/ascension/scale";
import type { FrameRendererProps } from "./types";

/** Technical placeholder: ghost frame counter, percentage and progress bar. */
export function PlaceholderRenderer({
  progress,
  frame,
  frameCount,
}: FrameRendererProps) {
  const percent = (progress * 100).toFixed(1);
  return (
    <div className="absolute inset-0" data-ocid="background.canvas_target">
      {/* Fine measurement grid */}
      <div
        aria-hidden="true"
        className="absolute inset-0 opacity-[0.04] [background-image:linear-gradient(to_right,oklch(var(--line))_1px,transparent_1px),linear-gradient(to_bottom,oklch(var(--line))_1px,transparent_1px)] [background-size:96px_96px]"
      />

      <div className="absolute left-5 top-1/2 hidden -translate-y-1/2 -rotate-90 origin-left md:block">
        <span className="label-cine text-muted-foreground/40">
          Sequence 0000 — {formatFrame(frameCount - 1)} · placeholder renderer
        </span>
      </div>

      <div className="absolute bottom-16 right-5 flex w-[min(78vw,22rem)] flex-col items-end md:bottom-12 md:right-12 md:w-[26rem]">
        <span className="label-cine mb-1 text-muted-foreground/50">Frame</span>
        <output
          data-testid="frame-counter"
          aria-label="Frame"
          className="font-mono text-[22vw] font-light leading-none tracking-tight text-foreground/15 tabular-nums md:text-[9.5rem]"
        >
          {formatFrame(frame)}
        </output>
        <div className="mt-4 h-px w-full bg-foreground/15">
          <div
            data-testid="progress-bar"
            data-progress={percent}
            aria-hidden="true"
            className="h-px w-full origin-left bg-line line-glow"
            style={{ transform: `scaleX(${progress})` }}
          />
        </div>
        <output
          data-testid="progress-percent"
          aria-label="Progress percentage"
          className="mt-2 font-mono text-xs tracking-wider text-muted-foreground tabular-nums"
        >
          {percent}%
        </output>
      </div>
    </div>
  );
}
