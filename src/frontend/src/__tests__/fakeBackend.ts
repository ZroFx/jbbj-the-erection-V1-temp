/**
 * Test-only in-memory stand-in for the canister, typed against the app's own
 * `backendInterface`. It mirrors the documented backend rules (unique
 * case-insensitive usernames, profile required to pledge, creator-only
 * completion, expired-at-read-time, demo MC recorded at completion, THE
 * INSPECTION votes, admin-only finalization, claims paid once, refunds,
 * moderation, notifications) so the frontend journeys exercise realistic
 * responses. It is NOT the real backend: a passing frontend suite says
 * nothing about whether the canister implements these rules.
 */
import {
  ActivityKind,
  type ActivityView,
  type Attempt,
  AttemptOutcome,
  type BountyBoardStats,
  type BountyCard,
  type BountyDetail,
  type BountyError,
  type BountyInput,
  BountyStatus,
  BountyType,
  type BountyUpdateInput,
  ChatError,
  type ChatMessage,
  type ChatPage,
  type Claim,
  ClaimKind,
  ClaimStatus,
  type CompletionInput,
  type ContentError,
  type ContributionView,
  type Dispute,
  DisputeStatus,
  type EligibilityPolicy,
  type EscrowEntry,
  EscrowEntryKind,
  ExternalBlob,
  FinalOutcome,
  FundingStatus,
  type InspectionRules,
  type InspectionView,
  type JuryCase,
  type LoadMeUpInput,
  type MilestoneOverrideView,
  type MilestoneUpdate,
  ModerationStatus,
  type Notification,
  NotificationKind,
  type PendingLoad,
  type PledgeDetail,
  type PledgeInput,
  type PledgeMedia,
  type PledgeMediaView,
  PledgeStatus,
  type PledgeUpdate,
  type PledgeView,
  type PostInput,
  PostMediaKind,
  type PostUpdate,
  type PostView,
  type Profile,
  type ProfileActivity,
  type ProfileBounties,
  type ProfileInput,
  type ProofInput,
  type ProposalInput,
  ProposedResult,
  type PublicProfile,
  RadioError,
  ReopenRule,
  type Report,
  type ReportCategory,
  ReportStatus,
  type ReportTarget,
  type ReportView,
  type Result,
  type Result__1,
  type SettlementConfig,
  type Track,
  type TrackInput,
  TrackStatus,
  UserRole,
  VerificationStatus,
  type VoteStatus,
  type backendInterface,
} from "@/backend";
import { Principal } from "@icp-sdk/core/principal";
import { vi } from "vitest";

/**
 * Result shapes are derived from the generated interface so the fake never
 * depends on the numbering of the generated `Result_N` aliases, which shifts
 * every time bindgen adds an endpoint.
 */
type Ret<K extends keyof backendInterface> = Awaited<
  ReturnType<backendInterface[K]>
>;
type SaveProfileResult = Ret<"saveCallerProfile">;
type CreatePledgeResult = Ret<"createPledge">;
type PledgeUnitResult = Ret<"contributeToPledge">;
type CreateBountyResult = Ret<"createBounty">;
type ClaimResult = Ret<"claimPayout">;
type ChatPostResult = Ret<"postChatMessage">;
type ChatDeleteResult = Ret<"deleteChatMessage">;
type TrackResult = Ret<"submitTrack">;
type TrackListResult = Ret<"listAllTracks">;
type RemoveTrackResult = Ret<"removeTrack">;
type PostResult = Ret<"createPost">;
type ContentUnitResult = Ret<"deletePost">;
type IdResult = Ret<"createProposal">;
type TeaserResult = Ret<"setPledgeTeaser">;
type PledgeIdResult = Ret<"createPledgeWithTeaser">;

/** A WHO'S HARD ENOUGH? proposal; `acceptedBy` is set exactly once. */
export interface StoredProposal {
  id: bigint;
  creator: Principal;
  input: ProposalInput;
  createdAt: bigint;
  acceptedBy?: Principal;
  pledgeId?: bigint;
}

export const ALICE = Principal.fromUint8Array(new Uint8Array([7, 1]));
export const BOB = Principal.fromUint8Array(new Uint8Array([7, 2]));
export const CAROL = Principal.fromUint8Array(new Uint8Array([7, 3]));
export const DANA = Principal.fromUint8Array(new Uint8Array([7, 4]));
/** Opted into `FakeBackend.admins` by tests that need an #admin caller. */
export const ADMIN = Principal.fromUint8Array(new Uint8Array([7, 10]));

const NS = 1_000_000n;
const DAY_NS = 86_400_000n * NS;
export const nowNs = (): bigint => BigInt(Date.now()) * NS;
export const DEMO_MC = 420_000n;

interface StoredPledge {
  id: bigint;
  creator: Principal;
  title: string;
  description: string;
  mcTarget?: bigint;
  deadline: bigint;
  proofRequirements: string;
  initialPool: bigint;
  poolTotal: bigint;
  status: PledgeStatus;
  createdAt: bigint;
  completion?: PledgeView["completion"];
}

interface StoredContribution {
  id: bigint;
  pledgeId: bigint;
  contributor: Principal;
  amount: bigint;
  timestamp: bigint;
}

interface StoredEvent {
  pledgeId: bigint;
  kind: ActivityKind;
  actorId: Principal;
  amount?: bigint;
  timestamp: bigint;
}

export interface StoredBounty {
  id: bigint;
  creator: Principal;
  title: string;
  description: string;
  proofRequirements: string;
  bountyType: BountyType;
  mcTarget?: bigint;
  durationSeconds: bigint;
  reopenRule: ReopenRule;
  loadTotal: bigint;
  loadReturned: boolean;
  status: BountyStatus;
  createdAt: bigint;
  participant?: Principal;
  currentAttempt?: Attempt;
  attempts: Attempt[];
  completedAt?: bigint;
  mcAtCompletion?: bigint;
  moderation: ModerationStatus;
  finalOutcome?: FinalOutcome;
  finalizedAt?: bigint;
}

export interface StoredInspection {
  id: bigint;
  bountyId: bigint;
  attempt: bigint;
  participant: Principal;
  rules: InspectionRules;
  eligibility: EligibilityPolicy;
  openedAt: bigint;
  closesAt: bigint;
  votes: Map<string, boolean>;
  withdrawn: boolean;
  finalOutcome?: FinalOutcome;
  finalizedAt?: bigint;
  finalNote?: string;
}

interface StoredBountyContribution {
  id: bigint;
  bountyId: bigint;
  contributor: Principal;
  amount: bigint;
  timestamp: bigint;
}

const SEC_NS = 1_000_000_000n;
const WEEK_NS = 7n * DAY_NS;

const bountyErr = (
  err: BountyError,
): { __kind__: "err"; err: BountyError } => ({ __kind__: "err", err });
const OK: Result = { __kind__: "ok", ok: null };

const USERNAME = /^[A-Za-z0-9_]{3,20}$/;

export class FakeBackend implements backendInterface {
  /** Who the next call is made by; `null` means anonymous. */
  caller: Principal | null = null;
  profiles = new Map<string, Profile>();
  pledges = new Map<bigint, StoredPledge>();
  contributions: StoredContribution[] = [];
  activity: StoredEvent[] = [];
  private nextPledgeId = 1n;
  private nextContributionId = 0n;

  readonly calls = {
    saveCallerProfile: vi.fn<(input: ProfileInput) => void>(),
    createPledge: vi.fn<(input: PledgeInput) => void>(),
    contributeToPledge: vi.fn<(id: bigint, amount: bigint) => void>(),
    completePledge: vi.fn<(id: bigint, input: CompletionInput) => void>(),
  };

  private byUsername(username: string): Profile | undefined {
    const key = username.toLowerCase();
    for (const p of this.profiles.values()) {
      if (p.username.toLowerCase() === key) return p;
    }
    return undefined;
  }

  private toPublic(p: Profile): PublicProfile {
    return {
      owner: p.owner,
      username: p.username,
      avatar: p.avatar,
      x: p.x,
      youtube: p.youtube,
      tiktok: p.tiktok,
      instagram: p.instagram,
      isDemo: p.isDemo,
    };
  }

  private status(p: StoredPledge): PledgeStatus {
    if (p.status === PledgeStatus.open && p.deadline < nowNs())
      return PledgeStatus.expired;
    return p.status;
  }

  private view(p: StoredPledge): PledgeView {
    const contributors = new Set(
      this.contributions
        .filter((c) => c.pledgeId === p.id)
        .map((c) => c.contributor.toText()),
    );
    const creator = this.profiles.get(p.creator.toText());
    return {
      id: p.id,
      creator: p.creator,
      title: p.title,
      description: p.description,
      mcTarget: p.mcTarget,
      deadline: p.deadline,
      proofRequirements: p.proofRequirements,
      initialPool: p.initialPool,
      poolTotal: p.poolTotal,
      status: this.status(p),
      createdAt: p.createdAt,
      completion: p.completion,
      isDemo: false,
      contributorCount: BigInt(contributors.size),
      creatorProfile: creator ? this.toPublic(creator) : undefined,
    };
  }

  private usernameOf(p: Principal): string | undefined {
    return this.profiles.get(p.toText())?.username;
  }

  /* ---------------- seeding helpers (test setup only) ---------------- */

  seedProfile(owner: Principal, username: string, bio = ""): Profile {
    const profile: Profile = {
      owner,
      username,
      bio,
      createdAt: nowNs(),
      isDemo: false,
    };
    this.profiles.set(owner.toText(), profile);
    return profile;
  }

  seedPledge(
    creator: Principal,
    title: string,
    opts: {
      mcTarget?: bigint;
      status?: PledgeStatus;
      mcAtCompletion?: bigint;
      deadline?: bigint;
      pool?: bigint;
    } = {},
  ): bigint {
    const id = this.nextPledgeId++;
    const pool = opts.pool ?? 0n;
    const status = opts.status ?? PledgeStatus.open;
    this.pledges.set(id, {
      id,
      creator,
      title,
      description: `${title} description`,
      mcTarget: opts.mcTarget,
      deadline: opts.deadline ?? nowNs() + 30n * DAY_NS,
      proofRequirements: "Video proof",
      initialPool: pool,
      poolTotal: pool,
      status,
      createdAt: nowNs(),
      completion:
        status === PledgeStatus.completed
          ? {
              completedAt: nowNs(),
              note: "done",
              jbbjEarned: pool,
              mcAtCompletion: opts.mcAtCompletion ?? DEMO_MC,
            }
          : undefined,
    });
    return id;
  }

  /* ---------------------------- profiles ---------------------------- */

  async getCallerProfile(): Promise<Profile | null> {
    if (!this.caller) return null;
    return this.profiles.get(this.caller.toText()) ?? null;
  }

  async saveCallerProfile(input: ProfileInput): Promise<SaveProfileResult> {
    this.calls.saveCallerProfile(input);
    if (!this.caller)
      return {
        __kind__: "err",
        err: { __kind__: "anonymous", anonymous: null },
      };
    if (!USERNAME.test(input.username))
      return {
        __kind__: "err",
        err: {
          __kind__: "invalidUsername",
          invalidUsername: "Invalid username",
        },
      };
    const owner = this.byUsername(input.username);
    if (owner && owner.owner.toText() !== this.caller.toText())
      return {
        __kind__: "err",
        err: { __kind__: "usernameTaken", usernameTaken: null },
      };
    const existing = this.profiles.get(this.caller.toText());
    const profile: Profile = {
      ...input,
      owner: this.caller,
      createdAt: existing?.createdAt ?? nowNs(),
      isDemo: false,
    };
    this.profiles.set(this.caller.toText(), profile);
    return { __kind__: "ok", ok: profile };
  }

