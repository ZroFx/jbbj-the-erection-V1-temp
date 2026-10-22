import Storage "mo:caffeineai-object-storage/Storage";
import Common "common";
import ProfileTypes "profiles";

module {
  public type PledgeStatus = { #open; #completed; #expired };

  public type Completion = {
    proofMedia : ?Storage.ExternalBlob;
    proofMediaKind : ?Text; // "image" | "video"
    proofLink : ?Text;
    note : Text;
    completedAt : Common.Timestamp;
    mcAtCompletion : Nat; // demo market cap (USD)
    jbbjEarned : Nat; // demo JBBJ
  };

  // Stored record. `status` is only ever #open or #completed in storage;
  // #expired is resolved at read time (deadline passed and not completed).
  public type Pledge = {
    id : Common.PledgeId;
    creator : Common.UserId;
    title : Text;
    description : Text;
    mcTarget : ?Nat; // null = Immediate
    deadline : Common.Timestamp;
    proofRequirements : Text;
    initialPool : Nat;
    poolTotal : Nat;
    status : PledgeStatus;
    createdAt : Common.Timestamp;
    completion : ?Completion;
    isDemo : Bool;
  };

  public type Contribution = {
    id : Nat;
    pledgeId : Common.PledgeId;
    contributor : Common.UserId;
    amount : Nat;
    timestamp : Common.Timestamp;
  };

  public type ActivityKind = { #created; #contributed; #completed };

  public type ActivityEvent = {
    pledgeId : Common.PledgeId;
    kind : ActivityKind;
    actorId : Common.UserId;
    amount : ?Nat;
    timestamp : Common.Timestamp;
  };

  public type PledgeState = {
    var nextPledgeId : Nat;
    var nextContributionId : Nat;
    var demoMarketCap : Nat;
  };

  public type PledgeInput = {
    title : Text;
    description : Text;
    mcTarget : ?Nat;
    deadline : Common.Timestamp;
    proofRequirements : Text;
    initialPool : Nat;
  };

  public type CompletionInput = {
    proofMedia : ?Storage.ExternalBlob;
    proofMediaKind : ?Text;
    proofLink : ?Text;
    note : Text;
  };

  public type PledgeError = {
    #anonymous;
    #profileRequired;
    #notFound;
    #notOpen;
    #notCreator;
    #invalidAmount;
    #invalidInput : Text;
  };

  public type PledgeView = {
    id : Common.PledgeId;
    creator : Common.UserId;
    title : Text;
    description : Text;
    mcTarget : ?Nat;
    deadline : Common.Timestamp;
    proofRequirements : Text;
    initialPool : Nat;
    poolTotal : Nat;
    status : PledgeStatus; // resolved (includes #expired)
    createdAt : Common.Timestamp;
    completion : ?Completion;
    isDemo : Bool;
    creatorProfile : ?ProfileTypes.PublicProfile;
    contributorCount : Nat;
  };

  public type ContributionView = {
    id : Nat;
    pledgeId : Common.PledgeId;
    contributor : Common.UserId;
    contributorUsername : ?Text;
    amount : Nat;
    timestamp : Common.Timestamp;
  };

  public type ActivityView = {
    kind : ActivityKind;
    actorId : Common.UserId;
    actorUsername : ?Text;
    amount : ?Nat;
    timestamp : Common.Timestamp;
  };

  public type PledgeDetail = {
    pledge : PledgeView;
    contributions : [ContributionView];
    activity : [ActivityView];
  };

  public type ProfileContribution = {
    id : Nat;
    pledgeId : Common.PledgeId;
    pledgeTitle : Text;
    amount : Nat;
    timestamp : Common.Timestamp;
  };

  public type ProfileActivity = {
    profile : ProfileTypes.Profile;
    createdPledges : [PledgeView];
    acceptedChallenges : [PledgeView];
    completedChallenges : [PledgeView];
    contributions : [ProfileContribution];
    rewardsEarned : Nat;
    bounties : [PledgeView]; // always empty
  };
};
