import Map "mo:core/Map";
import Principal "mo:core/Principal";
import Result "mo:core/Result";
import Time "mo:core/Time";
import BountyTypes "../types/bounties";
import Types "../types/escrow";
import NotificationTypes "../types/notifications";
import SettingsTypes "../types/settings";
import EscrowLib "../lib/escrow";

mixin (
  bounties : Map.Map<Nat, BountyTypes.Bounty>,
  escrowState : Types.EscrowState,
  notificationState : NotificationTypes.NotificationState,
  settingsState : SettingsTypes.SettingsState,
) {
  // Public, verifiable demo-escrow history for a bounty (simulated JBBJ).
  public query func getEscrowLedger(bountyId : Nat) : async [Types.EscrowEntry] {
    EscrowLib.ledgerFor(escrowState, bountyId);
  };

  public query ({ caller }) func listMyClaims() : async [Types.Claim] {
    if (caller.isAnonymous()) { return [] };
    EscrowLib.claimsFor(escrowState, caller);
  };

  // Each claim pays out once; repeat calls return #alreadyClaimed.
  public shared ({ caller }) func claimPayout(claimId : Nat) : async Result.Result<Types.Claim, BountyTypes.BountyError> {
    ignore (bounties, notificationState);
    EscrowLib.claim(escrowState, settingsState, caller, claimId, Time.now());
  };
};