  async getProfileByUsername(username: string): Promise<Profile | null> {
    return this.byUsername(username) ?? null;
  }

  async isUsernameAvailable(username: string): Promise<boolean> {
    if (!USERNAME.test(username)) return false;
    const owner = this.byUsername(username);
    return !owner || owner.owner.toText() === this.caller?.toText();
  }

  async getProfileActivity(username: string): Promise<ProfileActivity | null> {
    const profile = this.byUsername(username);
    if (!profile) return null;
    const mine = [...this.pledges.values()]
      .filter((p) => p.creator.toText() === profile.owner.toText())
      .map((p) => this.view(p));
    const completed = mine.filter((p) => p.status === PledgeStatus.completed);
    return {
      profile,
      createdPledges: mine,
      acceptedChallenges: mine.filter((p) => p.status === PledgeStatus.open),
      completedChallenges: completed,
      bounties: [],
      rewardsEarned: completed.reduce(
        (s, p) => s + (p.completion?.jbbjEarned ?? 0n),
        0n,
      ),
      contributions: this.contributions
        .filter((c) => c.contributor.toText() === profile.owner.toText())
        .map((c) => ({
          id: c.id,
          pledgeId: c.pledgeId,
          pledgeTitle: this.pledges.get(c.pledgeId)?.title ?? "",
          amount: c.amount,
          timestamp: c.timestamp,
        })),
    };
  }

  /* ----------------------------- pledges ---------------------------- */

  async createPledge(input: PledgeInput): Promise<CreatePledgeResult> {
    this.calls.createPledge(input);
    if (!this.caller)
      return {
        __kind__: "err",
        err: { __kind__: "anonymous", anonymous: null },
      };
    if (!this.profiles.has(this.caller.toText()))
      return {
        __kind__: "err",
        err: { __kind__: "profileRequired", profileRequired: null },
      };
    const id = this.nextPledgeId++;
    this.pledges.set(id, {
      id,
      creator: this.caller,
      title: input.title,
      description: input.description,
      mcTarget: input.mcTarget,
      deadline: input.deadline,
      proofRequirements: input.proofRequirements,
      initialPool: input.initialPool,
      poolTotal: input.initialPool,
      status: PledgeStatus.open,
      createdAt: nowNs(),
    });
    this.activity.push({
      pledgeId: id,
      kind: ActivityKind.created,
      actorId: this.caller,
      amount: input.initialPool > 0n ? input.initialPool : undefined,
      timestamp: nowNs(),
    });
    return { __kind__: "ok", ok: id };
  }

  async contributeToPledge(
    pledgeId: bigint,
    amount: bigint,
  ): Promise<PledgeUnitResult> {
    this.calls.contributeToPledge(pledgeId, amount);
    if (!this.caller)
      return {
        __kind__: "err",
        err: { __kind__: "anonymous", anonymous: null },
      };
    const p = this.pledges.get(pledgeId);
    if (!p)
      return { __kind__: "err", err: { __kind__: "notFound", notFound: null } };
    if (this.status(p) !== PledgeStatus.open)
      return { __kind__: "err", err: { __kind__: "notOpen", notOpen: null } };
    if (amount === 0n)
      return {
        __kind__: "err",
        err: { __kind__: "invalidAmount", invalidAmount: null },
      };
    this.contributions.push({
      id: this.nextContributionId++,
      pledgeId,
      contributor: this.caller,
      amount,
      timestamp: nowNs(),
    });
    p.poolTotal += amount;
    this.activity.push({
      pledgeId,
      kind: ActivityKind.contributed,
      actorId: this.caller,
      amount,
      timestamp: nowNs(),
    });
    return { __kind__: "ok", ok: null };
  }

  async completePledge(
    pledgeId: bigint,
    input: CompletionInput,
  ): Promise<PledgeUnitResult> {
    this.calls.completePledge(pledgeId, input);
    if (!this.caller)
      return {
        __kind__: "err",
        err: { __kind__: "anonymous", anonymous: null },
      };
    const p = this.pledges.get(pledgeId);
    if (!p)
      return { __kind__: "err", err: { __kind__: "notFound", notFound: null } };
    if (p.creator.toText() !== this.caller.toText())
      return {
        __kind__: "err",
        err: { __kind__: "notCreator", notCreator: null },
      };
    if (this.status(p) !== PledgeStatus.open)
      return { __kind__: "err", err: { __kind__: "notOpen", notOpen: null } };
    p.status = PledgeStatus.completed;
    p.completion = {
      ...input,
      completedAt: nowNs(),
      mcAtCompletion: this.demoMc,
      jbbjEarned: p.poolTotal,
    };
    this.activity.push({
      pledgeId,
      kind: ActivityKind.completed,
      actorId: this.caller,
      amount: p.poolTotal,
      timestamp: nowNs(),
    });
    return { __kind__: "ok", ok: null };
  }

  async listPledges(): Promise<PledgeView[]> {
    return [...this.pledges.values()].map((p) => this.view(p));
  }

  async getPledge(id: bigint): Promise<PledgeDetail | null> {
    const p = this.pledges.get(id);
    if (!p) return null;
    const contributions: ContributionView[] = this.contributions
      .filter((c) => c.pledgeId === id)
      .reverse()
      .map((c) => ({
        ...c,
        contributorUsername: this.usernameOf(c.contributor),
      }));
    const activity: ActivityView[] = this.activity
      .filter((e) => e.pledgeId === id)
      .reverse()
      .map((e) => ({
        kind: e.kind,
        actorId: e.actorId,
        actorUsername: this.usernameOf(e.actorId),
        amount: e.amount,
        timestamp: e.timestamp,
      }));
    return { pledge: this.view(p), contributions, activity };
  }

  async getDemoMarketCap(): Promise<bigint> {
    return this.demoMc;
  }

  /* ----------------------------- bounties ---------------------------- */
  /* Mirrors src/backend/lib/bounties.mo: one participant, creator can't
   * GET HARD, rules frozen at accept, MC activation latched, expiry and
   * rejection apply the reopen rule, MC recorded at approval. */

  demoMc = DEMO_MC;
  bounties = new Map<bigint, StoredBounty>();
  bountyContributions: StoredBountyContribution[] = [];
  private nextBountyId = 0n;
  private nextBountyContributionId = 0n;

  /** Principals (text) treated as #admin. Tests opt in explicitly. */
  admins = new Set<string>();
  inspections: StoredInspection[] = [];
  disputes: Dispute[] = [];
  claims: Claim[] = [];
  escrow: EscrowEntry[] = [];
  reports: Report[] = [];
  notifications: Notification[] = [];
  inspectionConfig: InspectionRules = {
    windowSeconds: 172_800n,
    approvalBps: 7_000n,
    minVotes: 3n,
    disputeWindowSeconds: 86_400n,
  };
  eligibilityPolicy: EligibilityPolicy = {
    __kind__: "anySignedIn",
    anySignedIn: null,
  };
  settlement: SettlementConfig = {
    verificationStatus: VerificationStatus.unverified,
    realSettlementEnabled: false,
  };
  private nextId = 0n;

  readonly bountyCalls = {
    createBounty: vi.fn<(input: BountyInput) => void>(),
    getHard: vi.fn<(id: bigint) => void>(),
    updateBounty: vi.fn<(id: bigint, input: BountyUpdateInput) => void>(),
    submitBountyProof: vi.fn<(id: bigint, input: ProofInput) => void>(),
    claimPayout: vi.fn<(id: bigint) => void>(),
    finalizeInspection:
      vi.fn<(id: bigint, pass: boolean, note: string) => void>(),
  };

  /* ---------------- test helpers (setup only) ---------------- */

  /** Runs one backend call as `p`, then restores the signed-in caller. */
  async as<T>(p: Principal | null, fn: () => Promise<T>): Promise<T> {
    const prev = this.caller;
    this.caller = p;
    try {
      return await fn();
    } finally {
      this.caller = prev;
    }
  }

  /** Simulates THE INSPECTION window elapsing (closesAt moves into the past). */
  closeInspection(bountyId: bigint) {
    const i = this.latestInspection(bountyId);
    if (i) i.closesAt = nowNs() - 1n;
  }

  /** Setup shortcut: close the window and finalize as ADMIN. */
  async adminFinalize(bountyId: bigint, pass: boolean): Promise<Result> {
    this.admins.add(ADMIN.toText());
    this.closeInspection(bountyId);
    return this.as(ADMIN, () => this.finalizeInspection(bountyId, pass, ""));
  }

  private isAdminCaller(): boolean {
    return !!this.caller && this.admins.has(this.caller.toText());
  }

  private notify(
    recipient: Principal,
    kind: NotificationKind,
    message: string,
    bountyId?: bigint,
    claimId?: bigint,
  ) {
    this.notifications.push({
      id: this.nextId++,
      recipient,
      kind,
      message,
      bountyId,
      claimId,
      read: false,
      createdAt: nowNs() + this.nextId,
    });
  }

  private ledger(
    bountyId: bigint,
    kind: EscrowEntryKind,
    account: Principal,
    amount: bigint,
  ) {
    this.escrow.push({
      id: this.nextId++,
      bountyId,
      kind,
      account,
      amount,
      timestamp: nowNs(),
    });
  }

  private createClaim(
    b: StoredBounty,
    owner: Principal,
    kind: ClaimKind,
    amount: bigint,
  ) {
    const claim: Claim = {
      id: this.nextId++,
      owner,
      bountyId: b.id,
      bountyTitle: b.title,
      kind,
      amount,
      status: ClaimStatus.claimable,
      createdAt: nowNs(),
    };
    this.claims.push(claim);
    this.notify(
      owner,
      NotificationKind.claimAvailable,
      kind === ClaimKind.reward
        ? `FINISHED ✓ THE LOAD HAS BEEN RELEASED 💦 — ${amount} simulated JBBJ is ready to claim for "${b.title}"`
        : `Refund of ${amount} simulated JBBJ is ready to claim for "${b.title}"`,
      b.id,
      claim.id,
    );
  }

  /** Every contributor's total becomes a claimable refund (at most once). */
  private refundAll(b: StoredBounty) {
    if (b.loadReturned) return;
    const totals = new Map<string, { p: Principal; total: bigint }>();
    for (const c of this.bountyContributions.filter(
      (x) => x.bountyId === b.id,
    )) {
      const t = totals.get(c.contributor.toText()) ?? {
        p: c.contributor,
        total: 0n,
      };
      t.total += c.amount;
      totals.set(c.contributor.toText(), t);
    }
    for (const t of totals.values()) {
      this.ledger(b.id, EscrowEntryKind.refund, t.p, t.total);
      this.createClaim(b, t.p, ClaimKind.refund, t.total);
    }
    b.loadReturned = true;
  }

  private latestInspection(bountyId: bigint): StoredInspection | undefined {
    const all = this.inspections.filter((i) => i.bountyId === bountyId);
    return all[all.length - 1];
  }

  private proposedOf(i: StoredInspection): ProposedResult | undefined {
    if (i.withdrawn || nowNs() < i.closesAt) return undefined;
    const votes = [...i.votes.values()];
    const total = BigInt(votes.length);
    if (total < i.rules.minVotes) return ProposedResult.inconclusive;
    const yes = BigInt(votes.filter(Boolean).length);
    return (yes * 10_000n) / total >= i.rules.approvalBps
      ? ProposedResult.proposedPass
      : ProposedResult.proposedFail;
  }

