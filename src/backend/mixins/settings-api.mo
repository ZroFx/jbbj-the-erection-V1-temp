import Result "mo:core/Result";
import Text "mo:core/Text";
import Iter "mo:core/Iter";
import AccessControl "mo:caffeineai-authorization/access-control";
import BountyTypes "../types/bounties";
import InspectionTypes "../types/inspection";
import Types "../types/settings";
import Eligibility "../lib/eligibility";

mixin (
  accessControlState : AccessControl.AccessControlState,
  settingsState : Types.SettingsState,
) {
  public query func getInspectionConfig() : async InspectionTypes.InspectionRules {
    settingsState.inspectionRules;
  };

  // Applies only to inspections opened afterwards; open inspections keep their frozen rules.
  public shared ({ caller }) func setInspectionConfig(rules : InspectionTypes.InspectionRules) : async Result.Result<(), BountyTypes.BountyError> {
    if (not Eligibility.isAdmin(accessControlState, caller)) return #err(#unauthorized);
    if (rules.windowSeconds < 3_600) return #err(#invalidInput("Voting window must be at least 1 hour"));
    if (rules.approvalBps < 5_001 or rules.approvalBps > 10_000) return #err(#invalidInput("Approval threshold must be between 50.01% and 100%"));
    if (rules.minVotes < 1) return #err(#invalidInput("Minimum participation must be at least 1 vote"));
    if (rules.disputeWindowSeconds < 3_600) return #err(#invalidInput("Dispute window must be at least 1 hour"));
    settingsState.inspectionRules := rules;
    #ok(());
  };

  public query func getEligibilityPolicy() : async InspectionTypes.EligibilityPolicy {
    settingsState.eligibility;
  };

  public shared ({ caller }) func setEligibilityPolicy(policy : InspectionTypes.EligibilityPolicy) : async Result.Result<(), BountyTypes.BountyError> {
    if (not Eligibility.isAdmin(accessControlState, caller)) return #err(#unauthorized);
    settingsState.eligibility := policy;
    #ok(());
  };

  // Candidate JBBJ ledger record; status stays 'unverified' and real settlement stays off.
  public query func getSettlementConfig() : async Types.SettlementConfig {
    settingsState.settlement;
  };

  public shared ({ caller }) func setSettlementConfig(ledgerCanisterId : ?Text, standard : ?Text) : async Result.Result<(), BountyTypes.BountyError> {
    if (not Eligibility.isAdmin(accessControlState, caller)) return #err(#unauthorized);
    let ledger = switch (ledgerCanisterId) {
      case (?raw) {
        let id = raw.trim(#char ' ');
        if (id.size() == 0) { null } else {
          if (not isPrincipalText(id)) return #err(#invalidInput("Ledger canister ID is not a valid principal"));
          ?id;
        };
      };
      case null { null };
    };
    let std = switch (standard) {
      case (?raw) {
        let s = raw.trim(#char ' ');
        if (s.size() > 32) return #err(#invalidInput("Token standard is too long"));
        if (s.size() == 0) null else ?s;
      };
      case null { null };
    };
    settingsState.settlement := {
      ledgerCanisterId = ledger;
      standard = std;
      verificationStatus = #unverified;
      realSettlementEnabled = false;
    };
    #ok(());
  };

  // Textual principal shape: lowercase base32 groups of 5 separated by '-', last group 1..5 chars.
  func isPrincipalText(t : Text) : Bool {
    if (t.size() > 63) return false;
    let groups = t.split(#char '-').toArray();
    if (groups.size() < 2) return false;
    var i = 0;
    for (g in groups.values()) {
      let last = i + 1 == groups.size();
      if (g.size() == 0 or g.size() > 5 or (not last and g.size() != 5)) return false;
      for (c in g.chars()) {
        if (not ((c >= 'a' and c <= 'z') or (c >= '2' and c <= '7'))) return false;
      };
      i += 1;
    };
    true;
  };
};
