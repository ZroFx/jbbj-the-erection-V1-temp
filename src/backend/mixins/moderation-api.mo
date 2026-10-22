import Map "mo:core/Map";
import List "mo:core/List";
import Result "mo:core/Result";
import Time "mo:core/Time";
import AccessControl "mo:caffeineai-authorization/access-control";
import BountyTypes "../types/bounties";
import Types "../types/moderation";
import EscrowTypes "../types/escrow";
import NotificationTypes "../types/notifications";
import Moderation "../lib/moderation";
import Eligibility "../lib/eligibility";

mixin (
  accessControlState : AccessControl.AccessControlState,
  bounties : Map.Map<Nat, BountyTypes.Bounty>,
  bountyContributions : List.List<BountyTypes.BountyContribution>,
  escrowState : EscrowTypes.EscrowState,
  moderationState : Types.ModerationState,
  notificationState : NotificationTypes.NotificationState,
) {
  public shared ({ caller }) func reportContent(target : Types.ReportTarget, category : Types.ReportCategory, details : Text) : async Result.Result<Nat, BountyTypes.BountyError> {
    Moderation.report(moderationState, bounties, caller, target, category, details, Time.now());
  };

  public query ({ caller }) func listReports() : async [Types.ReportView] {
    if (not Eligibility.isAdmin(accessControlState, caller)) return [];
    Moderation.list(moderationState, bounties);
  };

  public shared ({ caller }) func dismissReport(reportId : Nat) : async Result.Result<(), BountyTypes.BountyError> {
    if (not Eligibility.isAdmin(accessControlState, caller)) return #err(#unauthorized);
    Moderation.dismiss(moderationState, reportId, Time.now());
  };

  public shared ({ caller }) func hideBounty(bountyId : Nat) : async Result.Result<(), BountyTypes.BountyError> {
    if (not Eligibility.isAdmin(accessControlState, caller)) return #err(#unauthorized);
    Moderation.setBountyModeration(moderationState, bounties, notificationState, bountyId, #hidden, Time.now());
  };

  public shared ({ caller }) func unhideBounty(bountyId : Nat) : async Result.Result<(), BountyTypes.BountyError> {
    if (not Eligibility.isAdmin(accessControlState, caller)) return #err(#unauthorized);
    Moderation.setBountyModeration(moderationState, bounties, notificationState, bountyId, #visible, Time.now());
  };

  public shared ({ caller }) func hideProof(bountyId : Nat, attempt : Nat) : async Result.Result<(), BountyTypes.BountyError> {
    if (not Eligibility.isAdmin(accessControlState, caller)) return #err(#unauthorized);
    Moderation.hideProof(moderationState, bounties, notificationState, bountyId, attempt, Time.now());
  };

  // Removes the bounty and makes every contributor's amount a claimable refund.
  public shared ({ caller }) func removeBounty(bountyId : Nat) : async Result.Result<(), BountyTypes.BountyError> {
    if (not Eligibility.isAdmin(accessControlState, caller)) return #err(#unauthorized);
    Moderation.removeBounty(moderationState, bounties, bountyContributions, escrowState, notificationState, bountyId, Time.now());
  };
};