  private inspectionView(i: StoredInspection): InspectionView {
    const votes = [...i.votes.values()];
    const yes = BigInt(votes.filter(Boolean).length);
    const total = BigInt(votes.length);
    return {
      id: i.id,
      bountyId: i.bountyId,
      attempt: i.attempt,
      participant: i.participant,
      rules: i.rules,
      eligibility: i.eligibility,
      openedAt: i.openedAt,
      closesAt: i.closesAt,
      disputeClosesAt: i.closesAt + i.rules.disputeWindowSeconds * SEC_NS,
      yes,
      no: total - yes,
      totalVotes: total,
      approvalBps: total === 0n ? 0n : (yes * 10_000n) / total,
      isOpen:
        !i.withdrawn && i.finalOutcome === undefined && nowNs() < i.closesAt,
      proposed: this.proposedOf(i),
      withdrawn: i.withdrawn,
      disputes: this.disputes.filter((d) => d.inspectionId === i.id),
      finalOutcome: i.finalOutcome,
      finalizedAt: i.finalizedAt,
      finalNote: i.finalNote,
    };
  }

  private moderatedErr(b: StoredBounty): Result | null {
    return b.moderation === ModerationStatus.visible
      ? null
      : bountyErr({ __kind__: "moderated", moderated: null });
  }

  seedBounty(
    creator: Principal,
    title: string,
    opts: {
      bountyType?: BountyType;
      mcTarget?: bigint;
      load?: bigint;
      reopenRule?: ReopenRule;
      durationSeconds?: bigint;
      createdAt?: bigint;
    } = {},
  ): bigint {
    const id = this.nextBountyId++;
    const bountyType =
      opts.bountyType ??
      (opts.mcTarget !== undefined
        ? BountyType.mcTriggered
        : BountyType.immediate);
    const createdAt = opts.createdAt ?? nowNs();
    this.bounties.set(id, {
      id,
      creator,
      title,
      description: `${title} description`,
      proofRequirements: "Video proof",
      bountyType,
      mcTarget:
        bountyType === BountyType.mcTriggered ? opts.mcTarget : undefined,
      durationSeconds: opts.durationSeconds ?? 86_400n,
      reopenRule: opts.reopenRule ?? ReopenRule.autoReopen,
      loadTotal: opts.load ?? 0n,
      loadReturned: false,
      status: BountyStatus.open,
      createdAt,
      attempts: [],
      moderation: ModerationStatus.visible,
    });
    if ((opts.load ?? 0n) > 0n)
      this.recordBountyContribution(id, creator, opts.load ?? 0n, createdAt);
    return id;
  }

  private recordBountyContribution(
    bountyId: bigint,
    contributor: Principal,
    amount: bigint,
    timestamp = nowNs(),
  ) {
    this.bountyContributions.push({
      id: this.nextBountyContributionId++,
      bountyId,
      contributor,
      amount,
      timestamp,
    });
    this.ledger(bountyId, EscrowEntryKind.deposit, contributor, amount);
  }

  /** Archives the attempt as WENT SOFT and applies its FROZEN reopen rule. */
  private failAttempt(b: StoredBounty, ended: Attempt) {
    const rule = ended.rules.reopenRule;
    b.status =
      rule === ReopenRule.autoReopen
        ? BountyStatus.open
        : BountyStatus.wentSoft;
    b.participant = undefined;
    b.currentAttempt = undefined;
    b.attempts = [...b.attempts, ended];
    if (rule === ReopenRule.noReopen) this.refundAll(b);
  }

  private sweepBounties() {
    const now = nowNs();
    for (const b of this.bounties.values()) {
      const a = b.currentAttempt;
      if (
        b.status === BountyStatus.active &&
        a?.deadline !== undefined &&
        now > a.deadline &&
        !a.proof
      )
        this.failAttempt(b, {
          ...a,
          outcome: AttemptOutcome.wentSoft,
          endedAt: a.deadline,
        });
      if (b.status === BountyStatus.inInspection) {
        const i = this.latestInspection(b.id);
        if (i && !i.withdrawn && now >= i.closesAt)
          b.status = BountyStatus.awaitingFinalization;
      }
    }
  }

  private activate(b: StoredBounty, mc: bigint) {
    const a = b.currentAttempt;
    if (!a) return;
    const now = nowNs();
    b.status = BountyStatus.active;
    b.currentAttempt = {
      ...a,
      activatedAt: now,
      mcAtActivation: mc,
      deadline: now + a.rules.durationSeconds * SEC_NS,
    };
  }

  private publicOf(p: Principal): PublicProfile | undefined {
    const prof = this.profiles.get(p.toText());
    return prof ? this.toPublic(prof) : undefined;
  }

  private bountyCard(b: StoredBounty): BountyCard {
    const weekAgo = nowNs() - WEEK_NS;
    const own = this.bountyContributions.filter((c) => c.bountyId === b.id);
    const all = b.currentAttempt
      ? [...b.attempts, b.currentAttempt]
      : b.attempts;
    return {
      id: b.id,
      status: b.status,
      title: b.title,
      creator: b.creator,
      creatorProfile: this.publicOf(b.creator),
      mcTarget: b.mcTarget,
      loadTotal: b.loadTotal,
      participant: b.participant,
      participantProfile: b.participant
        ? this.publicOf(b.participant)
        : undefined,
      currentDeadline: b.currentAttempt?.deadline,
      createdAt: b.createdAt,
      bountyType: b.bountyType,
      description: b.description,
      isDemo: false,
      recentContributions: BigInt(
        own.filter((c) => c.timestamp >= weekAgo).length,
      ),
      contributorCount: BigInt(
        new Set(own.map((c) => c.contributor.toText())).size,
      ),
      attemptCount: BigInt(all.length),
      durationSeconds: b.durationSeconds,
      recentAccepts: BigInt(all.filter((a) => a.startedAt >= weekAgo).length),
      reopenRule: b.reopenRule,
      moderation: b.moderation,
      finalOutcome: b.finalOutcome,
    };
  }

  private checkRules(input: BountyUpdateInput): BountyError | null {
    const blank = (t: string) => t.trim().length === 0;
    if (blank(input.title))
      return { __kind__: "invalidInput", invalidInput: "Title is required" };
    if (blank(input.description))
      return {
        __kind__: "invalidInput",
        invalidInput: "Description is required",
      };
    if (blank(input.proofRequirements))
      return {
        __kind__: "invalidInput",
        invalidInput: "Proof requirements are required",
      };
    if (input.durationSeconds < 3_600n || input.durationSeconds > 7_776_000n)
      return {
        __kind__: "invalidInput",
        invalidInput: "Duration must be between 1 hour and 90 days",
      };
    if (
      input.bountyType === BountyType.mcTriggered &&
      (input.mcTarget === undefined || input.mcTarget === 0n)
    )
      return {
        __kind__: "invalidInput",
        invalidInput: "Market cap target must be greater than 0",
      };
    return null;
  }

  async createBounty(input: BountyInput): Promise<CreateBountyResult> {
    this.bountyCalls.createBounty(input);
    if (!this.caller)
      return {
        __kind__: "err",
        err: { __kind__: "anonymous", anonymous: null },
      };
    if (!this.profiles.has(this.caller.toText()))
      return {
        __kind__: "err",
        err: { __kind__: "profileRequired", profileRequired: null },
      };
    const invalid = this.checkRules(input);
    if (invalid) return { __kind__: "err", err: invalid };
    this.sweepBounties();
    const id = this.nextBountyId++;
    this.bounties.set(id, {
      id,
      creator: this.caller,
      title: input.title,
      description: input.description,
      proofRequirements: input.proofRequirements,
      bountyType: input.bountyType,
      mcTarget:
        input.bountyType === BountyType.mcTriggered
          ? input.mcTarget
          : undefined,
      durationSeconds: input.durationSeconds,
      reopenRule: input.reopenRule,
      loadTotal: input.initialLoad,
      loadReturned: false,
      status: BountyStatus.open,
      createdAt: nowNs(),
      attempts: [],
      moderation: ModerationStatus.visible,
    });
    if (input.initialLoad > 0n)
      this.recordBountyContribution(id, this.caller, input.initialLoad);
    return { __kind__: "ok", ok: id };
  }

  async updateBounty(id: bigint, input: BountyUpdateInput): Promise<Result> {
    this.bountyCalls.updateBounty(id, input);
    if (!this.caller)
      return bountyErr({ __kind__: "anonymous", anonymous: null });
    this.sweepBounties();
    const b = this.bounties.get(id);
    if (!b) return bountyErr({ __kind__: "notFound", notFound: null });
    if (b.creator.toText() !== this.caller.toText())
      return bountyErr({ __kind__: "unauthorized", unauthorized: null });
    if (b.status !== BountyStatus.open || b.participant)
      return bountyErr({
        __kind__: "invalidState",
        invalidState: "Only open bounties without a participant can be edited",
      });
    const invalid = this.checkRules(input);
    if (invalid) return bountyErr(invalid);
    Object.assign(b, {
      title: input.title,
      description: input.description,
      proofRequirements: input.proofRequirements,
      bountyType: input.bountyType,
      mcTarget:
        input.bountyType === BountyType.mcTriggered
          ? input.mcTarget
          : undefined,
      durationSeconds: input.durationSeconds,
      reopenRule: input.reopenRule,
    });
    return OK;
  }

  async cancelBounty(id: bigint): Promise<Result> {
    if (!this.caller)
      return bountyErr({ __kind__: "anonymous", anonymous: null });
    this.sweepBounties();
    const b = this.bounties.get(id);
    if (!b) return bountyErr({ __kind__: "notFound", notFound: null });
    if (b.creator.toText() !== this.caller.toText())
      return bountyErr({ __kind__: "unauthorized", unauthorized: null });
    const openNoParticipant = b.status === BountyStatus.open && !b.participant;
    const softHeld = b.status === BountyStatus.wentSoft && !b.loadReturned;
    if (!openNoParticipant && !softHeld)
      return bountyErr({
        __kind__: "invalidState",
        invalidState:
          "Only open bounties without a participant can be cancelled",
      });
    b.status = BountyStatus.cancelled;
    this.refundAll(b);
    b.loadReturned = true;
    return OK;
  }

  async addToTheLoad(id: bigint, amount: bigint): Promise<Result> {
    if (!this.caller)
      return bountyErr({ __kind__: "anonymous", anonymous: null });
    if (!this.profiles.has(this.caller.toText()))
      return bountyErr({ __kind__: "profileRequired", profileRequired: null });
    if (amount === 0n)
      return bountyErr({ __kind__: "invalidAmount", invalidAmount: null });
    this.sweepBounties();
    const b = this.bounties.get(id);
    if (!b) return bountyErr({ __kind__: "notFound", notFound: null });
    const mod = this.moderatedErr(b);
    if (mod) return mod;
    if (
      b.status === BountyStatus.completed ||
      b.status === BountyStatus.cancelled ||
      b.loadReturned
    )
      return bountyErr({
        __kind__: "invalidState",
        invalidState: "This bounty no longer accepts contributions",
      });
    b.loadTotal += amount;
    this.recordBountyContribution(id, this.caller, amount);
    if (b.creator.toText() !== this.caller.toText())
      this.notify(
        b.creator,
        NotificationKind.contributionReceived,
        `+${amount} simulated JBBJ added to THE LOAD of "${b.title}"`,
        b.id,
      );
    return OK;
  }

