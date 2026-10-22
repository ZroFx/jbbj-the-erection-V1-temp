import { type CSSProperties, useCallback, useRef } from "react";
import { useScrollFrame } from "../../hooks/useAscensionController";
import {
  type TimelineEntry,
  entryPreviewStatus,
} from "../../lib/ascension/challenges";
import type {
  PlacedPreview,
  PreviewMetrics,
} from "../../lib/ascension/previewLayout";
import { useVisualSettings } from "../../lib/debug/visualSettings";
import { cn } from "../../lib/utils";
import { ChallengePreviewCard } from "./ChallengePreviewCard";

export function StarGlyph({
  className,
  style,
}: { className?: string; style?: CSSProperties }) {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className={className}
      style={style}
    >
      <path
        fill="currentColor"
        d="M12 0c.6 6.5 5.5 11.4 12 12-6.5.6-11.4 5.5-12 12-.6-6.5-5.5-11.4-12-12C6.5 11.4 11.4 6.5 12 0Z"
      />
    </svg>
  );
}

/** Ring dot (open / locked) or permanent star (completed). */
export function MarkerGlyph({
  completed,
  selected,
  scale = 1,
}: {
  completed: boolean;
  selected: boolean;
  scale?: number;
}) {
  return completed ? (
    <StarGlyph
      className={cn(
        "text-star star-glow transition-smooth group-hover:scale-125 group-focus-visible:scale-125",
        selected && "scale-125",
      )}
      style={{ width: 24 * scale, height: 24 * scale }}
    />
  ) : (
    <span
      className={cn(
        "block rounded-full border border-foreground/70 bg-background transition-smooth group-hover:scale-150 group-hover:border-foreground group-focus-visible:scale-150",
        selected && "scale-150 border-accent",
      )}
      style={{ width: 10 * scale, height: 10 * scale }}
    />
  );
}

/**
 * Straight diagonal connector from the milestone on the rail (x=0) to the
 * attachment dot at the card edge (x=±offset, card centre). It lives in the
 * (parallax) cards layer, so the rail end is re-derived every frame from the
 * scroll snapshot: the card end follows the card, the rail end stays on the
 * milestone. One segment with butt caps: nothing extends past either centre.
 */
export function ChallengeConnector({
  placed,
  parallax,
  totalLength,
  completed,
  selected,
}: {
  placed: PlacedPreview;
  /** Cards-layer depth factor (challengeCardParallax). */
  parallax: number;
  /** Expanded track length, so the reading position matches the layers. */
  totalLength: number;
  completed: boolean;
  selected: boolean;
}) {
  const pathRef = useRef<SVGPathElement>(null);
  const s = placed.side === "left" ? -1 : 1;
  const e = placed.offset;
  const depth = 1 + parallax;
  const centre = placed.top + placed.height / 2;

  const apply = useCallback(
    (state: { progress: number }) => {
      const path = pathRef.current;
      if (!path) return;
      const reading = (1 - state.progress) * totalLength;
      const dy = placed.y + parallax * reading - depth * centre;
      path.setAttribute("d", `M0 ${dy.toFixed(2)}L${s * e} 0`);
    },
    [placed.y, parallax, totalLength, depth, centre, e, s],
  );
  useScrollFrame(apply);

  return (
    <svg
      aria-hidden="true"
      width="1"
      height="1"
      data-testid={`challenge-connector-${placed.id}`}
      className={cn(
        "pointer-events-none absolute left-0 z-0 overflow-visible transition-colors",
        selected
          ? "text-accent"
          : completed
            ? "text-star/60"
            : "text-foreground/35",
      )}
      style={{ top: depth * centre }}
    >
      <path
        ref={pathRef}
        fill="none"
        stroke="currentColor"
        strokeWidth={1}
        strokeLinecap="butt"
        strokeLinejoin="miter"
      />
      <circle cx={s * e} cy={0} r={2} fill="currentColor" />
    </svg>
  );
}

/** Rail glyph at the exact milestone y. The card is the keyboard target. */
export function ChallengeGlyph({
  entry,
  y,
  selected,
  onSelect,
}: {
  entry: TimelineEntry;
  y: number;
  selected: boolean;
  onSelect: (id: string) => void;
}) {
  const markerScale = useVisualSettings((s) => s.timelineMarkerScale);
  return (
    <button
      type="button"
      tabIndex={-1}
      aria-hidden="true"
      data-testid={`marker-glyph-${entry.id}`}
      data-ocid={`timeline.glyph.${entry.kind}.${entry.index}`}
      onClick={() => onSelect(entry.id)}
      className="group pointer-events-auto absolute left-0 z-10 flex h-8 w-8 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full outline-none"
      style={{ top: y }}
    >
      <MarkerGlyph
        completed={entry.completed}
        selected={selected}
        scale={markerScale}
      />
    </button>
  );
}

/** The preview card, positioned in the parallax cards layer. */
export function ChallengeCard({
  entry,
  placed,
  metrics,
  parallax,
  currentMc,
  selected,
  onSelect,
  onKeyboardFocus,
}: {
  entry: TimelineEntry;
  placed: PlacedPreview;
  metrics: PreviewMetrics;
  parallax: number;
  /** Effective current market cap: null when unavailable. */
  currentMc: number | null;
  selected: boolean;
  onSelect: (id: string) => void;
  onKeyboardFocus: (mc: number) => void;
}) {
  const centre = (placed.top + placed.height / 2) * (1 + parallax);
  return (
    <ChallengePreviewCard
      entry={entry}
      status={entryPreviewStatus(entry, currentMc)}
      metrics={metrics}
      height={placed.height}
      top={centre - placed.height / 2}
      left={
        placed.side === "left"
          ? -(placed.offset + metrics.width)
          : placed.offset
      }
      selected={selected}
      onSelect={onSelect}
      onKeyboardFocus={onKeyboardFocus}
    />
  );
}
