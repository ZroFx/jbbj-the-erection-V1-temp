import Map "mo:core/Map";
import Common "common";
import BountyTypes "bounties";

module {
  // Rules frozen onto each inspection when it opens.
  public type InspectionRules = {
    windowSeconds : Nat; // default 172_800 (48h)
    approvalBps : Nat; // default 7_000 (70%)
    minVotes : Nat; // admin-set minimum participation
    disputeWindowSeconds : Nat; // default 86_400 (24h)
  };

  // Modular voter eligibility; stronger rule sets (e.g. jury selection) can be added as new tags.
  public type EligibilityPolicy = {
    #anySignedIn;
    #profileRequired;
    #minAccountAgeSeconds : Nat;
    #contributorsOnly;
  };

  public type EligibilityCheck = {
    eligible : Bool;
    reason : Text;
  };

  public type ProposedResult = { #proposedPass; #proposedFail; #inconclusive };

  public type Vote = {
    voter : Common.UserId;
    satisfied : Bool;
    timestamp : Common.Timestamp;
  };

  public type DisputeStatus = { #open; #resolved };

  public type Dispute = {
    id : Nat;
    inspectionId : Nat;
    bountyId : Nat;
    attempt : Nat; // index of the attempt in the bounty's attempt history
    filer : Common.UserId;
    reason : Text;
    createdAt : Common.Timestamp;
    status : DisputeStatus;
    resolutionNote : ?Text;
    resolvedAt : ?Common.Timestamp;
  };

  // Stored record; replaced as a whole on every change.
  public type Inspection = {
    id : Nat;
    bountyId : Nat;
    attempt : Nat;
    participant : Common.UserId;
    rules : InspectionRules;
    eligibility : EligibilityPolicy;
    openedAt : Common.Timestamp;
    closesAt : Common.Timestamp;
    votes : [Vote];
    proposed : ?ProposedResult; // set once the window closes
    withdrawn : Bool;
    finalOutcome : ?BountyTypes.FinalOutcome;
    finalizedAt : ?Common.Timestamp;
    finalNote : ?Text;
  };

  public type InspectionState = {
    inspections : Map.Map<Nat, Inspection>;
    disputes : Map.Map<Nat, Dispute>;
    var nextInspectionId : Nat;
    var nextDisputeId : Nat;
  };

  public type InspectionView = {
    id : Nat;
    bountyId : Nat;
    attempt : Nat;
    participant : Common.UserId;
    rules : InspectionRules;
    eligibility : EligibilityPolicy;
    yes : Nat;
    no : Nat;
    totalVotes : Nat;
    approvalBps : Nat; // current approval in basis points
    openedAt : Common.Timestamp;
    closesAt : Common.Timestamp;
    disputeClosesAt : Common.Timestamp;
    isOpen : Bool;
    proposed : ?ProposedResult;
    withdrawn : Bool;
    disputes : [Dispute];
    finalOutcome : ?BountyTypes.FinalOutcome;
    finalizedAt : ?Common.Timestamp;
    finalNote : ?Text;
  };

  public type VoteStatus = {
    eligible : Bool;
    reason : Text;
    myVote : ?Bool;
  };

  // THE JBBJ JURY queue entry (Jury coming soon — admin review).
  public type JuryCase = {
    dispute : Dispute;
    bountyTitle : Text;
    inspection : ?InspectionView;
  };
};