  async getHard(id: bigint): Promise<Result> {
    this.bountyCalls.getHard(id);
    if (!this.caller)
      return bountyErr({ __kind__: "anonymous", anonymous: null });
    if (!this.profiles.has(this.caller.toText()))
      return bountyErr({ __kind__: "profileRequired", profileRequired: null });
    this.sweepBounties();
    const b = this.bounties.get(id);
    if (!b) return bountyErr({ __kind__: "notFound", notFound: null });
    const mod = this.moderatedErr(b);
    if (mod) return mod;
    if (b.creator.toText() === this.caller.toText())
      return bountyErr({ __kind__: "unauthorized", unauthorized: null });
    if (b.status !== BountyStatus.open || b.participant)
      return bountyErr({
        __kind__: "invalidState",
        invalidState: "This bounty is not open for a new participant",
      });
    b.status = BountyStatus.awaitingClimax;
    b.participant = this.caller;
    b.currentAttempt = {
      participant: this.caller,
      startedAt: nowNs(),
      outcome: AttemptOutcome.inProgress,
      rules: {
        title: b.title,
        description: b.description,
        proofRequirements: b.proofRequirements,
        bountyType: b.bountyType,
        durationSeconds: b.durationSeconds,
        mcTarget: b.mcTarget,
        reopenRule: b.reopenRule,
      },
    };
    if (
      b.bountyType === BountyType.immediate ||
      this.demoMc >= (b.mcTarget ?? 0n)
    )
      this.activate(b, this.demoMc);
    this.notify(
      b.creator,
      NotificationKind.bountyAccepted,
      `Someone said GET HARD on "${b.title}"`,
      b.id,
    );
    return OK;
  }

  async submitBountyProof(id: bigint, input: ProofInput): Promise<Result> {
    this.bountyCalls.submitBountyProof(id, input);
    if (!this.caller)
      return bountyErr({ __kind__: "anonymous", anonymous: null });
    this.sweepBounties();
    const b = this.bounties.get(id);
    if (!b) return bountyErr({ __kind__: "notFound", notFound: null });
    const mod = this.moderatedErr(b);
    if (mod) return mod;
    if (b.participant?.toText() !== this.caller.toText())
      return bountyErr({ __kind__: "unauthorized", unauthorized: null });
    const a = b.currentAttempt;
    if (
      b.status !== BountyStatus.active ||
      !a ||
      (a.deadline !== undefined && nowNs() > a.deadline)
    )
      return bountyErr({
        __kind__: "invalidState",
        invalidState:
          "Proof can only be submitted while the countdown is running",
      });
    if (
      !input.text.trim() &&
      input.links.length === 0 &&
      input.media.length === 0
    )
      return bountyErr({
        __kind__: "invalidInput",
        invalidInput: "Add written evidence, a link or a photo/video",
      });
    const now = nowNs();
    b.status = BountyStatus.inInspection;
    b.currentAttempt = {
      ...a,
      proof: { ...input, hidden: false, submittedAt: now },
    };
    const inspection: StoredInspection = {
      id: this.nextId++,
      bountyId: b.id,
      attempt: BigInt(b.attempts.length),
      participant: this.caller,
      rules: { ...this.inspectionConfig },
      eligibility: this.eligibilityPolicy,
      openedAt: now,
      closesAt: now + this.inspectionConfig.windowSeconds * SEC_NS,
      votes: new Map(),
      withdrawn: false,
    };
    this.inspections.push(inspection);
    this.notify(
      b.creator,
      NotificationKind.proofSubmitted,
      `Proof is in for "${b.title}" — THE INSPECTION is open`,
      b.id,
    );
    return OK;
  }

  async withdrawProof(id: bigint): Promise<Result> {
    if (!this.caller)
      return bountyErr({ __kind__: "anonymous", anonymous: null });
    this.sweepBounties();
    const b = this.bounties.get(id);
    if (!b) return bountyErr({ __kind__: "notFound", notFound: null });
    if (b.participant?.toText() !== this.caller.toText())
      return bountyErr({ __kind__: "unauthorized", unauthorized: null });
    const i = this.latestInspection(id);
    if (b.status !== BountyStatus.inInspection || !i || !b.currentAttempt)
      return bountyErr({
        __kind__: "invalidState",
        invalidState: "No proof is in THE INSPECTION",
      });
    if (i.votes.size > 0)
      return bountyErr({
        __kind__: "invalidState",
        invalidState: "Proof is final once the first vote is cast",
      });
    i.withdrawn = true;
    b.status = BountyStatus.active;
    b.currentAttempt = { ...b.currentAttempt, proof: undefined };
    return OK;
  }

  async approveBountyProof(_id: bigint): Promise<Result> {
    return bountyErr({
      __kind__: "invalidState",
      invalidState:
        "Superseded: proof is verified through THE INSPECTION and admin finalization",
    });
  }

  async rejectBountyProof(id: bigint): Promise<Result> {
    return this.approveBountyProof(id);
  }

  /* ------------------------- THE INSPECTION ------------------------- */

  private eligibilityReason(
    b: StoredBounty,
    i: StoredInspection,
  ): string | null {
    const me = this.caller;
    if (!me) return "Sign in to vote";
    if (me.toText() === b.creator.toText())
      return "Creators can't vote on their own bounty";
    if (me.toText() === i.participant.toText())
      return "The participant can't vote on their own proof";
    switch (i.eligibility.__kind__) {
      case "anySignedIn":
        return null;
      case "profileRequired":
        return this.profiles.has(me.toText())
          ? null
          : "Create a profile to vote";
      case "minAccountAgeSeconds": {
        const p = this.profiles.get(me.toText());
        return p &&
          nowNs() - p.createdAt >= i.eligibility.minAccountAgeSeconds * SEC_NS
          ? null
          : "Your account is too new to vote";
      }
      case "contributorsOnly":
        return this.bountyContributions.some(
          (c) => c.bountyId === b.id && c.contributor.toText() === me.toText(),
        )
          ? null
          : "Only contributors to THE LOAD can vote";
    }
  }

  async canCallerVote(id: bigint): Promise<VoteStatus> {
    this.sweepBounties();
    const b = this.bounties.get(id);
    const i = this.latestInspection(id);
    if (!b || !i) return { eligible: false, reason: "No inspection" };
    const myVote = this.caller ? i.votes.get(this.caller.toText()) : undefined;
    if (myVote !== undefined)
      return { eligible: false, reason: "You already voted", myVote };
    if (b.status !== BountyStatus.inInspection)
      return { eligible: false, reason: "THE INSPECTION is not open" };
    const reason = this.eligibilityReason(b, i);
    return { eligible: reason === null, reason: reason ?? "" };
  }

  async castVote(id: bigint, satisfied: boolean): Promise<Result> {
    if (!this.caller)
      return bountyErr({ __kind__: "anonymous", anonymous: null });
    this.sweepBounties();
    const b = this.bounties.get(id);
    if (!b) return bountyErr({ __kind__: "notFound", notFound: null });
    const mod = this.moderatedErr(b);
    if (mod) return mod;
    const i = this.latestInspection(id);
    if (b.status !== BountyStatus.inInspection || !i)
      return bountyErr({
        __kind__: "invalidState",
        invalidState: "THE INSPECTION is not open",
      });
    if (i.votes.has(this.caller.toText()))
      return bountyErr({ __kind__: "alreadyVoted", alreadyVoted: null });
    const reason = this.eligibilityReason(b, i);
    if (reason)
      return bountyErr({ __kind__: "notEligible", notEligible: reason });
    i.votes.set(this.caller.toText(), satisfied);
    return OK;
  }

  async getInspection(id: bigint): Promise<InspectionView | null> {
    this.sweepBounties();
    const i = this.latestInspection(id);
    return i ? this.inspectionView(i) : null;
  }

  async getInspectionHistory(id: bigint): Promise<InspectionView[]> {
    this.sweepBounties();
    return this.inspections
      .filter((i) => i.bountyId === id)
      .map((i) => this.inspectionView(i));
  }

  async fileDispute(id: bigint, reason: string): Promise<CreateBountyResult> {
    const err = (e: BountyError): CreateBountyResult => ({
      __kind__: "err",
      err: e,
    });
    if (!this.caller) return err({ __kind__: "anonymous", anonymous: null });
    if (!reason.trim())
      return err({ __kind__: "invalidInput", invalidInput: "Give a reason" });
    this.sweepBounties();
    const b = this.bounties.get(id);
    if (!b) return err({ __kind__: "notFound", notFound: null });
    if (b.moderation !== ModerationStatus.visible)
      return err({ __kind__: "moderated", moderated: null });
    const i = this.latestInspection(id);
    const me = this.caller.toText();
    const allowed =
      me === b.creator.toText() ||
      me === i?.participant.toText() ||
      this.bountyContributions.some(
        (c) => c.bountyId === id && c.contributor.toText() === me,
      );
    if (!allowed) return err({ __kind__: "unauthorized", unauthorized: null });
    const now = nowNs();
    if (
      !i ||
      i.finalOutcome !== undefined ||
      now < i.closesAt ||
      now > i.closesAt + i.rules.disputeWindowSeconds * SEC_NS ||
      (b.status !== BountyStatus.awaitingFinalization &&
        b.status !== BountyStatus.disputed)
    )
      return err({
        __kind__: "invalidState",
        invalidState: "Disputes are not accepted right now",
      });
    if (
      this.disputes.some(
        (d) =>
          d.inspectionId === i.id &&
          d.filer.toText() === me &&
          d.status === DisputeStatus.open,
      )
    )
      return err({
        __kind__: "invalidState",
        invalidState: "You already have an open dispute",
      });
    const dispute: Dispute = {
      id: this.nextId++,
      inspectionId: i.id,
      bountyId: id,
      attempt: i.attempt,
      filer: this.caller,
      reason: reason.trim(),
      createdAt: now,
      status: DisputeStatus.open,
    };
    this.disputes.push(dispute);
    b.status = BountyStatus.disputed;
    return { __kind__: "ok", ok: dispute.id };
  }

  async listJuryQueue(): Promise<JuryCase[]> {
    if (!this.isAdminCaller()) return [];
    this.sweepBounties();
    return this.disputes
      .filter((d) => d.status === DisputeStatus.open)
      .map((d) => {
        const i = this.inspections.find((x) => x.id === d.inspectionId);
        return {
          dispute: d,
          bountyTitle: this.bounties.get(d.bountyId)?.title ?? "",
          inspection: i ? this.inspectionView(i) : undefined,
        };
      });
  }

  async resolveDispute(disputeId: bigint, note: string): Promise<Result> {
    if (!this.isAdminCaller())
      return bountyErr({ __kind__: "unauthorized", unauthorized: null });
    const d = this.disputes.find((x) => x.id === disputeId);
    if (!d) return bountyErr({ __kind__: "notFound", notFound: null });
    if (d.status !== DisputeStatus.open)
      return bountyErr({
        __kind__: "invalidState",
        invalidState: "Dispute already resolved",
      });
    d.status = DisputeStatus.resolved;
    d.resolutionNote = note;
    d.resolvedAt = nowNs();
    const stillOpen = this.disputes.some(
      (x) =>
        x.inspectionId === d.inspectionId && x.status === DisputeStatus.open,
    );
    const b = this.bounties.get(d.bountyId);
    if (b && !stillOpen && b.status === BountyStatus.disputed)
      b.status = BountyStatus.awaitingFinalization;
    return OK;
  }

