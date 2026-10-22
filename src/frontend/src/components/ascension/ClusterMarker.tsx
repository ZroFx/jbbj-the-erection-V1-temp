import { type KeyboardEvent, useEffect, useRef, useState } from "react";
import { type TimelineEntry, entryLabel } from "../../lib/ascension/challenges";
import type { Cluster } from "../../lib/ascension/cluster";
import { formatMcShort } from "../../lib/ascension/scale";
import { useVisualSettings } from "../../lib/debug/visualSettings";
import { cn } from "../../lib/utils";
import { MarkerGlyph, StarGlyph } from "./ChallengeMarker";

interface Props {
  cluster: Cluster<TimelineEntry>;
  y: number;
  selectedId: string | null;
  onSelect: (id: string) => void;
  onKeyboardFocus: (mc: number) => void;
}

const stop = (e: { stopPropagation: () => void }) => e.stopPropagation();

/** Count badge for markers too close to draw apart; expands into a list. */
export function ClusterMarker({
  cluster,
  y,
  selectedId,
  onSelect,
  onKeyboardFocus,
}: Props) {
  const [open, setOpen] = useState(false);
  const markerScale = useVisualSettings((s) => s.timelineMarkerScale);
  const labelScale = useVisualSettings((s) => s.timelineLabelScale);
  const rootRef = useRef<HTMLDivElement>(null);
  const badgeRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const { items } = cluster;
  const completedCount = items.filter((e) => e.completed).length;
  const hasSelected = items.some((e) => e.id === selectedId);
  const midMc = items.reduce((s, e) => s + e.mc, 0) / items.length;
  const listId = `cluster-list-${cluster.key}`;

  useEffect(() => {
    if (!open) return;
    listRef.current
      ?.querySelector<HTMLButtonElement>("button")
      ?.focus({ preventScroll: true });
    const onPointer = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onPointer);
    return () => document.removeEventListener("pointerdown", onPointer);
  }, [open]);

  const close = () => {
    badgeRef.current?.focus({ preventScroll: true });
    setOpen(false);
  };

  const onListKey = (e: KeyboardEvent<HTMLUListElement>) => {
    e.stopPropagation();
    if (e.key === "Escape") {
      close();
      return;
    }
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const buttons = Array.from(
      listRef.current?.querySelectorAll<HTMLButtonElement>("button") ?? [],
    );
    const i = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const next = e.key === "ArrowDown" ? i + 1 : i - 1;
    buttons[(next + buttons.length) % buttons.length]?.focus({
      preventScroll: true,
    });
  };

  return (
    <div
      ref={rootRef}
      className={cn("absolute left-0 -translate-y-1/2", open && "z-20")}
      style={{ top: y }}
    >
      <button
        ref={badgeRef}
        type="button"
        data-testid={`cluster-marker-${cluster.key}`}
        data-ocid="timeline.cluster.toggle"
        aria-expanded={open}
        aria-controls={listId}
        aria-label={`${items.length} challenges near ${formatMcShort(midMc)}${completedCount ? `, ${completedCount} completed` : ""}. ${open ? "Collapse" : "Expand"} list`}
        onClick={() => setOpen((v) => !v)}
        onFocus={(e) => {
          if (e.currentTarget.matches(":focus-visible")) onKeyboardFocus(midMc);
        }}
        className="group pointer-events-auto relative flex h-11 min-w-11 -translate-x-1/2 items-center justify-center rounded-full outline-none"
      >
        <span
          className={cn(
            "cluster-badge gap-1 transition-smooth group-hover:scale-110 group-focus-visible:scale-110",
            (open || hasSelected) && "scale-110",
          )}
        >
          {completedCount > 0 && (
            <StarGlyph
              style={{ width: 10 * markerScale, height: 10 * markerScale }}
            />
          )}
          {items.length}
        </span>
        <span className="absolute inset-0.5 rounded-full ring-1 ring-accent/0 transition-smooth group-focus-visible:ring-accent" />
      </button>

      {open && (
        <ul
          ref={listRef}
          id={listId}
          aria-label={`Challenges near ${formatMcShort(midMc)}`}
          data-ocid="timeline.cluster.list"
          onKeyDown={onListKey}
          onWheel={stop}
          onTouchMove={stop}
          onTouchStart={stop}
          className="glass-panel pointer-events-auto absolute left-6 top-1/2 max-h-72 w-[min(16rem,calc(50vw-2rem))] -translate-y-1/2 touch-pan-y overflow-y-auto overscroll-contain rounded-sm p-1.5 shadow-elevated motion-safe:animate-cluster-open md:w-72"
        >
          {items.map((entry, i) => (
            <li key={entry.id}>
              <button
                type="button"
                data-testid={`challenge-marker-${entry.id}`}
                data-ocid={`timeline.cluster.item.${i + 1}`}
                data-status={entry.completed ? "completed" : "locked"}
                aria-pressed={selectedId === entry.id}
                onClick={() => {
                  close();
                  onSelect(entry.id);
                }}
                className={cn(
                  "group flex min-h-11 w-full items-center gap-3 rounded-sm px-2.5 py-2 text-left outline-none transition-smooth hover:bg-foreground/[0.06] focus-visible:bg-foreground/[0.06] focus-visible:ring-1 focus-visible:ring-ring",
                  selectedId === entry.id && "bg-foreground/[0.08]",
                )}
              >
                <span className="flex h-6 w-6 shrink-0 items-center justify-center">
                  <MarkerGlyph
                    completed={entry.completed}
                    selected={selectedId === entry.id}
                  />
                </span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span
                    className={cn(
                      "label-cine",
                      entry.completed
                        ? "text-accent/80"
                        : "text-muted-foreground",
                    )}
                    style={{ fontSize: 9 * labelScale }}
                  >
                    {entryLabel(entry)}
                  </span>
                  <span
                    className="truncate font-display italic text-foreground"
                    style={{
                      fontSize: 16 * labelScale,
                      lineHeight: `${24 * labelScale}px`,
                    }}
                  >
                    {entry.title}
                  </span>
                </span>
                <span
                  className="shrink-0 font-mono tracking-wider text-muted-foreground tabular-nums transition-smooth group-hover:text-foreground"
                  style={{ fontSize: 10 * labelScale }}
                >
                  {formatMcShort(entry.mc)}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
