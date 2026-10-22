import Map "mo:core/Map";
import Result "mo:core/Result";
import Time "mo:core/Time";
import Types "../types/profiles";
import ProfilesLib "../lib/profiles";

mixin (
  profiles : Map.Map<Principal, Types.Profile>,
  usernames : Map.Map<Text, Principal>,
) {
  public query ({ caller }) func getCallerProfile() : async ?Types.Profile {
    ProfilesLib.getProfile(profiles, caller);
  };

  public shared ({ caller }) func saveCallerProfile(input : Types.ProfileInput) : async Result.Result<Types.Profile, Types.ProfileError> {
    ProfilesLib.saveProfile(profiles, usernames, caller, input, Time.now());
  };

  public query func getProfileByUsername(username : Text) : async ?Types.Profile {
    ProfilesLib.getByUsername(profiles, usernames, username);
  };

  public query ({ caller }) func isUsernameAvailable(username : Text) : async Bool {
    ProfilesLib.isUsernameAvailable(usernames, username, caller);
  };
};