  async finalizeInspection(
    id: bigint,
    pass: boolean,
    note: string,
  ): Promise<Result> {
    this.bountyCalls.finalizeInspection(id, pass, note);
    if (!this.isAdminCaller())
      return bountyErr({ __kind__: "unauthorized", unauthorized: null });
    this.sweepBounties();
    const b = this.bounties.get(id);
    if (!b) return bountyErr({ __kind__: "notFound", notFound: null });
    const i = this.latestInspection(id);
    if (!i || i.withdrawn || nowNs() < i.closesAt)
      return bountyErr({
        __kind__: "invalidState",
        invalidState: "THE INSPECTION is still open",
      });
    if (i.finalOutcome !== undefined)
      return bountyErr({
        __kind__: "invalidState",
        invalidState: "This inspection is already finalized",
      });
    if (b.status !== BountyStatus.awaitingFinalization || !b.currentAttempt)
      return bountyErr({
        __kind__: "invalidState",
        invalidState: "Resolve open disputes first",
      });
    const now = nowNs();
    const a = b.currentAttempt;
    const participant = a.participant;
    i.finalOutcome = pass ? FinalOutcome.pass : FinalOutcome.fail;
    i.finalizedAt = now;
    i.finalNote = note.trim() || undefined;
    b.finalizedAt = now;
    if (pass) {
      b.attempts = [
        ...b.attempts,
        {
          ...a,
          outcome: AttemptOutcome.completed,
          endedAt: now,
          mcAtCompletion: this.demoMc,
        },
      ];
      b.currentAttempt = undefined;
      b.status = BountyStatus.completed;
      b.completedAt = now;
      b.mcAtCompletion = this.demoMc;
      b.finalOutcome = FinalOutcome.pass;
      if (b.loadTotal > 0n) {
        this.ledger(b.id, EscrowEntryKind.release, participant, b.loadTotal);
        this.createClaim(b, participant, ClaimKind.reward, b.loadTotal);
      }
    } else {
      if (a.rules.reopenRule !== ReopenRule.autoReopen)
        b.finalOutcome = FinalOutcome.fail;
      this.failAttempt(b, {
        ...a,
        outcome: AttemptOutcome.wentSoft,
        endedAt: now,
      });
    }
    this.notify(
      participant,
      NotificationKind.verificationResult,
      pass
        ? `FINISHED ✓ "${b.title}" passed final verification`
        : `WENT SOFT 💀 "${b.title}" failed final verification`,
      b.id,
    );
    return OK;
  }

  async getInspectionConfig(): Promise<InspectionRules> {
    return this.inspectionConfig;
  }

  async setInspectionConfig(rules: InspectionRules): Promise<Result> {
    if (!this.isAdminCaller())
      return bountyErr({ __kind__: "unauthorized", unauthorized: null });
    this.inspectionConfig = rules;
    return OK;
  }

  async getEligibilityPolicy(): Promise<EligibilityPolicy> {
    return this.eligibilityPolicy;
  }

  async setEligibilityPolicy(policy: EligibilityPolicy): Promise<Result> {
    if (!this.isAdminCaller())
      return bountyErr({ __kind__: "unauthorized", unauthorized: null });
    this.eligibilityPolicy = policy;
    return OK;
  }

  /* ------------------------ escrow and claims ------------------------ */

  async getEscrowLedger(id: bigint): Promise<EscrowEntry[]> {
    return this.escrow.filter((e) => e.bountyId === id);
  }

  async listMyClaims(): Promise<Claim[]> {
    const me = this.caller?.toText();
    if (!me) return [];
    return this.claims.filter((c) => c.owner.toText() === me).reverse();
  }

  async claimPayout(claimId: bigint): Promise<ClaimResult> {
    this.bountyCalls.claimPayout(claimId);
    const err = (e: BountyError): ClaimResult => ({ __kind__: "err", err: e });
    if (!this.caller) return err({ __kind__: "anonymous", anonymous: null });
    const c = this.claims.find((x) => x.id === claimId);
    if (!c) return err({ __kind__: "notFound", notFound: null });
    if (c.owner.toText() !== this.caller.toText())
      return err({ __kind__: "unauthorized", unauthorized: null });
    if (c.status === ClaimStatus.claimed)
      return err({ __kind__: "alreadyClaimed", alreadyClaimed: null });
    c.status = ClaimStatus.claimed;
    c.claimedAt = nowNs();
    return { __kind__: "ok", ok: { ...c } };
  }

  /* ---------------------------- moderation ---------------------------- */

  async reportContent(
    target: ReportTarget,
    category: ReportCategory,
    details: string,
  ): Promise<CreateBountyResult> {
    if (!this.caller)
      return {
        __kind__: "err",
        err: { __kind__: "anonymous", anonymous: null },
      };
    const bountyId =
      target.__kind__ === "bounty" ? target.bounty : target.proof.bountyId;
    if (!this.bounties.has(bountyId))
      return { __kind__: "err", err: { __kind__: "notFound", notFound: null } };
    const report: Report = {
      id: this.nextId++,
      reporter: this.caller,
      target,
      category,
      details,
      createdAt: nowNs(),
      status: ReportStatus.open,
    };
    this.reports.push(report);
    return { __kind__: "ok", ok: report.id };
  }

  async listReports(): Promise<ReportView[]> {
    if (!this.isAdminCaller()) return [];
    return [...this.reports].reverse().map((r) => {
      const id =
        r.target.__kind__ === "bounty"
          ? r.target.bounty
          : r.target.proof.bountyId;
      return { report: r, bountyTitle: this.bounties.get(id)?.title };
    });
  }

  async dismissReport(reportId: bigint): Promise<Result> {
    if (!this.isAdminCaller())
      return bountyErr({ __kind__: "unauthorized", unauthorized: null });
    const r = this.reports.find((x) => x.id === reportId);
    if (!r) return bountyErr({ __kind__: "notFound", notFound: null });
    if (r.status !== ReportStatus.open)
      return bountyErr({
        __kind__: "invalidState",
        invalidState: "Already resolved",
      });
    r.status = ReportStatus.dismissed;
    r.resolvedAt = nowNs();
    return OK;
  }

  private actionReports(bountyId: bigint) {
    for (const r of this.reports) {
      const id =
        r.target.__kind__ === "bounty"
          ? r.target.bounty
          : r.target.proof.bountyId;
      if (id === bountyId && r.status === ReportStatus.open) {
        r.status = ReportStatus.actioned;
        r.resolvedAt = nowNs();
      }
    }
  }

  private notifyModeration(b: StoredBounty, message: string) {
    this.notify(b.creator, NotificationKind.moderationAction, message, b.id);
    if (b.participant)
      this.notify(
        b.participant,
        NotificationKind.moderationAction,
        message,
        b.id,
      );
  }

  private setModeration(id: bigint, status: ModerationStatus): Result {
    if (!this.isAdminCaller())
      return bountyErr({ __kind__: "unauthorized", unauthorized: null });
    const b = this.bounties.get(id);
    if (!b) return bountyErr({ __kind__: "notFound", notFound: null });
    if (b.moderation === ModerationStatus.removed)
      return bountyErr({
        __kind__: "invalidState",
        invalidState: "Bounty was removed",
      });
    if (b.moderation === status) return OK;
    b.moderation = status;
    if (status === ModerationStatus.hidden) {
      this.actionReports(id);
      this.notifyModeration(b, `"${b.title}" was hidden by a moderator`);
    }
    return OK;
  }

  async hideBounty(id: bigint): Promise<Result> {
    return this.setModeration(id, ModerationStatus.hidden);
  }

  async unhideBounty(id: bigint): Promise<Result> {
    return this.setModeration(id, ModerationStatus.visible);
  }

  async hideProof(id: bigint, attempt: bigint): Promise<Result> {
    if (!this.isAdminCaller())
      return bountyErr({ __kind__: "unauthorized", unauthorized: null });
    const b = this.bounties.get(id);
    if (!b) return bountyErr({ __kind__: "notFound", notFound: null });
    const idx = Number(attempt);
    const target =
      idx === b.attempts.length ? b.currentAttempt : b.attempts[idx];
    if (!target?.proof)
      return bountyErr({ __kind__: "notFound", notFound: null });
    const hidden = { ...target, proof: { ...target.proof, hidden: true } };
    if (idx === b.attempts.length) b.currentAttempt = hidden;
    else b.attempts = b.attempts.map((a, j) => (j === idx ? hidden : a));
    this.actionReports(id);
    return OK;
  }

  async removeBounty(id: bigint): Promise<Result> {
    if (!this.isAdminCaller())
      return bountyErr({ __kind__: "unauthorized", unauthorized: null });
    const b = this.bounties.get(id);
    if (!b) return bountyErr({ __kind__: "notFound", notFound: null });
    if (b.moderation === ModerationStatus.removed)
      return bountyErr({
        __kind__: "invalidState",
        invalidState: "Already removed",
      });
    this.notifyModeration(b, `"${b.title}" was removed by a moderator`);
    b.moderation = ModerationStatus.removed;
    if (b.currentAttempt) {
      b.attempts = [
        ...b.attempts,
        {
          ...b.currentAttempt,
          outcome: AttemptOutcome.wentSoft,
          endedAt: nowNs(),
        },
      ];
      b.currentAttempt = undefined;
      b.participant = undefined;
    }
    if (b.status !== BountyStatus.completed) {
      b.status = BountyStatus.cancelled;
      this.refundAll(b);
    }
    this.actionReports(id);
    return OK;
  }

  /* -------------------------- notifications -------------------------- */

  private mine(): Notification[] {
    const me = this.caller?.toText();
    return me
      ? this.notifications.filter((n) => n.recipient.toText() === me)
      : [];
  }

  async listMyNotifications(): Promise<Notification[]> {
    return this.mine()
      .reverse()
      .map((n) => ({ ...n }));
  }

  async getUnreadNotificationCount(): Promise<bigint> {
    return BigInt(this.mine().filter((n) => !n.read).length);
  }

  async markNotificationRead(id: bigint): Promise<boolean> {
    const n = this.mine().find((x) => x.id === id);
    if (!n) return false;
    n.read = true;
    return true;
  }

  async markAllNotificationsRead(): Promise<bigint> {
    let count = 0n;
    for (const n of this.mine())
      if (!n.read) {
        n.read = true;
        count += 1n;
      }
    return count;
  }

  /* ----------------------------- settings ----------------------------- */

  async getSettlementConfig(): Promise<SettlementConfig> {
    return { ...this.settlement };
  }

  async setSettlementConfig(
    ledgerCanisterId: string | null,
    standard: string | null,
  ): Promise<Result> {
    if (!this.isAdminCaller())
      return bountyErr({ __kind__: "unauthorized", unauthorized: null });
    const id = ledgerCanisterId?.trim() || undefined;
    if (id) {
      try {
        Principal.fromText(id);
      } catch {
        return bountyErr({
          __kind__: "invalidInput",
          invalidInput: "Ledger canister id must be a textual principal",
        });
      }
    }
    this.settlement = {
      ledgerCanisterId: id,
      standard: standard?.trim() || undefined,
      verificationStatus: VerificationStatus.unverified,
      realSettlementEnabled: false,
    };
    return OK;
  }

  async reopenBounty(id: bigint): Promise<Result> {
    if (!this.caller)
      return bountyErr({ __kind__: "anonymous", anonymous: null });
    this.sweepBounties();
    const b = this.bounties.get(id);
    if (!b) return bountyErr({ __kind__: "notFound", notFound: null });
    if (b.creator.toText() !== this.caller.toText())
      return bountyErr({ __kind__: "unauthorized", unauthorized: null });
    if (
      b.status !== BountyStatus.wentSoft ||
      b.loadReturned ||
      b.attempts[b.attempts.length - 1]?.rules.reopenRule !==
        ReopenRule.creatorMayReopen
    )
      return bountyErr({
        __kind__: "invalidState",
        invalidState: "This bounty cannot be reopened",
      });
    b.status = BountyStatus.open;
    b.participant = undefined;
    b.currentAttempt = undefined;
    return OK;
  }

