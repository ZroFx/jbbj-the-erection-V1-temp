import Result "mo:core/Result";
import SettingsTypes "../types/settings";

module {
  // The only settlement mode available: simulated JBBJ. Real ledger transfers plug in here later.
  public type SettlementMode = { #simulated };

  public let mode : SettlementMode = #simulated;

  public func defaultConfig() : SettingsTypes.SettlementConfig {
    {
      ledgerCanisterId = null;
      standard = null;
      verificationStatus = #unverified;
      realSettlementEnabled = false;
    };
  };

  // Pays `amount` simulated JBBJ to `account`. Swappable for verified ledger settlement.
  // Simulated mode moves no real tokens: the claim record itself is the payout receipt.
  public func settle(
    config : SettingsTypes.SettlementConfig,
    account : Principal,
    amount : Nat,
  ) : Result.Result<(), Text> {
    ignore (account, amount);
    if (config.realSettlementEnabled) {
      return #err("Real JBBJ settlement is not available yet; only simulated funds are supported");
    };
    switch (mode) {
      case (#simulated) { #ok(()) };
    };
  };
};
