import Map "mo:core/Map";
import List "mo:core/List";
import Result "mo:core/Result";
import Time "mo:core/Time";
import AccessControl "mo:caffeineai-authorization/access-control";
import BountyTypes "../types/bounties";
import ProfileTypes "../types/profiles";
import PledgeTypes "../types/pledges";
import Types "../types/inspection";
import EscrowTypes "../types/escrow";
import NotificationTypes "../types/notifications";
import SettingsTypes "../types/settings";
import InspectionLib "../lib/inspection";
import Eligibility "../lib/eligibility";

mixin (
  accessControlState : AccessControl.AccessControlState,
  profiles : Map.Map<Principal, ProfileTypes.Profile>,
  bounties : Map.Map<Nat, BountyTypes.Bounty>,
  bountyContributions : List.List<BountyTypes.BountyContribution>,
  pledgeState : PledgeTypes.PledgeState,
  inspectionState : Types.InspectionState,
  escrowState : EscrowTypes.EscrowState,
  notificationState : NotificationTypes.NotificationState,
  settingsState : SettingsTypes.SettingsState,
) {
  // SATISFIED ✓ (true) or NOT SATISFIED ✗ (false); one vote per account per proof.
  public shared ({ caller }) func castVote(bountyId : Nat, satisfied : Bool) : async Result.Result<(), BountyTypes.BountyError> {
    InspectionLib.castVote(
      inspectionState,
      settingsState,
      bounties,
      profiles,
      bountyContributions,
      notificationState,
      caller,
      bountyId,
      satisfied,
      Time.now(),
    );
  };

  public query ({ caller }) func canCallerVote(bountyId : Nat) : async Types.VoteStatus {
    InspectionLib.voteStatus(inspectionState, bounties, profiles, bountyContributions, caller, bountyId, Time.now());
  };

  public query func getInspection(bountyId : Nat) : async ?Types.InspectionView {
    InspectionLib.getView(inspectionState, bountyId, Time.now());
  };

  public query func getInspectionHistory(bountyId : Nat) : async [Types.InspectionView] {
    InspectionLib.history(inspectionState, bountyId, Time.now());
  };

  public shared ({ caller }) func fileDispute(bountyId : Nat, reason : Text) : async Result.Result<Nat, BountyTypes.BountyError> {
    InspectionLib.fileDispute(inspectionState, bounties, bountyContributions, notificationState, caller, bountyId, reason, Time.now());
  };

  // THE JBBJ JURY queue — Jury coming soon — admin review.
  public query ({ caller }) func listJuryQueue() : async [Types.JuryCase] {
    if (not Eligibility.isAdmin(accessControlState, caller)) { return [] };
    InspectionLib.juryQueue(inspectionState, bounties, Time.now());
  };

  public shared ({ caller }) func resolveDispute(disputeId : Nat, note : Text) : async Result.Result<(), BountyTypes.BountyError> {
    if (not Eligibility.isAdmin(accessControlState, caller)) { return #err(#unauthorized) };
    InspectionLib.resolveDispute(inspectionState, bounties, notificationState, disputeId, note, Time.now());
  };

  // Admin-only final verification; the only path that releases or refunds escrow.
  public shared ({ caller }) func finalizeInspection(bountyId : Nat, pass : Bool, note : Text) : async Result.Result<(), BountyTypes.BountyError> {
    if (not Eligibility.isAdmin(accessControlState, caller)) { return #err(#unauthorized) };
    InspectionLib.finalize(
      inspectionState,
      bounties,
      bountyContributions,
      escrowState,
      notificationState,
      pledgeState.demoMarketCap,
      bountyId,
      pass,
      note,
      Time.now(),
    );
  };
};
