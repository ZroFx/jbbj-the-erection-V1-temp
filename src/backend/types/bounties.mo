import Map "mo:core/Map";
import Storage "mo:caffeineai-object-storage/Storage";
import Common "common";
import ProfileTypes "profiles";

module {
  public type BountyId = Nat;

  public type BountyType = { #immediate; #mcTriggered };

  public type ReopenRule = { #autoReopen; #creatorMayReopen; #noReopen };

  // #awaitingClimax = MC-triggered attempt accepted, waiting for the demo MC target.
  // #active = countdown running. #wentSoft = attempt failed and bounty is closed (or awaiting creator reopen).
  public type BountyStatus = {
    #open;
    #awaitingClimax;
    #active;
    #proofSubmitted;
    #completed;
    #wentSoft;
    #cancelled;
    #inInspection; // THE INSPECTION voting window running
    #awaitingFinalization; // window closed, proposed result awaits admin
    #disputed; // a dispute is open in THE JBBJ JURY queue (admin review)
  };

  public type ModerationStatus = { #visible; #hidden; #removed };

  public type FinalOutcome = { #pass; #fail };

  public type AttemptOutcome = { #inProgress; #completed; #wentSoft };

  // Rules frozen into an attempt at GET HARD time.
  public type RulesSnapshot = {
    title : Text;
    description : Text;
    proofRequirements : Text;
    bountyType : BountyType;
    durationSeconds : Nat;
    mcTarget : ?Nat;
    reopenRule : ReopenRule;
  };

  public type ProofMediaKind = { #video; #photo };

  public type ProofMedia = {
    kind : ProofMediaKind;
    blob : Storage.ExternalBlob;
  };

  public type BountyProof = {
    text : Text;
    links : [Text]; // external social post links
    media : [ProofMedia];
    submittedAt : Common.Timestamp;
    hidden : Bool; // moderated
  };

  public type Attempt = {
    participant : Common.UserId;
    startedAt : Common.Timestamp; // accepted (GET HARD)
    activatedAt : ?Common.Timestamp; // countdown start (CLIMAX REACHED for MC-triggered)
    mcAtActivation : ?Nat;
    deadline : ?Common.Timestamp; // activatedAt + duration
    endedAt : ?Common.Timestamp;
    outcome : AttemptOutcome;
    proof : ?BountyProof;
    mcAtCompletion : ?Nat;
    rules : RulesSnapshot;
  };

  // Stored record; replaced as a whole in the map on every change.
  public type Bounty = {
    id : BountyId;
    creator : Common.UserId;
    title : Text;
    description : Text;
    proofRequirements : Text;
    bountyType : BountyType;
    mcTarget : ?Nat;
    durationSeconds : Nat;
    reopenRule : ReopenRule;
    loadTotal : Nat; // THE LOAD, simulated JBBJ
    loadReturned : Bool; // set when cancelled
    status : BountyStatus;
    createdAt : Common.Timestamp;
    participant : ?Common.UserId; // at most one
    currentAttempt : ?Attempt;
    attempts : [Attempt]; // finished attempts, oldest first
    completedAt : ?Common.Timestamp;
    mcAtCompletion : ?Nat;
    isDemo : Bool;
    moderation : ModerationStatus;
    finalizedAt : ?Common.Timestamp;
    finalOutcome : ?FinalOutcome;
  };

  public type BountyContribution = {
    id : Nat;
    bountyId : BountyId;
    contributor : Common.UserId;
    amount : Nat;
    timestamp : Common.Timestamp;
  };

  public type BountyState = {
    var nextBountyId : Nat;
    var nextContributionId : Nat;
  };

  public type BountyInput = {
    title : Text;
    description : Text;
    proofRequirements : Text;
    bountyType : BountyType;
    mcTarget : ?Nat;
    durationSeconds : Nat; // 3_600 .. 7_776_000 (1 hour .. 90 days)
    reopenRule : ReopenRule;
    initialLoad : Nat; // optional initial ADD TO THE LOAD; 0 = none
  };

  // WHO'S HARD ENOUGH? proposal: an unfunded open bounty. `mcTarget = null` means Immediate.
  public type ProposalInput = {
    title : Text;
    description : Text;
    proofRequirements : Text;
    mcTarget : ?Nat;
    durationSeconds : Nat;
  };

  public type LoadMeUpInput = {
    title : Text;
    description : Text;
    proofRequirements : Text;
    mcTarget : ?Nat;
    durationSeconds : Nat;
    minLoad : Nat; // requested minimum JBBJ load; nothing is funded or escrowed
  };

  public type FundingStatus = { #awaitingVerifiedFunding };

  // LOAD ME UP item. Never a Bounty: it holds no load, contribution or escrow entry.
  public type PendingLoad = {
    id : Nat;
    creator : Common.UserId;
    title : Text;
    description : Text;
    proofRequirements : Text;
    bountyType : BountyType;
    mcTarget : ?Nat;
    durationSeconds : Nat;
    minLoad : Nat;
    fundingStatus : FundingStatus;
    createdAt : Common.Timestamp;
  };

  public type LoadState = {
    pending : Map.Map<Nat, PendingLoad>;
    var nextId : Nat;
  };

  public type BountyUpdateInput = {
    title : Text;
    description : Text;
    proofRequirements : Text;
    bountyType : BountyType;
    mcTarget : ?Nat;
    durationSeconds : Nat;
    reopenRule : ReopenRule;
  };

  public type ProofInput = {
    text : Text;
    links : [Text];
    media : [ProofMedia];
  };

  public type BountyError = {
    #anonymous;
    #notFound;
    #unauthorized;
    #profileRequired;
    #invalidAmount;
    #invalidInput : Text;
    #invalidState : Text;
    #alreadyClaimed;
    #alreadyVoted;
    #notEligible : Text;
    #moderated;
  };

  public type AttemptView = {
    attempt : Attempt;
    participantProfile : ?ProfileTypes.PublicProfile;
  };

  public type BountyCard = {
    id : BountyId;
    title : Text;
    description : Text;
    creator : Common.UserId;
    creatorProfile : ?ProfileTypes.PublicProfile;
    bountyType : BountyType;
    mcTarget : ?Nat;
    durationSeconds : Nat;
    reopenRule : ReopenRule;
    status : BountyStatus; // resolved at read time (expiry applied)
    loadTotal : Nat;
    contributorCount : Nat;
    participant : ?Common.UserId;
    participantProfile : ?ProfileTypes.PublicProfile;
    currentDeadline : ?Common.Timestamp;
    recentContributions : Nat; // last 7 days
    recentAccepts : Nat; // last 7 days
    attemptCount : Nat;
    createdAt : Common.Timestamp;
    isDemo : Bool;
    moderation : ModerationStatus;
    finalOutcome : ?FinalOutcome;
  };

  public type BountyContributionView = {
    id : Nat;
    bountyId : BountyId;
    contributor : Common.UserId;
    contributorProfile : ?ProfileTypes.PublicProfile;
    amount : Nat;
    timestamp : Common.Timestamp;
  };

  public type ContributorSummary = {
    contributor : Common.UserId;
    profile : ?ProfileTypes.PublicProfile;
    total : Nat;
    count : Nat;
  };

  public type BountyDetail = {
    card : BountyCard;
    proofRequirements : Text;
    loadReturned : Bool;
    completedAt : ?Common.Timestamp;
    mcAtCompletion : ?Nat;
    currentAttempt : ?AttemptView;
    frozenRules : ?RulesSnapshot; // rules of the current attempt
    attempts : [AttemptView]; // full history incl. current, oldest first
    contributions : [BountyContributionView]; // newest first
    contributors : [ContributorSummary];
    moderation : ModerationStatus;
    finalOutcome : ?FinalOutcome;
    finalizedAt : ?Common.Timestamp;
  };

  public type BountyBoardStats = {
    totalLoad : Nat; // simulated JBBJ across all Loads
    openCount : Nat;
    activeAttempts : Nat; // #awaitingClimax + #active + #proofSubmitted
    completedCount : Nat;
    demoMarketCap : Nat;
  };

  public type AcceptedBounty = {
    card : BountyCard;
    attempt : Attempt;
  };

  public type ContributedBounty = {
    card : BountyCard;
    totalContributed : Nat;
  };

  public type ProfileBounties = {
    created : [BountyCard];
    accepted : [AcceptedBounty]; // each attempt by this profile, with outcome
    contributed : [ContributedBounty];
  };
};
