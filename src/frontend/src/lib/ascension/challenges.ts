import {
  type MilestoneOverrideView,
  type PledgeMediaView,
  PledgeStatus,
  type PledgeView,
  PostMediaKind,
  type PostView,
} from "@/backend";
import { classifyUrl, getEmbedUrl, isHttpUrl } from "../media/embed";
import { ASCENSION_CONFIG } from "./config";

export interface Challenge {
  id: string;
  index: number;
  title: string;
  mc: number;
  description: string;
  bounty: string;
}

/** Frontend challenge configuration for the prototype. */
export const CHALLENGES: Challenge[] = [
  {
    id: "first-light",
    index: 1,
    title: "First Light",
    mc: 25_000,
    description:
      "JBBJ goes live at dawn and takes a vow of silence for 24 hours. Every word broken is a dollar to the treasury.",
    bounty: "2,500 JBBJ to the holder who clips the first slip.",
  },
  {
    id: "cold-plunge",
    index: 2,
    title: "The Cold Plunge",
    mc: 100_000,
    description:
      "Ten unbroken minutes in an ice bath, on stream, reading holder names aloud until the timer ends.",
    bounty: "10,000 JBBJ split across the top ten names read.",
  },
  {
    id: "the-mark",
    index: 3,
    title: "The Mark",
    mc: 250_000,
    description:
      "Holders vote on a permanent tattoo. The winning design is inked live, no edits, no regrets.",
    bounty: "25,000 JBBJ to the artist of the winning design.",
  },
  {
    id: "billboard",
    index: 4,
    title: "Above the Square",
    mc: 1_000_000,
    description:
      "A full-night takeover of a Times Square billboard reading only: HOW HARD R U?",
    bounty: "A signed print of the billboard to fifty random holders.",
  },
  {
    id: "summit",
    index: 5,
    title: "The Summit",
    mc: 5_000_000,
    description:
      "An unassisted alpine ascent. A flag bearing every holder's wallet is planted at the peak.",
    bounty: "250,000 JBBJ to whoever predicts the summit time closest.",
  },
  {
    id: "the-erection",
    index: 6,
    title: "The Erection",
    mc: 10_000_000,
    description:
      "A thirty-foot monument raised in the open desert, lit once a year. Everybody has a price.",
    bounty: "Your name, engraved on the base. Forever.",
  },
];

export const isChallengeCompleted = (c: Challenge) =>
  c.mc <= ASCENSION_CONFIG.demoCurrentMc;

interface EntryBase {
  /** Stable id used for selection and test ids. */
  id: string;
  index: number;
  title: string;
  mc: number;
  completed: boolean;
}

/** One point on the timeline: a frontend demo milestone or a backend pledge. */
export type TimelineEntry =
  | (EntryBase & { kind: "milestone"; challenge: Challenge })
  | (EntryBase & {
      kind: "pledge";
      pledge: PledgeView;
      /** Creator-attached media from listPledgeMedia, if any. */
      media?: PledgeMediaView;
    })
  | (EntryBase & { kind: "post"; post: PostView; creatorName: string });

/**
 * Demo milestones: hidden ones are dropped, and title / description /
 * market-cap overrides from the backend are applied on top of the defaults.
 */
export function buildMilestoneEntries(
  hidden: readonly string[] = [],
  overrides: readonly MilestoneOverrideView[] = [],
): TimelineEntry[] {
  const hiddenIds = new Set(hidden);
  const byId = new Map(overrides.map((o) => [o.id, o]));
  const entries: TimelineEntry[] = [];
  for (const base of CHALLENGES) {
    if (hiddenIds.has(base.id)) continue;
    const o = byId.get(base.id);
    const c: Challenge = {
      ...base,
      title: o?.title || base.title,
      description: o?.description || base.description,
      mc: o?.mcTarget !== undefined ? Number(o.mcTarget) : base.mc,
    };
    entries.push({
      kind: "milestone",
      id: c.id,
      index: c.index,
      title: c.title,
      mc: c.mc,
      completed: isChallengeCompleted(c),
      challenge: c,
    });
  }
  return entries;
}

export const milestoneEntries: TimelineEntry[] = buildMilestoneEntries();

/**
 * Backend pledges → timeline entries. Open and expired pledges sit at their
 * target; completed ones at their target, or the MC at completion for
 * Immediate pledges. Pledges without a market-cap position have no place on
 * the ascent.
 */
export function pledgeEntries(
  pledges: PledgeView[],
  pledgeMedia: readonly PledgeMediaView[] = [],
): TimelineEntry[] {
  const mediaById = new Map(pledgeMedia.map((m) => [m.pledgeId, m]));
  const entries: TimelineEntry[] = [];
  for (const p of pledges) {
    const completed = p.status === PledgeStatus.completed;
    const mc = p.mcTarget ?? (completed ? p.completion?.mcAtCompletion : null);
    if (mc === undefined || mc === null) continue;
    entries.push({
      kind: "pledge",
      id: `pledge-${p.id.toString()}`,
      index: Number(p.id),
      title: p.title,
      mc: Number(mc),
      completed,
      pledge: p,
      media: mediaById.get(p.id),
    });
  }
  return entries;
}

