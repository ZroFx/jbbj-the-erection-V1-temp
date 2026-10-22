import { type Completion, PledgeStatus, type PledgeView } from "@/backend";
import { CompleteDialog } from "@/components/challenge/CompleteDialog";
import { ContributeDialog } from "@/components/challenge/ContributeDialog";
import { ChatPanel } from "@/components/chat/ChatPanel";
import {
  dialogPrimaryButton,
  dialogSecondaryButton,
} from "@/components/shared/ActionDialog";
import { Avatar } from "@/components/shared/Avatar";
import { DemoLabel } from "@/components/shared/DemoLabel";
import { SignInPrompt } from "@/components/shared/SignInPrompt";
import { SocialLinks } from "@/components/shared/SocialLinks";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { useCallerPrincipal } from "@/hooks/useIsAdmin";
import { useGetPledge } from "@/hooks/useQueries";
import {
  formatCountdown,
  formatDeadline,
  formatJbbj,
  getCountdown,
} from "@/lib/format";
import { Link } from "@tanstack/react-router";
import { ArrowUpRight, ExternalLink, Lock, LockOpen, X } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import {
  type PostMedia,
  type TimelineEntry,
  entryLabel,
  entryThumb,
  postMedia,
} from "../../lib/ascension/challenges";
import { formatMcFull } from "../../lib/ascension/scale";
import { cn } from "../../lib/utils";
import { CreatorTeaserDialog } from "../admin/CreatorTeaserDialog";
import { EntryAdminControls } from "../admin/EntryAdminControls";
import { StarGlyph } from "./ChallengeMarker";

interface Props {
  entry: TimelineEntry | null;
  /** Live market cap in USD, or null while unavailable. */
  liveMc: number | null;
  onClose: () => void;
}

type DisplayStatus = "Locked" | "Unlocked" | "Completed" | "Expired";

/** Same rule as the timeline cards. */
function resolveStatus(
  entry: TimelineEntry,
  pledge: PledgeView | null,
  liveMc: number | null,
): DisplayStatus {
  if (pledge?.status === PledgeStatus.expired) return "Expired";
  if (pledge ? pledge.status === PledgeStatus.completed : entry.completed)
    return "Completed";
  return liveMc !== null && liveMc >= entry.mc ? "Unlocked" : "Locked";
}

const STATUS_STYLE: Record<DisplayStatus, string> = {
  Locked: "border-foreground/25 text-muted-foreground",
  Unlocked: "border-accent/60 text-accent",
  Completed: "border-accent/60 bg-accent/10 text-accent",
  Expired: "border-destructive/50 text-destructive",
};

function StatusBadge({ status }: { status: DisplayStatus }) {
  return (
    <span
      data-testid="details-status"
      data-ocid="challenge.status.badge"
      className={cn(
        "label-cine inline-flex h-7 items-center gap-2 rounded-full border px-3 text-[10px]",
        STATUS_STYLE[status],
      )}
    >
      {status === "Completed" && (
        <StarGlyph className="h-3 w-3 text-star star-glow" />
      )}
      {status === "Locked" && <Lock className="h-3 w-3" strokeWidth={1.5} />}
      {status === "Unlocked" && (
        <LockOpen className="h-3 w-3" strokeWidth={1.5} />
      )}
      {status}
    </span>
  );
}

function Section({
  title,
  ocid,
  children,
}: { title: string; ocid: string; children: ReactNode }) {
  return (
    <section aria-label={title} data-ocid={ocid} className="min-w-0">
      <div className="flex items-center gap-3">
        <h3 className="label-cine text-[10px] text-muted-foreground">
          {title}
        </h3>
        <span className="h-px flex-1 bg-foreground/10" aria-hidden="true" />
      </div>
      <div className="mt-5">{children}</div>
    </section>
  );
}