  async setDemoMarketCap(newMc: bigint): Promise<Result> {
    if (!this.isAdminCaller())
      return bountyErr({ __kind__: "unauthorized", unauthorized: null });
    this.demoMc = newMc;
    this.sweepBounties();
    for (const b of this.bounties.values()) {
      if (
        b.status === BountyStatus.awaitingClimax &&
        (b.mcTarget ?? 0n) <= newMc
      )
        this.activate(b, newMc);
    }
    return OK;
  }

  async listBounties(): Promise<BountyCard[]> {
    this.sweepBounties();
    return [...this.bounties.values()]
      .filter((b) => b.moderation === ModerationStatus.visible)
      .map((b) => this.bountyCard(b))
      .sort((x, y) =>
        y.createdAt > x.createdAt ? 1 : y.createdAt < x.createdAt ? -1 : 0,
      );
  }

  async getBounty(id: bigint): Promise<BountyDetail | null> {
    this.sweepBounties();
    const b = this.bounties.get(id);
    if (!b) return null;
    const own = this.bountyContributions
      .filter((c) => c.bountyId === id)
      .reverse();
    const totals = new Map<
      string,
      { p: Principal; total: bigint; count: bigint }
    >();
    for (const c of own) {
      const t = totals.get(c.contributor.toText()) ?? {
        p: c.contributor,
        total: 0n,
        count: 0n,
      };
      t.total += c.amount;
      t.count += 1n;
      totals.set(c.contributor.toText(), t);
    }
    const view = (a: Attempt) => ({
      attempt: a,
      participantProfile: this.publicOf(a.participant),
    });
    const all = b.currentAttempt
      ? [...b.attempts, b.currentAttempt]
      : b.attempts;
    return {
      card: this.bountyCard(b),
      proofRequirements: b.proofRequirements,
      loadReturned: b.loadReturned,
      completedAt: b.completedAt,
      mcAtCompletion: b.mcAtCompletion,
      moderation: b.moderation,
      finalOutcome: b.finalOutcome,
      finalizedAt: b.finalizedAt,
      currentAttempt: b.currentAttempt ? view(b.currentAttempt) : undefined,
      frozenRules: b.currentAttempt?.rules,
      attempts: all.map(view),
      contributions: own.map((c) => ({
        ...c,
        contributorProfile: this.publicOf(c.contributor),
      })),
      contributors: [...totals.values()]
        .sort((x, y) => (y.total > x.total ? 1 : y.total < x.total ? -1 : 0))
        .map((t) => ({
          contributor: t.p,
          profile: this.publicOf(t.p),
          total: t.total,
          count: t.count,
        })),
    };
  }

  async getBountyBoardStats(): Promise<BountyBoardStats> {
    this.sweepBounties();
    const stats: BountyBoardStats = {
      demoMarketCap: this.demoMc,
      totalLoad: 0n,
      completedCount: 0n,
      activeAttempts: 0n,
      openCount: 0n,
    };
    for (const b of this.bounties.values()) {
      if (b.moderation !== ModerationStatus.visible) continue;
      if (b.status !== BountyStatus.cancelled) stats.totalLoad += b.loadTotal;
      if (b.status === BountyStatus.open) stats.openCount += 1n;
      else if (b.status === BountyStatus.completed) stats.completedCount += 1n;
      else if (
        b.status === BountyStatus.awaitingClimax ||
        b.status === BountyStatus.active ||
        b.status === BountyStatus.proofSubmitted ||
        b.status === BountyStatus.inInspection ||
        b.status === BountyStatus.awaitingFinalization ||
        b.status === BountyStatus.disputed
      )
        stats.activeAttempts += 1n;
    }
    return stats;
  }

  async getBountiesForProfile(
    username: string,
  ): Promise<ProfileBounties | null> {
    const profile = this.byUsername(username);
    if (!profile) return null;
    this.sweepBounties();
    const owner = profile.owner.toText();
    const result: ProfileBounties = {
      created: [],
      accepted: [],
      contributed: [],
    };
    for (const b of this.bounties.values()) {
      if (b.moderation !== ModerationStatus.visible) continue;
      const card = this.bountyCard(b);
      const all = b.currentAttempt
        ? [...b.attempts, b.currentAttempt]
        : b.attempts;
      if (b.creator.toText() === owner) result.created.push(card);
      for (const a of all)
        if (a.participant.toText() === owner)
          result.accepted.push({ card, attempt: a });
      const total = this.bountyContributions
        .filter((c) => c.bountyId === b.id && c.contributor.toText() === owner)
        .reduce((s, c) => s + c.amount, 0n);
      if (total > 0n)
        result.contributed.push({ card, totalContributed: total });
    }
    return result;
  }

  /* ------- content: posts, pledge media, milestone moderation -------
   * Mirrors src/backend/lib/content.mo and mixins/content-api.mo: reads are
   * public, every write is admin-only (#unauthorized otherwise), deletes of an
   * unknown id are #notFound, a post sits at `mcOverride ?? mcSnapshot`, and
   * hideMilestone / updateMilestone only record ids and overrides. */

  posts = new Map<bigint, PostView>();
  hiddenMilestones = new Set<string>();
  milestoneOverrides = new Map<string, MilestoneOverrideView>();
  pledgeMedia = new Map<bigint, PledgeMediaView>();
  private nextPostId = 0n;

  readonly contentCalls = {
    createPost: vi.fn<(input: PostInput) => void>(),
    updatePost: vi.fn<(id: bigint, update: PostUpdate) => void>(),
    deletePost: vi.fn<(id: bigint) => void>(),
    updatePledge: vi.fn<(id: bigint, update: PledgeUpdate) => void>(),
    deletePledge: vi.fn<(id: bigint) => void>(),
    hideMilestone: vi.fn<(id: string) => void>(),
    updateMilestone: vi.fn<(id: string, update: MilestoneUpdate) => void>(),
  };

  /** Setup shortcut: insert a post without any permission checks. */
  seedPost(
    creator: Principal,
    title: string,
    opts: {
      mcSnapshot?: bigint;
      mcOverride?: bigint;
      description?: string;
      mediaKind?: PostMediaKind;
      media?: ExternalBlob;
      link?: string;
    } = {},
  ): PostView {
    const mcSnapshot = opts.mcSnapshot ?? 300_000n;
    const now = nowNs();
    const post: PostView = {
      id: this.nextPostId++,
      creator,
      title,
      description: opts.description ?? "",
      mediaKind: opts.mediaKind ?? PostMediaKind.link,
      media: opts.media,
      link: opts.link ?? (opts.media ? undefined : "https://example.com/page"),
      mcSnapshot,
      mcOverride: opts.mcOverride,
      mc: opts.mcOverride ?? mcSnapshot,
      createdAt: now,
      updatedAt: now,
    };
    this.posts.set(post.id, post);
    return post;
  }

  private contentErr(err: ContentError): {
    __kind__: "err";
    err: ContentError;
  } {
    return { __kind__: "err", err };
  }

  private static invalid(message: string): ContentError {
    return { __kind__: "invalid", invalid: message };
  }

  /** Title / description checks shared by post and pledge writes. */
  private static textProblem(
    title: string,
    description: string,
  ): string | null {
    if (title.trim().length === 0) return "Title is required";
    if (title.trim().length > 120)
      return "Title is too long (max 120 characters)";
    if (description.length > 2000)
      return "Description is too long (max 2000 characters)";
    return null;
  }

  private static cleanLink(link: string | undefined): string | undefined {
    const s = link?.trim();
    return s ? s : undefined;
  }

  async listPosts(): Promise<Array<PostView>> {
    return [...this.posts.values()];
  }

  async getPost(id: bigint): Promise<PostView | null> {
    return this.posts.get(id) ?? null;
  }

  async listHiddenMilestones(): Promise<Array<string>> {
    return [...this.hiddenMilestones];
  }

  async listMilestoneOverrides(): Promise<Array<MilestoneOverrideView>> {
    return [...this.milestoneOverrides.values()];
  }

  async listPledgeMedia(): Promise<Array<PledgeMediaView>> {
    return [...this.pledgeMedia.values()];
  }

  async createPost(input: PostInput): Promise<PostResult> {
    this.contentCalls.createPost(input);
    if (!this.isAdminCaller() || !this.caller)
      return this.contentErr({ __kind__: "unauthorized", unauthorized: null });
    const problem = FakeBackend.textProblem(input.title, input.description);
    if (problem) return this.contentErr(FakeBackend.invalid(problem));
    const link = FakeBackend.cleanLink(input.link);
    if (!input.media && !link)
      return this.contentErr(
        FakeBackend.invalid("A post needs media or a link"),
      );
    if (
      (input.mediaKind === PostMediaKind.embedLink ||
        input.mediaKind === PostMediaKind.link) &&
      !link
    )
      return this.contentErr(
        FakeBackend.invalid("A link is required for this post type"),
      );
    const now = nowNs();
    const post: PostView = {
      id: this.nextPostId++,
      creator: this.caller,
      title: input.title.trim(),
      description: input.description,
      mediaKind: input.mediaKind,
      media: input.media,
      link,
      mcSnapshot: input.mcSnapshot,
      mcOverride: input.mcOverride,
      mc: input.mcOverride ?? input.mcSnapshot,
      createdAt: now,
      updatedAt: now,
    };
    this.posts.set(post.id, post);
    return { __kind__: "ok", ok: post };
  }

  async updatePost(id: bigint, update: PostUpdate): Promise<PostResult> {
    this.contentCalls.updatePost(id, update);
    if (!this.isAdminCaller())
      return this.contentErr({ __kind__: "unauthorized", unauthorized: null });
    const existing = this.posts.get(id);
    if (!existing)
      return this.contentErr({ __kind__: "notFound", notFound: null });
    const problem = FakeBackend.textProblem(update.title, update.description);
    if (problem) return this.contentErr(FakeBackend.invalid(problem));
    let { mediaKind, media, link } = existing;
    if (update.newMedia) {
      const newLink = FakeBackend.cleanLink(update.newMedia.link);
      if (!update.newMedia.media && !newLink)
        return this.contentErr(
          FakeBackend.invalid("A post needs media or a link"),
        );
      mediaKind = update.newMedia.mediaKind;
      media = update.newMedia.media;
      link = newLink;
    }
    const post: PostView = {
      ...existing,
      title: update.title.trim(),
      description: update.description,
      mediaKind,
      media,
      link,
      mcOverride: update.mcOverride,
      mc: update.mcOverride ?? existing.mcSnapshot,
      updatedAt: nowNs(),
    };
    this.posts.set(id, post);
    return { __kind__: "ok", ok: post };
  }

  async deletePost(id: bigint): Promise<ContentUnitResult> {
    this.contentCalls.deletePost(id);
    if (!this.isAdminCaller())
      return this.contentErr({ __kind__: "unauthorized", unauthorized: null });
    if (!this.posts.delete(id))
      return this.contentErr({ __kind__: "notFound", notFound: null });
    return { __kind__: "ok", ok: null };
  }

