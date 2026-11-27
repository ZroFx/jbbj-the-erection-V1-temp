import { useIsMobile } from "@/hooks/use-mobile";
import {
  type TimelineEntry,
  entryCreator,
  entryDescription,
  entryLabel,
} from "@/lib/ascension/challenges";
import { mcToProgress } from "@/lib/ascension/scale";
import { useAscensionStore } from "@/lib/ascension/store";
import { ListFilter, Search, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { memo, useId, useMemo, useRef, useState } from "react";
import type { KeyboardEvent } from "react";

interface ChallengesIndexProps {
  /** The merged timeline entries from MissionChallenges (already sorted by mc). */
  entries: TimelineEntry[];
}

function formatMc(mc: number): string {
  if (mc >= 1_000_000) return `$${+(mc / 1_000_000).toFixed(2)}M`;
  if (mc >= 1_000) return `$${+(mc / 1_000).toFixed(1)}K`;
  return `$${mc}`;
}

const stop = (e: { stopPropagation: () => void }) => e.stopPropagation();

/**
 * Collapsible CHALLENGES index for the ERECTION tab: a right-edge side drawer
 * on desktop, a bottom sheet on narrow viewports. Selecting an entry sets the
 * shared ascension target (same mechanism as the timeline's keyboard focus), so
 * the existing timeline animates to that card. Opening or closing never touches
 * progress, and wheel/touch/keys are swallowed only while over the open panel.
 */
export const ChallengesIndex = memo(function ChallengesIndex({
  entries,
}: ChallengesIndexProps) {
  const mobile = useIsMobile();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const toggleRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const panelId = useId();

  const sorted = useMemo(
    () => [...entries].sort((a, b) => a.mc - b.mc),
    [entries],
  );
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return sorted;
    return sorted.filter((e) =>
      `${e.title} ${entryDescription(e)} ${entryCreator(e)} ${entryLabel(e)} ${formatMc(e.mc)}`
        .toLowerCase()
        .includes(q),
    );
  }, [sorted, query]);

  const close = () => {
    setOpen(false);
    toggleRef.current?.focus();
  };

  const select = (e: TimelineEntry) => {
    useAscensionStore.getState().setTarget(mcToProgress(e.mc));
    if (mobile) close();
  };

  const onPanelKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    // Keep timeline keyboard shortcuts from firing while the index has focus.
    e.stopPropagation();
    if (e.key === "Escape") {
      e.preventDefault();
      close();
      return;
    }
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    const items = Array.from(
      listRef.current?.querySelectorAll<HTMLButtonElement>("button") ?? [],
    );
    if (items.length === 0) return;
    e.preventDefault();
    const at = items.indexOf(document.activeElement as HTMLButtonElement);
    if (at === -1) {
      (e.key === "ArrowDown" ? items[0] : items[items.length - 1]).focus();
      return;
    }
    const next = at + (e.key === "ArrowDown" ? 1 : -1);
    if (next < 0) searchRef.current?.focus();
    else items[Math.min(items.length - 1, next)].focus();
  };

  const panelClass = mobile
    ? "fixed inset-x-0 bottom-0 z-[48] flex max-h-[60dvh] flex-col rounded-t-3xl border border-b-0 border-primary/40"
    : "fixed bottom-24 right-0 top-[5.5rem] z-[48] flex w-80 flex-col rounded-l-3xl border border-r-0 border-primary/40";

  return (
    <>
      <button
        ref={toggleRef}
        type="button"
        data-ocid="challenges_index.toggle"
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={open ? "Close challenges index" : "Open challenges index"}
        onClick={() => setOpen((v) => !v)}
        className="pointer-events-auto fixed right-3 top-[7.25rem] z-[47] inline-flex min-h-11 items-center gap-2 rounded-full border border-primary/40 bg-background/70 px-4 font-body text-xs font-semibold uppercase tracking-[0.16em] text-foreground no-underline backdrop-blur transition-transform hover:scale-[1.08] hover:border-primary hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none md:right-6 md:top-[5.5rem]"
      >
        <ListFilter className="size-4" aria-hidden="true" />
        <span className="hidden sm:inline">Challenges</span>
      </button>

      <AnimatePresence>
        {open && (
          <motion.aside
            key="challenges-index"
            id={panelId}
            aria-label="Challenges index"
            data-ocid="challenges_index.panel"
            initial={mobile ? { y: "100%" } : { x: "100%" }}
            animate={{ x: 0, y: 0 }}
            exit={mobile ? { y: "100%" } : { x: "100%" }}
            transition={{ duration: 0.28, ease: "easeOut" }}
            onKeyDown={onPanelKeyDown}
            onWheel={stop}
            onTouchMove={stop}
            onTouchStart={stop}
            className={`${panelClass} pointer-events-auto bg-card/90 font-body text-foreground shadow-2xl backdrop-blur-xl`}
          >
            <div className="flex items-center justify-between gap-2 px-5 pb-2 pt-4">
              <h2 className="font-display text-lg font-extrabold uppercase tracking-wide text-primary">
                Challenges
              </h2>
              <button
                type="button"
                data-ocid="challenges_index.close_button"
                aria-label="Close challenges index"
                onClick={close}
                className="inline-flex size-11 items-center justify-center rounded-full text-foreground transition-transform hover:scale-[1.08] hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none"
              >
                <X className="size-5" aria-hidden="true" />
              </button>
            </div>

            <div className="px-5 pb-3">
              <label className="relative block">
                <span className="sr-only">Search challenges</span>
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                  aria-hidden="true"
                />
                <input
                  ref={searchRef}
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search challenges"
                  data-ocid="challenges_index.search_input"
                  className="h-11 w-full rounded-full border border-primary/40 bg-background/70 pl-9 pr-4 text-sm text-foreground outline-none placeholder:text-muted-foreground focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-ring"
                />
              </label>
            </div>

            <ul
              ref={listRef}
              data-ocid="challenges_index.list"
              onWheel={stop}
              className="min-h-0 flex-1 touch-pan-y space-y-1 overflow-y-auto overscroll-contain px-3 pb-5"
            >
              {filtered.length === 0 && (
                <li
                  data-ocid="challenges_index.empty_state"
                  className="px-3 py-6 text-center text-sm text-muted-foreground"
                >
                  No challenges match your search.
                </li>
              )}
              {filtered.map((e, i) => (
                <li key={e.id}>
                  <button
                    type="button"
                    data-ocid={`challenges_index.item.${i + 1}`}
                    onClick={() => select(e)}
                    className="flex min-h-11 w-full items-center justify-between gap-3 rounded-2xl px-3 py-2 text-left no-underline transition-transform hover:scale-[1.08] hover:bg-primary/20 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none"
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-semibold">
                        {e.title}
                      </span>
                      <span className="block truncate text-[11px] uppercase tracking-[0.12em] text-muted-foreground">
                        {entryLabel(e)}
                      </span>
                    </span>
                    <span className="shrink-0 font-mono text-xs text-primary">
                      {formatMc(e.mc)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </motion.aside>
        )}
      </AnimatePresence>
    </>
  );
});
