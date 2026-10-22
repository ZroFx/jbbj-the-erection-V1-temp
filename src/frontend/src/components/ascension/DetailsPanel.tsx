import { PledgeStatus, type PledgeView } from "@/backend";
import { Link } from "@tanstack/react-router";
import { ArrowUpRight, Link2, Lock, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { type ReactNode, type RefObject, useEffect, useRef } from "react";
import {
  type Challenge,
  type TimelineEntry,
  entryLabel,
} from "../../lib/ascension/challenges";
import { formatMcFull } from "../../lib/ascension/scale";
import { formatDate, formatDeadline, formatJbbj } from "../../lib/format";
import { Avatar } from "../shared/Avatar";
import { DemoLabel } from "../shared/DemoLabel";
import { SocialLinks } from "../shared/SocialLinks";
import { StatusPill } from "../shared/StatusPill";
import { StarGlyph } from "./ChallengeMarker";

interface Props {
  entry: TimelineEntry | null;
  onClose: () => void;
}

const stop = (e: { stopPropagation: () => void }) => e.stopPropagation();

/** Glass details panel: right side on desktop, bottom sheet on mobile. */
export function DetailsPanel({ entry, onClose }: Props) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const isOpen = entry !== null;

  useEffect(() => {
    if (!isOpen) return;
    const previous = document.activeElement as HTMLElement | null;
    closeRef.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      previous?.focus({ preventScroll: true });
    };
  }, [isOpen, onClose]);

  return (
    <div className="pointer-events-none fixed inset-x-3 bottom-3 z-40 md:inset-x-auto md:bottom-auto md:right-10 md:top-1/2 md:w-[24rem] md:-translate-y-1/2">
      <AnimatePresence>
        {entry && (
          <motion.aside
            key="challenge-panel"
            aria-labelledby="challenge-title"
            data-testid="challenge-details-panel"
            data-ocid="challenge.dialog"
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 16 }}
            transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
            onWheel={stop}
            onTouchStart={stop}
            onTouchMove={stop}
            className="glass-panel pointer-events-auto max-h-[70vh] touch-pan-y overflow-y-auto overscroll-contain rounded-sm p-6 shadow-elevated md:max-h-[80vh] md:p-8"
          >
            <PanelHeader
              label={entryLabel(entry)}
              closeRef={closeRef}
              onClose={onClose}
            />
            {entry.kind === "milestone" ? (
              <MilestoneBody
                challenge={entry.challenge}
                completed={entry.completed}
              />
            ) : entry.kind === "pledge" ? (
              <PledgeDetails pledge={entry.pledge} mc={entry.mc} />
            ) : null}
          </motion.aside>
        )}
      </AnimatePresence>
    </div>
  );
}

function PanelHeader({
  label,
  closeRef,
  onClose,
}: {
  label: string;
  closeRef: RefObject<HTMLButtonElement | null>;
  onClose: () => void;
}) {
  return (
    <div className="flex items-center justify-between border-b border-border pb-4">
      <span className="font-mono text-[11px] uppercase tracking-[0.24em] text-muted-foreground">
        {label}
      </span>
      <button
        ref={closeRef}
        type="button"
        onClick={onClose}
        aria-label="Close challenge details"
        data-testid="details-close-button"
        data-ocid="challenge.close_button"
        className="-mr-2 flex h-11 w-11 items-center justify-center rounded-sm text-muted-foreground outline-none transition-smooth hover:text-foreground focus-visible:ring-1 focus-visible:ring-ring"
      >
        <X className="h-4 w-4" strokeWidth={1.25} />
      </button>
    </div>
  );
}

function DetailRow({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-4 border-t border-border py-3">
      <span className="label-cine text-[10px] text-muted-foreground/80">
        {label}
      </span>
      <span className="flex min-w-0 items-center gap-2 text-right font-mono text-[11px] uppercase tracking-[0.16em] text-foreground/90 tabular-nums">
        {children}
      </span>
    </div>
  );
}

function MilestoneBody({
  challenge,
  completed,
}: {
  challenge: Challenge;
  completed: boolean;
}) {
  return (
    <>
      <h2
        id="challenge-title"
        className="mt-5 font-display text-3xl italic leading-tight text-foreground"
      >
        {challenge.title}
      </h2>
      <p
        data-testid="details-target"
        className="mt-2 flex items-center gap-3 font-mono text-2xl tracking-wider text-foreground tabular-nums"
      >
        {formatMcFull(challenge.mc)}
        <DemoLabel title="Demo milestone — market cap is simulated" />
      </p>
      <p className="mt-4 text-sm leading-relaxed text-muted-foreground">
        {challenge.description}
      </p>

      <div className="mt-5 border-l border-foreground/20 pl-4">
        <span className="label-cine text-[10px] text-muted-foreground/80">
          Reward
        </span>
        <p className="mt-1.5 text-sm text-foreground/90">{challenge.bounty}</p>
      </div>

      <div className="mt-6 flex items-center justify-between border-t border-border pt-4">
        <span className="label-cine text-[10px] text-muted-foreground/80">
          Status
        </span>
        <span
          data-testid="details-status"
          className={
            completed
              ? "flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.24em] text-accent"
              : "flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.24em] text-muted-foreground"
          }
        >
          {completed ? (
            <StarGlyph className="h-3 w-3 text-star star-glow" />
          ) : (
            <Lock className="h-3 w-3" strokeWidth={1.25} />
          )}
          {completed ? "Completed" : "Locked"}
        </span>
      </div>
    </>
  );
}

