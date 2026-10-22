import Map "mo:core/Map";
import List "mo:core/List";
import Result "mo:core/Result";
import Time "mo:core/Time";
import Types "../types/bounties";
import ProfileTypes "../types/profiles";
import PledgeTypes "../types/pledges";
import InspectionTypes "../types/inspection";
import EscrowTypes "../types/escrow";
import NotificationTypes "../types/notifications";
import BountiesLib "../lib/bounties";

// WHO'S HARD ENOUGH? proposals and LOAD ME UP pending items. No funding is ever recorded here.
mixin (
  profiles : Map.Map<Principal, ProfileTypes.Profile>,
  bounties : Map.Map<Nat, Types.Bounty>,
  bountyContributions : List.List<Types.BountyContribution>,
  bountyState : Types.BountyState,
  pledgeState : PledgeTypes.PledgeState,
  inspectionState : InspectionTypes.InspectionState,
  escrowState : EscrowTypes.EscrowState,
  notificationState : NotificationTypes.NotificationState,
  loadState : Types.LoadState,
  pledges : Map.Map<Nat, PledgeTypes.Pledge>,
  activity : List.List<PledgeTypes.ActivityEvent>,
) {
  func proposalCtx() : BountiesLib.Ctx {
    {
      bounties;
      contributions = bountyContributions;
      escrow = escrowState;
      notifications = notificationState;
    };
  };

  public shared ({ caller }) func createProposal(input : Types.ProposalInput) : async Result.Result<Nat, Types.BountyError> {
    BountiesLib.createProposal(proposalCtx(), bountyState, profiles, caller, input, Time.now());
  };

  public shared ({ caller }) func acceptProposal(bountyId : Nat) : async Result.Result<Nat, Types.BountyError> {
    BountiesLib.acceptProposal(proposalCtx(), pledgeState, pledges, activity, profiles, caller, bountyId, Time.now());
  };

  public query func listOpenProposals() : async [Types.BountyCard] {
    BountiesLib.listOpenProposals(bounties, bountyContributions, profiles, inspectionState, Time.now());
  };

  public shared ({ caller }) func createLoadMeUp(input : Types.LoadMeUpInput) : async Result.Result<Nat, Types.BountyError> {
    BountiesLib.createPendingLoad(loadState, profiles, caller, input, Time.now());
  };

  public shared query ({ caller }) func listMyPendingLoads() : async [Types.PendingLoad] {
    BountiesLib.listPendingLoads(loadState, caller);
  };
};