function Stat({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0 bg-background/80 px-4 py-4">
      <dt className="label-cine text-[9px] text-muted-foreground">{label}</dt>
      <dd className="mt-2 flex min-w-0 flex-wrap items-center gap-2 break-words font-mono text-sm tabular-nums text-foreground">
        {children}
      </dd>
    </div>
  );
}

/** Blocks wheel/touch input from reaching the window-level scroll engine. */
function useIsolateScrollInput(active: boolean) {
  useEffect(() => {
    if (!active) return;
    const stop = (e: Event) => e.stopPropagation();
    window.addEventListener("wheel", stop, { capture: true });
    window.addEventListener("touchmove", stop, { capture: true });
    return () => {
      window.removeEventListener("wheel", stop, { capture: true });
      window.removeEventListener("touchmove", stop, { capture: true });
    };
  }, [active]);
}

function CreatorRow({
  pledge,
  name = "JBBJ",
}: { pledge: PledgeView | null; name?: string }) {
  if (!pledge) {
    return (
      <div className="flex items-center gap-3">
        <span className="label-cine text-[9px] text-muted-foreground">
          Creator
        </span>
        <span className="font-body text-sm text-foreground">{name}</span>
      </div>
    );
  }
  const creator = pledge.creatorProfile;
  if (!creator) {
    return (
      <span className="text-sm text-muted-foreground">Unknown creator</span>
    );
  }
  return (
    <div className="flex min-w-0 items-center gap-3">
      <Link
        to="/u/$username"
        params={{ username: creator.username }}
        data-ocid="challenge.creator.link"
        className="group flex min-w-0 items-center gap-3 rounded-sm outline-none focus-visible:ring-1 focus-visible:ring-ring"
      >
        <Avatar blob={creator.avatar} name={creator.username} size="sm" />
        <span className="flex min-w-0 flex-col">
          <span className="label-cine text-[9px] text-muted-foreground">
            Creator
          </span>
          <span className="truncate text-sm text-foreground transition-smooth group-hover:text-accent">
            @{creator.username}
          </span>
        </span>
      </Link>
      <SocialLinks
        x={creator.x}
        youtube={creator.youtube}
        tiktok={creator.tiktok}
        instagram={creator.instagram}
        ocidPrefix="challenge.creator"
        className="ml-2"
      />
    </div>
  );
}

/** Ticks once per second while `active`, so countdowns stay live. */
function useNow(active: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [active]);
  return now;
}

const MEDIA_FRAME =
  "relative aspect-video w-full overflow-hidden rounded-sm border border-foreground/10 bg-card";

/** Renders an image, uploaded video or sandboxed YouTube/Vimeo embed. */
function MediaView({
  media,
  title,
}: {
  media: { type: "image" | "video" | "embed"; url: string };
  title: string;
}) {
  return (
    <div data-ocid="challenge.media.section" className={MEDIA_FRAME}>
      {media.type === "video" ? (
        <video
          src={media.url}
          controls
          playsInline
          preload="metadata"
          className="h-full w-full bg-background object-contain"
          data-ocid="challenge.media.video"
        >
          <track kind="captions" />
        </video>
      ) : media.type === "embed" ? (
        <iframe
          src={media.url}
          title={`Video: ${title}`}
          loading="lazy"
          allow="fullscreen; picture-in-picture; encrypted-media"
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
          sandbox="allow-scripts allow-same-origin allow-presentation allow-popups"
          className="h-full w-full border-0 bg-background"
          data-ocid="challenge.media.embed"
        />
      ) : (
        <img
          src={media.url}
          alt={title}
          className="h-full w-full object-contain"
          data-ocid="challenge.media.image"
        />
      )}
    </div>
  );
}

