import Map "mo:core/Map";
import List "mo:core/List";
import Principal "mo:core/Principal";
import AccessControl "mo:caffeineai-authorization/access-control";
import InspectionTypes "../types/inspection";
import BountyTypes "../types/bounties";
import ProfileTypes "../types/profiles";

module {
  // Non-trapping admin check: unregistered callers are simply not admins
  // (AccessControl.isAdmin traps with "User is not registered").
  public func isAdmin(state : AccessControl.AccessControlState, caller : Principal) : Bool {
    state.userRoles.get(caller) == ?#admin;
  };

  func no(reason : Text) : InspectionTypes.EligibilityCheck { { eligible = false; reason } };

  // Pluggable voter eligibility: one rule set per policy tag.
  public func isEligible(
    policy : InspectionTypes.EligibilityPolicy,
    caller : Principal,
    bounty : BountyTypes.Bounty,
    profiles : Map.Map<Principal, ProfileTypes.Profile>,
    contributions : List.List<BountyTypes.BountyContribution>,
    now : Int,
  ) : InspectionTypes.EligibilityCheck {
    if (caller.isAnonymous()) { return no("Sign in to join THE INSPECTION") };
    if (caller == bounty.creator) { return no("The bounty creator cannot vote") };
    if (bounty.participant == ?caller) { return no("The participant cannot vote on their own proof") };
    switch (policy) {
      case (#anySignedIn) {};
      case (#profileRequired) {
        if (profiles.get(caller) == null) { return no("Create a profile to vote") };
      };
      case (#minAccountAgeSeconds(seconds)) {
        let ?p = profiles.get(caller) else { return no("Create a profile to vote") };
        if (now - p.createdAt < seconds * 1_000_000_000) {
          return no("Your profile is too new to vote in this inspection");
        };
      };
      case (#contributorsOnly) {
        let contributed = contributions.any(
          func c = c.bountyId == bounty.id and c.contributor == caller
        );
        if (not contributed) { return no("Only contributors to THE LOAD can vote") };
      };
    };
    { eligible = true; reason = "" };
  };
};
