import type { BountyCard } from "@/backend";
import { Skeleton } from "@/components/ui/skeleton";
import { useAcceptProposal, useOpenProposals } from "@/hooks/useChallengeFlows";
import { useCallerPrincipal } from "@/hooks/useIsAdmin";
import { useCallerProfile } from "@/hooks/useQueries";
import { formatMcTarget } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useInternetIdentity } from "@caffeineai/core-infrastructure";
import { Link } from "@tanstack/react-router";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Flame,
  Loader2,
  LogIn,
} from "lucide-react";
import {
  type PointerEvent as ReactPointerEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { toast } from "sonner";

const PROFILE_REQUIRED = "Set up your profile before taking part.";
const DRAG_THRESHOLD_PX = 5;
const SKELETON_IDS = ["proposal-skeleton-0", "proposal-skeleton-1"];

const ghostButton =
  "label-cine inline-flex min-h-9 items-center justify-center gap-1.5 rounded-[2px] border border-foreground/20 px-3 text-[10px] text-foreground outline-none transition-smooth hover:border-foreground/50 focus-visible:ring-1 focus-visible:ring-ring active:scale-[0.98] disabled:opacity-50";

function formatDuration(seconds: bigint): string {
  const s = Number(seconds);
  const plural = (n: number, unit: string) =>
    `${n} ${unit}${n === 1 ? "" : "s"}`;
  if (s >= 86_400) return plural(Math.round(s / 86_400), "day");
  if (s >= 3_600) return plural(Math.round(s / 3_600), "hour");
  return plural(Math.max(1, Math.round(s / 60)), "minute");
}

interface ProposalCardProps {
  card: BountyCard;
  index: number;
  isOwn: boolean;
  busy: boolean;
  isPending: boolean;
  note?: string;
  accepted: boolean;
  onAccept: (card: BountyCard) => void;
}

function ProposalCard({
  card,
  index,
  isOwn,
  busy,
  isPending,
  note,
  accepted,
  onAccept,
}: ProposalCardProps) {
  const n = index + 1;
  const disabled = isOwn || busy || accepted;
  return (
    <li
      data-ocid={`proposals.item.${n}`}
      className="flex w-[78%] max-w-[17rem] shrink-0 snap-start flex-col gap-2 rounded-[2px] border border-foreground/15 bg-background/40 p-3 md:w-[15rem]"
    >
      <h3 className="line-clamp-2 break-words font-display text-sm leading-snug text-foreground">
        {card.title}
      </h3>
      <p className="line-clamp-2 break-words text-xs leading-snug text-muted-foreground">
        {card.description}
      </p>
      <dl className="grid grid-cols-2 gap-x-2 gap-y-1 font-mono text-[10px] uppercase tracking-wider">
        <div className="min-w-0">
          <dt className="text-muted-foreground">Target MC</dt>
          <dd className="truncate text-foreground">
            {formatMcTarget(card.mcTarget)}
          </dd>
        </div>
        <div className="min-w-0">
          <dt className="text-muted-foreground">Duration</dt>
          <dd className="truncate text-foreground">
            {formatDuration(card.durationSeconds)}
          </dd>
        </div>
      </dl>
      <p className="truncate text-xs text-muted-foreground">
        by{" "}
        <span className="font-semibold text-foreground">
          {card.creatorProfile?.username ?? "Anonymous"}
        </span>
      </p>
      {note && (
        <p
          role="alert"
          data-ocid={`proposals.error_state.${n}`}
          className="break-words text-xs text-destructive"
        >
          {note}{" "}
          {note === PROFILE_REQUIRED && (
            <Link
              to="/profile/edit"
              data-ocid={`proposals.profile_link.${n}`}
              className="underline underline-offset-2 hover:text-primary"
            >
              Set up profile
            </Link>
          )}
        </p>
      )}
      <button
        type="button"
        disabled={disabled}
        aria-busy={isPending}
        onClick={() => onAccept(card)}
        data-ocid={`proposals.accept_button.${n}`}
        className="label-cine mt-auto flex min-h-9 w-full items-center justify-center gap-2 rounded-sm bg-primary px-3 text-[10px] text-primary-foreground outline-none transition-smooth hover:opacity-90 focus-visible:ring-1 focus-visible:ring-ring active:scale-[0.98] disabled:opacity-50"
      >
        {isPending && (
          <Loader2 className="h-3 w-3 animate-spin" strokeWidth={1.5} />
        )}
        {isOwn ? "Your proposal" : accepted ? "Already accepted" : "Accept"}
      </button>
    </li>
  );
}

/** Compact collapsible strip of open WHO'S HARD ENOUGH? proposals. */
export function ProposalsCarousel() {
  const principal = useCallerPrincipal();
  const { login, isInitializing, isLoggingIn } = useInternetIdentity();
  const profileQuery = useCallerProfile();
  const proposals = useOpenProposals();
  const accept = useAcceptProposal();

  const [expanded, setExpanded] = useState(true);
  const [removed, setRemoved] = useState<ReadonlySet<string>>(new Set());
  const [lostIds, setLostIds] = useState<ReadonlySet<string>>(new Set());
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [edges, setEdges] = useState({ start: true, end: true });

  const trackRef = useRef<HTMLUListElement | null>(null);
  const drag = useRef<{ x: number; left: number; moved: boolean } | null>(null);

  const cards = (proposals.data ?? []).filter(
    (c) => !removed.has(c.id.toString()),
  );
  const cardCount = cards.length;

  const updateEdges = useCallback(() => {
    const el = trackRef.current;
    if (!el) return;
    setEdges({
      start: el.scrollLeft <= 2,
      end: el.scrollLeft + el.clientWidth >= el.scrollWidth - 2,
    });
  }, []);

  // biome-ignore lint/correctness/useExhaustiveDependencies: re-measure when cards or visibility change
  useEffect(() => {
    updateEdges();
  }, [cardCount, expanded, updateEdges]);

  // Wheel over the strip pans it sideways; nothing leaks to the page behind.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the list element mounts when these change
  useEffect(() => {
    const el = trackRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.stopPropagation();
      if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      const max = el.scrollWidth - el.clientWidth;
      if (max <= 0) return;
      const next = Math.min(max, Math.max(0, el.scrollLeft + e.deltaY));
      if (next !== el.scrollLeft) {
        e.preventDefault();
        el.scrollLeft = next;
      }
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [expanded, cardCount]);

  const onPointerDown = (e: ReactPointerEvent<HTMLUListElement>) => {
    const el = trackRef.current;
    if (!el || e.pointerType !== "mouse" || e.button !== 0) return;
    if ((e.target as HTMLElement).closest("button, a")) return;
    drag.current = { x: e.clientX, left: el.scrollLeft, moved: false };
    const move = (ev: PointerEvent) => {
      const d = drag.current;
      if (!d) return;
      const dx = ev.clientX - d.x;
      if (!d.moved && Math.abs(dx) < DRAG_THRESHOLD_PX) return;
      d.moved = true;
      el.style.scrollSnapType = "none";
      el.scrollLeft = d.left - dx;
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      el.style.scrollSnapType = "";
      drag.current = null;
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  };

  const page = (dir: 1 | -1) => {
    const el = trackRef.current;
    if (el)
      el.scrollBy({ left: dir * el.clientWidth * 0.8, behavior: "smooth" });
  };

  const markNote = (id: string, text: string) =>
    setNotes((prev) => ({ ...prev, [id]: text }));

  const onAccept = (card: BountyCard) => {
    const id = card.id.toString();
    if (accept.isPending) return;
    if (!principal) {
      markNote(id, "Sign in to accept this proposal.");
      login();
      return;
    }
    if (!profileQuery.isLoading && !profileQuery.data) {
      markNote(id, PROFILE_REQUIRED);
      return;
    }
    setNotes((prev) => {
      const { [id]: _drop, ...rest } = prev;
      return rest;
    });
    setPendingId(id);
    accept.mutate(card.id, {
      onSuccess: () => {
        setRemoved((prev) => new Set(prev).add(id));
        toast.success(`Accepted "${card.title}"`, {
          description: "It's now on the timeline as your challenge.",
          duration: 5000,
        });
      },
      onError: (e) => {
        const message = e instanceof Error ? e.message : "Couldn't accept.";
        markNote(id, message);
        if (/already/i.test(message)) {
          setLostIds((prev) => new Set(prev).add(id));
        }
      },
      onSettled: () => setPendingId(null),
    });
  };

  const guest = !principal;

  return (
    <section
      aria-label="Open proposals"
      data-ocid="proposals.panel"
      className="mb-2 shrink-0 rounded-sm border border-foreground/10 bg-background/30"
    >
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        aria-expanded={expanded}
        data-ocid="proposals.toggle"
        className="flex min-h-9 w-full items-center justify-between gap-2 px-3 text-left outline-none transition-smooth hover:bg-foreground/5 focus-visible:ring-1 focus-visible:ring-ring"
      >
        <span className="label-cine flex min-w-0 items-center gap-2 text-[10px] text-muted-foreground">
          <Flame
            className="h-3.5 w-3.5 shrink-0 text-accent"
            strokeWidth={1.5}
          />
          <span className="truncate">WHO'S HARD ENOUGH?</span>
          {!proposals.isLoading && (
            <span
              data-ocid="proposals.count"
              className="rounded-full bg-primary/25 px-1.5 py-px font-mono text-[10px] text-foreground"
            >
              {cardCount}
            </span>
          )}
        </span>
        <ChevronDown
          className={cn(
            "h-4 w-4 shrink-0 text-muted-foreground transition-transform",
            expanded ? "rotate-180" : "",
          )}
          strokeWidth={1.5}
        />
      </button>

      {expanded && (
        <div className="px-2 pb-2">
          {proposals.isLoading ? (
            <div
              data-ocid="proposals.loading_state"
              className="flex gap-2 overflow-hidden"
            >
              {SKELETON_IDS.map((id) => (
                <Skeleton
                  key={id}
                  className="h-36 w-[60%] shrink-0 bg-foreground/10"
                />
              ))}
            </div>
          ) : proposals.isError ? (
            <div
              role="alert"
              data-ocid="proposals.error_state"
              className="flex items-center justify-between gap-2 px-1 py-2 text-xs text-muted-foreground"
            >
              Couldn't load proposals.
              <button
                type="button"
                onClick={() => void proposals.refetch()}
                data-ocid="proposals.retry_button"
                className={ghostButton}
              >
                Retry
              </button>
            </div>
          ) : cardCount === 0 ? (
            <p
              data-ocid="proposals.empty_state"
              className="px-1 py-3 text-center text-xs text-muted-foreground"
            >
              No open proposals right now. Propose a challenge and see who's
              hard enough.
            </p>
          ) : (
            <div className="relative">
              <ul
                ref={trackRef}
                onScroll={updateEdges}
                onPointerDown={onPointerDown}
                data-ocid="proposals.list"
                className="flex cursor-grab snap-x snap-mandatory gap-2 overflow-x-auto overflow-y-hidden overscroll-x-contain pb-1 [scrollbar-width:none] active:cursor-grabbing [&::-webkit-scrollbar]:hidden"
              >
                {cards.map((card, i) => {
                  const id = card.id.toString();
                  return (
                    <ProposalCard
                      key={id}
                      card={card}
                      index={i}
                      isOwn={!!principal && card.creator.toText() === principal}
                      busy={accept.isPending || isLoggingIn}
                      isPending={pendingId === id}
                      note={notes[id]}
                      accepted={lostIds.has(id)}
                      onAccept={onAccept}
                    />
                  );
                })}
              </ul>
              {!edges.start && (
                <button
                  type="button"
                  onClick={() => page(-1)}
                  aria-label="Previous proposals"
                  data-ocid="proposals.pagination_prev"
                  className="absolute left-0 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full border border-foreground/20 bg-card/90 text-foreground outline-none transition-smooth hover:bg-primary/25 focus-visible:ring-1 focus-visible:ring-ring"
                >
                  <ChevronLeft className="h-4 w-4" strokeWidth={1.5} />
                </button>
              )}
              {!edges.end && (
                <button
                  type="button"
                  onClick={() => page(1)}
                  aria-label="Next proposals"
                  data-ocid="proposals.pagination_next"
                  className="absolute right-0 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full border border-foreground/20 bg-card/90 text-foreground outline-none transition-smooth hover:bg-primary/25 focus-visible:ring-1 focus-visible:ring-ring"
                >
                  <ChevronRight className="h-4 w-4" strokeWidth={1.5} />
                </button>
              )}
            </div>
          )}
          {guest && cardCount > 0 && (
            <button
              type="button"
              onClick={() => login()}
              disabled={isInitializing || isLoggingIn}
              data-ocid="proposals.login_button"
              className="glass-field mt-1 flex min-h-9 w-full items-center justify-center gap-2 px-3 text-center outline-none transition-smooth hover:opacity-90 focus-visible:ring-1 focus-visible:ring-ring disabled:opacity-60"
            >
              {isLoggingIn ? (
                <Loader2
                  className="h-3.5 w-3.5 animate-spin"
                  strokeWidth={1.5}
                />
              ) : (
                <LogIn className="h-3.5 w-3.5" strokeWidth={1.5} />
              )}
              <span className="label-cine text-[10px]">
                {isLoggingIn ? "SIGNING IN…" : "LOGIN TO ACCEPT"}
              </span>
            </button>
          )}
        </div>
      )}
    </section>
  );
}
