import Map "mo:core/Map";
import Storage "mo:caffeineai-object-storage/Storage";
import Common "common";

module {
  public type TrackStatus = { #pending; #approved; #rejected };

  public type Track = {
    id : Nat;
    title : Text;
    artist : Text;
    audio : Storage.ExternalBlob;
    mimeType : Text;
    sizeBytes : Nat;
    uploader : Common.UserId;
    uploaderUsername : Text;
    status : TrackStatus;
    permissionConfirmed : Bool;
    createdAt : Common.Timestamp;
    reviewedAt : ?Common.Timestamp;
  };

  public type TrackInput = {
    title : Text;
    artist : Text;
    audio : Storage.ExternalBlob;
    mimeType : Text;
    sizeBytes : Nat;
    permissionConfirmed : Bool;
  };

  public type RadioError = {
    #anonymous;
    #profileRequired;
    #invalidTitle;
    #invalidArtist;
    #permissionRequired;
    #unsupportedType;
    #tooLarge;
    #tooManyPending;
    #notFound;
    #notAdmin;
  };

  public type RadioState = {
    tracks : Map.Map<Nat, Track>;
    var nextId : Nat;
  };
};