  async updatePledge(
    pledgeId: bigint,
    update: PledgeUpdate,
  ): Promise<ContentUnitResult> {
    this.contentCalls.updatePledge(pledgeId, update);
    if (!this.isAdminCaller())
      return this.contentErr({ __kind__: "unauthorized", unauthorized: null });
    const p = this.pledges.get(pledgeId);
    if (!p) return this.contentErr({ __kind__: "notFound", notFound: null });
    const problem = FakeBackend.textProblem(update.title, update.description);
    if (problem) return this.contentErr(FakeBackend.invalid(problem));
    if (update.newMedia) {
      const link = FakeBackend.cleanLink(update.newMedia.link);
      if (!update.newMedia.media && !link)
        return this.contentErr(
          FakeBackend.invalid("Media or a link is required"),
        );
      this.pledgeMedia.set(pledgeId, {
        pledgeId,
        media: update.newMedia.media,
        mediaKind: update.newMedia.mediaKind,
        link,
      });
    }
    p.title = update.title.trim();
    p.description = update.description;
    p.mcTarget = update.mcTarget;
    return { __kind__: "ok", ok: null };
  }

  async deletePledge(pledgeId: bigint): Promise<ContentUnitResult> {
    this.contentCalls.deletePledge(pledgeId);
    if (!this.isAdminCaller())
      return this.contentErr({ __kind__: "unauthorized", unauthorized: null });
    if (!this.pledges.delete(pledgeId))
      return this.contentErr({ __kind__: "notFound", notFound: null });
    this.contributions = this.contributions.filter(
      (c) => c.pledgeId !== pledgeId,
    );
    this.activity = this.activity.filter((e) => e.pledgeId !== pledgeId);
    this.pledgeMedia.delete(pledgeId);
    return { __kind__: "ok", ok: null };
  }

  async hideMilestone(id: string): Promise<ContentUnitResult> {
    this.contentCalls.hideMilestone(id);
    if (!this.isAdminCaller())
      return this.contentErr({ __kind__: "unauthorized", unauthorized: null });
    const key = id.trim();
    if (key.length === 0 || key.length > 100)
      return this.contentErr(FakeBackend.invalid("Invalid milestone id"));
    this.hiddenMilestones.add(key);
    return { __kind__: "ok", ok: null };
  }

  async updateMilestone(
    id: string,
    update: MilestoneUpdate,
  ): Promise<ContentUnitResult> {
    this.contentCalls.updateMilestone(id, update);
    if (!this.isAdminCaller())
      return this.contentErr({ __kind__: "unauthorized", unauthorized: null });
    const key = id.trim();
    if (key.length === 0 || key.length > 100)
      return this.contentErr(FakeBackend.invalid("Invalid milestone id"));
    if (update.title !== undefined && update.title.trim().length === 0)
      return this.contentErr(FakeBackend.invalid("Title cannot be empty"));
    this.milestoneOverrides.set(key, {
      id: key,
      title: update.title?.trim(),
      description: update.description,
      mcTarget: update.mcTarget,
    });
    return { __kind__: "ok", ok: null };
  }

  /* ----- challenge flows: teasers, WHO'S HARD ENOUGH?, LOAD ME UP ----- *
   * Test model of the new endpoints: a proposal can be accepted by one
   * signed-in non-proposer with a profile, the accept creates the pledge that
   * lands on the timeline; LOAD ME UP only records a pending request and its
   * funding status never leaves awaitingVerifiedFunding; teasers are
   * creator-only and can be set, replaced or removed with null. */

  proposals = new Map<bigint, StoredProposal>();
  pendingLoads: Array<PendingLoad> = [];
  private nextProposalId = 100n;
  private nextLoadId = 200n;

  readonly flowCalls = {
    createProposal: vi.fn<(input: ProposalInput) => void>(),
    acceptProposal: vi.fn<(id: bigint) => void>(),
    createLoadMeUp: vi.fn<(input: LoadMeUpInput) => void>(),
    createPledgeWithTeaser:
      vi.fn<(input: PledgeInput, teaser: PledgeMedia | null) => void>(),
    setPledgeTeaser: vi.fn<(id: bigint, teaser: PledgeMedia | null) => void>(),
  };

  /** Setup shortcut: insert an open proposal without any checks. */
  seedProposal(
    creator: Principal,
    title: string,
    opts: { mcTarget?: bigint; durationSeconds?: bigint } = {},
  ): bigint {
    const id = this.nextProposalId++;
    this.proposals.set(id, {
      id,
      creator,
      createdAt: nowNs(),
      input: {
        title,
        description: `${title} description`,
        proofRequirements: "Video proof",
        mcTarget: opts.mcTarget,
        durationSeconds: opts.durationSeconds ?? 7n * 86_400n,
      },
    });
    return id;
  }

  /** Setup shortcut: attach teaser/proof-less media to a pledge. */
  seedPledgeMedia(pledgeId: bigint, media: PledgeMedia): void {
    this.pledgeMedia.set(pledgeId, { ...media, pledgeId });
  }

  private proposalCard(p: StoredProposal): BountyCard {
    return {
      id: p.id,
      status: BountyStatus.open,
      title: p.input.title,
      creator: p.creator,
      creatorProfile: this.publicOf(p.creator),
      mcTarget: p.input.mcTarget,
      loadTotal: 0n,
      createdAt: p.createdAt,
      bountyType:
        p.input.mcTarget !== undefined
          ? BountyType.mcTriggered
          : BountyType.immediate,
      description: p.input.description,
      isDemo: false,
      recentContributions: 0n,
      contributorCount: 0n,
      attemptCount: 0n,
      durationSeconds: p.input.durationSeconds,
      recentAccepts: 0n,
      reopenRule: ReopenRule.autoReopen,
      moderation: ModerationStatus.visible,
    };
  }

  private static proposalProblem(i: ProposalInput): string | null {
    if (i.title.trim().length < 3) return "Title is required";
    if (!i.description.trim()) return "Description is required";
    if (!i.proofRequirements.trim()) return "Proof requirements are required";
    if (i.mcTarget !== undefined && i.mcTarget === 0n)
      return "Market cap target must be greater than 0";
    return null;
  }

  private static teaserProblem(t: PledgeMedia): string | null {
    return !t.media && !FakeBackend.cleanLink(t.link)
      ? "Media or a link is required"
      : null;
  }

  async createProposal(input: ProposalInput): Promise<IdResult> {
    this.flowCalls.createProposal(input);
    if (!this.caller)
      return bountyErr({ __kind__: "anonymous", anonymous: null });
    if (!this.profiles.has(this.caller.toText()))
      return bountyErr({ __kind__: "profileRequired", profileRequired: null });
    const problem = FakeBackend.proposalProblem(input);
    if (problem)
      return bountyErr({ __kind__: "invalidInput", invalidInput: problem });
    const id = this.nextProposalId++;
    this.proposals.set(id, {
      id,
      creator: this.caller,
      input,
      createdAt: nowNs(),
    });
    return { __kind__: "ok", ok: id };
  }

  async listOpenProposals(): Promise<Array<BountyCard>> {
    return [...this.proposals.values()]
      .filter((p) => p.acceptedBy === undefined)
      .map((p) => this.proposalCard(p));
  }

  async acceptProposal(bountyId: bigint): Promise<IdResult> {
    this.flowCalls.acceptProposal(bountyId);
    if (!this.caller)
      return bountyErr({ __kind__: "anonymous", anonymous: null });
    if (!this.profiles.has(this.caller.toText()))
      return bountyErr({ __kind__: "profileRequired", profileRequired: null });
    const p = this.proposals.get(bountyId);
    if (!p) return bountyErr({ __kind__: "notFound", notFound: null });
    if (p.creator.toText() === this.caller.toText())
      return bountyErr({ __kind__: "unauthorized", unauthorized: null });
    if (p.acceptedBy)
      return bountyErr({
        __kind__: "invalidState",
        invalidState: "Proposal already accepted",
      });
    const pledgeId = this.nextPledgeId++;
    this.pledges.set(pledgeId, {
      id: pledgeId,
      creator: this.caller,
      title: p.input.title,
      description: p.input.description,
      mcTarget: p.input.mcTarget,
      deadline: nowNs() + p.input.durationSeconds * SEC_NS,
      proofRequirements: p.input.proofRequirements,
      initialPool: 0n,
      poolTotal: 0n,
      status: PledgeStatus.open,
      createdAt: nowNs(),
    });
    p.acceptedBy = this.caller;
    p.pledgeId = pledgeId;
    return { __kind__: "ok", ok: pledgeId };
  }

  async createLoadMeUp(input: LoadMeUpInput): Promise<IdResult> {
    this.flowCalls.createLoadMeUp(input);
    if (!this.caller)
      return bountyErr({ __kind__: "anonymous", anonymous: null });
    if (!this.profiles.has(this.caller.toText()))
      return bountyErr({ __kind__: "profileRequired", profileRequired: null });
    if (input.minLoad === 0n || !input.title.trim())
      return bountyErr({
        __kind__: "invalidInput",
        invalidInput: "Title and a load above zero are required",
      });
    const id = this.nextLoadId++;
    this.pendingLoads.push({
      id,
      title: input.title,
      creator: this.caller,
      mcTarget: input.mcTarget,
      minLoad: input.minLoad,
      createdAt: nowNs(),
      bountyType:
        input.mcTarget !== undefined
          ? BountyType.mcTriggered
          : BountyType.immediate,
      proofRequirements: input.proofRequirements,
      description: input.description,
      fundingStatus: FundingStatus.awaitingVerifiedFunding,
      durationSeconds: input.durationSeconds,
    });
    return { __kind__: "ok", ok: id };
  }

  async listMyPendingLoads(): Promise<Array<PendingLoad>> {
    const me = this.caller?.toText();
    return this.pendingLoads
      .filter((l) => me !== undefined && l.creator.toText() === me)
      .map((l) => ({ ...l }));
  }

  async createPledgeWithTeaser(
    input: PledgeInput,
    teaser: PledgeMedia | null,
  ): Promise<PledgeIdResult> {
    this.flowCalls.createPledgeWithTeaser(input, teaser);
    const res = await this.createPledge(input);
    if (res.__kind__ === "err") return res;
    if (teaser) {
      const problem = FakeBackend.teaserProblem(teaser);
      if (problem) {
        this.pledges.delete(res.ok);
        return {
          __kind__: "err",
          err: { __kind__: "invalidInput", invalidInput: problem },
        };
      }
      this.pledgeMedia.set(res.ok, {
        pledgeId: res.ok,
        media: teaser.media,
        link: FakeBackend.cleanLink(teaser.link),
        mediaKind: teaser.mediaKind,
      });
    }
    return res;
  }

  async setPledgeTeaser(
    pledgeId: bigint,
    teaser: PledgeMedia | null,
  ): Promise<TeaserResult> {
    this.flowCalls.setPledgeTeaser(pledgeId, teaser);
    if (!this.caller)
      return this.contentErr({ __kind__: "unauthorized", unauthorized: null });
    const p = this.pledges.get(pledgeId);
    if (!p) return this.contentErr({ __kind__: "notFound", notFound: null });
    if (p.creator.toText() !== this.caller.toText())
      return this.contentErr({ __kind__: "unauthorized", unauthorized: null });
    if (teaser === null) {
      this.pledgeMedia.delete(pledgeId);
      return { __kind__: "ok", ok: null };
    }
    const problem = FakeBackend.teaserProblem(teaser);
    if (problem) return this.contentErr(FakeBackend.invalid(problem));
    this.pledgeMedia.set(pledgeId, {
      pledgeId,
      media: teaser.media,
      link: FakeBackend.cleanLink(teaser.link),
      mediaKind: teaser.mediaKind,
    });
    return { __kind__: "ok", ok: null };
  }

