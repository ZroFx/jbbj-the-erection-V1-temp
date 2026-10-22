import Map "mo:core/Map";
import List "mo:core/List";
import Nat "mo:core/Nat";
import Iter "mo:core/Iter";
import Principal "mo:core/Principal";
import Result "mo:core/Result";
import Types "../types/moderation";
import BountyTypes "../types/bounties";
import EscrowTypes "../types/escrow";
import NotificationTypes "../types/notifications";
import Escrow "escrow";
import Notifications "notifications";

module {
  let maxDetails = 1_000;

  func targetBounty(target : Types.ReportTarget) : Nat {
    switch (target) {
      case (#bounty(id)) { id };
      case (#proof(p)) { p.bountyId };
    };
  };

  // Attempt by history index (finished attempts first, then the current one).
  func attemptAt(bounty : BountyTypes.Bounty, index : Nat) : ?BountyTypes.Attempt {
    if (index < bounty.attempts.size()) return ?bounty.attempts[index];
    if (index == bounty.attempts.size()) return bounty.currentAttempt;
    null;
  };

  // Marks open reports matching the predicate as actioned.
  func actionReports(state : Types.ModerationState, matches : Types.ReportTarget -> Bool, resolution : Text, now : Int) {
    let open = state.reports.values()
      .filter(func r = r.status == #open and matches(r.target))
      .toArray();
    for (r in open.values()) {
      state.reports.add(r.id, { r with status = #actioned; resolvedAt = ?now; resolution = ?resolution });
    };
  };

  func notifyParties(
    notifications : NotificationTypes.NotificationState,
    bounty : BountyTypes.Bounty,
    participant : ?Principal,
    message : Text,
    now : Int,
  ) {
    Notifications.push(notifications, bounty.creator, #moderationAction, ?bounty.id, null, message, now);
    switch (participant) {
      case (?p) {
        if (p != bounty.creator) {
          Notifications.push(notifications, p, #moderationAction, ?bounty.id, null, message, now);
        };
      };
      case null {};
    };
  };

  func currentParticipant(bounty : BountyTypes.Bounty) : ?Principal {
    switch (bounty.participant) {
      case (?p) { ?p };
      case null {
        switch (bounty.currentAttempt) {
          case (?a) { ?a.participant };
          case null { null };
        };
      };
    };
  };

  public func report(
    state : Types.ModerationState,
    bounties : Map.Map<Nat, BountyTypes.Bounty>,
    caller : Principal,
    target : Types.ReportTarget,
    category : Types.ReportCategory,
    details : Text,
    now : Int,
  ) : Result.Result<Nat, BountyTypes.BountyError> {
    if (caller.isAnonymous()) return #err(#anonymous);
    if (details.size() > maxDetails) return #err(#invalidInput("Details must be at most 1000 characters"));
    let bounty = switch (bounties.get(targetBounty(target))) {
      case (?b) { b };
      case null { return #err(#notFound) };
    };
    switch (target) {
      case (#proof(p)) {
        switch (attemptAt(bounty, p.attempt)) {
          case (?a) { if (a.proof == null) return #err(#notFound) };
          case null { return #err(#notFound) };
        };
      };
      case (#bounty(_)) {};
    };
    let id = state.nextReportId;
    state.nextReportId += 1;
    state.reports.add(
      id,
      {
        id;
        reporter = caller;
        target;
        category;
        details;
        createdAt = now;
        status = #open;
        resolvedAt = null;
        resolution = null;
      },
    );
    #ok(id);
  };

  // Newest first, with the related bounty title.
  public func list(state : Types.ModerationState, bounties : Map.Map<Nat, BountyTypes.Bounty>) : [Types.ReportView] {
    state.reports.reverseEntries()
      .map(
        func((_, r)) = {
          report = r;
          bountyTitle = switch (bounties.get(targetBounty(r.target))) {
            case (?b) { ?b.title };
            case null { null };
          };
        }
      )
      .toArray();
  };

  public func dismiss(state : Types.ModerationState, reportId : Nat, now : Int) : Result.Result<(), BountyTypes.BountyError> {
    let r = switch (state.reports.get(reportId)) {
      case (?r) { r };
      case null { return #err(#notFound) };
    };
    if (r.status != #open) return #err(#invalidState("Report is already resolved"));
    state.reports.add(reportId, { r with status = #dismissed; resolvedAt = ?now; resolution = ?"Dismissed" });
    #ok(());
  };

  public func setBountyModeration(
    state : Types.ModerationState,
    bounties : Map.Map<Nat, BountyTypes.Bounty>,
    notifications : NotificationTypes.NotificationState,
    bountyId : Nat,
    moderation : BountyTypes.ModerationStatus,
    now : Int,
  ) : Result.Result<(), BountyTypes.BountyError> {
    let bounty = switch (bounties.get(bountyId)) {
      case (?b) { b };
      case null { return #err(#notFound) };
    };
    if (bounty.moderation == #removed) return #err(#invalidState("Bounty has been removed"));
    if (bounty.moderation == moderation) return #ok(());
    bounties.add(bountyId, { bounty with moderation });
    let message = switch (moderation) {
      case (#hidden) {
        actionReports(state, func t = targetBounty(t) == bountyId, "Bounty hidden", now);
        "Your Bounty \"" # bounty.title # "\" was hidden by moderation.";
      };
      case (#visible) { "Your Bounty \"" # bounty.title # "\" is visible again." };
      case (#removed) {
        actionReports(state, func t = targetBounty(t) == bountyId, "Bounty removed", now);
        "Your Bounty \"" # bounty.title # "\" was removed by moderation.";
      };
    };
    notifyParties(notifications, bounty, currentParticipant(bounty), message, now);
    #ok(());
  };

  public func hideProof(
    state : Types.ModerationState,
    bounties : Map.Map<Nat, BountyTypes.Bounty>,
    notifications : NotificationTypes.NotificationState,
    bountyId : Nat,
    attempt : Nat,
    now : Int,
  ) : Result.Result<(), BountyTypes.BountyError> {
    let bounty = switch (bounties.get(bountyId)) {
      case (?b) { b };
      case null { return #err(#notFound) };
    };
    let a = switch (attemptAt(bounty, attempt)) {
      case (?a) { a };
      case null { return #err(#notFound) };
    };
    let proof = switch (a.proof) {
      case (?p) { p };
      case null { return #err(#notFound) };
    };
    if (proof.hidden) return #ok(());
    let updated = { a with proof = ?{ proof with hidden = true } };
    let updatedBounty = if (attempt < bounty.attempts.size()) {
      {
        bounty with attempts = bounty.attempts.mapEntries(
          func(x, i) = if (i == attempt) updated else x
        )
      };
    } else {
      { bounty with currentAttempt = ?updated };
    };
    bounties.add(bountyId, updatedBounty);
    actionReports(
      state,
      func t = switch (t) {
        case (#proof(p)) { p.bountyId == bountyId and p.attempt == attempt };
        case (#bounty(_)) { false };
      },
      "Proof hidden",
      now,
    );
    notifyParties(
      notifications,
      bounty,
      ?a.participant,
      "Proof for \"" # bounty.title # "\" was hidden by moderation.",
      now,
    );
    #ok(());
  };

  // Removes a bounty and refunds every contributor via Escrow.refundAll.
  public func removeBounty(
    state : Types.ModerationState,
    bounties : Map.Map<Nat, BountyTypes.Bounty>,
    contributions : List.List<BountyTypes.BountyContribution>,
    escrow : EscrowTypes.EscrowState,
    notifications : NotificationTypes.NotificationState,
    bountyId : Nat,
    now : Int,
  ) : Result.Result<(), BountyTypes.BountyError> {
    let bounty = switch (bounties.get(bountyId)) {
      case (?b) { b };
      case null { return #err(#notFound) };
    };
    if (bounty.moderation == #removed) return #err(#invalidState("Bounty has already been removed"));
    let participant = currentParticipant(bounty);
    // End any running attempt; it is archived as WENT SOFT.
    let attempts = switch (bounty.currentAttempt) {
      case (?a) {
        if (a.outcome == #inProgress) {
          bounty.attempts.concat([{ a with outcome = #wentSoft; endedAt = ?now }]);
        } else {
          bounty.attempts.concat([a]);
        };
      };
      case null { bounty.attempts };
    };
    let isFinished = bounty.status == #completed;
    let updated : BountyTypes.Bounty = {
      bounty with
      moderation = #removed;
      currentAttempt = null;
      participant = null;
      attempts;
      status = if (isFinished) bounty.status else #cancelled;
      loadReturned = not isFinished;
    };
    bounties.add(bountyId, updated);
    if (not isFinished) {
      Escrow.refundAll(escrow, notifications, contributions, updated, now);
    };
    actionReports(state, func t = targetBounty(t) == bountyId, "Bounty removed", now);
    notifyParties(
      notifications,
      bounty,
      participant,
      if (isFinished) {
        "Your Bounty \"" # bounty.title # "\" was removed by moderation.";
      } else {
        "Your Bounty \"" # bounty.title # "\" was removed by moderation. Contributors receive claimable refunds of THE LOAD.";
      },
      now,
    );
    #ok(());
  };
};
