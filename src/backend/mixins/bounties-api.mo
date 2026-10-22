import Map "mo:core/Map";
import List "mo:core/List";
import Result "mo:core/Result";
import Time "mo:core/Time";
import AccessControl "mo:caffeineai-authorization/access-control";
import Types "../types/bounties";
import ProfileTypes "../types/profiles";
import PledgeTypes "../types/pledges";
import InspectionTypes "../types/inspection";
import EscrowTypes "../types/escrow";
import NotificationTypes "../types/notifications";
import SettingsTypes "../types/settings";
import BountiesLib "../lib/bounties";
import InspectionLib "../lib/inspection";
import ProfilesLib "../lib/profiles";
import Eligibility "../lib/eligibility";

mixin (
  accessControlState : AccessControl.AccessControlState,
  profiles : Map.Map<Principal, ProfileTypes.Profile>,
  usernames : Map.Map<Text, Principal>,
  bounties : Map.Map<Nat, Types.Bounty>,
  bountyContributions : List.List<Types.BountyContribution>,
  bountyState : Types.BountyState,
  pledgeState : PledgeTypes.PledgeState,
  inspectionState : InspectionTypes.InspectionState,
  escrowState : EscrowTypes.EscrowState,
  notificationState : NotificationTypes.NotificationState,
  settingsState : SettingsTypes.SettingsState,
) {
  // Shared references (not copies) to bounty state, built per call.
  func ctx() : BountiesLib.Ctx {
    let now = Time.now();
    InspectionLib.sweep(inspectionState, bounties, notificationState, now);
    {
      bounties;
      contributions = bountyContributions;
      escrow = escrowState;
      notifications = notificationState;
    };
  };

  public shared ({ caller }) func createBounty(input : Types.BountyInput) : async Result.Result<Nat, Types.BountyError> {
    BountiesLib.createBounty(ctx(), bountyState, profiles, caller, input, Time.now());
  };

  public shared ({ caller }) func updateBounty(bountyId : Nat, input : Types.BountyUpdateInput) : async Result.Result<(), Types.BountyError> {
    BountiesLib.updateBounty(ctx(), caller, bountyId, input, Time.now());
  };

  public shared ({ caller }) func cancelBounty(bountyId : Nat) : async Result.Result<(), Types.BountyError> {
    BountiesLib.cancelBounty(ctx(), caller, bountyId, Time.now());
  };

  public shared ({ caller }) func addToTheLoad(bountyId : Nat, amount : Nat) : async Result.Result<(), Types.BountyError> {
    BountiesLib.addToTheLoad(ctx(), bountyState, profiles, caller, bountyId, amount, Time.now());
  };

  public shared ({ caller }) func getHard(bountyId : Nat) : async Result.Result<(), Types.BountyError> {
    BountiesLib.getHard(ctx(), pledgeState, profiles, caller, bountyId, Time.now(), true);
  };

  // Proof before the completion deadline opens THE INSPECTION with the current rules frozen onto it.
  public shared ({ caller }) func submitBountyProof(bountyId : Nat, input : Types.ProofInput) : async Result.Result<(), Types.BountyError> {
    let now = Time.now();
    switch (BountiesLib.submitProof(ctx(), caller, bountyId, input, now)) {
      case (#ok(attempt)) {
        ignore InspectionLib.open(inspectionState, settingsState, bountyId, attempt, caller, now);
        #ok(());
      };
      case (#err(e)) { #err(e) };
    };
  };

  public shared ({ caller }) func withdrawProof(bountyId : Nat) : async Result.Result<(), Types.BountyError> {
    BountiesLib.withdrawProof(ctx(), inspectionState, caller, bountyId, Time.now());
  };

  // Superseded by THE INSPECTION + admin finalization.
  public shared ({ caller }) func approveBountyProof(bountyId : Nat) : async Result.Result<(), Types.BountyError> {
    ignore (caller, bountyId);
    #err(#invalidState("Superseded: proof is verified through THE INSPECTION and admin finalization"));
  };

  // Superseded by THE INSPECTION + admin finalization.
  public shared ({ caller }) func rejectBountyProof(bountyId : Nat) : async Result.Result<(), Types.BountyError> {
    ignore (caller, bountyId);
    #err(#invalidState("Superseded: proof is verified through THE INSPECTION and admin finalization"));
  };

  public shared ({ caller }) func reopenBounty(bountyId : Nat) : async Result.Result<(), Types.BountyError> {
    BountiesLib.reopenBounty(ctx(), caller, bountyId, Time.now());
  };

  // Admin-only demo control: updates the shared demo market cap returned by getDemoMarketCap.
  public shared ({ caller }) func setDemoMarketCap(newMc : Nat) : async Result.Result<(), Types.BountyError> {
    if (not Eligibility.isAdmin(accessControlState, caller)) { return #err(#unauthorized) };
    BountiesLib.setDemoMarketCap(ctx(), pledgeState, caller, newMc, Time.now());
  };

  public query func listBounties() : async [Types.BountyCard] {
    BountiesLib.listBounties(bounties, bountyContributions, profiles, inspectionState, Time.now());
  };

  public query func getBounty(bountyId : Nat) : async ?Types.BountyDetail {
    BountiesLib.getDetail(bounties, bountyContributions, profiles, inspectionState, bountyId, Time.now());
  };

  public query func getBountyBoardStats() : async Types.BountyBoardStats {
    BountiesLib.getStats(bounties, pledgeState, inspectionState, Time.now());
  };

  public query func getBountiesForProfile(username : Text) : async ?Types.ProfileBounties {
    switch (ProfilesLib.getByUsername(profiles, usernames, username)) {
      case (?p) { ?BountiesLib.getForProfile(p, bounties, bountyContributions, profiles, inspectionState, Time.now()) };
      case null { null };
    };
  };
};
