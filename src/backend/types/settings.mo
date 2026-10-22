import InspectionTypes "inspection";

module {
  public type VerificationStatus = { #unverified };

  // Candidate JBBJ ledger record. Real settlement stays off; funds are simulated.
  public type SettlementConfig = {
    ledgerCanisterId : ?Text;
    standard : ?Text; // e.g. "ICRC-1"
    verificationStatus : VerificationStatus;
    realSettlementEnabled : Bool; // always false
  };

  public type SettingsState = {
    var inspectionRules : InspectionTypes.InspectionRules;
    var eligibility : InspectionTypes.EligibilityPolicy;
    var settlement : SettlementConfig;
  };
};
