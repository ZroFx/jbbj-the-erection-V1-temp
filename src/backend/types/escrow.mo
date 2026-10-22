import Map "mo:core/Map";
import List "mo:core/List";
import Common "common";

module {
  // All amounts are demo / simulated JBBJ.
  public type EscrowEntryKind = { #deposit; #release; #refund; #carryOver };

  public type EscrowEntry = {
    id : Nat;
    bountyId : Nat;
    kind : EscrowEntryKind;
    account : Common.UserId;
    amount : Nat;
    timestamp : Common.Timestamp;
  };

  public type ClaimKind = { #reward; #refund };

  public type ClaimStatus = { #claimable; #claimed };

  public type Claim = {
    id : Nat;
    owner : Common.UserId;
    bountyId : Nat;
    bountyTitle : Text;
    kind : ClaimKind;
    amount : Nat;
    status : ClaimStatus;
    createdAt : Common.Timestamp;
    claimedAt : ?Common.Timestamp;
  };

  public type EscrowState = {
    ledger : List.List<EscrowEntry>;
    claims : Map.Map<Nat, Claim>;
    var nextEntryId : Nat;
    var nextClaimId : Nat;
  };
};
