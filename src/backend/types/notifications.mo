import Map "mo:core/Map";
import Common "common";

module {
  public type NotificationKind = {
    #contributionReceived;
    #bountyAccepted;
    #climaxReached;
    #deadlineSoon;
    #proofSubmitted;
    #inspectionOpened;
    #verificationResult;
    #disputeFiled;
    #disputeResolved;
    #claimAvailable;
    #moderationAction;
  };

  public type Notification = {
    id : Nat;
    recipient : Common.UserId;
    kind : NotificationKind;
    bountyId : ?Nat;
    claimId : ?Nat;
    message : Text;
    read : Bool;
    createdAt : Common.Timestamp;
  };

  public type NotificationState = {
    items : Map.Map<Nat, Notification>;
    deadlineWarned : Map.Map<Nat, Nat>; // bountyId -> attempt index already warned
    var nextId : Nat;
  };
};
