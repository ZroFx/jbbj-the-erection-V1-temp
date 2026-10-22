import Map "mo:core/Map";
import List "mo:core/List";
import Nat "mo:core/Nat";
import Iter "mo:core/Iter";
import Principal "mo:core/Principal";
import Text "mo:core/Text";
import Result "mo:core/Result";
import Types "../types/inspection";
import BountyTypes "../types/bounties";
import ProfileTypes "../types/profiles";
import EscrowTypes "../types/escrow";
import NotificationTypes "../types/notifications";
import SettingsTypes "../types/settings";
import BountiesLib "bounties";
import EligibilityLib "eligibility";
import EscrowLib "escrow";

module {
  public let defaultRules : Types.InspectionRules = {
    windowSeconds = 172_800;
    approvalBps = 7_000;
    minVotes = 3;
    disputeWindowSeconds = 86_400;
  };

  func nanos(seconds : Nat) : Int { seconds * 1_000_000_000 };

  func isBlank(t : Text) : Bool { t.trim(#char ' ').size() == 0 };

  func tally(i : Types.Inspection) : (Nat, Nat) {
    var yes = 0;
    var no = 0;
    for (v in i.votes.values()) {
      if (v.satisfied) { yes += 1 } else { no += 1 };
    };
    (yes, no);
  };

  func approvalOf(yes : Nat, total : Nat) : Nat {
    if (total == 0) { 0 } else { yes * 10_000 / total };
  };

  // Community recommendation only; never releases funds.
  func propose(i : Types.Inspection) : Types.ProposedResult {
    let (yes, no) = tally(i);
    let total = yes + no;
    if (total < i.rules.minVotes) { #inconclusive } else if (approvalOf(yes, total) >= i.rules.approvalBps) {
      #proposedPass;
    } else { #proposedFail };
  };

  func isDue(i : Types.Inspection, now : Int) : Bool {
    not i.withdrawn and i.proposed == null and now >= i.closesAt;
  };

  func isOpenAt(i : Types.Inspection, now : Int) : Bool {
    not i.withdrawn and i.proposed == null and now < i.closesAt;
  };

  func hasOpenDispute(state : Types.InspectionState, inspectionId : Nat) : Bool {
    state.disputes.values().any(func d = d.inspectionId == inspectionId and d.status == #open);
  };

  func notifyPair(notifications : NotificationTypes.NotificationState, b : BountyTypes.Bounty, participant : Principal, kind : NotificationTypes.NotificationKind, message : Text, now : Int) {
    BountiesLib.notifyAll(notifications, [participant, b.creator], null, kind, b.id, message, now);
  };

  // Opens THE INSPECTION for a submitted proof, freezing the active rules. Returns the inspection id.
  public func open(
    state : Types.InspectionState,
    settings : SettingsTypes.SettingsState,
    bountyId : Nat,
    attempt : Nat,
    participant : Principal,
    now : Int,
  ) : Nat {
    let id = state.nextInspectionId;
    state.nextInspectionId += 1;
    let rules = settings.inspectionRules;
    state.inspections.add(
      id,
      {
        id;
        bountyId;
        attempt;
        participant;
        rules;
        eligibility = settings.eligibility;
        openedAt = now;
        closesAt = now + nanos(rules.windowSeconds);
        votes = [];
        proposed = null;
        withdrawn = false;
        finalOutcome = null;
        finalizedAt = null;
        finalNote = null;
      },
    );
    id;
  };

  // Latest inspection for a bounty's current attempt.
  public func current(state : Types.InspectionState, bountyId : Nat) : ?Types.Inspection {
    var found : ?Types.Inspection = null;
    for (i in state.inspections.values()) {
      if (i.bountyId == bountyId) { found := ?i };
    };
    found;
  };

  // Closes the voting window when due and records the proposed result.
  public func sweep(
    state : Types.InspectionState,
    bounties : Map.Map<Nat, BountyTypes.Bounty>,
    notifications : NotificationTypes.NotificationState,
    now : Int,
  ) {
    for ((_, i) in state.inspections.toArray().values()) {
      if (isDue(i, now)) {
        let proposed = propose(i);
        state.inspections.add(i.id, { i with proposed = ?proposed });
        switch (bounties.get(i.bountyId)) {
          case (?b) {
            if (b.status == #inInspection and b.attempts.size() == i.attempt) {
              bounties.add(b.id, { b with status = #awaitingFinalization });
              let label_ = switch (proposed) {
                case (#proposedPass) { "proposed SATISFIED ✓" };
                case (#proposedFail) { "proposed NOT SATISFIED ✗" };
                case (#inconclusive) { "inconclusive (not enough votes)" };
              };
              notifyPair(
                notifications,
                b,
                i.participant,
                #verificationResult,
                "THE INSPECTION closed for \"" # b.title # "\": community " # label_ # ". Awaiting final verification.",
                now,
              );
            };
          };
          case null {};
        };
      };
    };
  };

  public func castVote(
    state : Types.InspectionState,
    settings : SettingsTypes.SettingsState,
    bounties : Map.Map<Nat, BountyTypes.Bounty>,
    profiles : Map.Map<Principal, ProfileTypes.Profile>,
    contributions : List.List<BountyTypes.BountyContribution>,
    notifications : NotificationTypes.NotificationState,
    caller : Principal,
    bountyId : Nat,
    satisfied : Bool,
    now : Int,
  ) : Result.Result<(), BountyTypes.BountyError> {
    ignore settings; // eligibility and rules are frozen on the inspection itself
    if (caller.isAnonymous()) { return #err(#anonymous) };
    sweep(state, bounties, notifications, now);
    let ?b = bounties.get(bountyId) else { return #err(#notFound) };
    if (b.moderation != #visible) { return #err(#moderated) };
    if (b.status != #inInspection) { return #err(#invalidState("THE INSPECTION is not open")) };
    let ?i = current(state, bountyId) else { return #err(#invalidState("THE INSPECTION is not open")) };
    if (not isOpenAt(i, now) or i.attempt != b.attempts.size()) {
      return #err(#invalidState("THE INSPECTION is not open"));
    };
    if (i.votes.any(func v = v.voter == caller)) { return #err(#alreadyVoted) };
    let check = EligibilityLib.isEligible(i.eligibility, caller, b, profiles, contributions, now);
    if (not check.eligible) { return #err(#notEligible(check.reason)) };
    state.inspections.add(
      i.id,
      { i with votes = i.votes.concat([{ voter = caller; satisfied; timestamp = now }]) },
    );
    #ok(());
  };

  public func voteStatus(
    state : Types.InspectionState,
    bounties : Map.Map<Nat, BountyTypes.Bounty>,
    profiles : Map.Map<Principal, ProfileTypes.Profile>,
    contributions : List.List<BountyTypes.BountyContribution>,
    caller : Principal,
    bountyId : Nat,
    now : Int,
  ) : Types.VoteStatus {
    if (caller.isAnonymous()) {
      return { eligible = false; reason = "Sign in to join THE INSPECTION"; myVote = null };
    };
    let ?b = bounties.get(bountyId) else {
      return { eligible = false; reason = "Bounty not found"; myVote = null };
    };
    let ?i = current(state, bountyId) else {
      return { eligible = false; reason = "THE INSPECTION is not open"; myVote = null };
    };
    let myVote = switch (i.votes.find(func v = v.voter == caller)) {
      case (?v) { ?v.satisfied };
      case null { null };
    };
    if (b.moderation != #visible) {
      return { eligible = false; reason = "This bounty is under moderation"; myVote };
    };
    if (b.status != #inInspection or not isOpenAt(i, now) or i.attempt != b.attempts.size()) {
      return { eligible = false; reason = "THE INSPECTION is not open"; myVote };
    };
    if (myVote != null) {
      return { eligible = false; reason = "You already voted"; myVote };
    };
    let check = EligibilityLib.isEligible(i.eligibility, caller, b, profiles, contributions, now);
    { eligible = check.eligible; reason = check.reason; myVote };
  };

  public func toView(state : Types.InspectionState, inspection : Types.Inspection, now : Int) : Types.InspectionView {
    let i = inspection;
    let (yes, no) = tally(i);
    let total = yes + no;
    {
      id = i.id;
      bountyId = i.bountyId;
      attempt = i.attempt;
      participant = i.participant;
      rules = i.rules;
      eligibility = i.eligibility;
      yes;
      no;
      totalVotes = total;
      approvalBps = approvalOf(yes, total);
      openedAt = i.openedAt;
      closesAt = i.closesAt;
      disputeClosesAt = i.closesAt + nanos(i.rules.disputeWindowSeconds);
      isOpen = isOpenAt(i, now);
      proposed = if (isDue(i, now)) { ?propose(i) } else { i.proposed };
      withdrawn = i.withdrawn;
      disputes = state.disputes.values().filter(func d = d.inspectionId == i.id).toArray();
      finalOutcome = i.finalOutcome;
      finalizedAt = i.finalizedAt;
      finalNote = i.finalNote;
    };
  };

  public func getView(state : Types.InspectionState, bountyId : Nat, now : Int) : ?Types.InspectionView {
    switch (current(state, bountyId)) {
      case (?i) { ?toView(state, i, now) };
      case null { null };
    };
  };

  // Every inspection ever opened for the bounty, oldest first, with disputes and final outcome.
  public func history(state : Types.InspectionState, bountyId : Nat, now : Int) : [Types.InspectionView] {
    state.inspections.values().filter(func i = i.bountyId == bountyId).map(func i = toView(state, i, now)).toArray();
  };

  // Withdraw is allowed only before the first vote.
  public func withdraw(state : Types.InspectionState, bountyId : Nat) : Result.Result<(), BountyTypes.BountyError> {
    let ?i = current(state, bountyId) else { return #err(#notFound) };
    if (i.withdrawn or i.proposed != null or i.votes.size() > 0) {
      return #err(#invalidState("Proof is final once the first vote is cast"));
    };
    state.inspections.add(i.id, { i with withdrawn = true });
    #ok(());
  };

  public func fileDispute(
    state : Types.InspectionState,
    bounties : Map.Map<Nat, BountyTypes.Bounty>,
    contributions : List.List<BountyTypes.BountyContribution>,
    notifications : NotificationTypes.NotificationState,
    caller : Principal,
    bountyId : Nat,
    reason : Text,
    now : Int,
  ) : Result.Result<Nat, BountyTypes.BountyError> {
    if (caller.isAnonymous()) { return #err(#anonymous) };
    if (isBlank(reason)) { return #err(#invalidInput("A reason is required")) };
    sweep(state, bounties, notifications, now);
    let ?b = bounties.get(bountyId) else { return #err(#notFound) };
    if (b.moderation != #visible) { return #err(#moderated) };
    let ?i = current(state, bountyId) else { return #err(#invalidState("No inspection to dispute")) };
    let isContributor = contributions.any(func c = c.bountyId == bountyId and c.contributor == caller);
    if (caller != i.participant and caller != b.creator and not isContributor) {
      return #err(#unauthorized);
    };
    let disputeClosesAt = i.closesAt + nanos(i.rules.disputeWindowSeconds);
    if (
      i.withdrawn or i.proposed == null or i.finalOutcome != null or now < i.closesAt or now > disputeClosesAt
    ) {
      return #err(#invalidState("The dispute window is closed"));
    };
    if (b.status != #awaitingFinalization and b.status != #disputed) {
      return #err(#invalidState("This result can no longer be disputed"));
    };
    if (state.disputes.values().any(func d = d.inspectionId == i.id and d.filer == caller and d.status == #open)) {
      return #err(#invalidState("You already have an open dispute for this inspection"));
    };
    let id = state.nextDisputeId;
    state.nextDisputeId += 1;
    state.disputes.add(
      id,
      {
        id;
        inspectionId = i.id;
        bountyId;
        attempt = i.attempt;
        filer = caller;
        reason;
        createdAt = now;
        status = #open;
        resolutionNote = null;
        resolvedAt = null;
      },
    );
    bounties.add(bountyId, { b with status = #disputed });
    notifyPair(
      notifications,
      b,
      i.participant,
      #disputeFiled,
      "A dispute was filed with THE JBBJ JURY for \"" # b.title # "\"",
      now,
    );
    #ok(id);
  };

  public func juryQueue(
    state : Types.InspectionState,
    bounties : Map.Map<Nat, BountyTypes.Bounty>,
    now : Int,
  ) : [Types.JuryCase] {
    state.disputes.values().filter(func d = d.status == #open).map(
      func d = {
        dispute = d;
        bountyTitle = switch (bounties.get(d.bountyId)) {
          case (?b) { b.title };
          case null { "" };
        };
        inspection = switch (state.inspections.get(d.inspectionId)) {
          case (?i) { ?toView(state, i, now) };
          case null { null };
        };
      }
    ).toArray();
  };

  public func resolveDispute(
    state : Types.InspectionState,
    bounties : Map.Map<Nat, BountyTypes.Bounty>,
    notifications : NotificationTypes.NotificationState,
    disputeId : Nat,
    note : Text,
    now : Int,
  ) : Result.Result<(), BountyTypes.BountyError> {
    let ?d = state.disputes.get(disputeId) else { return #err(#notFound) };
    if (d.status != #open) { return #err(#invalidState("This dispute is already resolved")) };
    state.disputes.add(
      disputeId,
      { d with status = #resolved; resolutionNote = ?note; resolvedAt = ?now },
    );
    switch (bounties.get(d.bountyId)) {
      case (?b) {
        if (b.status == #disputed and not hasOpenDispute(state, d.inspectionId)) {
          bounties.add(b.id, { b with status = #awaitingFinalization });
        };
        let participant = switch (state.inspections.get(d.inspectionId)) {
          case (?i) { i.participant };
          case null { b.participant ?? b.creator };
        };
        notifyPair(
          notifications,
          b,
          participant,
          #disputeResolved,
          "THE JBBJ JURY resolved a dispute for \"" # b.title # "\". Final verification follows.",
          now,
        );
      };
      case null {};
    };
    #ok(());
  };

  // Admin finalization: the only path that releases or refunds escrow.
  public func finalize(
    state : Types.InspectionState,
    bounties : Map.Map<Nat, BountyTypes.Bounty>,
    contributions : List.List<BountyTypes.BountyContribution>,
    escrow : EscrowTypes.EscrowState,
    notifications : NotificationTypes.NotificationState,
    pledgeMc : Nat,
    bountyId : Nat,
    pass : Bool,
    note : Text,
    now : Int,
  ) : Result.Result<(), BountyTypes.BountyError> {
    let ctx : BountiesLib.Ctx = { bounties; contributions; escrow; notifications };
    BountiesLib.sweep(ctx, now);
    sweep(state, bounties, notifications, now);
    let ?b = bounties.get(bountyId) else { return #err(#notFound) };
    let ?i = current(state, bountyId) else { return #err(#invalidState("No inspection to finalize")) };
    if (i.finalOutcome != null) { return #err(#invalidState("This inspection is already finalized")) };
    if (i.withdrawn) { return #err(#invalidState("The proof was withdrawn")) };
    if (i.proposed == null) { return #err(#invalidState("THE INSPECTION voting window is still open")) };
    if (b.status == #disputed or hasOpenDispute(state, i.id)) {
      return #err(#invalidState("Resolve open disputes in THE JBBJ JURY queue first"));
    };
    if (b.status != #awaitingFinalization or i.attempt != b.attempts.size()) {
      return #err(#invalidState("This bounty is not awaiting final verification"));
    };
    let ?a = b.currentAttempt else { return #err(#invalidState("No attempt to finalize")) };
    let finalNote = if (isBlank(note)) { null } else { ?note };
    let outcome : BountyTypes.FinalOutcome = if (pass) { #pass } else { #fail };
    state.inspections.add(i.id, { i with finalOutcome = ?outcome; finalizedAt = ?now; finalNote });
    let recipients = [i.participant, b.creator].concat(BountiesLib.contributorsOf(contributions, bountyId));
    if (pass) {
      let completed : BountyTypes.Bounty = {
        b with
        status = #completed;
        currentAttempt = ?{ a with outcome = #completed; endedAt = ?now; mcAtCompletion = ?pledgeMc };
        completedAt = ?now;
        mcAtCompletion = ?pledgeMc;
        finalizedAt = ?now;
        finalOutcome = ?#pass;
      };
      bounties.add(bountyId, completed);
      if (completed.loadTotal > 0) {
        ignore EscrowLib.release(escrow, notifications, completed, i.participant, now);
      };
      BountiesLib.notifyAll(
        notifications,
        recipients,
        null,
        #verificationResult,
        bountyId,
        "FINISHED ✓ THE LOAD HAS BEEN RELEASED 💦 — \"" # b.title # "\" passed final verification",
        now,
      );
    } else {
      let failed = BountiesLib.failAttempt(ctx, b, { a with outcome = #wentSoft; endedAt = ?now }, now);
      let reopened = failed.status == #open;
      bounties.add(
        bountyId,
        {
          failed with
          finalOutcome = if (reopened) { null } else { ?#fail };
          finalizedAt = if (reopened) { null } else { ?now };
        },
      );
      BountiesLib.notifyAll(
        notifications,
        recipients,
        null,
        #verificationResult,
        bountyId,
        "WENT SOFT 💀 — \"" # b.title # "\" did not pass final verification" # (if (reopened) { ". The bounty has reopened." } else { "." }),
        now,
      );
    };
    #ok(());
  };
};
