mixin () {
  public query func getApiDoc() : async Text {
    "# JBBJ: THE ERECTION — Backend API

## Purpose

This backend stores public profiles, market-cap-targeted Pledges (community challenges), contributions to their reward pool (THE LOAD), completions with proof, and per-pledge activity. It also runs the Bounty Board: creator-funded Bounties with exactly one active participant at a time, a countdown, proof submission, community verification (THE INSPECTION), disputes (THE JBBJ JURY queue, admin-reviewed), admin final verification, simulated escrow with claimable payouts and refunds, moderation, and in-app notifications. It also exposes:

- a persistent community chat with isolated channels (general chat and per-challenge discussions)
- Heavenly Radio, a moderated community song library (uploads stay pending until an admin approves them)
- role-based access control (Internet Identity sign-in and user roles)
- a Data Intelligence query surface (OQL `schema` / `execute`)
- this document (`getApiDoc`)

ALL JBBJ amounts and market-cap values are SIMULATED demo integers. No real tokens move, no ledger is called, and no funds are ever released automatically by community votes.

## Authentication and identity

- Identity is always derived from the IC message `caller`. No method accepts a principal to act on behalf of, except `assignCallerUserRole`, whose `user` argument is the target of an admin action.
- Users sign in with Internet Identity. The app's frontend pins an Internet Identity derivation origin, published at `/.well-known/ii-derivation-origin` when available. An agent that already holds the user's Internet Identity authorization derives the correct per-app principal against that origin (for example `icp identity link web <name> --app <host>`). Warning: such a delegation acts with the user's full authority in this app until it expires.
- A signed-in caller derived against a different origin is a different principal from the one the frontend registered.
- Methods that require a signed-in (non-anonymous) caller: every update method below except `_internet_identity_sign_in_start`. Anonymous callers get `#err(#anonymous)` from Profile/Pledge/Bounty/Inspection/Claim/Report mutations, and `#err(#unauthorized)` from admin-only mutations.

### Registration prerequisite

- Roles: `#admin`, `#user`, `#guest`.
- Registration happens when a signed-in (non-anonymous) caller calls `_initialize_access_control()` or completes `_internet_identity_sign_in_finish()`. The app's own frontend does this on sign-in.
- The FIRST principal ever registered becomes `#admin`; every later principal becomes `#user`. Re-registering an already-registered principal is a no-op (idempotent, never changes the role).
- Anonymous callers are never registered; registration calls from the anonymous principal silently do nothing. Anonymous callers are treated as `#guest`.
- A principal that never signed in through the app's frontend is unregistered, even if it belongs to the app's owner. Direct API callers must call `_initialize_access_control()` once as a signed-in caller before any role-checked call, guarded queries included.
- Role-checked methods: `getCallerUserRole`, `isCallerAdmin`, `assignCallerUserRole`, and every admin method (`setDemoMarketCap`, `listJuryQueue`, `resolveDispute`, `finalizeInspection`, `listReports`, `dismissReport`, `hideBounty`, `unhideBounty`, `hideProof`, `removeBounty`, `setInspectionConfig`, `setEligibilityPolicy`, `setSettlementConfig`). The authorization-component methods (`getCallerUserRole`, `isCallerAdmin`, `assignCallerUserRole`) trap with `User is not registered` for an unregistered signed-in caller. The app's admin methods do not trap: any non-admin caller (unregistered, registered `#user`, or anonymous) gets `#err(#unauthorized)` from admin mutations and `[]` from `listJuryQueue` / `listReports`.
- Profile, Pledge, Bounty, voting, dispute-filing, claim, report and notification methods do not use roles: identity is the caller principal.

## Access control methods

- `_initialize_access_control() : async ()` — update. Registers the caller (see above). Idempotent; safe to retry.
- `_internet_identity_sign_in_start() : async Blob` — update. Issues a sign-in challenge for Internet Identity attribute verification (frontend sign-in flow).
- `_internet_identity_sign_in_finish() : async { #ok; #err : Error }` — update. Registers the caller (same rules) and verifies the identity attributes for the pending challenge. Registration happens even if verification returns `#err`.
- `getCallerUserRole() : async UserRole` — query. Anonymous → `#guest`.
- `isCallerAdmin() : async Bool` — query. Anonymous → `false`.
- `assignCallerUserRole(user : Principal, role : UserRole) : async ()` — update, admin only; non-admins trap with `Unauthorized: Only admins can assign user roles`. Overwrites the target's role; repeating is idempotent.

## Data Intelligence (OQL)

- `schema() : async Text` — query. OQL JSON schema of the entities the caller may read.
- `execute(qJson : Text) : async Result` — query. Runs an OQL JSON query. Invalid query JSON traps with a message starting `OQL: invalid query — `. Read-only; safe to retry.

Public entities (any caller, including anonymous):

- `profile` (PK `owner`, a principal as text): username, bio, x, youtube, tiktok, instagram, createdAt, isDemo. The avatar column is hidden.
- `pledge` (PK `id`): creator, title, description, mcTarget (null = Immediate), deadline, proofRequirements, initialPool, poolTotal, status (STORED `open` | `completed`; not resolved to `expired`), createdAt, isDemo, completedAt, mcAtCompletion, jbbjEarned, proofLink.
- `contribution` (PK `id`): pledgeId (edge to `pledge`), contributor, amount, timestamp.
- `activity` (PK `id` = append position): pledgeId (edge to `pledge`), kind (`created` | `contributed` | `completed`), actorId, amount, timestamp.
- `bounty` (PK `id`): creator, title, description, proofRequirements, bountyType, mcTarget, durationSeconds, reopenRule, loadTotal, loadReturned, status, moderation (`visible` | `hidden` | `removed`), finalOutcome (`pass` | `fail` | null), finalizedAt, createdAt, participant, attemptCount (finished attempts only), completedAt, mcAtCompletion, isDemo. Includes moderated bounties. `status` is the STORED value (see lazy resolution below).
- `bountyContribution` (PK `id`): bountyId (edge to `bounty`), contributor, amount, timestamp.
- `inspection` (PK `id`): bountyId (edge to `bounty`), attempt, participant, frozen rules (windowSeconds, thresholdBps, minVotes, disputeWindowSeconds), eligibility (`anySignedIn` | `profileRequired` | `minAccountAgeSeconds` | `contributorsOnly`) with minAccountAgeSeconds (null unless that policy), openedAt, closesAt, tallies yes / no / totalVotes, proposed (`proposedPass` | `proposedFail` | `inconclusive` | null), withdrawn, finalOutcome, finalizedAt, finalNote. Individual voter identities are NOT exposed. `proposed` is the stored value: it stays null after `closesAt` until the next write closes the window (use `getInspection` for the resolved value).
- `dispute` (PK `id`): inspectionId (edge to `inspection`), bountyId (edge to `bounty`), attempt, filer, reason, createdAt, status (`open` | `resolved`), resolutionNote, resolvedAt.
- `escrowEntry` (PK `id`): bountyId (edge to `bounty`), kind (`deposit` | `release` | `refund` | `carryOver`), account, amount, timestamp.

- `chatMessage` (PK `id`): channelId, author, authorUsername, text, createdAt. Public; soft-deleted messages are never returned. Filter on `channelId` to isolate one conversation.
- `track` (PK `id`): approved radio tracks only — title, artist, mimeType, sizeBytes, uploader, uploaderUsername, createdAt, reviewedAt. The audio reference is not exposed.

Restricted entities (controllers read all rows):

- `trackSubmission` (PK `id`): radio tracks of every status (title, artist, mimeType, sizeBytes, uploader, uploaderUsername, status `pending` | `approved` | `rejected`, permissionConfirmed, createdAt, reviewedAt). A signed-in caller sees only their own submissions; an admin sees all. Anonymous callers cannot read it (use `track` for the public approved library).

- `claim` (PK `id`): owner, bountyId (edge to `bounty`), bountyTitle, kind (`reward` | `refund`), amount, status (`claimable` | `claimed`), createdAt, claimedAt. A signed-in caller sees only their own claims; an admin sees all.
- `notification` (PK `id`): recipient, kind, bountyId, claimId, message, read, createdAt. A signed-in caller sees only their own; an admin sees all.
- `pendingLoad` (PK `id`): creator, title, description, proofRequirements, bountyType (`immediate` | `mcTriggered`), mcTarget, durationSeconds, minLoad, fundingStatus (always `awaitingVerifiedFunding`), createdAt. LOAD ME UP items only (see `createLoadMeUp`). A signed-in caller sees only their own rows; an admin sees all; anonymous callers cannot read it.
- `report` (PK `id`): reporter, targetKind (`bounty` | `proof`), bountyId (edge to `bounty`), attempt (null for bounty reports), category, details, createdAt, status (`open` | `dismissed` | `actioned`), resolvedAt, resolution. Admins only; other signed-in callers get no rows. Anonymous callers cannot read restricted entities.

## Profiles and Pledges

Mutations require a signed-in caller (`#err(#anonymous)` otherwise).

- `getCallerProfile() : async ?Profile` — query. `null` when the caller has no profile.
- `saveCallerProfile(input : ProfileInput) : async Result<Profile, ProfileError>` — update. Creates or overwrites the caller's profile. Usernames are unique case-insensitively. Errors: `#anonymous`, `#invalidUsername(Text)`, `#usernameTaken`. Retry-safe.
- `getProfileByUsername(username : Text) : async ?Profile` — query, case-insensitive.
- `isUsernameAvailable(username : Text) : async Bool` — query; a name the caller already owns counts as available to that caller.
- `createPledge(input : PledgeInput) : async Result<Nat, PledgeError>` — update; requires a profile (`#profileRequired`). `mcTarget = null` means Immediate. `deadline` in ns. Invalid fields → `#invalidInput(Text)`. NOT idempotent.
- `contributeToPledge(pledgeId : Nat, amount : Nat) : async Result<(), PledgeError>` — update. Errors: `#anonymous`, `#notFound`, `#notOpen`, `#invalidAmount`. NOT idempotent: re-read `getPledge` before retrying.
- `completePledge(pledgeId : Nat, input : CompletionInput) : async Result<(), PledgeError>` — creator only (`#notCreator`), open only (`#notOpen`). A repeat returns `#notOpen`.
- `listPledges() : async [PledgeView]`, `getPledge(id : Nat) : async ?PledgeDetail`, `getProfileActivity(username : Text) : async ?ProfileActivity` (`bounties` is always empty — use `getBountiesForProfile`), `getDemoMarketCap() : async Nat` — queries.
- Pledge `#expired` is never stored: views resolve it when `deadline` passed without completion.

## Bounty Board

A Bounty is a challenge posted by a creator with THE LOAD (simulated JBBJ) that anyone can grow. Exactly one participant at a time accepts it (GET HARD), completes it within a countdown and submits proof, which then goes to THE INSPECTION.

### Authorization
- Every Bounty mutation requires a signed-in caller (`#err(#anonymous)`).
- `createBounty`, `addToTheLoad`, `getHard` also require a profile (`#err(#profileRequired)`).
- Creator only (`#unauthorized` otherwise): `updateBounty`, `cancelBounty`, `reopenBounty`.
- Current participant only: `submitBountyProof`, `withdrawProof`.
- `getHard`: the creator receives `#unauthorized`.
- `setDemoMarketCap`: admin only.
- Any action on a bounty whose moderation is not `visible` returns `#err(#moderated)`.
- Queries are public, including anonymous.

### Methods
- `createBounty(input : BountyInput) : async Result<Nat, BountyError>` — non-blank `title`, `description`, `proofRequirements`; `durationSeconds` 3600..7776000; for `#mcTriggered` a `mcTarget` > 0 (stored as null for `#immediate`). `initialLoad` > 0 records a first contribution and escrow deposit by the creator. NOT idempotent.
- `updateBounty(bountyId, input : BountyUpdateInput)` — only while `#open` with no participant. Retry-safe.
- `cancelBounty(bountyId)` — allowed when `#open` with no participant, or `#wentSoft` with escrow still held (`loadReturned = false`). Sets `#cancelled`, `loadReturned = true` and turns every contributor's total into a claimable refund. A repeat returns `#invalidState`.
- `addToTheLoad(bountyId, amount : Nat)` — ADD TO THE LOAD. `amount` = 0 → `#invalidAmount`. Rejected (`#invalidState`) once `#completed`, `#cancelled` or `loadReturned`. Records a contribution and an escrow `deposit`. NOT idempotent: re-read `getBounty` before retrying.
- `getHard(bountyId)` — GET HARD, only when `#open` with no participant (`#invalidState` otherwise, including a duplicate call). Freezes the current rules into the attempt (`frozenRules`). `#immediate` starts the countdown at once (`#active`); `#mcTriggered` starts `#active` if the demo MC already >= `mcTarget` (CLIMAX REACHED), otherwise `#awaitingClimax`.
- `submitBountyProof(bountyId, input : ProofInput)` — only while `#active` and not after the deadline. `ProofInput = { text; links : [Text]; media : [ProofMedia] }`; at least one of written text, link or media is required; text <= 5000 chars; at most 10 links (each a full `http://`/`https://` URL, >= 12 chars) and 10 media items (`{ kind = #video | #photo; blob }`). Moves to `#inInspection` and opens THE INSPECTION with the current inspection rules and eligibility policy frozen onto it. A repeat returns `#invalidState`.
- `withdrawProof(bountyId)` — participant only, only in `#inInspection` and only before the first vote and before the window closes (`#invalidState(\"Proof is final once the first vote is cast\")`). Marks the inspection withdrawn and returns the bounty to `#active` with the proof cleared; if the deadline already passed the attempt immediately goes WENT SOFT.
- `approveBountyProof(bountyId)`, `rejectBountyProof(bountyId)` — superseded; always return `#err(#invalidState(\"Superseded: proof is verified through THE INSPECTION and admin finalization\"))`.
- `reopenBounty(bountyId)` — only when `#wentSoft`, escrow still held and the last attempt's frozen rule is `#creatorMayReopen`. Back to `#open`; escrow carries over.
- `setDemoMarketCap(newMc : Nat)` — admin only. Sets the shared demo market cap (same value as `getDemoMarketCap`). Every `#awaitingClimax` bounty with `mcTarget <= newMc` becomes `#active`. Retry-safe.
- `listBounties() : async [BountyCard]` — newest first, statuses resolved at read time. Hidden and removed bounties are omitted. Each card carries `moderation` (`#visible` | `#hidden` | `#removed`) and `finalOutcome` (`?#pass` | `?#fail`, null until admin finalization) from the stored bounty.
- `getBounty(bountyId) : async ?BountyDetail` — `null` for unknown ids. Returns moderated bounties too (check `moderation`), with `finalOutcome`, `finalizedAt`, current attempt, `frozenRules`, attempt history, contributions and contributor totals. Hidden proofs carry `proof.hidden = true`.
- `getBountyBoardStats() : async BountyBoardStats` — visible bounties only; `activeAttempts` counts `#awaitingClimax`, `#active`, `#proofSubmitted`, `#inInspection`, `#awaitingFinalization`, `#disputed`.
- `getBountiesForProfile(username : Text) : async ?ProfileBounties` — visible bounties only.

### Statuses and lifecycle
- `#open` → `getHard` → `#awaitingClimax` or `#active` → `submitBountyProof` → `#inInspection` → (window closes) → `#awaitingFinalization` → optionally `fileDispute` → `#disputed` → (all disputes resolved) → `#awaitingFinalization` → `finalizeInspection` → `#completed` (pass) or attempt WENT SOFT (fail).
- An `#active` attempt whose deadline passes without proof goes WENT SOFT. Proof submitted before the deadline stops the clock.
- When an attempt goes WENT SOFT (expiry or failed final verification), the participant is cleared and the frozen reopen rule applies: `#autoReopen` → `#open` immediately (escrow carries over); `#creatorMayReopen` → `#wentSoft` until `reopenBounty` or `cancelBounty` (escrow held); `#noReopen` → `#wentSoft` permanently and every contributor gets a claimable refund (`loadReturned = true`).
- `#completed` and `#cancelled` are terminal. Completed bounties are permanent historical markers.
- `#proofSubmitted` is a legacy status no longer entered by new submissions.

## THE INSPECTION (community verification)

Community members review proof and vote SATISFIED ✓ (`true`) or NOT SATISFIED ✗ (`false`). The vote produces only a PROPOSED result; it never releases funds. Final verification is always an admin action (`finalizeInspection`), never automatic.

- Rules are frozen per inspection when it opens: `windowSeconds` (default 172800 = 48h), `approvalBps` (default 7000 = 70%), `minVotes` (default 3), `disputeWindowSeconds` (default 86400 = 24h, starting at `closesAt`).
- Proposed result when the window closes: fewer than `minVotes` votes → `#inconclusive`; otherwise `yes * 10000 / total >= approvalBps` → `#proposedPass`, else `#proposedFail`.
- Eligibility (frozen per inspection, modular): the creator and the participant can never vote. Policies: `#anySignedIn`; `#profileRequired` (default); `#minAccountAgeSeconds(n)` (profile created at least n seconds ago); `#contributorsOnly` (has contributed to this bounty's LOAD).
- `castVote(bountyId : Nat, satisfied : Bool) : async Result<(), BountyError>` — one vote per account per inspection, final (no change). Errors: `#anonymous`, `#notFound`, `#moderated`, `#invalidState(\"THE INSPECTION is not open\")`, `#alreadyVoted` (a retry after success returns this — harmless), `#notEligible(Text)` with a human-readable reason.
- `canCallerVote(bountyId : Nat) : async VoteStatus` — query; `{ eligible; reason; myVote : ?Bool }`. Anonymous → not eligible.
- `getInspection(bountyId : Nat) : async ?InspectionView` — query; the latest inspection for the bounty (`null` if none). Includes yes/no/totalVotes, current `approvalBps` (basis points), `closesAt`, `disputeClosesAt`, `isOpen`, `proposed` (computed at read time once the window has closed), `withdrawn`, its disputes and final outcome. No per-voter identities.
- `getInspectionHistory(bountyId : Nat) : async [InspectionView]` — query; every inspection for the bounty, oldest first.

## Disputes and THE JBBJ JURY

THE JBBJ JURY is a future dispute-resolution mechanism; today disputes go to an admin review queue.

- `fileDispute(bountyId : Nat, reason : Text) : async Result<Nat, BountyError>` — returns the dispute id. Only the participant, the creator or a contributor to the bounty (`#unauthorized` otherwise). Requires a non-blank reason. Only after the voting window closed and before `disputeClosesAt`, while the bounty is `#awaitingFinalization` or `#disputed` and not finalized. One open dispute per filer per inspection. Moves the bounty to `#disputed`. Errors: `#anonymous`, `#invalidInput`, `#notFound`, `#moderated`, `#unauthorized`, `#invalidState(Text)`. A duplicate returns `#invalidState`.
- `listJuryQueue() : async [JuryCase]` — query, admin only (`[]` for non-admins). Open disputes with bounty title and inspection view.
- `resolveDispute(disputeId : Nat, note : Text) : async Result<(), BountyError>` — admin only. Marks the dispute resolved with the note; when no open dispute remains the bounty returns to `#awaitingFinalization`. A repeat returns `#invalidState`. Resolving does not decide the outcome.

## Final verification

- `finalizeInspection(bountyId : Nat, pass : Bool, note : Text) : async Result<(), BountyError>` — admin only; the ONLY path that releases or refunds escrow. Requires the voting window closed, the proof not withdrawn, no open disputes, the bounty `#awaitingFinalization`, and not already finalized (a repeat returns `#invalidState(\"This inspection is already finalized\")`). The admin may decide against the proposed result. Blank `note` is stored as null.
  - `pass = true`: FINISHED ✓ THE LOAD HAS BEEN RELEASED 💦. Bounty `#completed` with `completedAt`, `mcAtCompletion`, `finalOutcome = #pass`; if `loadTotal > 0` an escrow `release` entry and a claimable `#reward` claim of `loadTotal` for the participant.
  - `pass = false`: WENT SOFT 💀; the frozen reopen rule applies (see lifecycle). `finalOutcome = #fail` unless the bounty auto-reopened.

## Escrow and claims (simulated)

- `getEscrowLedger(bountyId : Nat) : async [EscrowEntry]` — query, public. Entries oldest first: `#deposit` (ADD TO THE LOAD), `#release` (reward on pass), `#refund` (per contributor), `#carryOver` (escrow kept for a reopened bounty; does not change the balance).
- `listMyClaims() : async [Claim]` — query; the caller's claims, newest first. Anonymous → `[]`.
- `claimPayout(claimId : Nat) : async Result<Claim, BountyError>` — owner only. Pays a claim exactly once: it is marked `#claimed` before settlement, so a repeat or concurrent call returns `#err(#alreadyClaimed)` and never pays twice. Errors: `#anonymous`, `#notFound`, `#unauthorized`, `#alreadyClaimed`. Settlement is simulated: no tokens move; the claimed record is the receipt.
- Refunds are created at most once per bounty (only while escrow still holds funds).

## Moderation

- `reportContent(target : ReportTarget, category : ReportCategory, details : Text) : async Result<Nat, BountyError>` — any signed-in caller. `target = #bounty(id)` or `#proof({ bountyId; attempt })` (attempt = history index; the current attempt is index `attempts.size()`; the proof must exist). Categories: `#dangerous`, `#illegal`, `#nonConsensual`, `#abusive`, `#other`. `details` <= 1000 chars. Errors: `#anonymous`, `#invalidInput`, `#notFound`. NOT idempotent.
- `listReports() : async [ReportView]` — query, admin only (`[]` for non-admins), newest first.
- `dismissReport(reportId : Nat)` — admin; `#invalidState` if already resolved.
- `hideBounty(bountyId)` / `unhideBounty(bountyId)` — admin; sets moderation `#hidden` / `#visible` (no-op success if already in that state; `#invalidState` for a removed bounty). Hiding marks the bounty's open reports actioned.
- `hideProof(bountyId : Nat, attempt : Nat)` — admin; sets `proof.hidden = true` (idempotent) and actions matching reports.
- `removeBounty(bountyId)` — admin; moderation `#removed` (terminal; a repeat returns `#invalidState`). Any running attempt is archived as WENT SOFT. Unless the bounty was `#completed`, it becomes `#cancelled`, `loadReturned = true`, and every contributor gets a claimable refund.
- Creator and participant are notified of moderation actions. There are no moderation appeals.

## Notifications

In-app only. Kinds: `#contributionReceived`, `#bountyAccepted`, `#climaxReached`, `#deadlineSoon` (less than 24h left, once per attempt), `#proofSubmitted`, `#inspectionOpened`, `#verificationResult`, `#disputeFiled`, `#disputeResolved`, `#claimAvailable`, `#moderationAction`.

- `listMyNotifications() : async [Notification]` — query, caller's own, newest first.
- `getUnreadNotificationCount() : async Nat` — query.
- `markNotificationRead(id : Nat) : async Bool` — `true` if the notification is the caller's (idempotent), `false` for unknown or someone else's.
- `markAllNotificationsRead() : async Nat` — returns how many were newly marked read; a repeat returns 0.

## Settings

- `getInspectionConfig() : async InspectionRules` — query, public.
- `setInspectionConfig(rules : InspectionRules)` — admin. `windowSeconds` >= 3600, `approvalBps` 5001..10000, `minVotes` >= 1, `disputeWindowSeconds` >= 3600 (`#invalidInput(Text)` otherwise). Applies only to inspections opened afterwards. Retry-safe.
- `getEligibilityPolicy() : async EligibilityPolicy` / `setEligibilityPolicy(policy)` — public query / admin update. Applies to inspections opened afterwards. Retry-safe.
- `getSettlementConfig() : async SettlementConfig` — query, public. `{ ledgerCanisterId : ?Text; standard : ?Text; verificationStatus = #unverified; realSettlementEnabled = false }`.
- `setSettlementConfig(ledgerCanisterId : ?Text, standard : ?Text)` — admin. Records a CANDIDATE JBBJ ledger only. The id must look like a textual principal (`#invalidInput` otherwise); blank values are stored as null; `standard` <= 32 chars. Always resets `verificationStatus` to `#unverified` and `realSettlementEnabled` to `false`. The ledger is never called; settlement stays simulated. Retry-safe.

## Community Chat

Persistent chat split into isolated channels. Channels are implicit: a channel exists once its first message is posted. Messages in one channel are never returned for another.

### Channel ids
- `channelId : Text` must be 1..64 characters from `a-z`, `0-9`, `-`, `_` (lowercase only). Any other id makes `postChatMessage` return `#err(#invalidChannel)`.
- Reading a channel nobody has posted to returns an empty page / empty array (no error).
- Convention used by the app: `general` for the community chat and a per-challenge id (for example `bounty-<id>`) for challenge discussions. Conventions are not enforced by the backend.

### Methods
- `postChatMessage(channelId : Text, text : Text) : async Result<ChatMessage, ChatError>` — update. Requires a signed-in (non-anonymous) caller WITH a saved profile; it does not use roles, so no registration call is needed. The author's username is snapshotted from the profile at post time. `text` is trimmed (spaces, tabs, newlines); empty → `#emptyMessage`, longer than 500 characters → `#messageTooLong`. Errors: `#anonymous`, `#profileRequired`, `#invalidChannel`, `#emptyMessage`, `#messageTooLong`, `#tooFast`, `#rateLimited`, `#duplicate`.
- `listChatMessages(channelId : Text, beforeId : ?Nat, limit : Nat) : async ChatPage` — query, anonymous allowed. Returns the NEWEST `limit` non-deleted messages whose `id < beforeId` (all messages when `beforeId` is null), ordered OLDEST-FIRST (ascending id), plus `hasMore` = true when older messages still exist. `limit` is capped at 50. To load older history pass the `id` of the first (oldest) message you hold as `beforeId`. A `limit` of 0 returns no messages.
- `getChatLatest(channelId : Text, afterId : ?Nat) : async [ChatMessage]` — query, anonymous allowed. Returns non-deleted messages with `id > afterId`, OLDEST-FIRST, at most 50 (the first 50 after the cursor, so a client that advances its cursor to the last returned id never skips a message). With `afterId = null` it returns the newest 50, oldest-first.
- `deleteChatMessage(channelId : Text, messageId : Nat) : async Result<(), ChatError>` — update, admin only (see below). Soft delete: the message disappears from `listChatMessages`, `getChatLatest` and the OQL `chatMessage` entity. The `channelId` must match the message's channel, otherwise `#err(#notFound)`; unknown ids → `#err(#notFound)`. Repeating the call succeeds again (idempotent).

### Types
- `ChatMessage = { id : Nat; channelId : Text; author : Principal; authorUsername : Text; text : Text; createdAt : Int (ns); deleted : Bool }`. Ids are global, strictly increasing across all channels (ids within one channel have gaps). Returned messages always have `deleted = false`.
- `ChatPage = { messages : [ChatMessage]; hasMore : Bool }`.
- `ChatError`: `#anonymous`, `#profileRequired`, `#invalidChannel`, `#emptyMessage`, `#messageTooLong`, `#tooFast`, `#rateLimited`, `#duplicate`, `#notFound`, `#notAdmin`.

### Rate limit and duplicate rules (per author, across all channels)
- `#tooFast`: fewer than 2 seconds since the author's previous accepted post.
- `#duplicate`: the trimmed text is identical to the author's previous accepted post and it was less than 30 seconds ago.
- `#rateLimited`: 10 accepted posts already within the current rolling 60-second window.
- Rejected posts do not count toward the limits and are not stored.

### Polling and retry safety
- Initial load: `listChatMessages(channel, null, 50)`. Live updates: poll `getChatLatest(channel, ?lastSeenId)` every few seconds and append the result; keep the highest id seen as the cursor. Queries never mutate state.
- `postChatMessage` is NOT idempotent: a retry after an ambiguous failure can post twice (a quick identical retry within 30 seconds is stopped by `#duplicate`/`#tooFast`). Re-read with `getChatLatest` before retrying.

## Heavenly Radio

Community song library. Uploaded audio is stored through the platform object-storage mixin (`ExternalBlob` reference); the track record holds only the reference and metadata, so listing tracks never loads the audio bytes. Upload the file with the storage client first, then call `submitTrack` with the resulting reference.

### Lifecycle
- `#pending` → `approveTrack` → `#approved` (public) or `rejectTrack` → `#rejected`.
- New submissions are always `#pending`; only `#approved` tracks appear in `listApprovedTracks`.
- Approve and reject can be applied to a track in any status (an approved track can later be rejected, a rejected one approved); `reviewedAt` is set to the time of the latest review. `removeTrack` deletes the track record in any status.

### Methods
- `submitTrack(input : TrackInput) : async Result<Track, RadioError>` — update. Requires a signed-in caller WITH a saved profile (no role registration needed). `TrackInput = { title : Text; artist : Text; audio : ExternalBlob; mimeType : Text; sizeBytes : Nat; permissionConfirmed : Bool }`. Validation, in order: `#anonymous`, `#profileRequired`, `#invalidTitle` / `#invalidArtist` (trimmed, 1..100 characters), `#permissionRequired` (the uploader must confirm they have permission to share the audio), `#unsupportedType`, `#tooLarge`, `#tooManyPending` (at most 5 pending tracks per uploader). Allowed MIME types (case-insensitive, stored lowercased): `audio/mpeg`, `audio/mp3`, `audio/mp4`, `audio/aac`, `audio/x-m4a`, `audio/ogg`, `audio/wav`, `audio/x-wav`, `audio/webm`, `audio/flac`. Maximum size 15 MB (15728640 bytes) as declared in `sizeBytes`; the client must report the true size. Returns the created `#pending` track. NOT idempotent: every successful call creates another track.
- `listApprovedTracks() : async [Track]` — query, anonymous allowed. Approved tracks, newest first.
- `listMyTracks() : async [Track]` — query. The caller's own tracks of every status, newest first. Anonymous callers get `[]`.
- `listPendingTracks() : async Result<[Track], RadioError>` — query, admin only. Pending tracks, newest first.
- `listAllTracks() : async Result<[Track], RadioError>` — query, admin only. Tracks of every status, newest first.
- `approveTrack(id : Nat) : async Result<Track, RadioError>` — update, admin only. Sets `#approved`. Repeating is safe (idempotent apart from refreshing `reviewedAt`). Unknown id → `#err(#notFound)`.
- `rejectTrack(id : Nat) : async Result<Track, RadioError>` — update, admin only. Sets `#rejected`. Same repeat behavior.
- `removeTrack(id : Nat) : async Result<(), RadioError>` — update, admin only. Permanently removes the record; a repeat returns `#err(#notFound)`. The stored audio blob is not deleted by the backend.

### Types
- `Track = { id : Nat; title : Text; artist : Text; audio : ExternalBlob; mimeType : Text; sizeBytes : Nat; uploader : Principal; uploaderUsername : Text; status : #pending | #approved | #rejected; permissionConfirmed : Bool; createdAt : Int (ns); reviewedAt : ?Int (ns) }`.
- `RadioError`: `#anonymous`, `#profileRequired`, `#invalidTitle`, `#invalidArtist`, `#permissionRequired`, `#unsupportedType`, `#tooLarge`, `#tooManyPending`, `#notFound`, `#notAdmin`.
- Pending and rejected tracks are only returned to their uploader (`listMyTracks`) and to admins (`listPendingTracks`, `listAllTracks`). Note that `Track.audio` of a pending track is a reference a client could fetch if it knows it; do not treat pending audio as secret.

### Chat and Radio authorization summary
- Anonymous: may call `listChatMessages`, `getChatLatest`, `listApprovedTracks`; `listMyTracks` returns `[]`; all posting / submitting methods return `#err(#anonymous)`; admin methods return `#err(#notAdmin)`.
- Signed in WITHOUT a saved profile: `#err(#profileRequired)` from `postChatMessage` and `submitTrack`. Save a profile first with `saveCallerProfile`.
- Admin: `deleteChatMessage`, `listPendingTracks`, `listAllTracks`, `approveTrack`, `rejectTrack`, `removeTrack`. The admin check does NOT trap: an unregistered, anonymous or non-admin caller simply receives `#err(#notAdmin)`. Admin status comes from the access-control role (the first registered principal; see Registration prerequisite).

## Content publishing (admin-managed timeline content)

Lets the admin publish Posts (memes, images, GIFs, videos, links) onto the timeline next to Challenges, edit or delete any Challenge (Pledge) or Post including the original demo/seed ones, and hide or retitle the hardcoded frontend milestones. Nothing is deleted automatically; every removal is an explicit admin call.

### Authorization
- Content mutations are admin only (except `setPledgeTeaser`, which the pledge creator may also call): `createPost`, `updatePost`, `deletePost`, `updatePledge`, `deletePledge`, `hideMilestone`, `updateMilestone`. Anonymous, unregistered and non-admin callers get `#err(#unauthorized)` (no trap). Admin status comes from the access-control role (see Registration prerequisite).
- Content queries are public, including anonymous: `listPosts`, `getPost`, `listHiddenMilestones`, `listMilestoneOverrides`, `listPledgeMedia`.

### Units and encodings
- Market-cap values (`mcSnapshot`, `mcOverride`, `mc`, `mcTarget`) are WHOLE USD as `Nat`, at most 1000000000000000; larger values return `#invalid(\"... is out of range\")`.
- `createdAt` / `updatedAt` are `Int` NANOSECONDS since the Unix epoch, set by the backend.
- `mediaKind` of a Post is a variant `#image | #gif | #video | #embedLink | #link`. A Challenge's admin media uses a Text `mediaKind` that must be one of `\"image\"`, `\"video\"`, `\"gif\"`, `\"embedLink\"`, `\"link\"`.
- Uploaded files are object-storage `ExternalBlob` references (upload with the platform storage client first, then pass the reference as `media`). Optional values are Candid `opt`.

### Media and links
- A Post needs `media` or a non-blank `link` (otherwise `#invalid(\"A post needs media or a link\")`). `#embedLink` and `#link` posts require a non-blank `link`. Links are trimmed, blank becomes null, at most 2000 characters. Direct video storage is optional: an external video link with `#embedLink` is the reliable path, and the backend does not validate or fetch the URL.
- `title` is required (trimmed, 1..120 characters); `description` may be empty (at most 2000 characters).

### Methods
- `createPost(input : PostInput) : async Result<PostView, ContentError>` — admin. `PostInput = { title; description; mediaKind; media : ?ExternalBlob; link : ?Text; mcSnapshot : Nat; mcOverride : ?Nat }`. `mcSnapshot` is the verified live market cap the client captured at publish time; `mcOverride` is the optional admin placement. Effective placement `mc = mcOverride` if present, else `mcSnapshot`. NOT idempotent: every successful call creates another post with a new id.
- `updatePost(id : Nat, update : PostUpdate) : async Result<PostView, ContentError>` — admin. `PostUpdate = { title; description; newMedia : ?{ mediaKind; media; link }; mcOverride : ?Nat }`. `newMedia = null` keeps the current media; otherwise media and link are replaced together. `mcOverride` is applied as given (`null` clears the override, so placement returns to `mcSnapshot`). `mcSnapshot` and `createdAt` never change; `updatedAt` is refreshed. Unknown id → `#notFound`. Retry-safe.
- `deletePost(id : Nat) : async Result<(), ContentError>` — admin. Removes the post permanently. A repeat returns `#err(#notFound)`. Ids are not reused.
- `updatePledge(pledgeId : Nat, update : PledgeUpdate) : async Result<(), ContentError>` — admin. `PledgeUpdate = { title; description; mcTarget : ?Nat; newMedia : ?{ media : ?ExternalBlob; mediaKind : Text; link : ?Text } }`. Edits any Challenge, including demo ones; `mcTarget = null` means Immediate. `newMedia = null` keeps the current admin media; otherwise media must have a blob or a link. Other pledge fields (creator, pool, status, completion) are untouched. Unknown id → `#notFound`. Retry-safe.
- `deletePledge(pledgeId : Nat) : async Result<(), ContentError>` — admin. Permanently removes the Challenge together with its contributions, its activity entries and its admin media. A repeat returns `#err(#notFound)`. Delete persistence: the removal is stored state, ids are never reused, and no endpoint or timer re-creates a deleted seed/demo Challenge, so it does not come back after a refresh or upgrade.
- `hideMilestone(id : Text) : async Result<(), ContentError>` — admin. Adds the hardcoded frontend milestone id (trimmed, 1..100 characters) to the permanent hidden set. Idempotent. There is no unhide or restore endpoint; hidden milestones never return.
- `updateMilestone(id : Text, update : MilestoneUpdate) : async Result<(), ContentError>` — admin. `MilestoneUpdate = { title : ?Text; description : ?Text; mcTarget : ?Nat }`; a null field keeps the hardcoded value. A given `title` must be non-blank (max 120 characters). The override REPLACES any earlier override of that milestone as a whole (fields you omit are not merged). Retry-safe.
- `listPosts() : async [PostView]` — query. Every post, oldest id first. `PostView` = the stored post plus `mc` (effective placement).
- `getPost(id : Nat) : async ?PostView` — query. `null` for unknown or deleted ids.
- `listHiddenMilestones() : async [Text]` — query. Ids of hidden hardcoded milestones; the client must not render them.
- `listMilestoneOverrides() : async [{ id : Text; title : ?Text; description : ?Text; mcTarget : ?Nat }]` — query.
- `listPledgeMedia() : async [{ pledgeId : Nat; media : ?ExternalBlob; mediaKind : Text; link : ?Text }]` — query. Admin-attached media for Challenges, which the client shows on the card in place of or before proof media.

### Errors
- `ContentError`: `#unauthorized` (caller is not admin), `#notFound` (unknown post or pledge id, or deleting twice), `#invalid(Text)` (human-readable validation message, not a discriminator).
- Limits: title 120 characters, description and link 2000 characters, milestone id 100 characters, market-cap values 1000000000000000.
- Content mutations never trap for caller reasons; traps roll back entirely.

### OQL entities for content (public)
- `post` (PK `id`): creator, title, description, mediaKind (`image` | `gif` | `video` | `embedLink` | `link`), link, mcSnapshot, mcOverride, mc, createdAt, updatedAt. The media blob is not exposed.
- `hiddenMilestone` (PK `id`): hidden hardcoded milestone ids.
- `milestoneOverride` (PK `id`): title, description, mcTarget (null = keep hardcoded).
- `pledgeMedia` (PK `pledgeId`, edge to `pledge`): mediaKind, link. The blob is not exposed.

## Challenge teasers, proposals and LOAD ME UP

No real JBBJ is moved: none of these methods records a load, contribution, escrow entry or ledger transaction.

### Teaser media (creator or admin)
- `createPledgeWithTeaser(input : PledgeInput, teaser : ?PledgeMedia) : async Result<Nat, PledgeError>` — same rules as `createPledge` plus an optional teaser (`PledgeMedia = { media : ?ExternalBlob; mediaKind : Text; link : ?Text }`, `mediaKind` one of image, video, gif, embedLink, link). An invalid teaser returns `#err(#invalidInput(Text))` and nothing is stored. The teaser is read through `listPledgeMedia`. NOT idempotent. `createPledge` is unchanged.
- `setPledgeTeaser(pledgeId : Nat, teaser : ?PledgeMedia) : async Result<(), ContentError>` — callable by the pledge creator or an admin; anyone else, including anonymous, gets `#err(#unauthorized)`. `?media` sets or replaces, `null` removes. Unknown pledge → `#notFound`. Invalid media → `#invalid(Text)`. Retry-safe.

### WHO'S HARD ENOUGH? proposals
- `createProposal(input : ProposalInput) : async Result<Nat, BountyError>` — requires a profile. `ProposalInput = { title; description; proofRequirements; mcTarget : ?Nat; durationSeconds }`; `mcTarget = null` means Immediate, otherwise the target must be > 0. Same validation as `createBounty` (non-blank text, duration 3600..7776000). Creates an open Bounty with `loadTotal = 0`. NOT idempotent.
- `listOpenProposals() : async [BountyCard]` — query. Visible Bounties that are `#open` with no participant, newest first; each card has `creatorProfile`. LOAD ME UP items are never included.
- `acceptProposal(bountyId : Nat) : async Result<Nat, BountyError>` — requires a profile; the proposer gets `#unauthorized`. On first success the caller becomes the participant (GET HARD rules, without notifications) and a new timeline Pledge is created for the caller from the proposal (title, description, target, proof requirements, deadline = now + duration, no pool); the new pledge id is returned. A second accept returns `#err(#invalidState(...already been accepted))` and creates nothing. Both steps are one atomic message.

### LOAD ME UP
- `createLoadMeUp(input : LoadMeUpInput) : async Result<Nat, BountyError>` — requires a profile. `LoadMeUpInput` is a `ProposalInput` plus `minLoad : Nat` (> 0, else `#invalidAmount`). Stores a `PendingLoad` with `fundingStatus = #awaitingVerifiedFunding`. It is never funded, never listed in `listOpenProposals`, never on the timeline, and no Bounty is created. NOT idempotent.
- `listMyPendingLoads() : async [PendingLoad]` — query. The caller's own pending items, newest first; empty for anonymous callers. Also readable through the OQL `pendingLoad` entity (owner or admin only).
- Errors for the proposal and LOAD ME UP mutations are `BountyError` variants: anonymous callers get `#anonymous`, callers without a profile `#profileRequired`, bad fields `#invalidInput(Text)`. `minLoad = 0` returns `#invalidAmount`. `acceptProposal` on an unknown bounty returns `#notFound`, on a moderated one `#moderated`, and on one that is not open with no participant `#invalidState`.

## `getApiDoc() : async Text` — query
Returns this static Markdown document.

## Units, encodings and polling

- Timestamps are `Int` NANOSECONDS since the Unix epoch. `durationSeconds`, `windowSeconds`, `disputeWindowSeconds`, `minAccountAgeSeconds` are SECONDS.
- `approvalBps` is basis points (10000 = 100%; 7000 = 70%).
- JBBJ amounts and market caps are simulated `Nat` integers.
- Principals are standard IC principals; enums are Candid variants; optional values are Candid `opt`.
- `avatar`, `proofMedia` and proof `media[].blob` are object-storage `ExternalBlob` references uploaded through the platform storage mixin.
- Lazy resolution: there are no timers. Deadline expiry and inspection window closing are computed at read time by queries (`listBounties`, `getBounty`, `getInspection`), but are only persisted — with their escrow effects, `#verificationResult` and `#deadlineSoon` notifications — by the next write (any Bounty mutation, `castVote`, `fileDispute`, `finalizeInspection`). OQL tables show stored values, which can lag.
- Polling: poll `getBounty` / `getInspection` every few seconds while a countdown, inspection or review is running, and `getUnreadNotificationCount` for notifications. Use `currentDeadline`, `closesAt` and `disputeClosesAt` for local countdowns.

## Retry safety and errors

- Queries never mutate state.
- NOT idempotent (each call creates another record): `createPledge`, `createPledgeWithTeaser`, `contributeToPledge`, `createBounty`, `createProposal`, `createLoadMeUp`, `addToTheLoad`, `reportContent`. After an ambiguous failure, re-read before retrying.
- Safe to repeat: `saveCallerProfile`, `updateBounty`, `setDemoMarketCap`, settings setters, `markNotificationRead`, `markAllNotificationsRead`, `hideBounty`, `unhideBounty`, `hideProof`, `setPledgeTeaser`, `_initialize_access_control`.
- Repeat returns an error with no extra effect: `castVote` (`#alreadyVoted`), `claimPayout` (`#alreadyClaimed`), `acceptProposal` (`#invalidState`, no second pledge), `finalizeInspection`, `resolveDispute`, `dismissReport`, `removeBounty`, `fileDispute`, and Bounty transitions (`#invalidState`).
- `BountyError` (used by Bounty, Inspection, Dispute, Claim, Moderation and Settings methods): `#anonymous`, `#notFound`, `#unauthorized`, `#profileRequired`, `#invalidAmount`, `#invalidInput(Text)`, `#invalidState(Text)`, `#alreadyClaimed`, `#alreadyVoted`, `#notEligible(Text)`, `#moderated`. Text payloads are human-readable, not discriminators.
- Business errors are `#err` variants; traps (e.g. `User is not registered`) roll back entirely and surface as a canister reject carrying the trap message.

## Gotchas

- Community votes never release funds; only admin `finalizeInspection` does, and only as simulated claimable balances.
- Editing a bounty never changes a running attempt or an open inspection: both use frozen rules.
- `attemptCount` on cards counts all attempts including the current one; the OQL `attemptCount` column counts finished attempts only.
- `getProfileActivity(...).bounties` stays empty; use `getBountiesForProfile`.
"
  };
};
