import Map "mo:core/Map";
import Principal "mo:core/Principal";
import Text "mo:core/Text";
import Result "mo:core/Result";
import Types "../types/profiles";

module {
  public type Profiles = Map.Map<Principal, Types.Profile>;
  public type Usernames = Map.Map<Text, Principal>; // lowercase username -> owner

  // Lowercased key used for case-insensitive uniqueness.
  public func normalizeUsername(username : Text) : Text {
    username.toLower();
  };

  // Returns ?errorMessage when the username is invalid (3-20 chars, letters, digits, _).
  public func validateUsername(username : Text) : ?Text {
    let len = username.size();
    if (len < 3 or len > 20) {
      return ?"Username must be 3-20 characters";
    };
    for (c in username.chars()) {
      let ok = (c >= 'a' and c <= 'z') or (c >= 'A' and c <= 'Z') or (c >= '0' and c <= '9') or c == '_';
      if (not ok) {
        return ?"Username may only contain letters, digits and underscores";
      };
    };
    null;
  };

  public func getProfile(profiles : Profiles, owner : Principal) : ?Types.Profile {
    profiles.get(owner);
  };

  public func getByUsername(profiles : Profiles, usernames : Usernames, username : Text) : ?Types.Profile {
    switch (usernames.get(normalizeUsername(username))) {
      case (?owner) { profiles.get(owner) };
      case null { null };
    };
  };

  // Available when valid and not claimed by anyone other than `caller`.
  public func isUsernameAvailable(usernames : Usernames, username : Text, caller : Principal) : Bool {
    if (validateUsername(username) != null) { return false };
    switch (usernames.get(normalizeUsername(username))) {
      case (?owner) { owner == caller };
      case null { true };
    };
  };

  public func saveProfile(
    profiles : Profiles,
    usernames : Usernames,
    caller : Principal,
    input : Types.ProfileInput,
    now : Int,
  ) : Result.Result<Types.Profile, Types.ProfileError> {
    if (caller.isAnonymous()) { return #err(#anonymous) };
    switch (validateUsername(input.username)) {
      case (?msg) { return #err(#invalidUsername(msg)) };
      case null {};
    };
    let key = normalizeUsername(input.username);
    switch (usernames.get(key)) {
      case (?owner) {
        if (owner != caller) { return #err(#usernameTaken) };
      };
      case null {};
    };
    let existing = profiles.get(caller);
    switch (existing) {
      case (?old) {
        let oldKey = normalizeUsername(old.username);
        if (oldKey != key) { usernames.remove(oldKey) };
      };
      case null {};
    };
    let profile : Types.Profile = {
      owner = caller;
      username = input.username;
      avatar = input.avatar;
      bio = input.bio;
      x = input.x;
      youtube = input.youtube;
      tiktok = input.tiktok;
      instagram = input.instagram;
      createdAt = switch (existing) { case (?old) { old.createdAt }; case null { now } };
      isDemo = switch (existing) { case (?old) { old.isDemo }; case null { false } };
    };
    profiles.add(caller, profile);
    usernames.add(key, caller);
    #ok(profile);
  };

  public func toPublic(profile : Types.Profile) : Types.PublicProfile {
    {
      owner = profile.owner;
      username = profile.username;
      avatar = profile.avatar;
      x = profile.x;
      youtube = profile.youtube;
      tiktok = profile.tiktok;
      instagram = profile.instagram;
      isDemo = profile.isDemo;
    };
  };
};