/** Posts sit at their effective market cap (`post.mc`). */
export function postEntries(
  posts: readonly PostView[],
  creatorNames: ReadonlyMap<string, string> = new Map(),
): TimelineEntry[] {
  return posts.map((post) => {
    const principal = post.creator.toText();
    return {
      kind: "post",
      id: `post-${post.id.toString()}`,
      index: Number(post.id),
      title: post.title,
      mc: Number(post.mc),
      completed: false,
      post,
      creatorName:
        creatorNames.get(principal) ??
        `${principal.slice(0, 5)}…${principal.slice(-3)}`,
    };
  });
}

const KIND_LABELS: Record<TimelineEntry["kind"], string> = {
  milestone: "Milestone",
  pledge: "Challenge",
  post: "Post",
};

export const entryLabel = (e: TimelineEntry) =>
  `${KIND_LABELS[e.kind]} ${String(e.index).padStart(2, "0")}`;

export type PreviewStatus = "locked" | "unlocked" | "completed" | "expired";

export const PREVIEW_STATUS_LABELS: Record<PreviewStatus, string> = {
  locked: "Locked",
  unlocked: "Unlocked",
  completed: "Completed",
  expired: "Expired",
};

/** Creator shown for the frontend demo milestones. */
export const MILESTONE_CREATOR = "JBBJ";

/**
 * Preview status: completed wins, then expired, then Unlocked once the
 * current market cap reached the target. `currentMc` null (unavailable) is Locked.
 */
export function entryPreviewStatus(
  e: TimelineEntry,
  currentMc: number | null,
): PreviewStatus {
  if (e.completed) return "completed";
  if (e.kind === "pledge" && e.pledge.status === PledgeStatus.expired)
    return "expired";
  return currentMc !== null && currentMc >= e.mc ? "unlocked" : "locked";
}

export function entryDescription(e: TimelineEntry): string {
  switch (e.kind) {
    case "milestone":
      return e.challenge.description;
    case "pledge":
      return e.pledge.description;
    case "post":
      return e.post.description;
  }
}

export function entryCreator(e: TimelineEntry): string {
  switch (e.kind) {
    case "milestone":
      return MILESTONE_CREATOR;
    case "pledge":
      return e.pledge.creatorProfile?.username ?? "Unknown";
    case "post":
      return e.creatorName;
  }
}

export interface EntryThumb {
  kind: "image" | "video" | "embed";
  /** Direct URL of the media (image / video source, or the safe embed URL). */
  url: string;
}

/** What a post attaches: renderable media, or a plain external link. */
export type PostMedia =
  | { type: "image" | "video" | "embed"; url: string }
  | { type: "link"; url: string }
  | null;

export function postMedia(post: PostView): PostMedia {
  const blobUrl = post.media?.getDirectURL();
  const link = post.link && isHttpUrl(post.link) ? post.link : null;
  switch (post.mediaKind) {
    case PostMediaKind.image:
    case PostMediaKind.gif:
      if (blobUrl) return { type: "image", url: blobUrl };
      return link && classifyUrl(link) === "image"
        ? { type: "image", url: link }
        : null;
    case PostMediaKind.video: {
      if (blobUrl) return { type: "video", url: blobUrl };
      if (!link) return null;
      const embed = getEmbedUrl(link);
      if (embed) return { type: "embed", url: embed };
      return classifyUrl(link) === "video"
        ? { type: "video", url: link }
        : null;
    }
    case PostMediaKind.embedLink: {
      if (!link) return null;
      const embed = getEmbedUrl(link);
      return embed
        ? { type: "embed", url: embed }
        : { type: "link", url: link };
    }
    case PostMediaKind.link:
      return link ? { type: "link", url: link } : null;
  }
}

/** Creator-attached pledge media (upload or link) as a thumb. */
export function pledgeMediaThumb(
  m: Pick<PledgeMediaView, "media" | "link" | "mediaKind"> | undefined,
): EntryThumb | null {
  if (!m) return null;
  const kind = m.mediaKind.toLowerCase();
  const blobUrl = m.media?.getDirectURL();
  if (blobUrl) {
    if (kind.startsWith("video")) return { kind: "video", url: blobUrl };
    if (kind.startsWith("image") || kind === "gif")
      return { kind: "image", url: blobUrl };
    // Unknown kind with an uploaded file: show it as an image rather than drop it.
    if (!m.link) return { kind: "image", url: blobUrl };
  }
  const link = m.link && isHttpUrl(m.link) ? m.link : null;
  if (!link) return null;
  const embed = getEmbedUrl(link);
  if (embed) return { kind: "embed", url: embed };
  const cls = classifyUrl(link);
  return cls === "other" ? null : { kind: cls, url: link };
}

/**
 * The single primary media item of a timeline card: a post's media, the
 * approved final proof of a completed pledge, else the pledge's own media.
 * Milestones carry no media, so their cards stay compact.
 */
export function entryThumb(e: TimelineEntry): EntryThumb | null {
  if (e.kind === "post") {
    const m = postMedia(e.post);
    return m && m.type !== "link" ? { kind: m.type, url: m.url } : null;
  }
  if (e.kind !== "pledge") return null;
  const completion = e.pledge.completion;
  const media = e.completed ? completion?.proofMedia : undefined;
  if (media) {
    const mime = completion?.proofMediaKind ?? "";
    if (mime.startsWith("video"))
      return { kind: "video", url: media.getDirectURL() };
    if (mime.startsWith("image"))
      return { kind: "image", url: media.getDirectURL() };
  }
  return pledgeMediaThumb(e.media);
}
