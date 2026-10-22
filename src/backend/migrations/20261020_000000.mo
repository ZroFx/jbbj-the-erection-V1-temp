import Map "mo:core/Map";
import Set "mo:core/Set";
import Storage "mo:caffeineai-object-storage/Storage";

module {
  type PostMediaKind = { #image; #gif; #video; #embedLink; #link };

  type Post = {
    id : Nat;
    creator : Principal;
    title : Text;
    description : Text;
    mediaKind : PostMediaKind;
    media : ?Storage.ExternalBlob;
    link : ?Text;
    mcSnapshot : Nat;
    mcOverride : ?Nat;
    createdAt : Int;
    updatedAt : Int;
  };

  type MilestoneOverride = {
    title : ?Text;
    description : ?Text;
    mcTarget : ?Nat;
  };

  type PledgeMedia = {
    media : ?Storage.ExternalBlob;
    mediaKind : Text;
    link : ?Text;
  };

  type ContentState = {
    posts : Map.Map<Nat, Post>;
    var nextPostId : Nat;
    hiddenMilestones : Set.Set<Text>;
    milestoneOverrides : Map.Map<Text, MilestoneOverride>;
    pledgeMedia : Map.Map<Nat, PledgeMedia>;
  };

  // Subset form: unchanged fields carry through.
  type OldActor = {};

  type NewActor = {
    contentState : ContentState;
  };

  public func migration(_old : OldActor) : NewActor {
    {
      contentState = {
        posts = Map.empty();
        var nextPostId = 0;
        hiddenMilestones = Set.empty();
        milestoneOverrides = Map.empty();
        pledgeMedia = Map.empty();
      };
    };
  };
};
