import Map "mo:core/Map";
import List "mo:core/List";
import Principal "mo:core/Principal";
import AccessControl "mo:caffeineai-authorization/access-control";
import MixinAuthorization "mo:caffeineai-authorization/MixinAuthorization";
import MixinObjectStorage "mo:caffeineai-object-storage/Mixin";
import OQL "mo:caffeineai-oql";
import Expose "mo:caffeineai-oql/Expose";
import Entity "mo:caffeineai-oql/Entity";
import MapEntity "mo:caffeineai-oql/MapEntity";
import ListEntity "mo:caffeineai-oql/ListEntity";
import RecordValue "mo:caffeineai-oql/RecordValue";
import NatValue "mo:caffeineai-oql/NatValue";
import IntValue "mo:caffeineai-oql/IntValue";
import TextValue "mo:caffeineai-oql/TextValue";
import BoolValue "mo:caffeineai-oql/BoolValue";
import BlobValue "mo:caffeineai-oql/BlobValue";
import PrincipalValue "mo:caffeineai-oql/PrincipalValue";
import ProfileTypes "types/profiles";
import PledgeTypes "types/pledges";
import BountyTypes "types/bounties";
import InspectionTypes "types/inspection";
import EscrowTypes "types/escrow";
import ModerationTypes "types/moderation";
import NotificationTypes "types/notifications";
import SettingsTypes "types/settings";
import ChatTypes "types/chat";
import RadioTypes "types/radio";
import ContentTypes "types/content";
import ContentApi "mixins/content-api";
import ChatApi "mixins/chat-api";
import RadioApi "mixins/radio-api";
import ProfilesApi "mixins/profiles-api";
import PledgesApi "mixins/pledges-api";
import BountiesApi "mixins/bounties-api";
import ProposalsApi "mixins/proposals-api";
import InspectionApi "mixins/inspection-api";
import ClaimsApi "mixins/claims-api";
import ModerationApi "mixins/moderation-api";
import NotificationsApi "mixins/notifications-api";
import SettingsApi "mixins/settings-api";
import ApiDocMixin "mixins/api-doc";

