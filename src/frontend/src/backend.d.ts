import type { Principal } from "@icp-sdk/core/principal";
export interface Some<T> {
    __kind__: "Some";
    value: T;
}
export interface None {
    __kind__: "None";
}
export type Option<T> = Some<T> | None;
import type { ExternalBlob } from "@caffeineai/object-storage";
export type { ExternalBlob } from "@caffeineai/object-storage";
export interface AcceptedBounty {
    attempt: Attempt;
    card: BountyCard;
}
export interface ActivityView {
    kind: ActivityKind;
    actorId: UserId;
    actorUsername?: string;
    timestamp: Timestamp;
    amount?: bigint;
}
export interface Attempt {
    startedAt: Timestamp;
    endedAt?: Timestamp;
    activatedAt?: Timestamp;
    deadline?: Timestamp;
    participant: UserId;
    mcAtActivation?: bigint;
    proof?: BountyProof;
    outcome: AttemptOutcome;
    mcAtCompletion?: bigint;
    rules: RulesSnapshot;
}
export interface AttemptView {
    attempt: Attempt;
    participantProfile?: PublicProfile;
}
export interface BountyBoardStats {
    demoMarketCap: bigint;
    totalLoad: bigint;
    completedCount: bigint;
    activeAttempts: bigint;
    openCount: bigint;
}
export interface BountyCard {
    id: BountyId;
    status: BountyStatus;
    title: string;
    creator: UserId;
    mcTarget?: bigint;
    loadTotal: bigint;
    participantProfile?: PublicProfile;
    currentDeadline?: Timestamp;
    createdAt: Timestamp;
    bountyType: BountyType;
    description: string;
    isDemo: boolean;
    recentContributions: bigint;
    finalOutcome?: FinalOutcome;
    contributorCount: bigint;
    attemptCount: bigint;
    participant?: UserId;
    durationSeconds: bigint;
    recentAccepts: bigint;
    reopenRule: ReopenRule;
    moderation: ModerationStatus;
    creatorProfile?: PublicProfile;
}
export interface BountyContributionView {
    id: bigint;
    contributorProfile?: PublicProfile;
    bountyId: BountyId;
    timestamp: Timestamp;
    amount: bigint;
    contributor: UserId;
}
export interface BountyDetail {
    completedAt?: Timestamp;
    contributions: Array<BountyContributionView>;
    currentAttempt?: AttemptView;
    card: BountyCard;
    attempts: Array<AttemptView>;
    proofRequirements: string;
    finalOutcome?: FinalOutcome;
    finalizedAt?: Timestamp;
    frozenRules?: RulesSnapshot;
    loadReturned: boolean;
    moderation: ModerationStatus;
    contributors: Array<ContributorSummary>;
    mcAtCompletion?: bigint;
}
export type BountyError = {
    __kind__: "profileRequired";
    profileRequired: null;
} | {
    __kind__: "moderated";
    moderated: null;
} | {
    __kind__: "invalidState";
    invalidState: string;
} | {
    __kind__: "alreadyVoted";
    alreadyVoted: null;
} | {
    __kind__: "invalidInput";
    invalidInput: string;
} | {
    __kind__: "anonymous";
    anonymous: null;
} | {
    __kind__: "notFound";
    notFound: null;
} | {
    __kind__: "unauthorized";
    unauthorized: null;
} | {
    __kind__: "alreadyClaimed";
    alreadyClaimed: null;
} | {
    __kind__: "notEligible";
    notEligible: string;
} | {
    __kind__: "invalidAmount";
    invalidAmount: null;
};
export type BountyId = bigint;
export interface BountyInput {
    title: string;
    initialLoad: bigint;
    mcTarget?: bigint;
    bountyType: BountyType;
    proofRequirements: string;
    description: string;
    durationSeconds: bigint;
    reopenRule: ReopenRule;
}
export interface BountyProof {
    media: Array<ProofMedia>;
    hidden: boolean;
    text: string;
    submittedAt: Timestamp;
    links: Array<string>;
}
export interface BountyUpdateInput {
    title: string;
    mcTarget?: bigint;
    bountyType: BountyType;
    proofRequirements: string;
    description: string;
    durationSeconds: bigint;
    reopenRule: ReopenRule;
}
export interface Cell {
    value: Value;
    name: string;
}
export interface ChatMessage {
    id: bigint;
    deleted: boolean;
    authorUsername: string;
    channelId: string;
    createdAt: Timestamp;
    text: string;
    author: UserId;
}
export interface ChatPage {
    hasMore: boolean;
    messages: Array<ChatMessage>;
}
export interface Claim {
    id: bigint;
    status: ClaimStatus;
    owner: UserId;
    kind: ClaimKind;
    createdAt: Timestamp;
    bountyId: bigint;
    claimedAt?: Timestamp;
    bountyTitle: string;
    amount: bigint;
}
export interface Completion {
    completedAt: Timestamp;
    proofLink?: string;
    jbbjEarned: bigint;
    proofMedia?: ExternalBlob;
    note: string;
    proofMediaKind?: string;
    mcAtCompletion: bigint;
}
export interface CompletionInput {
    proofLink?: string;
    proofMedia?: ExternalBlob;
    note: string;
    proofMediaKind?: string;
}
export type ContentError = {
    __kind__: "invalid";
    invalid: string;
} | {
    __kind__: "notFound";
    notFound: null;
} | {
    __kind__: "unauthorized";
    unauthorized: null;
};
export interface ContributedBounty {
    totalContributed: bigint;
    card: BountyCard;
}
export interface ContributionView {
    id: bigint;
    contributorUsername?: string;
    timestamp: Timestamp;
    pledgeId: PledgeId;
    amount: bigint;
    contributor: UserId;
}
export interface ContributorSummary {
    total: bigint;
    count: bigint;
    profile?: PublicProfile;
    contributor: UserId;
}
export interface Dispute {
    id: bigint;
    filer: UserId;
    status: DisputeStatus;
    resolutionNote?: string;
    attempt: bigint;
    createdAt: Timestamp;
    bountyId: bigint;
    inspectionId: bigint;
    resolvedAt?: Timestamp;
    reason: string;
}
export type EligibilityPolicy = {
    __kind__: "profileRequired";
    profileRequired: null;
} | {
    __kind__: "anySignedIn";
    anySignedIn: null;
} | {
    __kind__: "minAccountAgeSeconds";
    minAccountAgeSeconds: bigint;
} | {
    __kind__: "contributorsOnly";
    contributorsOnly: null;
};
export type Error_ = {
    __kind__: "FrontendOriginsNotConfigured";
    FrontendOriginsNotConfigured: null;
} | {
    __kind__: "MixedSsoSources";
    MixedSsoSources: {
        otherKeys: Array<string>;
        ssoKeys: Array<string>;
    };
} | {
    __kind__: "Stale";
    Stale: {
        ageNs: bigint;
    };
} | {
    __kind__: "MalformedCandid";
    MalformedCandid: null;
} | {
    __kind__: "AmbiguousAttribute";
    AmbiguousAttribute: {
        field: string;
        sources: Array<string>;
    };
} | {
    __kind__: "NoAttributes";
    NoAttributes: null;
} | {
    __kind__: "UnknownNonce";
    UnknownNonce: null;
} | {
    __kind__: "UntrustedSsoSource";
    UntrustedSsoSource: {
        domain: string;
    };
} | {
    __kind__: "MissingField";
    MissingField: string;
} | {
    __kind__: "FrontendOriginMismatch";
    FrontendOriginMismatch: {
        got: string;
        expected: Array<string>;
    };
};
export interface EscrowEntry {
    id: bigint;
    kind: EscrowEntryKind;
    bountyId: bigint;
    account: UserId;
    timestamp: Timestamp;
    amount: bigint;
}
export interface InspectionRules {
    approvalBps: bigint;
    windowSeconds: bigint;
    minVotes: bigint;
    disputeWindowSeconds: bigint;
}
export interface InspectionView {
    id: bigint;
    no: bigint;
    yes: bigint;
    approvalBps: bigint;
    disputes: Array<Dispute>;
    attempt: bigint;
    totalVotes: bigint;
    bountyId: bigint;
    finalOutcome?: FinalOutcome;
    isOpen: boolean;
    eligibility: EligibilityPolicy;
    participant: UserId;
    closesAt: Timestamp;
    finalNote?: string;
    finalizedAt?: Timestamp;
    proposed?: ProposedResult;
    disputeClosesAt: Timestamp;
    withdrawn: boolean;
    rules: InspectionRules;
    openedAt: Timestamp;
}
export interface JuryCase {
    inspection?: InspectionView;
    bountyTitle: string;
    dispute: Dispute;
}
export interface LoadMeUpInput {
    title: string;
    mcTarget?: bigint;
    minLoad: bigint;
    proofRequirements: string;
    description: string;
    durationSeconds: bigint;
}
export interface MilestoneOverrideView {
    id: string;
    title?: string;
    mcTarget?: bigint;
    description?: string;
}
export interface MilestoneUpdate {
    title?: string;
    mcTarget?: bigint;
    description?: string;
}
export interface Notification {
    id: bigint;
    kind: NotificationKind;
    createdAt: Timestamp;
    read: boolean;
    recipient: UserId;
    bountyId?: bigint;
    claimId?: bigint;
    message: string;
}
export interface PendingLoad {
    id: bigint;
    title: string;
    creator: UserId;
    mcTarget?: bigint;
    minLoad: bigint;
    createdAt: Timestamp;
    bountyType: BountyType;
    proofRequirements: string;
    description: string;
    fundingStatus: FundingStatus;
    durationSeconds: bigint;
}
export interface PledgeDetail {
    contributions: Array<ContributionView>;
    pledge: PledgeView;
    activity: Array<ActivityView>;
}
export type PledgeError = {
    __kind__: "profileRequired";
    profileRequired: null;
} | {
    __kind__: "notOpen";
    notOpen: null;
} | {
    __kind__: "invalidInput";
    invalidInput: string;
} | {
    __kind__: "anonymous";
    anonymous: null;
} | {
    __kind__: "notFound";
    notFound: null;
} | {
    __kind__: "invalidAmount";
    invalidAmount: null;
} | {
    __kind__: "notCreator";
    notCreator: null;
};
export type PledgeId = bigint;
export interface PledgeInput {
    title: string;
    initialPool: bigint;
    mcTarget?: bigint;
    proofRequirements: string;
    description: string;
    deadline: Timestamp;
}
export interface PledgeMedia {
    media?: ExternalBlob;
    link?: string;
    mediaKind: string;
}
export interface PledgeMediaView {
    media?: ExternalBlob;
    link?: string;
    mediaKind: string;
    pledgeId: bigint;
}
export interface PledgeUpdate {
    title: string;
    newMedia?: PledgeMedia;
    mcTarget?: bigint;
    description: string;
}
export interface PledgeView {
    id: PledgeId;
    completion?: Completion;
    status: PledgeStatus;
    title: string;
    creator: UserId;
    initialPool: bigint;
    mcTarget?: bigint;
    createdAt: Timestamp;
    proofRequirements: string;
    description: string;
    isDemo: boolean;
    deadline: Timestamp;
    contributorCount: bigint;
    creatorProfile?: PublicProfile;
    poolTotal: bigint;
}
export interface PostInput {
    media?: ExternalBlob;
    title: string;
    link?: string;
    description: string;
    mcSnapshot: bigint;
    mcOverride?: bigint;
    mediaKind: PostMediaKind;
}
export interface PostMediaInput {
    media?: ExternalBlob;
    link?: string;
    mediaKind: PostMediaKind;
}
export interface PostUpdate {
    title: string;
    newMedia?: PostMediaInput;
    description: string;
    mcOverride?: bigint;
}
export interface PostView {
    id: bigint;
    mc: bigint;
    media?: ExternalBlob;
    title: string;
    creator: UserId;
    link?: string;
    createdAt: Timestamp;
    description: string;
    mcSnapshot: bigint;
    updatedAt: Timestamp;
    mcOverride?: bigint;
    mediaKind: PostMediaKind;
}
export interface Profile {
    x?: string;
    bio: string;
    tiktok?: string;
    username: string;
    owner: UserId;
    instagram?: string;
    createdAt: Timestamp;
    isDemo: boolean;
    youtube?: string;
    avatar?: ExternalBlob;
}
export interface ProfileActivity {
    contributions: Array<ProfileContribution>;
    completedChallenges: Array<PledgeView>;
    acceptedChallenges: Array<PledgeView>;
    bounties: Array<PledgeView>;
    createdPledges: Array<PledgeView>;
    rewardsEarned: bigint;
    profile: Profile;
}
export interface ProfileBounties {
    created: Array<BountyCard>;
    accepted: Array<AcceptedBounty>;
    contributed: Array<ContributedBounty>;
}
export interface ProfileContribution {
    id: bigint;
    timestamp: Timestamp;
    pledgeId: PledgeId;
    pledgeTitle: string;
    amount: bigint;
}
export type ProfileError = {
    __kind__: "invalidUsername";
    invalidUsername: string;
} | {
    __kind__: "anonymous";
    anonymous: null;
} | {
    __kind__: "usernameTaken";
    usernameTaken: null;
};
export interface ProfileInput {
    x?: string;
    bio: string;
    tiktok?: string;
    username: string;
    instagram?: string;
    youtube?: string;
    avatar?: ExternalBlob;
}
export interface ProofInput {
    media: Array<ProofMedia>;
    text: string;
    links: Array<string>;
}
export interface ProofMedia {
    blob: ExternalBlob;
    kind: ProofMediaKind;
}
export interface ProposalInput {
    title: string;
    mcTarget?: bigint;
    proofRequirements: string;
    description: string;
    durationSeconds: bigint;
}
export interface PublicProfile {
    x?: string;
    tiktok?: string;
    username: string;
    owner: UserId;
    instagram?: string;
    isDemo: boolean;
    youtube?: string;
    avatar?: ExternalBlob;
}
export interface Report {
    id: bigint;
    status: ReportStatus;
    createdAt: Timestamp;
    resolution?: string;
    target: ReportTarget;
    details: string;
    category: ReportCategory;
    reporter: UserId;
    resolvedAt?: Timestamp;
}
export type ReportTarget = {
    __kind__: "bounty";
    bounty: bigint;
} | {
    __kind__: "proof";
    proof: {
        attempt: bigint;
        bountyId: bigint;
    };
};
export interface ReportView {
    report: Report;
    bountyTitle?: string;
}
export type Result = {
    __kind__: "ok";
    ok: null;
} | {
    __kind__: "err";
    err: BountyError;
};
export type Result_1 = {
    __kind__: "ok";
    ok: PostView;
} | {
    __kind__: "err";
    err: ContentError;
};
export type Result_10 = {
    __kind__: "ok";
    ok: bigint;
} | {
    __kind__: "err";
    err: PledgeError;
};
export type Result_11 = {
    __kind__: "ok";
    ok: null;
} | {
    __kind__: "err";
    err: PledgeError;
};
export type Result_12 = {
    __kind__: "ok";
    ok: Claim;
} | {
    __kind__: "err";
    err: BountyError;
};
export type Result_13 = {
    __kind__: "ok";
    ok: null;
} | {
    __kind__: "err";
    err: Error_;
};
export type Result_2 = {
    __kind__: "ok";
    ok: null;
} | {
    __kind__: "err";
    err: ContentError;
};
export type Result_3 = {
    __kind__: "ok";
    ok: Track;
} | {
    __kind__: "err";
    err: RadioError;
};
export type Result_4 = {
    __kind__: "ok";
    ok: Profile;
} | {
    __kind__: "err";
    err: ProfileError;
};
export type Result_5 = {
    __kind__: "ok";
    ok: bigint;
} | {
    __kind__: "err";
    err: BountyError;
};
export type Result_6 = {
    __kind__: "ok";
    ok: null;
} | {
    __kind__: "err";
    err: RadioError;
};
export type Result_7 = {
    __kind__: "ok";
    ok: ChatMessage;
} | {
    __kind__: "err";
    err: ChatError;
};
export type Result_8 = {
    __kind__: "ok";
    ok: Array<Track>;
} | {
    __kind__: "err";
    err: RadioError;
};
export type Result_9 = {
    __kind__: "ok";
    ok: null;
} | {
    __kind__: "err";
    err: ChatError;
};
export interface Result__1 {
    hasMore: boolean;
    rows: Array<Array<Cell>>;
}
export interface RulesSnapshot {
    title: string;
    mcTarget?: bigint;
    bountyType: BountyType;
    proofRequirements: string;
    description: string;
    durationSeconds: bigint;
    reopenRule: ReopenRule;
}
export interface SettlementConfig {
    ledgerCanisterId?: string;
    realSettlementEnabled: boolean;
    standard?: string;
    verificationStatus: VerificationStatus;
}
export type Timestamp = bigint;
export interface Track {
    id: bigint;
    status: TrackStatus;
    title: string;
    audio: ExternalBlob;
    createdAt: Timestamp;
    mimeType: string;
    permissionConfirmed: boolean;
    reviewedAt?: Timestamp;
    uploaderUsername: string;
    uploader: UserId;
    artist: string;
    sizeBytes: bigint;
}
export interface TrackInput {
    title: string;
    audio: ExternalBlob;
    mimeType: string;
    permissionConfirmed: boolean;
    artist: string;
    sizeBytes: bigint;
}
export type UserId = Principal;
export type Value = {
    __kind__: "int";
    int: bigint;
} | {
    __kind__: "nat";
    nat: bigint;
} | {
    __kind__: "float";
    float: number;
} | {
    __kind__: "bool";
    bool: boolean;
} | {
    __kind__: "null";
    null: null;
} | {
    __kind__: "text";
    text: string;
};
export interface VoteStatus {
    myVote?: boolean;
    eligible: boolean;
    reason: string;
}
export enum ActivityKind {
    created = "created",
    completed = "completed",
    contributed = "contributed"
}
export enum AttemptOutcome {
    completed = "completed",
    inProgress = "inProgress",
    wentSoft = "wentSoft"
}
export enum BountyStatus {
    proofSubmitted = "proofSubmitted",
    active = "active",
    cancelled = "cancelled",
    awaitingClimax = "awaitingClimax",
    disputed = "disputed",
    open = "open",
    completed = "completed",
    inInspection = "inInspection",
    awaitingFinalization = "awaitingFinalization",
    wentSoft = "wentSoft"
}
export enum BountyType {
    mcTriggered = "mcTriggered",
    immediate = "immediate"
}
export enum ChatError {
    profileRequired = "profileRequired",
    messageTooLong = "messageTooLong",
    tooFast = "tooFast",
    anonymous = "anonymous",
    invalidChannel = "invalidChannel",
    notFound = "notFound",
    duplicate = "duplicate",
    notAdmin = "notAdmin",
    rateLimited = "rateLimited",
    emptyMessage = "emptyMessage"
}
export enum ClaimKind {
    reward = "reward",
    refund = "refund"
}
export enum ClaimStatus {
    claimed = "claimed",
    claimable = "claimable"
}
export enum DisputeStatus {
    resolved = "resolved",
    open = "open"
}
export enum EscrowEntryKind {
    carryOver = "carryOver",
    release = "release",
    deposit = "deposit",
    refund = "refund"
}
export enum FinalOutcome {
    fail = "fail",
    pass = "pass"
}
export enum FundingStatus {
    awaitingVerifiedFunding = "awaitingVerifiedFunding"
}
export enum ModerationStatus {
    hidden = "hidden",
    visible = "visible",
    removed = "removed"
}
export enum NotificationKind {
    proofSubmitted = "proofSubmitted",
    inspectionOpened = "inspectionOpened",
    disputeFiled = "disputeFiled",
    disputeResolved = "disputeResolved",
    deadlineSoon = "deadlineSoon",
    claimAvailable = "claimAvailable",
    contributionReceived = "contributionReceived",
    bountyAccepted = "bountyAccepted",
    moderationAction = "moderationAction",
    verificationResult = "verificationResult",
    climaxReached = "climaxReached"
}
export enum PledgeStatus {
    expired = "expired",
    open = "open",
    completed = "completed"
}
export enum PostMediaKind {
    gif = "gif",
    video = "video",
    link = "link",
    embedLink = "embedLink",
    image = "image"
}
export enum ProofMediaKind {
    video = "video",
    photo = "photo"
}
export enum ProposedResult {
    proposedFail = "proposedFail",
    proposedPass = "proposedPass",
    inconclusive = "inconclusive"
}
export enum RadioError {
    profileRequired = "profileRequired",
    tooManyPending = "tooManyPending",
    tooLarge = "tooLarge",
    anonymous = "anonymous",
    notFound = "notFound",
    unsupportedType = "unsupportedType",
    notAdmin = "notAdmin",
    invalidTitle = "invalidTitle",
    invalidArtist = "invalidArtist",
    permissionRequired = "permissionRequired"
}
export enum ReopenRule {
    autoReopen = "autoReopen",
    noReopen = "noReopen",
    creatorMayReopen = "creatorMayReopen"
}
export enum ReportCategory {
    other = "other",
    dangerous = "dangerous",
    abusive = "abusive",
    illegal = "illegal",
    nonConsensual = "nonConsensual"
}
export enum ReportStatus {
    open = "open",
    dismissed = "dismissed",
    actioned = "actioned"
}
export enum TrackStatus {
    pending = "pending",
    approved = "approved",
    rejected = "rejected"
}
export enum UserRole {
    admin = "admin",
    user = "user",
    guest = "guest"
}
export enum VerificationStatus {
    unverified = "unverified"
}
export interface backendInterface {
    acceptProposal(bountyId: bigint): Promise<Result_5>;
    addToTheLoad(bountyId: bigint, amount: bigint): Promise<Result>;
    approveBountyProof(bountyId: bigint): Promise<Result>;
    approveTrack(id: bigint): Promise<Result_3>;
    assignCallerUserRole(user: Principal, role: UserRole): Promise<void>;
    canCallerVote(bountyId: bigint): Promise<VoteStatus>;
    cancelBounty(bountyId: bigint): Promise<Result>;
    castVote(bountyId: bigint, satisfied: boolean): Promise<Result>;
    claimPayout(claimId: bigint): Promise<Result_12>;
    completePledge(pledgeId: bigint, input: CompletionInput): Promise<Result_11>;
    contributeToPledge(pledgeId: bigint, amount: bigint): Promise<Result_11>;
    createBounty(input: BountyInput): Promise<Result_5>;
    createLoadMeUp(input: LoadMeUpInput): Promise<Result_5>;
    createPledge(input: PledgeInput): Promise<Result_10>;
    createPledgeWithTeaser(input: PledgeInput, teaser: PledgeMedia | null): Promise<Result_10>;
    createPost(input: PostInput): Promise<Result_1>;
    createProposal(input: ProposalInput): Promise<Result_5>;
    deleteChatMessage(channelId: string, messageId: bigint): Promise<Result_9>;
    deletePledge(pledgeId: bigint): Promise<Result_2>;
    deletePost(id: bigint): Promise<Result_2>;
    dismissReport(reportId: bigint): Promise<Result>;
    execute(qJson: string): Promise<Result__1>;
    fileDispute(bountyId: bigint, reason: string): Promise<Result_5>;
    finalizeInspection(bountyId: bigint, pass: boolean, note: string): Promise<Result>;
    getApiDoc(): Promise<string>;
    getBountiesForProfile(username: string): Promise<ProfileBounties | null>;
    getBounty(bountyId: bigint): Promise<BountyDetail | null>;
    getBountyBoardStats(): Promise<BountyBoardStats>;
    getCallerProfile(): Promise<Profile | null>;
    getCallerUserRole(): Promise<UserRole>;
    getChatLatest(channelId: string, afterId: bigint | null): Promise<Array<ChatMessage>>;
    getDemoMarketCap(): Promise<bigint>;
    getEligibilityPolicy(): Promise<EligibilityPolicy>;
    getEscrowLedger(bountyId: bigint): Promise<Array<EscrowEntry>>;
    getHard(bountyId: bigint): Promise<Result>;
    getInspection(bountyId: bigint): Promise<InspectionView | null>;
    getInspectionConfig(): Promise<InspectionRules>;
    getInspectionHistory(bountyId: bigint): Promise<Array<InspectionView>>;
    getPledge(id: bigint): Promise<PledgeDetail | null>;
    getPost(id: bigint): Promise<PostView | null>;
    getProfileActivity(username: string): Promise<ProfileActivity | null>;
    getProfileByUsername(username: string): Promise<Profile | null>;
    getSettlementConfig(): Promise<SettlementConfig>;
    getUnreadNotificationCount(): Promise<bigint>;
    hideBounty(bountyId: bigint): Promise<Result>;
    hideMilestone(id: string): Promise<Result_2>;
    hideProof(bountyId: bigint, attempt: bigint): Promise<Result>;
    isCallerAdmin(): Promise<boolean>;
    isUsernameAvailable(username: string): Promise<boolean>;
    listAllTracks(): Promise<Result_8>;
    listApprovedTracks(): Promise<Array<Track>>;
    listBounties(): Promise<Array<BountyCard>>;
    listChatMessages(channelId: string, beforeId: bigint | null, limit: bigint): Promise<ChatPage>;
    listHiddenMilestones(): Promise<Array<string>>;
    listJuryQueue(): Promise<Array<JuryCase>>;
    listMilestoneOverrides(): Promise<Array<MilestoneOverrideView>>;
    listMyClaims(): Promise<Array<Claim>>;
    listMyNotifications(): Promise<Array<Notification>>;
    listMyPendingLoads(): Promise<Array<PendingLoad>>;
    listMyTracks(): Promise<Array<Track>>;
    listOpenProposals(): Promise<Array<BountyCard>>;
    listPendingTracks(): Promise<Result_8>;
    listPledgeMedia(): Promise<Array<PledgeMediaView>>;
    listPledges(): Promise<Array<PledgeView>>;
    listPosts(): Promise<Array<PostView>>;
    listReports(): Promise<Array<ReportView>>;
    markAllNotificationsRead(): Promise<bigint>;
    markNotificationRead(id: bigint): Promise<boolean>;
    postChatMessage(channelId: string, text: string): Promise<Result_7>;
    rejectBountyProof(bountyId: bigint): Promise<Result>;
    rejectTrack(id: bigint): Promise<Result_3>;
    removeBounty(bountyId: bigint): Promise<Result>;
    removeTrack(id: bigint): Promise<Result_6>;
    reopenBounty(bountyId: bigint): Promise<Result>;
    reportContent(target: ReportTarget, category: ReportCategory, details: string): Promise<Result_5>;
    resolveDispute(disputeId: bigint, note: string): Promise<Result>;
    saveCallerProfile(input: ProfileInput): Promise<Result_4>;
    schema(): Promise<string>;
    setDemoMarketCap(newMc: bigint): Promise<Result>;
    setEligibilityPolicy(policy: EligibilityPolicy): Promise<Result>;
    setInspectionConfig(rules: InspectionRules): Promise<Result>;
    setPledgeTeaser(pledgeId: bigint, teaser: PledgeMedia | null): Promise<Result_2>;
    setSettlementConfig(ledgerCanisterId: string | null, standard: string | null): Promise<Result>;
    submitBountyProof(bountyId: bigint, input: ProofInput): Promise<Result>;
    submitTrack(input: TrackInput): Promise<Result_3>;
    unhideBounty(bountyId: bigint): Promise<Result>;
    updateBounty(bountyId: bigint, input: BountyUpdateInput): Promise<Result>;
    updateMilestone(id: string, update: MilestoneUpdate): Promise<Result_2>;
    updatePledge(pledgeId: bigint, update: PledgeUpdate): Promise<Result_2>;
    updatePost(id: bigint, update: PostUpdate): Promise<Result_1>;
    withdrawProof(bountyId: bigint): Promise<Result>;
}
