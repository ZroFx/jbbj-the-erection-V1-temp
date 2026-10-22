import Map "mo:core/Map";
import Common "common";

module {
  public type ReportCategory = { #dangerous; #illegal; #nonConsensual; #abusive; #other };

  public type ReportTarget = {
    #bounty : Nat;
    #proof : { bountyId : Nat; attempt : Nat };
  };

  public type ReportStatus = { #open; #dismissed; #actioned };

  public type Report = {
    id : Nat;
    reporter : Common.UserId;
    target : ReportTarget;
    category : ReportCategory;
    details : Text;
    createdAt : Common.Timestamp;
    status : ReportStatus;
    resolvedAt : ?Common.Timestamp;
    resolution : ?Text;
  };

  public type ReportView = {
    report : Report;
    bountyTitle : ?Text;
  };

  public type ModerationState = {
    reports : Map.Map<Nat, Report>;
    var nextReportId : Nat;
  };
};