actor {
  let accessControlState : AccessControl.AccessControlState;
  let profiles : Map.Map<Principal, ProfileTypes.Profile>;
  let usernames : Map.Map<Text, Principal>;
  let pledges : Map.Map<Nat, PledgeTypes.Pledge>;
  let contributions : List.List<PledgeTypes.Contribution>;
  let activity : List.List<PledgeTypes.ActivityEvent>;
  let pledgeState : PledgeTypes.PledgeState;
  let bounties : Map.Map<Nat, BountyTypes.Bounty>;
  let bountyContributions : List.List<BountyTypes.BountyContribution>;
  let bountyState : BountyTypes.BountyState;
  let loadState : BountyTypes.LoadState;
  let inspectionState : InspectionTypes.InspectionState;
  let escrowState : EscrowTypes.EscrowState;
  let moderationState : ModerationTypes.ModerationState;
  let notificationState : NotificationTypes.NotificationState;
  let settingsState : SettingsTypes.SettingsState;
  let chatState : ChatTypes.ChatState;
  let radioState : RadioTypes.RadioState;
  let contentState : ContentTypes.ContentState;

  transient let anyP = Principal.fromText("aaaaa-aa");

  // OQL row visibility: the row's owner, or an admin. `owner` is a Principal column, so it arrives as #text.
  // Admin check reads the role map directly so unregistered callers get no rows instead of a trap.
  func isAdminNoTrap(caller : Principal) : Bool {
    accessControlState.userRoles.get(caller) == ?#admin;
  };

  func ownerOrAdmin(caller : Principal, owner : OQL.Value) : Bool {
    owner == #text(caller.toText()) or isAdminNoTrap(caller);
  };

  func adminOnly(caller : Principal, _owner : OQL.Value) : Bool {
    isAdminNoTrap(caller);
  };

  func yesVotes(i : InspectionTypes.Inspection) : Nat {
    i.votes.filter(func v = v.satisfied).size();
  };

  include MixinAuthorization(accessControlState, null);
  include MixinObjectStorage();
  include ProfilesApi(profiles, usernames);
  include PledgesApi(profiles, usernames, pledges, contributions, activity, pledgeState, contentState);
  include BountiesApi(
    accessControlState,
    profiles,
    usernames,
    bounties,
    bountyContributions,
    bountyState,
    pledgeState,
    inspectionState,
    escrowState,
    notificationState,
    settingsState,
  );
  include ProposalsApi(
    profiles,
    bounties,
    bountyContributions,
    bountyState,
    pledgeState,
    inspectionState,
    escrowState,
    notificationState,
    loadState,
    pledges,
    activity,
  );
  include InspectionApi(
    accessControlState,
    profiles,
    bounties,
    bountyContributions,
    pledgeState,
    inspectionState,
    escrowState,
    notificationState,
    settingsState,
  );
  include ClaimsApi(bounties, escrowState, notificationState, settingsState);
  include ModerationApi(accessControlState, bounties, bountyContributions, escrowState, moderationState, notificationState);
  include NotificationsApi(notificationState);
  include SettingsApi(accessControlState, settingsState);
  include ChatApi(accessControlState, profiles, chatState);
  include RadioApi(accessControlState, profiles, radioState);
  include ContentApi(accessControlState, pledges, contributions, activity, contentState);
  include Expose({
    entities = [
      OQL.Entity.manual<BountyTypes.Bounty>("bounty", func () = bounties.values(), "Bounty", "id")
        .sample({
          id = 0;
          creator = anyP;
          title = "";
          description = "";
          proofRequirements = "";
          bountyType = #immediate;
          mcTarget = ?0;
          durationSeconds = 0;
          reopenRule = #noReopen;
          loadTotal = 0;
          loadReturned = false;
          status = #open;
          createdAt = 0;
          participant = ?anyP;
          currentAttempt = null;
          attempts = [];
          completedAt = ?0;
          mcAtCompletion = ?0;
          isDemo = false;
          moderation = #visible;
          finalizedAt = ?0;
          finalOutcome = ?#pass;
        })
        .payload("id", func b = b.id)
        .payload("creator", func b = b.creator)
        .payload("title", func b = b.title)
        .payload("description", func b = b.description)
        .payload("proofRequirements", func b = b.proofRequirements)
        .payload(
          "bountyType",
          func b = switch (b.bountyType) {
            case (#immediate) { "immediate" };
            case (#mcTriggered) { "mcTriggered" };
          },
        )
        .payload("mcTarget", func b = b.mcTarget)
        .payload("durationSeconds", func b = b.durationSeconds)
        .payload(
          "reopenRule",
          func b = switch (b.reopenRule) {
            case (#autoReopen) { "autoReopen" };
            case (#creatorMayReopen) { "creatorMayReopen" };
            case (#noReopen) { "noReopen" };
          },
        )
        .payload("loadTotal", func b = b.loadTotal)
        .payload("loadReturned", func b = b.loadReturned)
        .payload(
          "status",
          func b = switch (b.status) {
            case (#open) { "open" };
            case (#awaitingClimax) { "awaitingClimax" };
            case (#active) { "active" };
            case (#proofSubmitted) { "proofSubmitted" };
            case (#completed) { "completed" };
            case (#wentSoft) { "wentSoft" };
            case (#cancelled) { "cancelled" };
            case (#inInspection) { "inInspection" };
            case (#awaitingFinalization) { "awaitingFinalization" };
            case (#disputed) { "disputed" };
          },
        )
        .payload(
          "moderation",
          func b = switch (b.moderation) {
            case (#visible) { "visible" };
            case (#hidden) { "hidden" };
            case (#removed) { "removed" };
          },
        )
        .payload(
          "finalOutcome",
          func b = switch (b.finalOutcome) {
            case (?#pass) { ?"pass" };
            case (?#fail) { ?"fail" };
            case null { null };
          },
        )
        .payload("finalizedAt", func b = b.finalizedAt)
        .payload("createdAt", func b = b.createdAt)
        .payload("participant", func b = b.participant)
        .payload("attemptCount", func b = b.attempts.size())
        .payload("completedAt", func b = b.completedAt)
        .payload("mcAtCompletion", func b = b.mcAtCompletion)
        .payload("isDemo", func b = b.isDemo)
        .public_()
        .build(),
      bountyContributions.toEntity("bountyContribution", "BountyContribution", "id")
        .sample({ id = 0; bountyId = 0; contributor = anyP; amount = 0; timestamp = 0 })
        .edge("bountyId", "bounty")
        .public_()
        .build(),
      profiles.toEntity("profile", "Profile", "owner")
        .sample({
          owner = anyP;
          username = "";
          avatar = ?("" : Blob);
          bio = "";
          x = ?"";
          youtube = ?"";
          tiktok = ?"";
          instagram = ?"";
          createdAt = 0;
          isDemo = false;
        })
        .hidden("avatar")
        .public_()
        .build(),
      OQL.Entity.manual<PledgeTypes.Pledge>("pledge", func () = pledges.values(), "Pledge", "id")
        .sample({
          id = 0;
          creator = anyP;
          title = "";
          description = "";
          mcTarget = ?0;
          deadline = 0;
          proofRequirements = "";
          initialPool = 0;
          poolTotal = 0;
          status = #open;
          createdAt = 0;
          completion = ?{
            proofMedia = null;
            proofMediaKind = ?"";
            proofLink = ?"";
            note = "";
            completedAt = 0;
            mcAtCompletion = 0;
            jbbjEarned = 0;
          };
          isDemo = false;
        })
        .payload("id", func p = p.id)
        .payload("creator", func p = p.creator)
        .payload("title", func p = p.title)
        .payload("description", func p = p.description)
        .payload("mcTarget", func p = p.mcTarget)
        .payload("deadline", func p = p.deadline)
        .payload("proofRequirements", func p = p.proofRequirements)
        .payload("initialPool", func p = p.initialPool)
        .payload("poolTotal", func p = p.poolTotal)
        .payload(
          "status",
          func p = switch (p.status) {
            case (#open) { "open" };
            case (#completed) { "completed" };
            case (#expired) { "expired" };
          },
        )
        .payload("createdAt", func p = p.createdAt)
        .payload("isDemo", func p = p.isDemo)
        .payload("completedAt", func p = switch (p.completion) { case (?c) { ?c.completedAt }; case null { null } })
        .payload("mcAtCompletion", func p = switch (p.completion) { case (?c) { ?c.mcAtCompletion }; case null { null } })
        .payload("jbbjEarned", func p = switch (p.completion) { case (?c) { ?c.jbbjEarned }; case null { null } })
        .payload("proofLink", func p = switch (p.completion) { case (?c) { c.proofLink }; case null { null } })
        .public_()
        .build(),
      contributions.toEntity("contribution", "Contribution", "id")
        .sample({ id = 0; pledgeId = 0; contributor = anyP; amount = 0; timestamp = 0 })
        .edge("pledgeId", "pledge")
        .public_()
        .build(),
      OQL.Entity.manual<(Nat, PledgeTypes.ActivityEvent)>("activity", func () = activity.enumerate(), "Activity", "id")
        .sample((0, { pledgeId = 0; kind = #created; actorId = anyP; amount = ?0; timestamp = 0 }))
        .payload("id", func((i, _)) = i)
        .payload("pledgeId", func((_, e)) = e.pledgeId)
        .edge("pledgeId", "pledge")
        .payload(
          "kind",
          func((_, e)) = switch (e.kind) {
            case (#created) { "created" };
            case (#contributed) { "contributed" };
            case (#completed) { "completed" };
          },
        )
        .payload("actorId", func((_, e)) = e.actorId)
        .payload("amount", func((_, e)) = e.amount)
        .payload("timestamp", func((_, e)) = e.timestamp)
        .public_()
        .build(),
      // THE INSPECTION: tallies only; individual voter identities are never exposed.
      OQL.Entity.manual<InspectionTypes.Inspection>("inspection", func () = inspectionState.inspections.values(), "Inspection", "id")
        .sample({
          id = 0;
          bountyId = 0;
          attempt = 0;
          participant = anyP;
          rules = { windowSeconds = 0; approvalBps = 0; minVotes = 0; disputeWindowSeconds = 0 };
          eligibility = #anySignedIn;
          openedAt = 0;
          closesAt = 0;
          votes = [];
          proposed = ?#inconclusive;
          withdrawn = false;
          finalOutcome = ?#pass;
          finalizedAt = ?0;
          finalNote = ?"";
        })
        .payload("id", func i = i.id)
        .payload("bountyId", func i = i.bountyId)
        .edge("bountyId", "bounty")
        .payload("attempt", func i = i.attempt)
        .payload("participant", func i = i.participant)
        .payload("windowSeconds", func i = i.rules.windowSeconds)
        .payload("thresholdBps", func i = i.rules.approvalBps)
        .payload("minVotes", func i = i.rules.minVotes)
        .payload("disputeWindowSeconds", func i = i.rules.disputeWindowSeconds)
        .payload(
          "eligibility",
          func i = switch (i.eligibility) {
            case (#anySignedIn) { "anySignedIn" };
            case (#profileRequired) { "profileRequired" };
            case (#minAccountAgeSeconds(_)) { "minAccountAgeSeconds" };
            case (#contributorsOnly) { "contributorsOnly" };
          },
        )
        .payload(
          "minAccountAgeSeconds",
          func i = switch (i.eligibility) {
            case (#minAccountAgeSeconds(s)) { ?s };
            case (_) { null };
          },
        )
        .payload("openedAt", func i = i.openedAt)
        .payload("closesAt", func i = i.closesAt)
        .payload("yes", func i = yesVotes(i))
        .payload("no", func i = i.votes.filter(func v = not v.satisfied).size())
        .payload("totalVotes", func i = i.votes.size())
        .payload(
          "proposed",
          func i = switch (i.proposed) {
            case (?#proposedPass) { ?"proposedPass" };
            case (?#proposedFail) { ?"proposedFail" };
            case (?#inconclusive) { ?"inconclusive" };
            case null { null };
          },
        )
        .payload("withdrawn", func i = i.withdrawn)
        .payload(
          "finalOutcome",
          func i = switch (i.finalOutcome) {
            case (?#pass) { ?"pass" };
            case (?#fail) { ?"fail" };
            case null { null };
          },
        )
        .payload("finalizedAt", func i = i.finalizedAt)
        .payload("finalNote", func i = i.finalNote)
        .public_()
        .build(),
      OQL.Entity.manual<InspectionTypes.Dispute>("dispute", func () = inspectionState.disputes.values(), "Dispute", "id")
        .sample({
          id = 0;
          inspectionId = 0;
          bountyId = 0;
          attempt = 0;
          filer = anyP;
          reason = "";
          createdAt = 0;
          status = #open;
          resolutionNote = ?"";
          resolvedAt = ?0;
        })
        .payload("id", func d = d.id)
        .payload("inspectionId", func d = d.inspectionId)
        .edge("inspectionId", "inspection")
        .payload("bountyId", func d = d.bountyId)
        .edge("bountyId", "bounty")
        .payload("attempt", func d = d.attempt)
        .payload("filer", func d = d.filer)
        .payload("reason", func d = d.reason)
        .payload("createdAt", func d = d.createdAt)
        .payload(
          "status",
          func d = switch (d.status) {
            case (#open) { "open" };
            case (#resolved) { "resolved" };
          },
        )
        .payload("resolutionNote", func d = d.resolutionNote)
        .payload("resolvedAt", func d = d.resolvedAt)
        .public_()
        .build(),
      OQL.Entity.manual<EscrowTypes.EscrowEntry>("escrowEntry", func () = escrowState.ledger.values(), "EscrowEntry", "id")
        .sample({ id = 0; bountyId = 0; kind = #deposit; account = anyP; amount = 0; timestamp = 0 })
        .payload("id", func e = e.id)
        .payload("bountyId", func e = e.bountyId)
        .edge("bountyId", "bounty")
        .payload(
          "kind",
          func e = switch (e.kind) {
            case (#deposit) { "deposit" };
            case (#release) { "release" };
            case (#refund) { "refund" };
            case (#carryOver) { "carryOver" };
          },
        )
        .payload("account", func e = e.account)
        .payload("amount", func e = e.amount)
        .payload("timestamp", func e = e.timestamp)
        .public_()
        .build(),
      OQL.Entity.manual<EscrowTypes.Claim>("claim", func () = escrowState.claims.values(), "Claim", "id")
        .sample({
          id = 0;
          owner = anyP;
          bountyId = 0;
          bountyTitle = "";
          kind = #reward;
          amount = 0;
          status = #claimable;
          createdAt = 0;
          claimedAt = ?0;
        })
        .payload("id", func c = c.id)
        .payload("owner", func c = c.owner)
        .payload("bountyId", func c = c.bountyId)
        .edge("bountyId", "bounty")
        .payload("bountyTitle", func c = c.bountyTitle)
        .payload(
          "kind",
          func c = switch (c.kind) {
            case (#reward) { "reward" };
            case (#refund) { "refund" };
          },
        )
        .payload("amount", func c = c.amount)
        .payload(
          "status",
          func c = switch (c.status) {
            case (#claimable) { "claimable" };
            case (#claimed) { "claimed" };
          },
        )
        .payload("createdAt", func c = c.createdAt)
        .payload("claimedAt", func c = c.claimedAt)
        .ownedByWith("owner", ownerOrAdmin)
        .controllerOrScoped()
        .build(),
      OQL.Entity.manual<ModerationTypes.Report>("report", func () = moderationState.reports.values(), "Report", "id")
        .sample({
          id = 0;
          reporter = anyP;
          target = #bounty(0);
          category = #other;
          details = "";
          createdAt = 0;
          status = #open;
          resolvedAt = ?0;
          resolution = ?"";
        })
        .payload("id", func r = r.id)
        .payload("reporter", func r = r.reporter)
        .payload(
          "targetKind",
          func r = switch (r.target) {
            case (#bounty(_)) { "bounty" };
            case (#proof(_)) { "proof" };
          },
        )
        .payload(
          "bountyId",
          func r = switch (r.target) {
            case (#bounty(id)) { id };
            case (#proof(p)) { p.bountyId };
          },
        )
        .edge("bountyId", "bounty")
        .payload(
          "attempt",
          func r = switch (r.target) {
            case (#bounty(_)) { null };
            case (#proof(p)) { ?p.attempt };
          },
        )
        .payload(
          "category",
          func r = switch (r.category) {
            case (#dangerous) { "dangerous" };
            case (#illegal) { "illegal" };
            case (#nonConsensual) { "nonConsensual" };
            case (#abusive) { "abusive" };
            case (#other) { "other" };
          },
        )
        .payload("details", func r = r.details)
        .payload("createdAt", func r = r.createdAt)
        .payload(
          "status",
          func r = switch (r.status) {
            case (#open) { "open" };
            case (#dismissed) { "dismissed" };
            case (#actioned) { "actioned" };
          },
        )
        .payload("resolvedAt", func r = r.resolvedAt)
        .payload("resolution", func r = r.resolution)
        .ownedByWith("reporter", adminOnly)
        .controllerOrScoped()
        .build(),
      OQL.Entity.manual<NotificationTypes.Notification>("notification", func () = notificationState.items.values(), "Notification", "id")
        .sample({
          id = 0;
          recipient = anyP;
          kind = #contributionReceived;
          bountyId = ?0;
          claimId = ?0;
          message = "";
          read = false;
          createdAt = 0;
        })
        .payload("id", func n = n.id)
        .payload("recipient", func n = n.recipient)
        .payload(
          "kind",
          func n = switch (n.kind) {
            case (#contributionReceived) { "contributionReceived" };
            case (#bountyAccepted) { "bountyAccepted" };
            case (#climaxReached) { "climaxReached" };
            case (#deadlineSoon) { "deadlineSoon" };
            case (#proofSubmitted) { "proofSubmitted" };
            case (#inspectionOpened) { "inspectionOpened" };
            case (#verificationResult) { "verificationResult" };
            case (#disputeFiled) { "disputeFiled" };
            case (#disputeResolved) { "disputeResolved" };
            case (#claimAvailable) { "claimAvailable" };
            case (#moderationAction) { "moderationAction" };
          },
        )
        .payload("bountyId", func n = n.bountyId)
        .payload("claimId", func n = n.claimId)
        .payload("message", func n = n.message)
        .payload("read", func n = n.read)
        .payload("createdAt", func n = n.createdAt)
        .ownedByWith("recipient", ownerOrAdmin)
        .controllerOrScoped()
        .build(),
      // Community chat: soft-deleted messages are filtered out at the row source, so they are never readable.
      OQL.Entity.manual<ChatTypes.ChatMessage>("chatMessage", func () = chatState.messages.values().filter(func m = not m.deleted), "ChatMessage", "id")
        .sample({ id = 0; channelId = ""; author = anyP; authorUsername = ""; text = ""; createdAt = 0; deleted = false })
        .payload("id", func m = m.id)
        .payload("channelId", func m = m.channelId)
        .payload("author", func m = m.author)
        .payload("authorUsername", func m = m.authorUsername)
        .payload("text", func m = m.text)
        .payload("createdAt", func m = m.createdAt)
        .public_()
        .build(),
      // Radio library: approved tracks only, readable by everyone. The audio blob is never exposed.
      OQL.Entity.manual<RadioTypes.Track>("track", func () = radioState.tracks.values().filter(func t = t.status == #approved), "Track", "id")
        .sample({
          id = 0;
          title = "";
          artist = "";
          audio = ("" : Blob);
          mimeType = "";
          sizeBytes = 0;
          uploader = anyP;
          uploaderUsername = "";
          status = #approved;
          permissionConfirmed = false;
          createdAt = 0;
          reviewedAt = ?0;
        })
        .payload("id", func t = t.id)
        .payload("title", func t = t.title)
        .payload("artist", func t = t.artist)
        .payload("mimeType", func t = t.mimeType)
        .payload("sizeBytes", func t = t.sizeBytes)
        .payload("uploader", func t = t.uploader)
        .payload("uploaderUsername", func t = t.uploaderUsername)
        .payload("createdAt", func t = t.createdAt)
        .payload("reviewedAt", func t = t.reviewedAt)
        .public_()
        .build(),
      // Every submission in any status: the uploader sees their own, admins see all, others see nothing.
      OQL.Entity.manual<RadioTypes.Track>("trackSubmission", func () = radioState.tracks.values(), "TrackSubmission", "id")
        .sample({
          id = 0;
          title = "";
          artist = "";
          audio = ("" : Blob);
          mimeType = "";
          sizeBytes = 0;
          uploader = anyP;
          uploaderUsername = "";
          status = #pending;
          permissionConfirmed = false;
          createdAt = 0;
          reviewedAt = ?0;
        })
        .payload("id", func t = t.id)
        .payload("title", func t = t.title)
        .payload("artist", func t = t.artist)
        .payload("mimeType", func t = t.mimeType)
        .payload("sizeBytes", func t = t.sizeBytes)
        .payload("uploader", func t = t.uploader)
        .payload("uploaderUsername", func t = t.uploaderUsername)
        .payload(
          "status",
          func t = switch (t.status) {
            case (#pending) { "pending" };
            case (#approved) { "approved" };
            case (#rejected) { "rejected" };
          },
        )
        .payload("permissionConfirmed", func t = t.permissionConfirmed)
        .payload("createdAt", func t = t.createdAt)
        .payload("reviewedAt", func t = t.reviewedAt)
        .ownedByWith("uploader", ownerOrAdmin)
        .controllerOrScoped()
        .build(),
      // Admin-published timeline posts. The media blob is never exposed; mc is the effective placement (whole USD).
      OQL.Entity.manual<ContentTypes.Post>("post", func () = contentState.posts.values(), "Post", "id")
        .sample({
          id = 0;
          creator = anyP;
          title = "";
          description = "";
          mediaKind = #image;
          media = ?("" : Blob);
          link = ?"";
          mcSnapshot = 0;
          mcOverride = ?0;
          createdAt = 0;
          updatedAt = 0;
        })
        .payload("id", func p = p.id)
        .payload("creator", func p = p.creator)
        .payload("title", func p = p.title)
        .payload("description", func p = p.description)
        .payload(
          "mediaKind",
          func p = switch (p.mediaKind) {
            case (#image) { "image" };
            case (#gif) { "gif" };
            case (#video) { "video" };
            case (#embedLink) { "embedLink" };
            case (#link) { "link" };
          },
        )
        .payload("link", func p = p.link)
        .payload("mcSnapshot", func p = p.mcSnapshot)
        .payload("mcOverride", func p = p.mcOverride)
        .payload("mc", func p = p.mcOverride ?? p.mcSnapshot)
        .payload("createdAt", func p = p.createdAt)
        .payload("updatedAt", func p = p.updatedAt)
        .public_()
        .build(),
      // Hardcoded frontend milestones the admin has hidden (permanent).
      OQL.Entity.manual<Text>("hiddenMilestone", func () = contentState.hiddenMilestones.values(), "HiddenMilestone", "id")
        .sample("")
        .payload("id", func s = s)
        .public_()
        .build(),
      // Admin overrides of hardcoded frontend milestones; null columns keep the hardcoded value.
      OQL.Entity.manual<(Text, ContentTypes.MilestoneOverride)>("milestoneOverride", func () = contentState.milestoneOverrides.entries(), "MilestoneOverride", "id")
        .sample(("", { title = ?""; description = ?""; mcTarget = ?0 }))
        .payload("id", func((k, _)) = k)
        .payload("title", func((_, o)) = o.title)
        .payload("description", func((_, o)) = o.description)
        .payload("mcTarget", func((_, o)) = o.mcTarget)
        .public_()
        .build(),
      // Admin-attached media on a challenge. The blob reference is not exposed.
      OQL.Entity.manual<(Nat, ContentTypes.PledgeMedia)>("pledgeMedia", func () = contentState.pledgeMedia.entries(), "PledgeMedia", "pledgeId")
        .sample((0, { media = ?("" : Blob); mediaKind = ""; link = ?"" }))
        .payload("pledgeId", func((k, _)) = k)
        .edge("pledgeId", "pledge")
        .payload("mediaKind", func((_, m)) = m.mediaKind)
        .payload("link", func((_, m)) = m.link)
        .public_()
        .build(),
      // LOAD ME UP items awaiting verified funding: the creator sees their own rows, admins see all.
      OQL.Entity.manual<BountyTypes.PendingLoad>("pendingLoad", func () = loadState.pending.values(), "PendingLoad", "id")
        .sample({
          id = 0;
          creator = anyP;
          title = "";
          description = "";
          proofRequirements = "";
          bountyType = #immediate;
          mcTarget = ?0;
          durationSeconds = 0;
          minLoad = 0;
          fundingStatus = #awaitingVerifiedFunding;
          createdAt = 0;
        })
        .payload("id", func l = l.id)
        .payload("creator", func l = l.creator)
        .payload("title", func l = l.title)
        .payload("description", func l = l.description)
        .payload("proofRequirements", func l = l.proofRequirements)
        .payload(
          "bountyType",
          func l = switch (l.bountyType) {
            case (#immediate) { "immediate" };
            case (#mcTriggered) { "mcTriggered" };
          },
        )
        .payload("mcTarget", func l = l.mcTarget)
        .payload("durationSeconds", func l = l.durationSeconds)
        .payload("minLoad", func l = l.minLoad)
        .payload(
          "fundingStatus",
          func l = switch (l.fundingStatus) {
            case (#awaitingVerifiedFunding) { "awaitingVerifiedFunding" };
          },
        )
        .payload("createdAt", func l = l.createdAt)
        .ownedByWith("creator", ownerOrAdmin)
        .controllerOrScoped()
        .build(),
    ];
  });
  include ApiDocMixin();
};
