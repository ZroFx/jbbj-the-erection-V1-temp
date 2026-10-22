import Map "mo:core/Map";
import Result "mo:core/Result";
import Time "mo:core/Time";
import AccessControl "mo:caffeineai-authorization/access-control";
import Types "../types/radio";
import ProfileTypes "../types/profiles";
import RadioLib "../lib/radio";
import Eligibility "../lib/eligibility";

mixin (
  accessControlState : AccessControl.AccessControlState,
  profiles : Map.Map<Principal, ProfileTypes.Profile>,
  radioState : Types.RadioState,
) {
  // Authenticated callers with a saved profile; new tracks start #pending.
  public shared ({ caller }) func submitTrack(input : Types.TrackInput) : async Result.Result<Types.Track, Types.RadioError> {
    RadioLib.submit(radioState, profiles, caller, input, Time.now());
  };

  // Anonymous allowed; approved tracks only.
  public query func listApprovedTracks() : async [Types.Track] {
    RadioLib.listApproved(radioState);
  };

  // Caller's own tracks of every status.
  public query ({ caller }) func listMyTracks() : async [Types.Track] {
    RadioLib.listByUploader(radioState, caller);
  };

  // Admin only.
  public query ({ caller }) func listPendingTracks() : async Result.Result<[Types.Track], Types.RadioError> {
    if (not Eligibility.isAdmin(accessControlState, caller)) return #err(#notAdmin);
    #ok(RadioLib.listPending(radioState));
  };

  // Admin only.
  public query ({ caller }) func listAllTracks() : async Result.Result<[Types.Track], Types.RadioError> {
    if (not Eligibility.isAdmin(accessControlState, caller)) return #err(#notAdmin);
    #ok(RadioLib.listAll(radioState));
  };

  // Admin only.
  public shared ({ caller }) func approveTrack(id : Nat) : async Result.Result<Types.Track, Types.RadioError> {
    if (not Eligibility.isAdmin(accessControlState, caller)) return #err(#notAdmin);
    RadioLib.approve(radioState, id, Time.now());
  };

  // Admin only.
  public shared ({ caller }) func rejectTrack(id : Nat) : async Result.Result<Types.Track, Types.RadioError> {
    if (not Eligibility.isAdmin(accessControlState, caller)) return #err(#notAdmin);
    RadioLib.reject(radioState, id, Time.now());
  };

  // Admin only; removes the track in any status.
  public shared ({ caller }) func removeTrack(id : Nat) : async Result.Result<(), Types.RadioError> {
    if (not Eligibility.isAdmin(accessControlState, caller)) return #err(#notAdmin);
    RadioLib.remove(radioState, id);
  };
};
