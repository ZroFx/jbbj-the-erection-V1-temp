import Map "mo:core/Map";
import Set "mo:core/Set";
import Storage "mo:caffeineai-object-storage/Storage";
import Common "common";

module {
  public type PostMediaKind = { #image; #gif; #video; #embedLink; #link };

  // Stored record; replaced as a whole in the map on every change.
  public type Post = {
    id : Nat;
    creator : Common.UserId;
    title : Text;
    description : Text; // may be empty
    mediaKind : PostMediaKind;
    media : ?Storage.ExternalBlob;
    link : ?Text;
    mcSnapshot : Nat; // market cap in whole USD at publish time
    mcOverride : ?Nat;
    createdAt : Common.Timestamp;
    updatedAt : Common.Timestamp;
  };

  public type PostView = {
    id : Nat;
    creator : Common.UserId;
    title : Text;
    description : Text;
    mediaKind : PostMediaKind;
    media : ?Storage.ExternalBlob;
    link : ?Text;
    mcSnapshot : Nat;
    mcOverride : ?Nat;
    mc : Nat; // effective placement: override if present, else snapshot
    createdAt : Common.Timestamp;
    updatedAt : Common.Timestamp;
  };

  public type PostInput = {
    title : Text;
    description : Text;
    mediaKind : PostMediaKind;
    media : ?Storage.ExternalBlob;
    link : ?Text;
    mcSnapshot : Nat; // caller-supplied verified market cap in whole USD
    mcOverride : ?Nat;
  };

  public type PostMediaInput = {
    mediaKind : PostMediaKind;
    media : ?Storage.ExternalBlob;
    link : ?Text;
  };

  // `newMedia` null = keep current media. `mcOverride` is applied as given (null clears the override).
  public type PostUpdate = {
    title : Text;
    description : Text;
    newMedia : ?PostMediaInput;
    mcOverride : ?Nat;
  };

  // Overrides applied to a hardcoded frontend milestone; null fields keep the hardcoded value.
  public type MilestoneOverride = {
    title : ?Text;
    description : ?Text;
    mcTarget : ?Nat;
  };

  public type MilestoneOverrideView = {
    id : Text;
    title : ?Text;
    description : ?Text;
    mcTarget : ?Nat;
  };

  // Admin-attached media on a challenge; mediaKind is "image" | "video" | "gif" | "embedLink" | "link".
  public type PledgeMedia = {
    media : ?Storage.ExternalBlob;
    mediaKind : Text;
    link : ?Text;
  };

  public type PledgeMediaView = {
    pledgeId : Nat;
    media : ?Storage.ExternalBlob;
    mediaKind : Text;
    link : ?Text;
  };

  // `newMedia` null = keep current admin media. `mcTarget` null = Immediate (same meaning as Pledge.mcTarget).
  public type PledgeUpdate = {
    title : Text;
    description : Text;
    mcTarget : ?Nat;
    newMedia : ?PledgeMedia;
  };

  public type MilestoneUpdate = {
    title : ?Text;
    description : ?Text;
    mcTarget : ?Nat;
  };

  public type ContentError = {
    #unauthorized;
    #notFound;
    #invalid : Text;
  };

  public type ContentState = {
    posts : Map.Map<Nat, Post>;
    var nextPostId : Nat;
    hiddenMilestones : Set.Set<Text>;
    milestoneOverrides : Map.Map<Text, MilestoneOverride>;
    pledgeMedia : Map.Map<Nat, PledgeMedia>;
  };
};