/** Plain external link attached to a post. */
function LinkCard({ url }: { url: string }) {
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      data-ocid="challenge.media.link"
      className="flex min-w-0 items-center gap-3 rounded-sm border border-foreground/15 bg-card/60 px-4 py-4 text-sm text-foreground outline-none transition-smooth hover:border-accent/60 hover:text-accent focus-visible:ring-1 focus-visible:ring-ring"
    >
      <ExternalLink className="h-4 w-4 shrink-0" strokeWidth={1.5} />
      <span className="min-w-0 break-all">{url}</span>
    </a>
  );
}

function PostMediaBlock({ media, title }: { media: PostMedia; title: string }) {
  if (!media) return null;
  if (media.type === "link") return <LinkCard url={media.url} />;
  return <MediaView media={media} title={title} />;
}

/**
 * Large 16/9 hero: the approved completion proof when there is one, else the
 * teaser. Renders nothing (no placeholder, no reserved space) without media.
 */
function ChallengeMedia({
  completion,
  fallback,
  title,
}: {
  completion: Completion | undefined;
  fallback: { type: "image" | "video" | "embed"; url: string } | null;
  title: string;
}) {
  const url = completion?.proofMedia?.getDirectURL();
  const isVideo = completion?.proofMediaKind?.startsWith("video") ?? false;
  const isImage = completion?.proofMediaKind?.startsWith("image") ?? false;
  if (url && (isVideo || isImage)) {
    return (
      <MediaView
        media={{ type: isVideo ? "video" : "image", url }}
        title={isVideo ? title : "Challenge proof"}
      />
    );
  }
  return fallback ? <MediaView media={fallback} title={title} /> : null;
}

/** Large responsive modal (full-screen sheet on mobile) for one timeline entry. */
export function ChallengeDetailsModal({ entry, liveMc, onClose }: Props) {
  const open = entry !== null;
  // Keep the last entry rendered while the close animation plays.
  const lastEntry = useRef<TimelineEntry | null>(null);
  if (entry) lastEntry.current = entry;
  const shown = entry ?? lastEntry.current;

  useIsolateScrollInput(open);

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent
        showCloseButton={false}
        data-testid="challenge-details-panel"
        data-ocid="challenge.dialog"
        onWheel={(e) => e.stopPropagation()}
        onTouchMove={(e) => e.stopPropagation()}
        className="flex h-dvh max-h-dvh w-screen max-w-none translate-x-0 translate-y-0 flex-col gap-0 overflow-hidden rounded-none border-0 bg-background/95 p-0 text-foreground shadow-2xl backdrop-blur-xl top-0 left-0 sm:top-1/2 sm:left-1/2 sm:h-auto sm:max-h-[90dvh] sm:w-[calc(100vw-4rem)] sm:max-w-4xl sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-sm sm:border sm:border-foreground/20"
      >
        {shown && <ModalBody entry={shown} liveMc={liveMc} />}
      </DialogContent>
    </Dialog>
  );
}

