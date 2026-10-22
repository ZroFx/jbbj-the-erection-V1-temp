import Map "mo:core/Map";
import List "mo:core/List";
import Common "common";

module {
  public type ChatMessage = {
    id : Nat;
    channelId : Text;
    author : Common.UserId;
    authorUsername : Text; // snapshot of the author's profile username at post time
    text : Text;
    createdAt : Common.Timestamp;
    deleted : Bool;
  };

  public type ChatError = {
    #anonymous;
    #profileRequired;
    #invalidChannel;
    #emptyMessage;
    #messageTooLong;
    #tooFast; // below the minimum interval between posts
    #rateLimited; // too many posts within the rolling minute
    #duplicate; // identical consecutive message from the same user within the window
    #notFound;
    #notAdmin;
  };

  // Page of messages sorted oldest-first (ascending id). `hasMore` is true when
  // older messages than the first returned one exist in the channel.
  public type ChatPage = {
    messages : [ChatMessage];
    hasMore : Bool;
  };

  // Per-user anti-spam bookkeeping.
  public type UserActivity = {
    var lastPostAt : Common.Timestamp;
    var windowStart : Common.Timestamp;
    var windowCount : Nat;
    var lastText : Text;
  };

  public type ChatState = {
    messages : Map.Map<Nat, ChatMessage>;
    channels : Map.Map<Text, List.List<Nat>>; // channelId -> message ids in ascending order
    activity : Map.Map<Common.UserId, UserActivity>;
    var nextId : Nat;
  };
};
