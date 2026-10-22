import Map "mo:core/Map";
import Result "mo:core/Result";
import Time "mo:core/Time";
import AccessControl "mo:caffeineai-authorization/access-control";
import Types "../types/chat";
import ProfileTypes "../types/profiles";
import Chat "../lib/chat";
import Eligibility "../lib/eligibility";

mixin (
  accessControlState : AccessControl.AccessControlState,
  profiles : Map.Map<Principal, ProfileTypes.Profile>,
  chatState : Types.ChatState,
) {
  // Authenticated callers with a saved profile only. Never relies on role registration.
  public shared ({ caller }) func postChatMessage(channelId : Text, text : Text) : async Result.Result<Types.ChatMessage, Types.ChatError> {
    Chat.post(chatState, profiles, caller, channelId, text, Time.now());
  };

  // Anonymous allowed. Returns the newest `limit` (<= 50) messages with id < beforeId, oldest-first, plus hasMore.
  public query func listChatMessages(channelId : Text, beforeId : ?Nat, limit : Nat) : async Types.ChatPage {
    Chat.list(chatState, channelId, beforeId, limit);
  };

  // Anonymous allowed. Messages with id > afterId, oldest-first (max 50).
  public query func getChatLatest(channelId : Text, afterId : ?Nat) : async [Types.ChatMessage] {
    Chat.latest(chatState, channelId, afterId);
  };

  // Admin only (non-trapping check). Soft delete.
  public shared ({ caller }) func deleteChatMessage(channelId : Text, messageId : Nat) : async Result.Result<(), Types.ChatError> {
    if (not Eligibility.isAdmin(accessControlState, caller)) { return #err(#notAdmin) };
    Chat.softDelete(chatState, channelId, messageId);
  };
};