  /* ------------------- unused by the UI under test ------------------- */

  async assignCallerUserRole(): Promise<void> {
    throw new Error("not used in frontend tests");
  }
  async execute(): Promise<Result__1> {
    throw new Error("not used in frontend tests");
  }
  async getApiDoc(): Promise<string> {
    return "";
  }
  async getCallerUserRole(): Promise<UserRole> {
    if (this.isAdminCaller()) return UserRole.admin;
    return this.caller ? UserRole.user : UserRole.guest;
  }
  async isCallerAdmin(): Promise<boolean> {
    return this.isAdminCaller();
  }
  async schema(): Promise<string> {
    return "";
  }

  /* ---------------- chat (mirrors lib/chat.mo rules) ---------------- */

  chatMessages: ChatMessage[] = [];
  /** Clock used by chat rate limiting; tests may advance it. */
  chatClock: () => bigint = nowNs;
  private nextChatId = 0n;
  private chatActivity = new Map<
    string,
    {
      lastPostAt: bigint;
      windowStart: bigint;
      windowCount: number;
      lastText: string;
    }
  >();

  readonly chatCalls = {
    postChatMessage: vi.fn<(channelId: string, text: string) => void>(),
    listChatMessages:
      vi.fn<
        (channelId: string, before: bigint | null, limit: bigint) => void
      >(),
    getChatLatest: vi.fn<(channelId: string, after: bigint | null) => void>(),
    deleteChatMessage: vi.fn<(channelId: string, id: bigint) => void>(),
  };

  /** Setup shortcut: insert a message authored by `author` without rate limits. */
  seedChatMessage(
    channelId: string,
    author: Principal,
    text: string,
    username = this.usernameOf(author) ?? "someone",
  ): ChatMessage {
    const message: ChatMessage = {
      id: this.nextChatId++,
      channelId,
      author,
      authorUsername: username,
      text,
      createdAt: nowNs(),
      deleted: false,
    };
    this.chatMessages.push(message);
    return message;
  }

  async postChatMessage(
    channelId: string,
    text: string,
  ): Promise<ChatPostResult> {
    this.chatCalls.postChatMessage(channelId, text);
    const err = (e: ChatError): ChatPostResult => ({ __kind__: "err", err: e });
    if (!this.caller) return err(ChatError.anonymous);
    const profile = this.profiles.get(this.caller.toText());
    if (!profile) return err(ChatError.profileRequired);
    if (!/^[a-z0-9_-]{1,64}$/.test(channelId))
      return err(ChatError.invalidChannel);
    const body = text.trim();
    if (body.length === 0) return err(ChatError.emptyMessage);
    if (body.length > 500) return err(ChatError.messageTooLong);
    const now = this.chatClock();
    const key = this.caller.toText();
    const a = this.chatActivity.get(key);
    if (a) {
      if (now - a.lastPostAt < 2n * SEC_NS) return err(ChatError.tooFast);
      if (a.lastText === body && now - a.lastPostAt < 30n * SEC_NS)
        return err(ChatError.duplicate);
      if (now - a.windowStart < 60n * SEC_NS && a.windowCount >= 10)
        return err(ChatError.rateLimited);
      if (now - a.windowStart >= 60n * SEC_NS) {
        a.windowStart = now;
        a.windowCount = 0;
      }
      a.windowCount += 1;
      a.lastPostAt = now;
      a.lastText = body;
    } else {
      this.chatActivity.set(key, {
        lastPostAt: now,
        windowStart: now,
        windowCount: 1,
        lastText: body,
      });
    }
    const message = this.seedChatMessage(
      channelId,
      this.caller,
      body,
      profile.username,
    );
    return { __kind__: "ok", ok: message };
  }

  async listChatMessages(
    channelId: string,
    beforeId: bigint | null,
    limit: bigint,
  ): Promise<ChatPage> {
    this.chatCalls.listChatMessages(channelId, beforeId, limit);
    const cap = Math.min(Number(limit), 50);
    const all = this.chatMessages.filter(
      (m) =>
        m.channelId === channelId &&
        !m.deleted &&
        (beforeId === null || m.id < beforeId),
    );
    const page = all.slice(Math.max(0, all.length - cap));
    return { messages: page, hasMore: all.length > cap };
  }

  async getChatLatest(
    channelId: string,
    afterId: bigint | null,
  ): Promise<Array<ChatMessage>> {
    this.chatCalls.getChatLatest(channelId, afterId);
    const all = this.chatMessages.filter(
      (m) =>
        m.channelId === channelId &&
        !m.deleted &&
        (afterId === null || m.id > afterId),
    );
    return afterId === null ? all.slice(-50) : all.slice(0, 50);
  }

  async deleteChatMessage(
    channelId: string,
    messageId: bigint,
  ): Promise<ChatDeleteResult> {
    this.chatCalls.deleteChatMessage(channelId, messageId);
    if (!this.isAdminCaller())
      return { __kind__: "err", err: ChatError.notAdmin };
    const m = this.chatMessages.find((x) => x.id === messageId);
    if (!m || m.channelId !== channelId)
      return { __kind__: "err", err: ChatError.notFound };
    m.deleted = true;
    return { __kind__: "ok", ok: null };
  }

  /* ---------------- radio (mirrors lib/radio.mo rules) ---------------- */

  tracks: Track[] = [];
  private nextTrackId = 0n;

  readonly radioCalls = {
    submitTrack: vi.fn<(input: TrackInput) => void>(),
    approveTrack: vi.fn<(id: bigint) => void>(),
    rejectTrack: vi.fn<(id: bigint) => void>(),
    removeTrack: vi.fn<(id: bigint) => void>(),
  };

  /** Setup shortcut: insert a track with the given status. */
  seedTrack(
    uploader: Principal,
    title: string,
    status: TrackStatus = TrackStatus.approved,
    artist = "Some Artist",
  ): Track {
    const track: Track = {
      id: this.nextTrackId++,
      title,
      artist,
      audio: ExternalBlob.fromURL(`https://audio.test/${title}.mp3`),
      mimeType: "audio/mpeg",
      sizeBytes: 1024n,
      uploader,
      uploaderUsername: this.usernameOf(uploader) ?? "someone",
      status,
      permissionConfirmed: true,
      createdAt: nowNs() + BigInt(this.tracks.length),
      reviewedAt: undefined,
    };
    this.tracks.push(track);
    return track;
  }

  private newestFirst(list: Track[]): Track[] {
    return [...list].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
  }

  async submitTrack(input: TrackInput): Promise<TrackResult> {
    this.radioCalls.submitTrack(input);
    const err = (e: RadioError): TrackResult => ({ __kind__: "err", err: e });
    if (!this.caller) return err(RadioError.anonymous);
    const profile = this.profiles.get(this.caller.toText());
    if (!profile) return err(RadioError.profileRequired);
    const title = input.title.trim();
    const artist = input.artist.trim();
    if (title.length === 0 || title.length > 100)
      return err(RadioError.invalidTitle);
    if (artist.length === 0 || artist.length > 100)
      return err(RadioError.invalidArtist);
    if (!input.permissionConfirmed) return err(RadioError.permissionRequired);
    if (
      !/^audio\/(mpeg|mp3|mp4|aac|x-m4a|ogg|wav|x-wav|webm|flac)$/.test(
        input.mimeType.toLowerCase(),
      )
    )
      return err(RadioError.unsupportedType);
    if (input.sizeBytes > 15_728_640n) return err(RadioError.tooLarge);
    const pending = this.tracks.filter(
      (t) =>
        t.uploader.toText() === this.caller?.toText() &&
        t.status === TrackStatus.pending,
    ).length;
    if (pending >= 5) return err(RadioError.tooManyPending);
    const track = this.seedTrack(
      this.caller,
      title,
      TrackStatus.pending,
      artist,
    );
    track.audio = input.audio;
    track.mimeType = input.mimeType.toLowerCase();
    track.sizeBytes = input.sizeBytes;
    return { __kind__: "ok", ok: track };
  }

  async listApprovedTracks(): Promise<Array<Track>> {
    return this.newestFirst(
      this.tracks.filter((t) => t.status === TrackStatus.approved),
    );
  }

  async listMyTracks(): Promise<Array<Track>> {
    const me = this.caller?.toText();
    return this.newestFirst(
      this.tracks.filter((t) => me !== undefined && t.uploader.toText() === me),
    );
  }

  async listPendingTracks(): Promise<TrackListResult> {
    if (!this.isAdminCaller())
      return { __kind__: "err", err: RadioError.notAdmin };
    return {
      __kind__: "ok",
      ok: this.newestFirst(
        this.tracks.filter((t) => t.status === TrackStatus.pending),
      ),
    };
  }

  async listAllTracks(): Promise<TrackListResult> {
    if (!this.isAdminCaller())
      return { __kind__: "err", err: RadioError.notAdmin };
    return { __kind__: "ok", ok: this.newestFirst(this.tracks) };
  }

  private reviewTrack(id: bigint, status: TrackStatus): TrackResult {
    if (!this.isAdminCaller())
      return { __kind__: "err", err: RadioError.notAdmin };
    const t = this.tracks.find((x) => x.id === id);
    if (!t) return { __kind__: "err", err: RadioError.notFound };
    t.status = status;
    t.reviewedAt = nowNs();
    return { __kind__: "ok", ok: t };
  }

  async approveTrack(id: bigint): Promise<TrackResult> {
    this.radioCalls.approveTrack(id);
    return this.reviewTrack(id, TrackStatus.approved);
  }

  async rejectTrack(id: bigint): Promise<TrackResult> {
    this.radioCalls.rejectTrack(id);
    return this.reviewTrack(id, TrackStatus.rejected);
  }

  async removeTrack(id: bigint): Promise<RemoveTrackResult> {
    this.radioCalls.removeTrack(id);
    if (!this.isAdminCaller())
      return { __kind__: "err", err: RadioError.notAdmin };
    const i = this.tracks.findIndex((x) => x.id === id);
    if (i < 0) return { __kind__: "err", err: RadioError.notFound };
    this.tracks.splice(i, 1);
    return { __kind__: "ok", ok: null };
  }

  /* -------- platform plumbing (storage / II sign-in), never exercised -------- */

  _immutableObjectStorageBlobsAreLive: backendInterface["_immutableObjectStorageBlobsAreLive"] =
    async (hashes) => hashes.map(() => true);
  _immutableObjectStorageBlobsToDelete: backendInterface["_immutableObjectStorageBlobsToDelete"] =
    async () => [];
  _immutableObjectStorageConfirmBlobDeletion: backendInterface["_immutableObjectStorageConfirmBlobDeletion"] =
    async () => {};
  _immutableObjectStorageCreateCertificate: backendInterface["_immutableObjectStorageCreateCertificate"] =
    async () => {
      throw new Error("not used in frontend tests");
    };
  _immutableObjectStorageRefillCashier: backendInterface["_immutableObjectStorageRefillCashier"] =
    async () => {
      throw new Error("not used in frontend tests");
    };
  _immutableObjectStorageUpdateGatewayPrincipals: backendInterface["_immutableObjectStorageUpdateGatewayPrincipals"] =
    async () => {};
  _initialize_access_control: backendInterface["_initialize_access_control"] =
    async () => {};
  _internet_identity_sign_in_finish: backendInterface["_internet_identity_sign_in_finish"] =
    async () => {
      throw new Error("not used in frontend tests");
    };
  _internet_identity_sign_in_start: backendInterface["_internet_identity_sign_in_start"] =
    async () => new Uint8Array();
}
