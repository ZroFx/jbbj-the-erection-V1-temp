import Map "mo:core/Map";
import List "mo:core/List";
import Nat "mo:core/Nat";
import Text "mo:core/Text";
import Principal "mo:core/Principal";
import Result "mo:core/Result";
import Types "../types/chat";
import ProfileTypes "../types/profiles";

module {
  let MAX_TEXT_LEN : Nat = 500;
  let MAX_PAGE : Nat = 50;
  let MAX_POSTS_PER_WINDOW : Nat = 10;
  let MIN_INTERVAL_NS : Int = 2_000_000_000; // 2 seconds
  let WINDOW_NS : Int = 60_000_000_000; // 1 minute
  let DUPLICATE_WINDOW_NS : Int = 30_000_000_000; // 30 seconds

  func validChannel(channelId : Text) : Bool {
    let n = channelId.size();
    if (n < 1 or n > 64) { return false };
    for (c in channelId.chars()) {
      let ok = (c >= 'a' and c <= 'z') or (c >= '0' and c <= '9') or c == '-' or c == '_';
      if (not ok) { return false };
    };
    true;
  };

  // Authenticated post: anonymous rejected, profile required, validation + spam checks.
  public func post(
    state : Types.ChatState,
    profiles : Map.Map<Principal, ProfileTypes.Profile>,
    caller : Principal,
    channelId : Text,
    text : Text,
    now : Int,
  ) : Result.Result<Types.ChatMessage, Types.ChatError> {
    if (caller.isAnonymous()) { return #err(#anonymous) };
    let profile = switch (profiles.get(caller)) {
      case (?p) { p };
      case null { return #err(#profileRequired) };
    };
    if (not validChannel(channelId)) { return #err(#invalidChannel) };
    let body = text.trim(#predicate(func c = c == ' ' or c == '\n' or c == '\t' or c == '\r'));
    if (body.size() == 0) { return #err(#emptyMessage) };
    if (body.size() > MAX_TEXT_LEN) { return #err(#messageTooLong) };

    let existing = state.activity.get(caller);
    switch (existing) {
      case (?a) {
        if (now - a.lastPostAt < MIN_INTERVAL_NS) { return #err(#tooFast) };
        if (a.lastText == body and now - a.lastPostAt < DUPLICATE_WINDOW_NS) {
          return #err(#duplicate);
        };
        if (now - a.windowStart < WINDOW_NS and a.windowCount >= MAX_POSTS_PER_WINDOW) {
          return #err(#rateLimited);
        };
      };
      case null {};
    };

    switch (existing) {
      case (?a) {
        if (now - a.windowStart >= WINDOW_NS) {
          a.windowStart := now;
          a.windowCount := 0;
        };
        a.windowCount += 1;
        a.lastPostAt := now;
        a.lastText := body;
      };
      case null {
        state.activity.add(
          caller,
          { var lastPostAt = now; var windowStart = now; var windowCount = 1; var lastText = body },
        );
      };
    };

    let id = state.nextId;
    state.nextId += 1;
    let message : Types.ChatMessage = {
      id;
      channelId;
      author = caller;
      authorUsername = profile.username;
      text = body;
      createdAt = now;
      deleted = false;
    };
    state.messages.add(id, message);
    switch (state.channels.get(channelId)) {
      case (?ids) { ids.add(id) };
      case null {
        let ids = List.empty<Nat>();
        ids.add(id);
        state.channels.add(channelId, ids);
      };
    };
    #ok(message);
  };

  // Newest `limit` (capped at 50) non-deleted messages with id < beforeId, returned oldest-first.
  public func list(state : Types.ChatState, channelId : Text, beforeId : ?Nat, limit : Nat) : Types.ChatPage {
    let cap = if (limit > MAX_PAGE) { MAX_PAGE } else { limit };
    let ids = switch (state.channels.get(channelId)) {
      case (?ids) { ids };
      case null { return { messages = []; hasMore = false } };
    };
    let collected = List.empty<Types.ChatMessage>();
    var hasMore = false;
    for (id in ids.reverseValues()) {
      let inRange = switch (beforeId) {
        case (?b) { id < b };
        case null { true };
      };
      if (inRange) {
        switch (state.messages.get(id)) {
          case (?m) {
            if (not m.deleted) {
              if (collected.size() >= cap) {
                hasMore := true;
                return { messages = collected.reverse().toArray(); hasMore };
              };
              collected.add(m);
            };
          };
          case null {};
        };
      };
    };
    { messages = collected.reverse().toArray(); hasMore };
  };

  // Non-deleted messages with id > afterId, oldest-first, at most 50 (newest 50 when afterId is null).
  public func latest(state : Types.ChatState, channelId : Text, afterId : ?Nat) : [Types.ChatMessage] {
    switch (afterId) {
      case null { list(state, channelId, null, MAX_PAGE).messages };
      case (?after) {
        let ids = switch (state.channels.get(channelId)) {
          case (?ids) { ids };
          case null { return [] };
        };
        let collected = List.empty<Types.ChatMessage>();
        label scan for (id in ids.reverseValues()) {
          if (id <= after) { break scan };
          switch (state.messages.get(id)) {
            case (?m) { if (not m.deleted) { collected.add(m) } };
            case null {};
          };
        };
        // oldest-first, first 50 after the cursor so the client never skips messages
        let ordered = collected.reverse();
        let page = List.empty<Types.ChatMessage>();
        for (m in ordered.values()) {
          if (page.size() < MAX_PAGE) { page.add(m) };
        };
        page.toArray();
      };
    };
  };

  // Soft delete (no admin check here; the mixin enforces it).
  public func softDelete(state : Types.ChatState, channelId : Text, messageId : Nat) : Result.Result<(), Types.ChatError> {
    switch (state.messages.get(messageId)) {
      case (?m) {
        if (m.channelId != channelId) { return #err(#notFound) };
        state.messages.add(messageId, { m with deleted = true });
        #ok(());
      };
      case null { #err(#notFound) };
    };
  };
};
