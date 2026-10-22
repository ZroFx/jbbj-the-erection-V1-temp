import Map "mo:core/Map";
import List "mo:core/List";

module {
  type ChatMessage = {
    id : Nat;
    channelId : Text;
    author : Principal;
    authorUsername : Text;
    text : Text;
    createdAt : Int;
    deleted : Bool;
  };

  type UserActivity = {
    var lastPostAt : Int;
    var windowStart : Int;
    var windowCount : Nat;
    var lastText : Text;
  };

  type ChatState = {
    messages : Map.Map<Nat, ChatMessage>;
    channels : Map.Map<Text, List.List<Nat>>;
    activity : Map.Map<Principal, UserActivity>;
    var nextId : Nat;
  };

  type TrackStatus = { #pending; #approved; #rejected };

  type Track = {
    id : Nat;
    title : Text;
    artist : Text;
    audio : Blob;
    mimeType : Text;
    sizeBytes : Nat;
    uploader : Principal;
    uploaderUsername : Text;
    status : TrackStatus;
    permissionConfirmed : Bool;
    createdAt : Int;
    reviewedAt : ?Int;
  };

  type RadioState = {
    tracks : Map.Map<Nat, Track>;
    var nextId : Nat;
  };

  // Subset form: unchanged fields carry through.
  type OldActor = {};

  type NewActor = {
    chatState : ChatState;
    radioState : RadioState;
  };

  public func migration(_old : OldActor) : NewActor {
    {
      chatState = {
        messages = Map.empty();
        channels = Map.empty();
        activity = Map.empty();
        var nextId = 0;
      };
      radioState = {
        tracks = Map.empty();
        var nextId = 0;
      };
    };
  };
};