function PledgeDetails({ pledge, mc }: { pledge: PledgeView; mc: number }) {
  const completion = pledge.completion;
  const completed = pledge.status === PledgeStatus.completed;
  const creator = pledge.creatorProfile;
  const mediaUrl = completion?.proofMedia?.getDirectURL();
  const isVideo = completion?.proofMediaKind?.startsWith("video") ?? false;
  const backers = Number(pledge.contributorCount);

  return (
    <>
      <h2
        id="challenge-title"
        className="mt-5 break-words font-display text-3xl italic leading-tight text-foreground"
      >
        {pledge.title}
      </h2>
      <p
        data-testid="details-target"
        className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-2xl tracking-wider text-foreground tabular-nums"
      >
        {pledge.mcTarget === undefined && (
          <span className="label-cine text-[10px] text-muted-foreground">
            Triggered at
          </span>
        )}
        {formatMcFull(mc)}
        <DemoLabel title="Market cap is simulated demo data" />
      </p>
      {pledge.description && (
        <p className="mt-4 line-clamp-3 text-sm leading-relaxed text-muted-foreground">
          {pledge.description}
        </p>
      )}

      <div className="mt-5 flex items-center gap-3 border-l border-foreground/20 pl-4">
        {creator ? (
          <Link
            to="/u/$username"
            params={{ username: creator.username }}
            data-ocid="challenge.creator.link"
            className="group flex min-w-0 items-center gap-3 rounded-sm outline-none focus-visible:ring-1 focus-visible:ring-ring"
          >
            <Avatar blob={creator.avatar} name={creator.username} size="sm" />
            <span className="flex min-w-0 flex-col">
              <span className="label-cine text-[9px] text-muted-foreground/80">
                Creator · Participant
              </span>
              <span className="truncate text-sm text-foreground transition-smooth group-hover:text-accent">
                @{creator.username}
              </span>
            </span>
          </Link>
        ) : (
          <span className="text-sm text-muted-foreground">Unknown creator</span>
        )}
        {creator && (
          <SocialLinks
            x={creator.x}
            youtube={creator.youtube}
            tiktok={creator.tiktok}
            instagram={creator.instagram}
            ocidPrefix="challenge.creator"
            className="ml-auto"
          />
        )}
      </div>

      <div className="mt-5">
        <DetailRow label="Status">
          <span
            data-testid="details-status"
            className="flex items-center gap-2"
          >
            {completed && <StarGlyph className="h-3 w-3 text-star star-glow" />}
            <StatusPill status={pledge.status} />
          </span>
        </DetailRow>
        {completed && completion ? (
          <>
            <DetailRow label="Completed">
              {formatDate(completion.completedAt)}
            </DetailRow>
            <DetailRow label="JBBJ earned">
              <span className="text-accent">
                {formatJbbj(completion.jbbjEarned)}
              </span>
              <DemoLabel />
            </DetailRow>
          </>
        ) : (
          <>
            <DetailRow label="Deadline">
              {formatDeadline(pledge.deadline)}
            </DetailRow>
            <DetailRow label="The Load">
              {formatJbbj(pledge.poolTotal)}
              <DemoLabel />
            </DetailRow>
          </>
        )}
        <DetailRow label="Backers">
          {backers} {backers === 1 ? "contributor" : "contributors"}
        </DetailRow>
      </div>

      {completion && (mediaUrl || completion.proofLink || completion.note) && (
        <div className="mt-2 border-t border-border pt-4">
          <span className="label-cine text-[10px] text-muted-foreground/80">
            Proof
          </span>
          {mediaUrl &&
            (isVideo ? (
              <video
                src={mediaUrl}
                controls
                playsInline
                className="mt-3 aspect-video w-full rounded-sm bg-background object-cover"
              >
                <track kind="captions" />
              </video>
            ) : (
              <img
                src={mediaUrl}
                alt={`Proof for ${pledge.title}`}
                loading="lazy"
                className="mt-3 aspect-video w-full rounded-sm bg-background object-cover"
              />
            ))}
          {completion.note && (
            <p className="mt-3 line-clamp-3 text-sm text-foreground/80">
              {completion.note}
            </p>
          )}
          {completion.proofLink && (
            <a
              href={completion.proofLink}
              target="_blank"
              rel="noopener noreferrer"
              data-ocid="challenge.proof.link"
              className="mt-3 flex min-w-0 items-center gap-2 text-sm text-foreground/80 underline-offset-4 outline-none transition-smooth hover:text-foreground hover:underline focus-visible:ring-1 focus-visible:ring-ring"
            >
              <Link2 className="h-3.5 w-3.5 shrink-0" strokeWidth={1.25} />
              <span className="truncate">{completion.proofLink}</span>
            </a>
          )}
        </div>
      )}

      <Link
        to="/challenge/$id"
        params={{ id: pledge.id.toString() }}
        data-ocid="challenge.view.link"
        className="group mt-6 flex h-11 w-full items-center justify-center gap-2 rounded-sm border border-foreground/30 font-body text-xs uppercase tracking-[0.2em] text-foreground outline-none transition-smooth hover:border-foreground hover:bg-foreground/[0.06] focus-visible:ring-1 focus-visible:ring-ring active:scale-[0.98]"
      >
        View challenge
        <ArrowUpRight
          className="h-3.5 w-3.5 transition-smooth group-hover:-translate-y-0.5 group-hover:translate-x-0.5"
          strokeWidth={1.25}
        />
      </Link>
    </>
  );
}
