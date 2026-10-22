import Map "mo:core/Map";

module {
  type PendingLoad = {
    id : Nat;
    creator : Principal;
    title : Text;
    description : Text;
    proofRequirements : Text;
    bountyType : { #immediate; #mcTriggered };
    mcTarget : ?Nat;
    durationSeconds : Nat;
    minLoad : Nat;
    fundingStatus : { #awaitingVerifiedFunding };
    createdAt : Int;
  };

  type LoadState = {
    pending : Map.Map<Nat, PendingLoad>;
    var nextId : Nat;
  };

  // Subset form: unchanged fields carry through.
  type OldActor = {};

  type NewActor = {
    loadState : LoadState;
  };

  public func migration(_old : OldActor) : NewActor {
    {
      loadState = {
        pending = Map.empty();
        var nextId = 0;
      };
    };
  };
};
