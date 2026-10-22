import { Play } from "lucide-react";
import {
  type MouseEvent,
  type PointerEvent,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  type EntryThumb,
  MILESTONE_CREATOR,
  PREVIEW_STATUS_LABELS,
  type PreviewStatus,
  type TimelineEntry,
  entryCreator,
  entryDescription,
  entryLabel,
  entryThumb,
} from "../../lib/ascension/challenges";
import type { PreviewMetrics } from "../../lib/ascension/previewLayout";
import { formatMcFull, formatMcShort } from "../../lib/ascension/scale";
import { cn } from "../../lib/utils";
import { EntryAdminControls } from "../admin/EntryAdminControls";

interface Props {
  entry: TimelineEntry;
  status: PreviewStatus;
  metrics: PreviewMetrics;
  /** Card height; defaults to the height implied by whether the entry has media. */
  height?: number;
  /** Top of the card relative to the cards layer. */
  top: number;
  /** Left edge of the card relative to the rail. */
  left: number;
  selected: boolean;
  onSelect: (id: string) => void;
  onKeyboardFocus: (mc: number) => void;
}

/** A pointer that travelled further than this between down and up is a drag, not a click. */
const DRAG_PX = 6;

const STATUS_CLASS: Record<PreviewStatus, string> = {
  locked: "text-foreground/60",
  unlocked: "status-open",
  completed: "status-completed",
  expired: "status-expired",
};

function StatusBadge({
  status,
  compact,
}: { status: PreviewStatus; compact: boolean }) {
  return (
    <span
      data-testid="preview-status"
      className={cn(
        "status-pill shrink-0 whitespace-nowrap",
        compact
          ? "gap-1 px-1.5 py-0 text-[8px] tracking-[0.12em]"
          : "gap-1.5 px-2.5 py-0.5 text-[10px] tracking-[0.14em]",
        STATUS_CLASS[status],
      )}
    >
      {PREVIEW_STATUS_LABELS[status]}
    </span>
  );
}

/**
 * Click-to-play proof video. The <video> is not mounted (no network load)
 * until the user presses the play button; the poster is a gradient and only
 * the centered button captures pointer events, so the rest of the media area
 * still reaches the card's select button.
 */
function VideoMedia({
  entry,
  url,
  height,
  compact,
  base,
}: {
  entry: TimelineEntry;
  url: string;
  height: number;
  compact: boolean;
  base: string;
}) {
  const [playing, setPlaying] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    if (!playing) return;
    // Runs as a direct result of the user's click on the play button.
    videoRef.current?.play().catch(() => {
      /* controls remain visible so the user can start playback manually */
    });
  }, [playing]);

  if (playing) {
    return (
      <div
        data-testid="preview-media"
        className={cn(base, "pointer-events-auto bg-background/60")}
        style={{ height }}
      >
        {/* biome-ignore lint/a11y/useMediaCaption: user-submitted proof video has no caption track */}
        <video
          ref={videoRef}
          data-testid="preview-video"
          data-ocid={`timeline.video.${entry.kind}.${entry.index}`}
          src={url}
          controls
          playsInline
          preload="auto"
          aria-label={`Proof video: ${entry.title}`}
          className="h-full w-full object-contain"
        />
      </div>
    );
  }
  return (
    <div
      data-testid="preview-media"
      className={cn(
        base,
        "pointer-events-none flex items-center justify-center bg-gradient-to-br from-primary/25 via-accent/15 to-card/20",
      )}
      style={{ height }}
    >
      <button
        type="button"
        data-testid="preview-video-play"
        data-ocid={`timeline.video_play_button.${entry.kind}.${entry.index}`}
        aria-label="Play video"
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => {
          e.stopPropagation();
          setPlaying(true);
        }}
        className={cn(
          "pointer-events-auto relative z-20 flex items-center justify-center rounded-full border border-primary/60 bg-background/70 text-foreground shadow-subtle backdrop-blur-sm transition-transform duration-200 ease-out hover:scale-110 hover:bg-primary hover:text-primary-foreground focus-visible:scale-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none",
          compact ? "h-10 w-10" : "h-14 w-14",
        )}
      >
        <Play
          className={cn("translate-x-px", compact ? "h-4 w-4" : "h-6 w-6")}
          fill="currentColor"
          aria-hidden="true"
        />
      </button>
    </div>
  );
}

/** Fixed-aspect media box: the single proof video or image. Callers only render it with media. */
function CardMedia({
  entry,
  media,
  height,
  compact,
}: {
  entry: TimelineEntry;
  media: EntryThumb;
  height: number;
  compact: boolean;
}) {
  const base = "relative z-10 w-full shrink-0 overflow-hidden";
  if (media.kind === "embed") {
    return (
      <div
        data-testid="preview-media"
        data-ocid={`timeline.embed.${entry.kind}.${entry.index}`}
        className={cn(
          base,
          "pointer-events-none flex items-center justify-center bg-gradient-to-br from-primary/25 via-accent/15 to-card/20",
        )}
        style={{ height }}
      >
        <span
          aria-hidden="true"
          className={cn(
            "flex items-center justify-center rounded-full border border-primary/60 bg-background/70 text-foreground shadow-subtle backdrop-blur-sm",
            compact ? "h-10 w-10" : "h-14 w-14",
          )}
        >
          <Play
            className={cn("translate-x-px", compact ? "h-4 w-4" : "h-6 w-6")}
            fill="currentColor"
          />
        </span>
      </div>
    );
  }
  if (media.kind === "video") {
    return (
      <VideoMedia
        entry={entry}
        url={media.url}
        height={height}
        compact={compact}
        base={base}
      />
    );
  }
  return (
    <div
      data-testid="preview-media"
      className={cn(base, "pointer-events-none bg-background/40")}
      style={{ height }}
    >
      <img
        data-testid="preview-image"
        src={media.url}
        alt=""
        loading="lazy"
        decoding="async"
        draggable={false}
        className="h-full w-full object-cover"
      />
    </div>
  );
}

