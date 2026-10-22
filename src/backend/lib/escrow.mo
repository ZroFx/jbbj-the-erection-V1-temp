import List "mo:core/List";
import Map "mo:core/Map";
import Nat "mo:core/Nat";
import Iter "mo:core/Iter";
import Int "mo:core/Int";
import Principal "mo:core/Principal";
import Result "mo:core/Result";
import Types "../types/escrow";
import BountyTypes "../types/bounties";
import NotificationTypes "../types/notifications";
import SettingsTypes "../types/settings";
import NotificationsLib "notifications";
import SettlementLib "settlement";

module {
  func addEntry(escrow : Types.EscrowState, bountyId : Nat, kind : Types.EscrowEntryKind, account : Principal, amount : Nat, now : Int) {
    escrow.ledger.add({ id = escrow.nextEntryId; bountyId; kind; account; amount; timestamp = now });
    escrow.nextEntryId += 1;
  };

  func addClaim(
    escrow : Types.EscrowState,
    notifications : NotificationTypes.NotificationState,
    bounty : BountyTypes.Bounty,
    owner : Principal,
    kind : Types.ClaimKind,
    amount : Nat,
    now : Int,
  ) : Nat {
    let id = escrow.nextClaimId;
    escrow.nextClaimId += 1;
    escrow.claims.add(
      id,
      {
        id;
        owner;
        bountyId = bounty.id;
        bountyTitle = bounty.title;
        kind;
        amount;
        status = #claimable;
        createdAt = now;
        claimedAt = null;
      },
    );
    let message = switch (kind) {
      case (#reward) {
        "FINISHED ✓ THE LOAD HAS BEEN RELEASED 💦 — " # amount.toText() # " simulated JBBJ is ready to claim for \"" # bounty.title # "\"";
      };
      case (#refund) {
        "Your " # amount.toText() # " simulated JBBJ from \"" # bounty.title # "\" is ready to claim as a refund";
      };
    };
    NotificationsLib.push(notifications, owner, #claimAvailable, ?bounty.id, ?id, message, now);
    id;
  };

  // Simulated JBBJ still held in escrow for a bounty: deposits minus releases and refunds.
  public func held(escrow : Types.EscrowState, bountyId : Nat) : Nat {
    var balance : Int = 0;
    for (e in escrow.ledger.values()) {
      if (e.bountyId == bountyId) {
        switch (e.kind) {
          case (#deposit) { balance += e.amount };
          case (#release or #refund) { balance -= e.amount };
          case (#carryOver) {};
        };
      };
    };
    if (balance > 0) { balance.toNat() } else { 0 };
  };

  // Records an ADD TO THE LOAD deposit into demo escrow.
  public func deposit(escrow : Types.EscrowState, bountyId : Nat, account : Principal, amount : Nat, now : Int) {
    if (amount > 0) { addEntry(escrow, bountyId, #deposit, account, amount, now) };
  };

  // Final pass: releases THE LOAD to the participant as a claimable reward. Returns the claim id.
  public func release(
    escrow : Types.EscrowState,
    notifications : NotificationTypes.NotificationState,
    bounty : BountyTypes.Bounty,
    participant : Principal,
    now : Int,
  ) : Nat {
    addEntry(escrow, bounty.id, #release, participant, bounty.loadTotal, now);
    addClaim(escrow, notifications, bounty, participant, #reward, bounty.loadTotal, now);
  };

  // Auto-reopen: escrow is kept for the next attempt.
  public func carryOver(escrow : Types.EscrowState, bounty : BountyTypes.Bounty, now : Int) {
    addEntry(escrow, bounty.id, #carryOver, bounty.participant ?? bounty.creator, held(escrow, bounty.id), now);
  };

  // No-reopen / cancel / removal: each contributor's amount becomes a claimable refund.
  // Runs at most once per bounty: nothing is refunded when escrow no longer holds funds.
  public func refundAll(
    escrow : Types.EscrowState,
    notifications : NotificationTypes.NotificationState,
    contributions : List.List<BountyTypes.BountyContribution>,
    bounty : BountyTypes.Bounty,
    now : Int,
  ) {
    if (held(escrow, bounty.id) == 0) { return };
    let totals = Map.empty<Principal, Nat>();
    for (c in contributions.values()) {
      if (c.bountyId == bounty.id) {
        totals.add(c.contributor, (totals.get(c.contributor) ?? 0) + c.amount);
      };
    };
    for ((p, amount) in totals.entries()) {
      if (amount > 0) {
        addEntry(escrow, bounty.id, #refund, p, amount, now);
        ignore addClaim(escrow, notifications, bounty, p, #refund, amount, now);
      };
    };
  };

  public func ledgerFor(escrow : Types.EscrowState, bountyId : Nat) : [Types.EscrowEntry] {
    escrow.ledger.filter(func e = e.bountyId == bountyId).toArray();
  };

  public func claimsFor(escrow : Types.EscrowState, owner : Principal) : [Types.Claim] {
    escrow.claims.values().filter(func c = c.owner == owner).toArray().sort(
      func(a, b) = Int.compare(b.createdAt, a.createdAt)
    );
  };

  // Pays a claim exactly once through the settlement layer.
  public func claim(
    escrow : Types.EscrowState,
    settings : SettingsTypes.SettingsState,
    caller : Principal,
    claimId : Nat,
    now : Int,
  ) : Result.Result<Types.Claim, BountyTypes.BountyError> {
    if (caller.isAnonymous()) { return #err(#anonymous) };
    let ?c = escrow.claims.get(claimId) else { return #err(#notFound) };
    if (c.owner != caller) { return #err(#unauthorized) };
    if (c.status == #claimed) { return #err(#alreadyClaimed) };
    // Mark claimed BEFORE settlement so a repeated or concurrent call can never pay twice.
    let claimed : Types.Claim = { c with status = #claimed; claimedAt = ?now };
    escrow.claims.add(claimId, claimed);
    switch (SettlementLib.settle(settings.settlement, c.owner, c.amount)) {
      case (#ok(())) { #ok(claimed) };
      case (#err(msg)) {
        escrow.claims.add(claimId, c);
        #err(#invalidState(msg));
      };
    };
  };
};
