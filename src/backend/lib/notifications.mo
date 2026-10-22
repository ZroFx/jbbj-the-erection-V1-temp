import Map "mo:core/Map";
import Nat "mo:core/Nat";
import Iter "mo:core/Iter";
import Types "../types/notifications";

module {
  // Shared helper used by every domain to notify a user.
  public func push(
    state : Types.NotificationState,
    recipient : Principal,
    kind : Types.NotificationKind,
    bountyId : ?Nat,
    claimId : ?Nat,
    message : Text,
    now : Int,
  ) {
    let id = state.nextId;
    state.nextId += 1;
    state.items.add(
      id,
      { id; recipient; kind; bountyId; claimId; message; read = false; createdAt = now },
    );
  };

  // Newest first.
  public func listFor(state : Types.NotificationState, recipient : Principal) : [Types.Notification] {
    state.items.reverseEntries()
      .filterMap(func((_, n)) = if (n.recipient == recipient) ?n else null)
      .toArray();
  };

  public func unreadCount(state : Types.NotificationState, recipient : Principal) : Nat {
    var count = 0;
    for (n in state.items.values()) {
      if (n.recipient == recipient and not n.read) { count += 1 };
    };
    count;
  };

  public func markRead(state : Types.NotificationState, recipient : Principal, id : Nat) : Bool {
    switch (state.items.get(id)) {
      case (?n) {
        if (n.recipient != recipient) return false;
        if (not n.read) { state.items.add(id, { n with read = true }) };
        true;
      };
      case null { false };
    };
  };

  public func markAllRead(state : Types.NotificationState, recipient : Principal) : Nat {
    let unread = state.items.entries()
      .filter(func((_, n)) = n.recipient == recipient and not n.read)
      .toArray();
    for ((id, n) in unread.values()) {
      state.items.add(id, { n with read = true });
    };
    unread.size();
  };
};
