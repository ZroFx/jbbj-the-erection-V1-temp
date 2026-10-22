import Map "mo:core/Map";
import List "mo:core/List";
import Nat "mo:core/Nat";
import Principal "mo:core/Principal";
import Time "mo:core/Time";

module {
  type BountyType = { #immediate; #mcTriggered };
  type ReopenRule = { #autoReopen; #creatorMayReopen; #noReopen };
  type AttemptOutcome = { #inProgress; #completed; #wentSoft };

  type RulesSnapshot = {
    title : Text;
    description : Text;
    proofRequirements : Text;
    bountyType : BountyType;
    durationSeconds : Nat;
    mcTarget : ?Nat;
    reopenRule : ReopenRule;
  };

  // ---- Old shapes (20261017_000000) ----
  type OldBountyStatus = {
    #open;
    #awaitingClimax;
    #active;
    #proofSubmitted;
    #completed;
    #wentSoft;
    #cancelled;
  };

  type OldBountyProof = {
    text : Text;
    link : ?Text;
    image : ?Blob;
    submittedAt : Int;
  };

  type OldAttempt = {
    participant : Principal;
    startedAt : Int;
    activatedAt : ?Int;
    mcAtActivation : ?Nat;
    deadline : ?Int;
    endedAt : ?Int;
    outcome : AttemptOutcome;
    proof : ?OldBountyProof;
    mcAtCompletion : ?Nat;
    rules : RulesSnapshot;
  };

  type OldBounty = {
    id : Nat;
    creator : Principal;
    title : Text;
    description : Text;
    proofRequirements : Text;
    bountyType : BountyType;
    mcTarget : ?Nat;
    durationSeconds : Nat;
    reopenRule : ReopenRule;
    loadTotal : Nat;
    loadReturned : Bool;
    status : OldBountyStatus;
    createdAt : Int;
    participant : ?Principal;
    currentAttempt : ?OldAttempt;
    attempts : [OldAttempt];
    completedAt : ?Int;
    mcAtCompletion : ?Nat;
    isDemo : Bool;
  };

  type BountyContribution = {
    id : Nat;
    bountyId : Nat;
    contributor : Principal;
    amount : Nat;
    timestamp : Int;
  };

  // ---- New shapes ----
  type BountyStatus = {
    #open;
    #awaitingClimax;
    #active;
    #proofSubmitted;
    #completed;
    #wentSoft;
    #cancelled;
    #inInspection;
    #awaitingFinalization;
    #disputed;
  };

  type ModerationStatus = { #visible; #hidden; #removed };
  type FinalOutcome = { #pass; #fail };
  type ProofMediaKind = { #video; #photo };
  type ProofMedia = { kind : ProofMediaKind; blob : Blob };

  type BountyProof = {
    text : Text;
    links : [Text];
    media : [ProofMedia];
    submittedAt : Int;
    hidden : Bool;
  };

  type Attempt = {
    participant : Principal;
    startedAt : Int;
    activatedAt : ?Int;
    mcAtActivation : ?Nat;
    deadline : ?Int;
    endedAt : ?Int;
    outcome : AttemptOutcome;
    proof : ?BountyProof;
    mcAtCompletion : ?Nat;
    rules : RulesSnapshot;
  };

  type Bounty = {
    id : Nat;
    creator : Principal;
    title : Text;
    description : Text;
    proofRequirements : Text;
    bountyType : BountyType;
    mcTarget : ?Nat;
    durationSeconds : Nat;
    reopenRule : ReopenRule;
    loadTotal : Nat;
    loadReturned : Bool;
    status : BountyStatus;
    createdAt : Int;
    participant : ?Principal;
    currentAttempt : ?Attempt;
    attempts : [Attempt];
    completedAt : ?Int;
    mcAtCompletion : ?Nat;
    isDemo : Bool;
    moderation : ModerationStatus;
    finalizedAt : ?Int;
    finalOutcome : ?FinalOutcome;
  };

  type InspectionRules = {
    windowSeconds : Nat;
    approvalBps : Nat;
    minVotes : Nat;
    disputeWindowSeconds : Nat;
  };

  type EligibilityPolicy = {
    #anySignedIn;
    #profileRequired;
    #minAccountAgeSeconds : Nat;
    #contributorsOnly;
  };

  type ProposedResult = { #proposedPass; #proposedFail; #inconclusive };
  type Vote = { voter : Principal; satisfied : Bool; timestamp : Int };
  type DisputeStatus = { #open; #resolved };

  type Dispute = {
    id : Nat;
    inspectionId : Nat;
    bountyId : Nat;
    attempt : Nat;
    filer : Principal;
    reason : Text;
    createdAt : Int;
    status : DisputeStatus;
    resolutionNote : ?Text;
    resolvedAt : ?Int;
  };

  type Inspection = {
    id : Nat;
    bountyId : Nat;
    attempt : Nat;
    participant : Principal;
    rules : InspectionRules;
    eligibility : EligibilityPolicy;
    openedAt : Int;
    closesAt : Int;
    votes : [Vote];
    proposed : ?ProposedResult;
    withdrawn : Bool;
    finalOutcome : ?FinalOutcome;
    finalizedAt : ?Int;
    finalNote : ?Text;
  };

  type InspectionState = {
    inspections : Map.Map<Nat, Inspection>;
    disputes : Map.Map<Nat, Dispute>;
    var nextInspectionId : Nat;
    var nextDisputeId : Nat;
  };

  type EscrowEntryKind = { #deposit; #release; #refund; #carryOver };

  type EscrowEntry = {
    id : Nat;
    bountyId : Nat;
    kind : EscrowEntryKind;
    account : Principal;
    amount : Nat;
    timestamp : Int;
  };

  type ClaimKind = { #reward; #refund };
  type ClaimStatus = { #claimable; #claimed };

  type Claim = {
    id : Nat;
    owner : Principal;
    bountyId : Nat;
    bountyTitle : Text;
    kind : ClaimKind;
    amount : Nat;
    status : ClaimStatus;
    createdAt : Int;
    claimedAt : ?Int;
  };

  type EscrowState = {
    ledger : List.List<EscrowEntry>;
    claims : Map.Map<Nat, Claim>;
    var nextEntryId : Nat;
    var nextClaimId : Nat;
  };

  type ReportCategory = { #dangerous; #illegal; #nonConsensual; #abusive; #other };
  type ReportTarget = { #bounty : Nat; #proof : { bountyId : Nat; attempt : Nat } };
  type ReportStatus = { #open; #dismissed; #actioned };

  type Report = {
    id : Nat;
    reporter : Principal;
    target : ReportTarget;
    category : ReportCategory;
    details : Text;
    createdAt : Int;
    status : ReportStatus;
    resolvedAt : ?Int;
    resolution : ?Text;
  };

  type ModerationState = {
    reports : Map.Map<Nat, Report>;
    var nextReportId : Nat;
  };

  type NotificationKind = {
    #contributionReceived;
    #bountyAccepted;
    #climaxReached;
    #deadlineSoon;
    #proofSubmitted;
    #inspectionOpened;
    #verificationResult;
    #disputeFiled;
    #disputeResolved;
    #claimAvailable;
    #moderationAction;
  };

  type Notification = {
    id : Nat;
    recipient : Principal;
    kind : NotificationKind;
    bountyId : ?Nat;
    claimId : ?Nat;
    message : Text;
    read : Bool;
    createdAt : Int;
  };

  type NotificationState = {
    items : Map.Map<Nat, Notification>;
    deadlineWarned : Map.Map<Nat, Nat>;
    var nextId : Nat;
  };

  type SettlementConfig = {
    ledgerCanisterId : ?Text;
    standard : ?Text;
    verificationStatus : { #unverified };
    realSettlementEnabled : Bool;
  };

  type SettingsState = {
    var inspectionRules : InspectionRules;
    var eligibility : EligibilityPolicy;
    var settlement : SettlementConfig;
  };

  // Subset form: unchanged fields carry through.
  type OldActor = {
    bounties : Map.Map<Nat, OldBounty>;
    bountyContributions : List.List<BountyContribution>;
  };

  type NewActor = {
    bounties : Map.Map<Nat, Bounty>;
    bountyContributions : List.List<BountyContribution>;
    inspectionState : InspectionState;
    escrowState : EscrowState;
    moderationState : ModerationState;
    notificationState : NotificationState;
    settingsState : SettingsState;
  };

  func convertProof(p : OldBountyProof) : BountyProof {
    {
      text = p.text;
      links = switch (p.link) { case (?l) { [l] }; case null { [] } };
      media = switch (p.image) {
        case (?b) { [{ kind = #photo; blob = b }] };
        case null { [] };
      };
      submittedAt = p.submittedAt;
      hidden = false;
    };
  };

  func convertAttempt(a : OldAttempt) : Attempt {
    {
      a with
      proof = switch (a.proof) {
        case (?p) { ?convertProof(p) };
        case null { null };
      };
    };
  };

  public func migration(old : OldActor) : NewActor {
    let now = Time.now();
    let rules : InspectionRules = {
      windowSeconds = 172_800;
      approvalBps = 7_000;
      minVotes = 3;
      disputeWindowSeconds = 86_400;
    };

    let inspections = Map.empty<Nat, Inspection>();
    let ledger = List.empty<EscrowEntry>();
    let claims = Map.empty<Nat, Claim>();
    let bounties = Map.empty<Nat, Bounty>();

    // Every existing ADD TO THE LOAD becomes a demo escrow deposit, so totals reconcile with THE LOAD.
    for (c in old.bountyContributions.values()) {
      ledger.add({
        id = ledger.size();
        bountyId = c.bountyId;
        kind = #deposit;
        account = c.contributor;
        amount = c.amount;
        timestamp = c.timestamp;
      });
    };

    for ((id, b) in old.bounties.entries()) {
      let current = switch (b.currentAttempt) {
        case (?a) { ?convertAttempt(a) };
        case null { null };
      };
      var status : BountyStatus = b.status;

      // Pending creator review moves into THE INSPECTION under the default rules.
      if (b.status == #proofSubmitted) {
        switch (current) {
          case (?a) {
            let inspectionId = inspections.size();
            inspections.add(
              inspectionId,
              {
                id = inspectionId;
                bountyId = id;
                attempt = b.attempts.size();
                participant = a.participant;
                rules;
                eligibility = #profileRequired;
                openedAt = now;
                closesAt = now + rules.windowSeconds * 1_000_000_000;
                votes = [];
                proposed = null;
                withdrawn = false;
                finalOutcome = null;
                finalizedAt = null;
                finalNote = null;
              },
            );
            status := #inInspection;
          };
          case null {};
        };
      };

      // Completed: THE LOAD was released to the participant (historical, already paid).
      if (b.status == #completed and b.loadTotal > 0) {
        switch (b.participant) {
          case (?p) {
            let at = b.completedAt ?? now;
            ledger.add({ id = ledger.size(); bountyId = id; kind = #release; account = p; amount = b.loadTotal; timestamp = at });
            let claimId = claims.size();
            claims.add(
              claimId,
              {
                id = claimId;
                owner = p;
                bountyId = id;
                bountyTitle = b.title;
                kind = #reward;
                amount = b.loadTotal;
                status = #claimed;
                createdAt = at;
                claimedAt = ?at;
              },
            );
          };
          case null {};
        };
      };

      // Cancelled: each contributor's amount becomes a claimable refund.
      if (b.status == #cancelled) {
        let totals = Map.empty<Principal, Nat>();
        for (c in old.bountyContributions.values()) {
          if (c.bountyId == id) {
            totals.add(c.contributor, (totals.get(c.contributor) ?? 0) + c.amount);
          };
        };
        for ((p, amount) in totals.entries()) {
          ledger.add({ id = ledger.size(); bountyId = id; kind = #refund; account = p; amount; timestamp = now });
          let claimId = claims.size();
          claims.add(
            claimId,
            {
              id = claimId;
              owner = p;
              bountyId = id;
              bountyTitle = b.title;
              kind = #refund;
              amount;
              status = #claimable;
              createdAt = now;
              claimedAt = null;
            },
          );
        };
      };

      bounties.add(
        id,
        {
          b with
          status;
          currentAttempt = current;
          attempts = b.attempts.map(convertAttempt);
          moderation = #visible;
          finalizedAt = if (b.status == #completed) { b.completedAt } else { null };
          finalOutcome = if (b.status == #completed) { ?#pass } else { null };
        },
      );
    };

    {
      bounties;
      bountyContributions = old.bountyContributions;
      inspectionState = {
        inspections;
        disputes = Map.empty();
        var nextInspectionId = inspections.size();
        var nextDisputeId = 0;
      };
      escrowState = {
        ledger;
        claims;
        var nextEntryId = ledger.size();
        var nextClaimId = claims.size();
      };
      moderationState = {
        reports = Map.empty();
        var nextReportId = 0;
      };
      notificationState = {
        items = Map.empty();
        deadlineWarned = Map.empty();
        var nextId = 0;
      };
      settingsState = {
        var inspectionRules = rules;
        var eligibility = (#profileRequired : EligibilityPolicy);
        var settlement : SettlementConfig = {
          ledgerCanisterId = null;
          standard = null;
          verificationStatus = #unverified;
          realSettlementEnabled = false;
        };
      };
    };
  };
};