function ModalBody({
  entry,
  liveMc,
}: { entry: TimelineEntry; liveMc: number | null }) {
  const isPledge = entry.kind === "pledge";
  const isPost = entry.kind === "post";
  const pledgeId = isPledge ? entry.pledge.id : null;
  const detail = useGetPledge(pledgeId);
  const pledge: PledgeView | null = isPledge
    ? (detail.data?.pledge ?? entry.pledge)
    : null;

  const principal = useCallerPrincipal();
  const [contributeOpen, setContributeOpen] = useState(false);
  const [completeOpen, setCompleteOpen] = useState(false);
  const [teaserOpen, setTeaserOpen] = useState(false);

  const status = resolveStatus(entry, pledge, liveMc);
  const title = pledge ? pledge.title : entry.title;
  const description =
    entry.kind === "milestone"
      ? entry.challenge.description
      : entry.kind === "post"
        ? entry.post.description
        : pledge?.description;
  const channelId =
    entry.kind === "milestone"
      ? `milestone-${entry.challenge.index}`
      : entry.kind === "pledge"
        ? `challenge-${entry.pledge.id.toString()}`
        : "";
  const thumb = entryThumb(entry);

  const isOpen = pledge?.status === PledgeStatus.open;
  const isCreator =
    !!pledge && !!principal && principal === pledge.creator.toText();
  const completion = pledge?.completion;
  const backers = pledge ? Number(pledge.contributorCount) : 0;
  const immediate = !!pledge && pledge.mcTarget === undefined;
  // No deadline or countdown until the target market cap is verified reached.
  const unlocked =
    immediate ||
    status === "Completed" ||
    (liveMc !== null && liveMc >= entry.mc);
  const ticking = !!pledge && unlocked && isOpen;
  const now = useNow(ticking);
  const countdown = pledge ? getCountdown(pledge.deadline, now) : null;

  return (
    <>
      <div className="flex shrink-0 items-center justify-between gap-4 border-b border-foreground/10 px-5 py-2 sm:px-8">
        <span className="label-cine text-[10px] text-muted-foreground">
          {entryLabel(entry)}
        </span>
        <div className="flex items-center gap-2">
          <EntryAdminControls entry={entry} variant="modal" />
          <DialogClose asChild>
            <button
              type="button"
              aria-label="Close challenge details"
              data-testid="details-close-button"
              data-ocid="challenge.close_button"
              className="-mr-2 flex h-11 w-11 items-center justify-center rounded-sm text-muted-foreground outline-none transition-smooth hover:text-foreground focus-visible:ring-1 focus-visible:ring-ring"
            >
              <X className="h-4 w-4" strokeWidth={1.5} />
            </button>
          </DialogClose>
        </div>
      </div>

      <div className="min-h-0 flex-1 touch-pan-y overflow-y-auto overscroll-contain px-5 pb-10 pt-6 sm:px-8">
        {entry.kind === "post" ? (
          <PostMediaBlock media={postMedia(entry.post)} title={title} />
        ) : (
          <ChallengeMedia
            completion={completion}
            fallback={thumb ? { type: thumb.kind, url: thumb.url } : null}
            title={title}
          />
        )}

        <header className="mt-6 flex flex-col gap-4">
          <DialogTitle className="text-cine-title text-silver-fade break-words pb-1 text-3xl font-normal leading-[1.05] md:text-4xl">
            {title}
          </DialogTitle>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
            {!isPost && <StatusBadge status={status} />}
            <CreatorRow
              pledge={pledge}
              name={entry.kind === "post" ? entry.creatorName : undefined}
            />
          </div>
          <DialogDescription className="whitespace-pre-line break-words font-body text-base leading-relaxed text-muted-foreground">
            {description || "No description provided."}
          </DialogDescription>
        </header>

        <dl className="mt-7 grid grid-cols-2 gap-px overflow-hidden rounded-sm border border-foreground/10 bg-foreground/10 md:grid-cols-4">
          {isPost ? (
            <div className="col-span-2 min-w-0 bg-background/80 px-4 py-4 md:col-span-4">
              <dt className="label-cine text-[9px] text-muted-foreground">
                Posted at
              </dt>
              <dd
                data-testid="details-target"
                className="mt-2 font-mono text-sm tabular-nums text-foreground"
              >
                {formatMcFull(entry.mc)} MC
              </dd>
            </div>
          ) : (
            <Stat label={immediate ? "Triggered at" : "Target market cap"}>
              <span data-testid="details-target">{formatMcFull(entry.mc)}</span>
              {(!pledge || !immediate) && (
                <DemoLabel title="Market cap target for this timeline level" />
              )}
            </Stat>
          )}
          {pledge ? (
            <>
              <Stat label={unlocked ? "Deadline" : "Completion window"}>
                {unlocked ? (
                  <span className="flex min-w-0 flex-col gap-1">
                    <span data-testid="details-deadline">
                      {formatDeadline(pledge.deadline)}
                    </span>
                    {ticking && countdown && !countdown.expired && (
                      <span
                        data-testid="details-countdown"
                        data-ocid="challenge.countdown.panel"
                        className="text-xs text-accent"
                      >
                        {formatCountdown(countdown)} left
                      </span>
                    )}
                  </span>
                ) : (
                  <span data-testid="details-unlocks-at">
                    Unlocks at {formatMcFull(entry.mc)} MC
                  </span>
                )}
              </Stat>
              <Stat label="The Load">
                {formatJbbj(pledge.poolTotal)}
                <DemoLabel />
              </Stat>
              <Stat label="Backers">
                {backers} {backers === 1 ? "contributor" : "contributors"}
              </Stat>
            </>
          ) : (
            entry.kind === "milestone" && (
              <div className="col-span-1 min-w-0 bg-background/80 px-4 py-4 md:col-span-3">
                <dt className="label-cine text-[9px] text-muted-foreground">
                  Reward
                </dt>
                <dd className="mt-2 break-words text-sm text-foreground/90">
                  {entry.challenge.bounty}
                </dd>
              </div>
            )
          )}
        </dl>

        {pledge && (
          <div
            className="mt-6 flex flex-col gap-3 sm:flex-row sm:flex-wrap"
            data-ocid="challenge.actions.section"
          >
            {isOpen && principal && (
              <button
                type="button"
                onClick={() => setContributeOpen(true)}
                data-ocid="challenge.contribute.open_modal_button"
                className={cn(dialogPrimaryButton, "sm:w-auto")}
              >
                Back this challenge
              </button>
            )}
            {isOpen && isCreator && (
              <button
                type="button"
                onClick={() => setCompleteOpen(true)}
                data-ocid="challenge.complete.open_modal_button"
                className={cn(dialogSecondaryButton, "sm:w-auto")}
              >
                Submit proof
              </button>
            )}
            {isCreator && (
              <button
                type="button"
                onClick={() => setTeaserOpen(true)}
                data-ocid="challenge.teaser.open_modal_button"
                className={cn(dialogSecondaryButton, "sm:w-auto")}
              >
                Edit teaser
              </button>
            )}
            <Link
              to="/challenge/$id"
              params={{ id: pledge.id.toString() }}
              data-ocid="challenge.view.link"
              className={cn(dialogSecondaryButton, "group sm:w-auto")}
            >
              View full challenge
              <ArrowUpRight
                className="h-3.5 w-3.5 transition-smooth group-hover:-translate-y-0.5 group-hover:translate-x-0.5"
                strokeWidth={1.5}
              />
            </Link>
          </div>
        )}
        {isOpen && !principal && (
          <div
            className="mt-6 rounded-sm border border-foreground/10"
            data-ocid="challenge.signin_prompt.panel"
          >
            <SignInPrompt
              message="Sign in to back this challenge or submit proof."
              ocid="challenge.signin_prompt"
            />
          </div>
        )}

        {!isPost && (
          <div className="mt-12">
            <Section
              title="Challenge discussion"
              ocid="challenge.discussion.section"
            >
              <ChatPanel channelId={channelId} compact className="min-w-0" />
            </Section>
          </div>
        )}
      </div>

      {pledge && (
        <>
          <ContributeDialog
            open={contributeOpen}
            onOpenChange={setContributeOpen}
            pledgeId={pledge.id}
            pledgeTitle={pledge.title}
            poolTotal={pledge.poolTotal}
          />
          {isCreator && (
            <CreatorTeaserDialog
              open={teaserOpen}
              onOpenChange={setTeaserOpen}
              pledgeId={pledge.id}
              pledgeTitle={pledge.title}
              current={entry.kind === "pledge" ? entry.media : undefined}
            />
          )}
          {isCreator && (
            <CompleteDialog
              open={completeOpen}
              onOpenChange={setCompleteOpen}
              pledgeId={pledge.id}
              pledgeTitle={pledge.title}
              proofRequirements={pledge.proofRequirements}
            />
          )}
        </>
      )}
    </>
  );
}
