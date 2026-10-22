import Map "mo:core/Map";
import List "mo:core/List";
import Result "mo:core/Result";
import Time "mo:core/Time";
import Types "../types/pledges";
import ProfileTypes "../types/profiles";
import ContentTypes "../types/content";
import PledgesLib "../lib/pledges";
import ProfilesLib "../lib/profiles";
import Content "../lib/content";

mixin (
  profiles : Map.Map<Principal, ProfileTypes.Profile>,
  usernames : Map.Map<Text, Principal>,
  pledges : Map.Map<Nat, Types.Pledge>,
  contributions : List.List<Types.Contribution>,
  activity : List.List<Types.ActivityEvent>,
  pledgeState : Types.PledgeState,
  contentState : ContentTypes.ContentState,
) {
  public shared ({ caller }) func createPledge(input : Types.PledgeInput) : async Result.Result<Nat, Types.PledgeError> {
    PledgesLib.createPledge(pledges, activity, pledgeState, profiles, caller, input, Time.now());
  };

  // Same as createPledge, plus an optional teaser stored in the pledge media store. Nothing is stored on error.
  public shared ({ caller }) func createPledgeWithTeaser(input : Types.PledgeInput, teaser : ?ContentTypes.PledgeMedia) : async Result.Result<Nat, Types.PledgeError> {
    let checked : ?ContentTypes.PledgeMedia = switch (teaser) {
      case (?m) {
        switch (Content.checkTeaser(m)) {
          case (#ok(c)) { ?c };
          case (#err(msg)) { return #err(#invalidInput(msg)) };
        };
      };
      case null { null };
    };
    switch (PledgesLib.createPledge(pledges, activity, pledgeState, profiles, caller, input, Time.now())) {
      case (#ok(id)) {
        switch (checked) {
          case (?c) { Content.attachTeaser(contentState, id, c) };
          case null {};
        };
        #ok(id);
      };
      case (#err(e)) { #err(e) };
    };
  };

  public shared ({ caller }) func contributeToPledge(pledgeId : Nat, amount : Nat) : async Result.Result<(), Types.PledgeError> {
    PledgesLib.contribute(pledges, contributions, activity, pledgeState, caller, pledgeId, amount, Time.now());
  };

  public shared ({ caller }) func completePledge(pledgeId : Nat, input : Types.CompletionInput) : async Result.Result<(), Types.PledgeError> {
    PledgesLib.complete(pledges, activity, pledgeState, caller, pledgeId, input, Time.now());
  };

  public query func listPledges() : async [Types.PledgeView] {
    PledgesLib.listPledges(pledges, profiles, contributions, Time.now());
  };

  public query func getPledge(id : Nat) : async ?Types.PledgeDetail {
    PledgesLib.getDetail(pledges, profiles, contributions, activity, id, Time.now());
  };

  public query func getProfileActivity(username : Text) : async ?Types.ProfileActivity {
    switch (ProfilesLib.getByUsername(profiles, usernames, username)) {
      case (?profile) {
        ?PledgesLib.getProfileActivity(profile, pledges, profiles, contributions, Time.now());
      };
      case null { null };
    };
  };

  public query func getDemoMarketCap() : async Nat {
    pledgeState.demoMarketCap;
  };
};
