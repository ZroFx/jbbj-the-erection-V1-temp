import Map "mo:core/Map";
import List "mo:core/List";
import Set "mo:core/Set";
import Nat "mo:core/Nat";
import Principal "mo:core/Principal";
import Text "mo:core/Text";
import Result "mo:core/Result";
import Types "../types/pledges";
import ProfileTypes "../types/profiles";
import ProfilesLib "profiles";

module {
  public type Profiles = Map.Map<Principal, ProfileTypes.Profile>;
  public type Pledges = Map.Map<Nat, Types.Pledge>;
  public type Contributions = List.List<Types.Contribution>;
  public type Activity = List.List<Types.ActivityEvent>;

  // #expired when stored status is #open and deadline < now.
  public func resolveStatus(pledge : Types.Pledge, now : Int) : Types.PledgeStatus {
    switch (pledge.status) {
      case (#open) { if (pledge.deadline < now) { #expired } else { #open } };
      case (other) { other };
    };
  };

  func usernameOf(profiles : Profiles, p : Principal) : ?Text {
    switch (profiles.get(p)) {
      case (?prof) { ?prof.username };
      case null { null };
    };
  };

  public func createPledge(
    pledges : Pledges,
    activity : Activity,
    state : Types.PledgeState,
    profiles : Profiles,
    caller : Principal,
    input : Types.PledgeInput,
    now : Int,
  ) : Result.Result<Nat, Types.PledgeError> {
    if (caller.isAnonymous()) { return #err(#anonymous) };
    if (profiles.get(caller) == null) { return #err(#profileRequired) };
    if (input.title.trim(#char ' ').size() == 0) {
      return #err(#invalidInput("Title is required"));
    };
    if (input.deadline <= now) {
      return #err(#invalidInput("Deadline must be in the future"));
    };
    switch (input.mcTarget) {
      case (?0) { return #err(#invalidInput("Market cap target must be greater than 0")) };
      case _ {};
    };
    let id = state.nextPledgeId;
    state.nextPledgeId += 1;
    pledges.add(
      id,
      {
        id;
        creator = caller;
        title = input.title;
        description = input.description;
        mcTarget = input.mcTarget;
        deadline = input.deadline;
        proofRequirements = input.proofRequirements;
        initialPool = input.initialPool;
        poolTotal = input.initialPool;
        status = #open;
        createdAt = now;
        completion = null;
        isDemo = false;
      },
    );
    activity.add({
      pledgeId = id;
      kind = #created;
      actorId = caller;
      amount = if (input.initialPool > 0) { ?input.initialPool } else { null };
      timestamp = now;
    });
    #ok(id);
  };

  public func contribute(
    pledges : Pledges,
    contributions : Contributions,
    activity : Activity,
    state : Types.PledgeState,
    caller : Principal,
    pledgeId : Nat,
    amount : Nat,
    now : Int,
  ) : Result.Result<(), Types.PledgeError> {
    if (caller.isAnonymous()) { return #err(#anonymous) };
    let pledge = switch (pledges.get(pledgeId)) {
      case (?p) { p };
      case null { return #err(#notFound) };
    };
    if (resolveStatus(pledge, now) != #open) { return #err(#notOpen) };
    if (amount == 0) { return #err(#invalidAmount) };
    let cid = state.nextContributionId;
    state.nextContributionId += 1;
    contributions.add({
      id = cid;
      pledgeId;
      contributor = caller;
      amount;
      timestamp = now;
    });
    pledges.add(pledgeId, { pledge with poolTotal = pledge.poolTotal + amount });
    activity.add({
      pledgeId;
      kind = #contributed;
      actorId = caller;
      amount = ?amount;
      timestamp = now;
    });
    #ok(());
  };

  public func complete(
    pledges : Pledges,
    activity : Activity,
    state : Types.PledgeState,
    caller : Principal,
    pledgeId : Nat,
    input : Types.CompletionInput,
    now : Int,
  ) : Result.Result<(), Types.PledgeError> {
    if (caller.isAnonymous()) { return #err(#anonymous) };
    let pledge = switch (pledges.get(pledgeId)) {
      case (?p) { p };
      case null { return #err(#notFound) };
    };
    if (pledge.creator != caller) { return #err(#notCreator) };
    if (resolveStatus(pledge, now) != #open) { return #err(#notOpen) };
    let completion : Types.Completion = {
      proofMedia = input.proofMedia;
      proofMediaKind = input.proofMediaKind;
      proofLink = input.proofLink;
      note = input.note;
      completedAt = now;
      mcAtCompletion = state.demoMarketCap;
      jbbjEarned = pledge.poolTotal;
    };
    pledges.add(pledgeId, { pledge with status = #completed; completion = ?completion });
    activity.add({
      pledgeId;
      kind = #completed;
      actorId = caller;
      amount = ?pledge.poolTotal;
      timestamp = now;
    });
    #ok(());
  };

  public func toView(
    pledge : Types.Pledge,
    profiles : Profiles,
    contributions : Contributions,
    now : Int,
  ) : Types.PledgeView {
    let contributors = Set.empty<Principal>();
    for (c in contributions.values()) {
      if (c.pledgeId == pledge.id) { contributors.add(c.contributor) };
    };
    {
      id = pledge.id;
      creator = pledge.creator;
      title = pledge.title;
      description = pledge.description;
      mcTarget = pledge.mcTarget;
      deadline = pledge.deadline;
      proofRequirements = pledge.proofRequirements;
      initialPool = pledge.initialPool;
      poolTotal = pledge.poolTotal;
      status = resolveStatus(pledge, now);
      createdAt = pledge.createdAt;
      completion = pledge.completion;
      isDemo = pledge.isDemo;
      creatorProfile = switch (profiles.get(pledge.creator)) {
        case (?prof) { ?ProfilesLib.toPublic(prof) };
        case null { null };
      };
      contributorCount = contributors.size();
    };
  };

  public func listPledges(
    pledges : Pledges,
    profiles : Profiles,
    contributions : Contributions,
    now : Int,
  ) : [Types.PledgeView] {
    let out = List.empty<Types.PledgeView>();
    for (p in pledges.values()) {
      out.add(toView(p, profiles, contributions, now));
    };
    out.toArray();
  };

  public func getDetail(
    pledges : Pledges,
    profiles : Profiles,
    contributions : Contributions,
    activity : Activity,
    pledgeId : Nat,
    now : Int,
  ) : ?Types.PledgeDetail {
    let pledge = switch (pledges.get(pledgeId)) {
      case (?p) { p };
      case null { return null };
    };
    let contribs = List.empty<Types.ContributionView>();
    for (c in contributions.reverseValues()) {
      if (c.pledgeId == pledgeId) {
        contribs.add({
          id = c.id;
          pledgeId = c.pledgeId;
          contributor = c.contributor;
          contributorUsername = usernameOf(profiles, c.contributor);
          amount = c.amount;
          timestamp = c.timestamp;
        });
      };
    };
    let events = List.empty<Types.ActivityView>();
    for (e in activity.reverseValues()) {
      if (e.pledgeId == pledgeId) {
        events.add({
          kind = e.kind;
          actorId = e.actorId;
          actorUsername = usernameOf(profiles, e.actorId);
          amount = e.amount;
          timestamp = e.timestamp;
        });
      };
    };
    ?{
      pledge = toView(pledge, profiles, contributions, now);
      contributions = contribs.toArray();
      activity = events.toArray();
    };
  };

  public func getProfileActivity(
    profile : ProfileTypes.Profile,
    pledges : Pledges,
    profiles : Profiles,
    contributions : Contributions,
    now : Int,
  ) : Types.ProfileActivity {
    let created = List.empty<Types.PledgeView>();
    let accepted = List.empty<Types.PledgeView>();
    let completed = List.empty<Types.PledgeView>();
    var rewards = 0;
    for (p in pledges.values()) {
      if (p.creator == profile.owner) {
        let view = toView(p, profiles, contributions, now);
        created.add(view);
        switch (view.status) {
          case (#open) { accepted.add(view) };
          case (#completed) {
            completed.add(view);
            switch (p.completion) {
              case (?c) { rewards += c.jbbjEarned };
              case null {};
            };
          };
          case (#expired) {};
        };
      };
    };
    let contribs = List.empty<Types.ProfileContribution>();
    for (c in contributions.reverseValues()) {
      if (c.contributor == profile.owner) {
        contribs.add({
          id = c.id;
          pledgeId = c.pledgeId;
          pledgeTitle = switch (pledges.get(c.pledgeId)) {
            case (?p) { p.title };
            case null { "" };
          };
          amount = c.amount;
          timestamp = c.timestamp;
        });
      };
    };
    {
      profile;
      createdPledges = created.toArray();
      acceptedChallenges = accepted.toArray();
      completedChallenges = completed.toArray();
      contributions = contribs.toArray();
      rewardsEarned = rewards;
      bounties = [];
    };
  };
};