/**
 * One feed post on the timeline. The stretched button underneath is the click
 * and keyboard target (details popup); media sits above it so video controls
 * never open the popup, while text and images are pointer-transparent so a
 * click on the card body reaches the button.
 */
export function ChallengePreviewCard({
  entry,
  status,
  metrics,
  height,
  top,
  left,
  selected,
  onSelect,
  onKeyboardFocus,
}: Props) {
  const down = useRef<{ x: number; y: number } | null>(null);
  const { compact } = metrics;
  const creator = entryCreator(entry);
  const statusLabel = PREVIEW_STATUS_LABELS[status];
  const media = entryThumb(entry);
  const cardHeight = height ?? (media ? metrics.height : metrics.heightNoMedia);

  const onPointerDown = (e: PointerEvent<HTMLButtonElement>) => {
    down.current = { x: e.clientX, y: e.clientY };
  };
  const onClick = (e: MouseEvent<HTMLButtonElement>) => {
    const start = down.current;
    down.current = null;
    // detail 0 = keyboard activation; otherwise ignore drags that end on the card
    if (
      e.detail !== 0 &&
      start &&
      Math.hypot(e.clientX - start.x, e.clientY - start.y) > DRAG_PX
    )
      return;
    onSelect(entry.id);
  };

  return (
    <article
      data-timeline-card=""
      data-status={status}
      className={cn(
        "glass-panel group pointer-events-auto absolute flex flex-col overflow-hidden rounded-xl !bg-card/35 text-left shadow-subtle transition-smooth",
        "border-primary/30 hover:border-primary/60",
        selected
          ? "z-20 border-accent/80 ring-1 ring-accent"
          : "z-10 hover:z-20",
        status === "expired" && "opacity-80",
      )}
      style={{ top, left, width: metrics.width, height: cardHeight }}
    >
      <button
        type="button"
        data-testid={`challenge-marker-${entry.id}`}
        data-timeline-card=""
        data-ocid={`timeline.map_marker.${entry.kind}.${entry.index}`}
        data-status={status}
        aria-label={
          entry.kind === "post"
            ? `${entryLabel(entry)}: ${entry.title}, posted at ${formatMcShort(entry.mc)}`
            : `${entryLabel(entry)}: ${entry.title}, ${statusLabel}, target ${formatMcShort(entry.mc)}`
        }
        aria-pressed={selected}
        onPointerDown={onPointerDown}
        onClick={onClick}
        onFocus={(e) => {
          if (e.currentTarget.matches(":focus-visible"))
            onKeyboardFocus(entry.mc);
        }}
        className="absolute inset-0 z-0 rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      />

      <header
        className={cn(
          "pointer-events-none relative z-10 flex shrink-0 items-center gap-2",
          compact ? "px-2.5" : "px-4",
        )}
        style={{ height: metrics.headerHeight }}
      >
        <span
          aria-hidden="true"
          className={cn(
            "flex shrink-0 items-center justify-center rounded-full bg-primary/25 font-display font-semibold uppercase text-foreground",
            compact ? "h-5 w-5 text-[10px]" : "h-7 w-7 text-xs",
          )}
        >
          {creator.slice(0, 1)}
        </span>
        <span className="min-w-0 flex-1">
          <span
            className={cn(
              "block truncate font-body font-semibold text-foreground",
              compact
                ? "text-[11px] leading-[14px]"
                : "text-[13px] leading-[16px]",
              creator === MILESTONE_CREATOR && "tracking-wider",
            )}
          >
            {creator}
          </span>
          {!compact && (
            <span className="block truncate text-[10px] leading-[13px] text-muted-foreground">
              {entryLabel(entry)}
            </span>
          )}
        </span>
        {entry.kind !== "post" && (
          <StatusBadge status={status} compact={compact} />
        )}
      </header>

      {media && (
        <CardMedia
          entry={entry}
          media={media}
          height={metrics.mediaHeight}
          compact={compact}
        />
      )}

      <div
        className={cn(
          "pointer-events-none relative z-10 flex min-h-0 flex-col overflow-hidden",
          compact ? "gap-[3px] px-2.5 py-2" : "gap-1 px-4 py-3",
        )}
        style={{ height: metrics.bodyHeight }}
      >
        <span
          className={cn(
            "line-clamp-2 shrink-0 break-words font-display italic text-foreground",
            compact
              ? "text-[15px] leading-[18px]"
              : "text-[17px] leading-[22px]",
          )}
        >
          {entry.title}
        </span>
        <span
          className={cn(
            "line-clamp-3 min-h-0 break-words text-muted-foreground",
            compact
              ? "text-[11px] leading-[14px]"
              : "text-[13px] leading-[18px]",
          )}
        >
          {entryDescription(entry)}
        </span>
        <span
          className={cn(
            "flex shrink-0 items-baseline gap-2",
            compact ? "h-4" : "mt-1 h-5",
          )}
        >
          <span className="label-cine text-[9px] tracking-[0.2em] text-muted-foreground">
            {entry.kind === "post" ? "Posted at" : "Target"}
          </span>
          <span
            className={cn(
              "truncate font-mono font-semibold tabular-nums text-foreground",
              compact ? "text-[11px]" : "text-sm",
            )}
          >
            {formatMcFull(entry.mc)}
          </span>
        </span>
      </div>

      <div className="absolute bottom-2 right-2 z-30">
        <EntryAdminControls entry={entry} variant="card" />
      </div>
    </article>
  );
}
