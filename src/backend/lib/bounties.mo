import Map "mo:core/Map";
import List "mo:core/List";
import Set "mo:core/Set";
import Nat "mo:core/Nat";
import Int "mo:core/Int";
import Principal "mo:core/Principal";
import Text "mo:core/Text";
import Result "mo:core/Result";
import Runtime "mo:core/Runtime";
import Types "../types/bounties";
import ProfileTypes "../types/profiles";
import PledgeTypes "../types/pledges";
import InspectionTypes "../types/inspection";
import EscrowTypes "../types/escrow";
import NotificationTypes "../types/notifications";
import ProfilesLib "profiles";
import EscrowLib "escrow";
import NotificationsLib "notifications";
import PledgesLib "pledges";

module {
  public let minDurationSeconds : Nat = 3_600; // 1 hour
  public let maxDurationSeconds : Nat = 7_776_000; // 90 days
  public let maxProofLinks : Nat = 10;
  public let maxProofMedia : Nat = 10;
  public let maxProofTextChars : Nat = 5_000;
  let week : Int = 604_800_000_000_000;
  let day : Int = 86_400_000_000_000;

  type Bounties = Map.Map<Nat, Types.Bounty>;
  type Contributions = List.List<Types.BountyContribution>;
  type Profiles = Map.Map<Principal, ProfileTypes.Profile>;

  // Shared references to the state every bounty write touches.
  public type Ctx = {
    bounties : Map.Map<Nat, Types.Bounty>;
    contributions : List.List<Types.BountyContribution>;
    escrow : EscrowTypes.EscrowState;
    notifications : NotificationTypes.NotificationState;
  };

  func nanos(seconds : Nat) : Int { seconds * 1_000_000_000 };

  func isBlank(t : Text) : Bool { t.trim(#char ' ').size() == 0 };

  func allAttempts(b : Types.Bounty) : [Types.Attempt] {
    switch (b.currentAttempt) {
      case (?a) { b.attempts.concat([a]) };
      case null { b.attempts };
    };
  };

  // Unique contributors to THE LOAD of a bounty.
  public func contributorsOf(contributions : List.List<Types.BountyContribution>, bountyId : Nat) : [Principal] {
    let seen = Set.empty<Principal>();
    for (c in contributions.values()) {
      if (c.bountyId == bountyId) { seen.add(c.contributor) };
    };
    seen.toArray();
  };

  // Pushes one notification per unique recipient, skipping the acting account.
  public func notifyAll(
    notifications : NotificationTypes.NotificationState,
    recipients : [Principal],
    skip : ?Principal,
    kind : NotificationTypes.NotificationKind,
    bountyId : Nat,
    message : Text,
    now : Int,
  ) {
    let sent = Set.empty<Principal>();
    for (r in recipients.values()) {
      if (?r != skip and not sent.contains(r)) {
        sent.add(r);
        NotificationsLib.push(notifications, r, kind, ?bountyId, null, message, now);
      };
    };
  };

  // Moves the finished attempt to history and applies its frozen reopen rule. Pure.
  func endAttempt(b : Types.Bounty, ended : Types.Attempt) : Types.Bounty {
    let status : Types.BountyStatus = switch (ended.rules.reopenRule) {
      case (#autoReopen) { #open };
      case (#creatorMayReopen) { #wentSoft };
      case (#noReopen) { #wentSoft };
    };
    {
      b with
      status;
      participant = null;
      currentAttempt = null;
      attempts = b.attempts.concat([ended]);
    };
  };

  // Ends a failed attempt (WENT SOFT 💀 or final fail) and applies the frozen escrow rule:
  // autoReopen carries escrow over, noReopen refunds every contributor, creatorMayReopen holds escrow.
  public func failAttempt(ctx : Ctx, b : Types.Bounty, ended : Types.Attempt, now : Int) : Types.Bounty {
    let next = endAttempt(b, ended);
    switch (ended.rules.reopenRule) {
      case (#autoReopen) {
        EscrowLib.carryOver(ctx.escrow, b, now);
        next;
      };
      case (#creatorMayReopen) { next };
      case (#noReopen) {
        EscrowLib.refundAll(ctx.escrow, ctx.notifications, ctx.contributions, b, now);
        { next with loadReturned = true };
      };
    };
  };

  // Applies deadline expiry (WENT SOFT + reopen rule) to a bounty. Pure.
  public func resolveExpiry(self : Types.Bounty, now : Int) : Types.Bounty {
    if (self.status != #active) { return self };
    let ?a = self.currentAttempt else { return self };
    let ?d = a.deadline else { return self };
    if (now > d and a.proof == null) {
      endAttempt(self, { a with outcome = #wentSoft; endedAt = ?d });
    } else {
      self;
    };
  };

  // Read-time view of a bounty: expiry plus a lazily closed INSPECTION window.
  func resolve(self : Types.Bounty, inspections : InspectionTypes.InspectionState, now : Int) : Types.Bounty {
    let b = resolveExpiry(self, now);
    if (b.status != #inInspection) { return b };
    let idx = b.attempts.size();
    for (i in inspections.inspections.values()) {
      if (i.bountyId == b.id and i.attempt == idx and not i.withdrawn and now >= i.closesAt) {
        return { b with status = #awaitingFinalization };
      };
    };
    b;
  };

  // Activates an #awaitingClimax bounty at the given MC (CLIMAX REACHED). Pure.
  public func activate(self : Types.Bounty, mc : Nat, now : Int) : Types.Bounty {
    switch (self.currentAttempt) {
      case (?a) {
        let deadline = now + nanos(a.rules.durationSeconds);
        {
          self with
          status = #active;
          currentAttempt = ?{
            a with
            activatedAt = ?now;
            mcAtActivation = ?mc;
            deadline = ?deadline;
          };
        };
      };
      case null { self };
    };
  };

  func notifyClimax(ctx : Ctx, b : Types.Bounty, now : Int) {
    let recipients = [b.creator].concat(contributorsOf(ctx.contributions, b.id));
    let all = switch (b.participant) {
      case (?p) { recipients.concat([p]) };
      case null { recipients };
    };
    notifyAll(ctx.notifications, all, null, #climaxReached, b.id, "CLIMAX REACHED — the countdown for \"" # b.title # "\" has started", now);
  };

  // Persists expiry transitions (with escrow effects) and lazily emits deadline warnings.
  public func sweep(ctx : Ctx, now : Int) {
    for ((id, b) in ctx.bounties.toArray().values()) {
      if (b.status == #active) {
        switch (b.currentAttempt) {
          case (?a) {
            switch (a.deadline) {
              case (?d) {
                if (a.proof == null and now > d) {
                  ctx.bounties.add(id, failAttempt(ctx, b, { a with outcome = #wentSoft; endedAt = ?d }, now));
                } else if (a.proof == null and d - now <= day) {
                  let idx = b.attempts.size();
                  if (ctx.notifications.deadlineWarned.get(id) != ?idx) {
                    ctx.notifications.deadlineWarned.add(id, idx);
                    NotificationsLib.push(
                      ctx.notifications,
                      a.participant,
                      #deadlineSoon,
                      ?id,
                      null,
                      "Less than 24 hours left to submit proof for \"" # b.title # "\". HOW HARD R U?",
                      now,
                    );
                  };
                };
              };
              case null {};
            };
          };
          case null {};
        };
      };
    };
  };

  func checkRules(input : Types.BountyUpdateInput) : Result.Result<?Nat, Types.BountyError> {
    if (isBlank(input.title)) { return #err(#invalidInput("Title is required")) };
    if (isBlank(input.description)) { return #err(#invalidInput("Description is required")) };
    if (isBlank(input.proofRequirements)) {
      return #err(#invalidInput("Proof requirements are required"));
    };
    if (input.durationSeconds < minDurationSeconds or input.durationSeconds > maxDurationSeconds) {
      return #err(#invalidInput("Duration must be between 1 hour and 90 days"));
    };
    switch (input.bountyType) {
      case (#immediate) { #ok(null) };
      case (#mcTriggered) {
        switch (input.mcTarget) {
          case (?t) {
            if (t > 0) { #ok(?t) } else {
              #err(#invalidInput("Market cap target must be greater than 0"));
            };
          };
          case null { #err(#invalidInput("Market cap target is required")) };
        };
      };
    };
  };

  func recordContribution(
    ctx : Ctx,
    state : Types.BountyState,
    bountyId : Nat,
    contributor : Principal,
    amount : Nat,
    now : Int,
  ) {
    ctx.contributions.add({
      id = state.nextContributionId;
      bountyId;
      contributor;
      amount;
      timestamp = now;
    });
    state.nextContributionId += 1;
    EscrowLib.deposit(ctx.escrow, bountyId, contributor, amount, now);
  };

  // Last frozen reopen rule (falls back to the bounty's current rule).
  func lastRule(b : Types.Bounty) : Types.ReopenRule {
    var rule = b.reopenRule;
    for (a in b.attempts.values()) { rule := a.rules.reopenRule };
    rule;
  };

  public func createBounty(
    ctx : Ctx,
    state : Types.BountyState,
    profiles : Map.Map<Principal, ProfileTypes.Profile>,
    caller : Principal,
    input : Types.BountyInput,
    now : Int,
  ) : Result.Result<Nat, Types.BountyError> {
    if (caller.isAnonymous()) { return #err(#anonymous) };
    if (profiles.get(caller) == null) { return #err(#profileRequired) };
    let mcTarget = switch (checkRules(input)) {
      case (#ok(m)) { m };
      case (#err(e)) { return #err(e) };
    };
    sweep(ctx, now);
    let id = state.nextBountyId;
    state.nextBountyId += 1;
    ctx.bounties.add(
      id,
      {
        id;
        creator = caller;
        title = input.title;
        description = input.description;
        proofRequirements = input.proofRequirements;
        bountyType = input.bountyType;
        mcTarget;
        durationSeconds = input.durationSeconds;
        reopenRule = input.reopenRule;
        loadTotal = input.initialLoad;
        loadReturned = false;
        status = #open;
        createdAt = now;
        participant = null;
        currentAttempt = null;
        attempts = [];
        completedAt = null;
        mcAtCompletion = null;
        isDemo = false;
        moderation = #visible;
        finalizedAt = null;
        finalOutcome = null;
      },
    );
    if (input.initialLoad > 0) {
      recordContribution(ctx, state, id, caller, input.initialLoad, now);
    };
    #ok(id);
  };

  public func updateBounty(
    ctx : Ctx,
    caller : Principal,
    id : Nat,
    input : Types.BountyUpdateInput,
    now : Int,
  ) : Result.Result<(), Types.BountyError> {
    if (caller.isAnonymous()) { return #err(#anonymous) };
    sweep(ctx, now);
    let ?b = ctx.bounties.get(id) else { return #err(#notFound) };
    if (b.moderation != #visible) { return #err(#moderated) };
    if (b.creator != caller) { return #err(#unauthorized) };
    if (b.status != #open or b.participant != null) {
      return #err(#invalidState("Only open bounties without a participant can be edited"));
    };
    let mcTarget = switch (checkRules(input)) {
      case (#ok(m)) { m };
      case (#err(e)) { return #err(e) };
    };
    ctx.bounties.add(
      id,
      {
        b with
        title = input.title;
        description = input.description;
        proofRequirements = input.proofRequirements;
        bountyType = input.bountyType;
        mcTarget;
        durationSeconds = input.durationSeconds;
        reopenRule = input.reopenRule;
      },
    );
    #ok(());
  };

  // Cancels an open bounty (no participant) or a WENT SOFT bounty still holding escrow; refunds every contributor.
  public func cancelBounty(
    ctx : Ctx,
    caller : Principal,
    id : Nat,
    now : Int,
  ) : Result.Result<(), Types.BountyError> {
    if (caller.isAnonymous()) { return #err(#anonymous) };
    sweep(ctx, now);
    let ?b = ctx.bounties.get(id) else { return #err(#notFound) };
    if (b.moderation != #visible) { return #err(#moderated) };
    if (b.creator != caller) { return #err(#unauthorized) };
    let cancellable = (b.status == #open and b.participant == null) or (b.status == #wentSoft and not b.loadReturned);
    if (not cancellable) {
      return #err(#invalidState("Only open bounties without a participant, or WENT SOFT bounties awaiting reopen, can be cancelled"));
    };
    EscrowLib.refundAll(ctx.escrow, ctx.notifications, ctx.contributions, b, now);
    ctx.bounties.add(id, { b with status = #cancelled; loadReturned = true });
    #ok(());
  };

  public func addToTheLoad(
    ctx : Ctx,
    state : Types.BountyState,
    profiles : Map.Map<Principal, ProfileTypes.Profile>,
    caller : Principal,
    id : Nat,
    amount : Nat,
    now : Int,
  ) : Result.Result<(), Types.BountyError> {
    if (caller.isAnonymous()) { return #err(#anonymous) };
    if (profiles.get(caller) == null) { return #err(#profileRequired) };
    if (amount == 0) { return #err(#invalidAmount) };
    sweep(ctx, now);
    let ?b = ctx.bounties.get(id) else { return #err(#notFound) };
    if (b.moderation != #visible) { return #err(#moderated) };
    if (b.status == #completed or b.status == #cancelled or b.loadReturned) {
      return #err(#invalidState("This bounty no longer accepts contributions"));
    };
    ctx.bounties.add(id, { b with loadTotal = b.loadTotal + amount });
    recordContribution(ctx, state, id, caller, amount, now);
    let recipients = switch (b.participant) {
      case (?p) { [b.creator, p] };
      case null { [b.creator] };
    };
    notifyAll(
      ctx.notifications,
      recipients,
      ?caller,
      #contributionReceived,
      id,
      amount.toText() # " simulated JBBJ was ADDED TO THE LOAD of \"" # b.title # "\"",
      now,
    );
    #ok(());
  };

  public func getHard(
    ctx : Ctx,
    pledgeState : PledgeTypes.PledgeState,
    profiles : Map.Map<Principal, ProfileTypes.Profile>,
    caller : Principal,
    id : Nat,
    now : Int,
    notify : Bool,
  ) : Result.Result<(), Types.BountyError> {
    if (caller.isAnonymous()) { return #err(#anonymous) };
    if (profiles.get(caller) == null) { return #err(#profileRequired) };
    sweep(ctx, now);
    let ?b = ctx.bounties.get(id) else { return #err(#notFound) };
    if (b.moderation != #visible) { return #err(#moderated) };
    if (b.creator == caller) { return #err(#unauthorized) };
    if (b.status != #open or b.participant != null) {
      return #err(#invalidState("This bounty is not open for a new participant"));
    };
    let attempt : Types.Attempt = {
      participant = caller;
      startedAt = now;
      activatedAt = null;
      mcAtActivation = null;
      deadline = null;
      endedAt = null;
      outcome = #inProgress;
      proof = null;
      mcAtCompletion = null;
      rules = {
        title = b.title;
        description = b.description;
        proofRequirements = b.proofRequirements;
        bountyType = b.bountyType;
        durationSeconds = b.durationSeconds;
        mcTarget = b.mcTarget;
        reopenRule = b.reopenRule;
      };
    };
    let accepted : Types.Bounty = {
      b with
      status = #awaitingClimax;
      participant = ?caller;
      currentAttempt = ?attempt;
    };
    let mc = pledgeState.demoMarketCap;
    let next = switch (b.bountyType) {
      case (#immediate) { activate(accepted, mc, now) };
      case (#mcTriggered) {
        if (mc >= (b.mcTarget ?? 0)) { activate(accepted, mc, now) } else {
          accepted;
        };
      };
    };
    ctx.bounties.add(id, next);
    if (notify) {
      notifyAll(
        ctx.notifications,
        [b.creator].concat(contributorsOf(ctx.contributions, id)),
        ?caller,
        #bountyAccepted,
        id,
        "Someone said GET HARD on \"" # b.title # "\"",
        now,
      );
      if (b.bountyType == #mcTriggered and next.status == #active) { notifyClimax(ctx, next, now) };
    };
    #ok(());
  };

  func typeOf(mcTarget : ?Nat) : Types.BountyType {
    switch (mcTarget) {
      case null { #immediate };
      case (?_) { #mcTriggered };
    };
  };

  // WHO'S HARD ENOUGH?: an open, unfunded bounty. No load, contribution or escrow entry is recorded.
  public func createProposal(
    ctx : Ctx,
    state : Types.BountyState,
    profiles : Map.Map<Principal, ProfileTypes.Profile>,
    caller : Principal,
    input : Types.ProposalInput,
    now : Int,
  ) : Result.Result<Nat, Types.BountyError> {
    createBounty(
      ctx,
      state,
      profiles,
      caller,
      {
        title = input.title;
        description = input.description;
        proofRequirements = input.proofRequirements;
        bountyType = typeOf(input.mcTarget);
        mcTarget = input.mcTarget;
        durationSeconds = input.durationSeconds;
        reopenRule = #noReopen;
        initialLoad = 0;
      },
      now,
    );
  };

  // Accepts an open proposal (GET HARD rules, no notifications) and creates the accepter's timeline pledge.
  // Both steps run in one message: a duplicate accept is rejected before anything is written.
  public func acceptProposal(
    ctx : Ctx,
    pledgeState : PledgeTypes.PledgeState,
    pledges : Map.Map<Nat, PledgeTypes.Pledge>,
    activity : List.List<PledgeTypes.ActivityEvent>,
    profiles : Map.Map<Principal, ProfileTypes.Profile>,
    caller : Principal,
    id : Nat,
    now : Int,
  ) : Result.Result<Nat, Types.BountyError> {
    switch (getHard(ctx, pledgeState, profiles, caller, id, now, false)) {
      case (#err(#invalidState(msg))) {
        let taken = switch (ctx.bounties.get(id)) {
          case (?b) { b.participant != null };
          case null { false };
        };
        return #err(#invalidState(if (taken) { "This challenge proposal has already been accepted" } else { msg }));
      };
      case (#err(e)) { return #err(e) };
      case (#ok(())) {};
    };
    let b = ctx.bounties.get(id) ?? Runtime.trap("Accepted proposal not found");
    switch (
      PledgesLib.createPledge(
        pledges,
        activity,
        pledgeState,
        profiles,
        caller,
        {
          title = b.title;
          description = b.description;
          mcTarget = b.mcTarget;
          deadline = now + nanos(b.durationSeconds);
          proofRequirements = b.proofRequirements;
          initialPool = 0;
        },
        now,
      )
    ) {
      case (#ok(pledgeId)) { #ok(pledgeId) };
      case (#err(_)) { Runtime.trap("Could not create the challenge for an accepted proposal") };
    };
  };

  // Open, unaccepted, visible bounties for the chat carousel.
  public func listOpenProposals(
    bounties : Map.Map<Nat, Types.Bounty>,
    contributions : List.List<Types.BountyContribution>,
    profiles : Map.Map<Principal, ProfileTypes.Profile>,
    inspections : InspectionTypes.InspectionState,
    now : Int,
  ) : [Types.BountyCard] {
    listBounties(bounties, contributions, profiles, inspections, now).filter(
      func c = c.status == #open and c.participant == null
    );
  };

  // LOAD ME UP: stores the requested minimum load as pending. Never funded; no bounty, contribution or escrow is created.
  public func createPendingLoad(
    state : Types.LoadState,
    profiles : Map.Map<Principal, ProfileTypes.Profile>,
    caller : Principal,
    input : Types.LoadMeUpInput,
    now : Int,
  ) : Result.Result<Nat, Types.BountyError> {
    if (caller.isAnonymous()) { return #err(#anonymous) };
    if (profiles.get(caller) == null) { return #err(#profileRequired) };
    if (input.minLoad == 0) { return #err(#invalidAmount) };
    let bountyType = typeOf(input.mcTarget);
    let mcTarget = switch (
      checkRules({
        title = input.title;
        description = input.description;
        proofRequirements = input.proofRequirements;
        bountyType;
        mcTarget = input.mcTarget;
        durationSeconds = input.durationSeconds;
        reopenRule = #noReopen;
      })
    ) {
      case (#ok(m)) { m };
      case (#err(e)) { return #err(e) };
    };
    let id = state.nextId;
    state.nextId += 1;
    state.pending.add(
      id,
      {
        id;
        creator = caller;
        title = input.title;
        description = input.description;
        proofRequirements = input.proofRequirements;
        bountyType;
        mcTarget;
        durationSeconds = input.durationSeconds;
        minLoad = input.minLoad;
        fundingStatus = #awaitingVerifiedFunding;
        createdAt = now;
      },
    );
    #ok(id);
  };

  public func listPendingLoads(state : Types.LoadState, caller : Principal) : [Types.PendingLoad] {
    let mine = List.empty<Types.PendingLoad>();
    for (l in state.pending.values()) {
      if (l.creator == caller) { mine.add(l) };
    };
    mine.toArray().sort(func(x, y) = Int.compare(y.createdAt, x.createdAt));
  };

  func validProof(input : Types.ProofInput) : Result.Result<(), Types.BountyError> {
    let hasText = not isBlank(input.text);
    if (not hasText and input.links.size() == 0 and input.media.size() == 0) {
      return #err(#invalidInput("Submit at least one piece of evidence: video, photo, link or written proof"));
    };
    if (input.text.size() > maxProofTextChars) {
      return #err(#invalidInput("Written evidence is limited to 5000 characters"));
    };
    if (input.links.size() > maxProofLinks) { return #err(#invalidInput("At most 10 links")) };
    if (input.media.size() > maxProofMedia) { return #err(#invalidInput("At most 10 uploads")) };
    for (l in input.links.values()) {
      let link = l.trim(#char ' ');
      if (not (link.startsWith(#text "https://") or link.startsWith(#text "http://")) or link.size() < 12) {
        return #err(#invalidInput("Links must be full http(s) URLs to an external social post"));
      };
    };
    #ok(());
  };

  // Records the proof and moves the bounty into THE INSPECTION; the caller opens the inspection record.
  // Returns the attempt index the proof belongs to.
  public func submitProof(
    ctx : Ctx,
    caller : Principal,
    id : Nat,
    input : Types.ProofInput,
    now : Int,
  ) : Result.Result<Nat, Types.BountyError> {
    if (caller.isAnonymous()) { return #err(#anonymous) };
    sweep(ctx, now);
    let ?b = ctx.bounties.get(id) else { return #err(#notFound) };
    if (b.moderation != #visible) { return #err(#moderated) };
    if (b.participant != ?caller) { return #err(#unauthorized) };
    if (b.status == #wentSoft or b.status == #open) {
      return #err(#invalidState("The completion deadline has passed — WENT SOFT 💀"));
    };
    if (b.status != #active) {
      return #err(#invalidState("Proof can only be submitted while the countdown is running"));
    };
    let ?a = b.currentAttempt else { return #err(#invalidState("No active attempt")) };
    switch (a.deadline) {
      case (?d) {
        if (now > d) { return #err(#invalidState("The completion deadline has passed")) };
      };
      case null {};
    };
    switch (validProof(input)) {
      case (#err(e)) { return #err(e) };
      case (#ok(())) {};
    };
    let proof : Types.BountyProof = {
      text = input.text;
      links = input.links.map(func l = l.trim(#char ' '));
      media = input.media;
      submittedAt = now;
      hidden = false;
    };
    ctx.bounties.add(
      id,
      {
        b with
        status = #inInspection;
        currentAttempt = ?{ a with proof = ?proof };
      },
    );
    let recipients = [b.creator].concat(contributorsOf(ctx.contributions, id));
    notifyAll(ctx.notifications, recipients, ?caller, #proofSubmitted, id, "Proof was submitted for \"" # b.title # "\"", now);
    notifyAll(
      ctx.notifications,
      recipients,
      ?caller,
      #inspectionOpened,
      id,
      "THE INSPECTION is open for \"" # b.title # "\" — review the proof and vote",
      now,
    );
    #ok(b.attempts.size());
  };

  // Withdraws the current proof (only before the first vote in THE INSPECTION).
  public func withdrawProof(
    ctx : Ctx,
    inspections : InspectionTypes.InspectionState,
    caller : Principal,
    id : Nat,
    now : Int,
  ) : Result.Result<(), Types.BountyError> {
    if (caller.isAnonymous()) { return #err(#anonymous) };
    sweep(ctx, now);
    let ?b = ctx.bounties.get(id) else { return #err(#notFound) };
    if (b.moderation != #visible) { return #err(#moderated) };
    if (b.participant != ?caller) { return #err(#unauthorized) };
    if (b.status != #inInspection) {
      return #err(#invalidState("Proof can only be withdrawn during THE INSPECTION"));
    };
    let ?a = b.currentAttempt else { return #err(#invalidState("No active attempt")) };
    let idx = b.attempts.size();
    var target : ?InspectionTypes.Inspection = null;
    for (i in inspections.inspections.values()) {
      if (i.bountyId == id and i.attempt == idx and not i.withdrawn) { target := ?i };
    };
    let ?insp = target else { return #err(#invalidState("No open inspection")) };
    if (insp.votes.size() > 0 or now >= insp.closesAt or insp.proposed != null) {
      return #err(#invalidState("Proof is final once the first vote is cast"));
    };
    inspections.inspections.add(insp.id, { insp with withdrawn = true });
    ctx.bounties.add(id, { b with status = #active; currentAttempt = ?{ a with proof = null } });
    // A passed deadline turns the withdrawn attempt into WENT SOFT right away.
    sweep(ctx, now);
    #ok(());
  };

  public func reopenBounty(
    ctx : Ctx,
    caller : Principal,
    id : Nat,
    now : Int,
  ) : Result.Result<(), Types.BountyError> {
    if (caller.isAnonymous()) { return #err(#anonymous) };
    sweep(ctx, now);
    let ?b = ctx.bounties.get(id) else { return #err(#notFound) };
    if (b.moderation != #visible) { return #err(#moderated) };
    if (b.creator != caller) { return #err(#unauthorized) };
    if (b.status != #wentSoft or b.loadReturned or lastRule(b) != #creatorMayReopen) {
      return #err(#invalidState("This bounty cannot be reopened"));
    };
    EscrowLib.carryOver(ctx.escrow, b, now);
    ctx.bounties.add(
      id,
      {
        b with
        status = #open;
        participant = null;
        currentAttempt = null;
        finalOutcome = null;
        finalizedAt = null;
      },
    );
    #ok(());
  };

  // Updates the shared demo MC (pledgeState.demoMarketCap) and activates awaiting bounties with target <= newMc.
  public func setDemoMarketCap(
    ctx : Ctx,
    pledgeState : PledgeTypes.PledgeState,
    caller : Principal,
    newMc : Nat,
    now : Int,
  ) : Result.Result<(), Types.BountyError> {
    if (caller.isAnonymous()) { return #err(#anonymous) };
    pledgeState.demoMarketCap := newMc;
    sweep(ctx, now);
    for ((id, b) in ctx.bounties.toArray().values()) {
      if (b.status == #awaitingClimax and (b.mcTarget ?? 0) <= newMc) {
        let next = activate(b, newMc, now);
        ctx.bounties.add(id, next);
        notifyClimax(ctx, next, now);
      };
    };
    #ok(());
  };

  func publicProfile(profiles : Profiles, p : Principal) : ?ProfileTypes.PublicProfile {
    switch (profiles.get(p)) {
      case (?prof) { ?ProfilesLib.toPublic(prof) };
      case null { null };
    };
  };

  func attemptView(profiles : Profiles, a : Types.Attempt) : Types.AttemptView {
    { attempt = a; participantProfile = publicProfile(profiles, a.participant) };
  };

  // `b` must already be resolved.
  func cardOf(b : Types.Bounty, contributions : Contributions, profiles : Profiles, now : Int) : Types.BountyCard {
    let weekAgo = now - week;
    let seen = Set.empty<Principal>();
    var recentContributions = 0;
    for (c in contributions.values()) {
      if (c.bountyId == b.id) {
        seen.add(c.contributor);
        if (c.timestamp >= weekAgo) { recentContributions += 1 };
      };
    };
    let all = allAttempts(b);
    {
      id = b.id;
      title = b.title;
      description = b.description;
      creator = b.creator;
      creatorProfile = publicProfile(profiles, b.creator);
      bountyType = b.bountyType;
      mcTarget = b.mcTarget;
      durationSeconds = b.durationSeconds;
      reopenRule = b.reopenRule;
      status = b.status;
      loadTotal = b.loadTotal;
      contributorCount = seen.size();
      participant = b.participant;
      participantProfile = switch (b.participant) {
        case (?p) { publicProfile(profiles, p) };
        case null { null };
      };
      currentDeadline = switch (b.currentAttempt) {
        case (?a) { a.deadline };
        case null { null };
      };
      recentContributions;
      recentAccepts = all.filter(func a = a.startedAt >= weekAgo).size();
      attemptCount = all.size();
      createdAt = b.createdAt;
      isDemo = b.isDemo;
      moderation = b.moderation;
      finalOutcome = b.finalOutcome;
    };
  };

  public func listBounties(
    bounties : Map.Map<Nat, Types.Bounty>,
    contributions : List.List<Types.BountyContribution>,
    profiles : Map.Map<Principal, ProfileTypes.Profile>,
    inspections : InspectionTypes.InspectionState,
    now : Int,
  ) : [Types.BountyCard] {
    let cards = List.empty<Types.BountyCard>();
    for (b in bounties.values()) {
      if (b.moderation == #visible) {
        cards.add(cardOf(resolve(b, inspections, now), contributions, profiles, now));
      };
    };
    cards.toArray().sort(func(x, y) = Int.compare(y.createdAt, x.createdAt));
  };

  // Returns moderated bounties too, so the UI can show a moderated notice.
  public func getDetail(
    bounties : Map.Map<Nat, Types.Bounty>,
    contributions : List.List<Types.BountyContribution>,
    profiles : Map.Map<Principal, ProfileTypes.Profile>,
    inspections : InspectionTypes.InspectionState,
    id : Nat,
    now : Int,
  ) : ?Types.BountyDetail {
    let ?raw = bounties.get(id) else { return null };
    let b = resolve(raw, inspections, now);
    let own = contributions.filter(func c = c.bountyId == id).toArray().sort(
      func(x, y) = Int.compare(y.timestamp, x.timestamp)
    );
    let contributionViews : [Types.BountyContributionView] = own.map(
      func c = {
        id = c.id;
        bountyId = c.bountyId;
        contributor = c.contributor;
        contributorProfile = publicProfile(profiles, c.contributor);
        amount = c.amount;
        timestamp = c.timestamp;
      }
    );
    let totals = Map.empty<Principal, (Nat, Nat)>();
    for (c in own.values()) {
      let (t, n) = totals.get(c.contributor) ?? (0, 0);
      totals.add(c.contributor, (t + c.amount, n + 1));
    };
    let summaries : [Types.ContributorSummary] = totals.toArray().map(
      func((p, (t, n))) = {
        contributor = p;
        profile = publicProfile(profiles, p);
        total = t;
        count = n;
      }
    );
    ?{
      card = cardOf(b, contributions, profiles, now);
      proofRequirements = b.proofRequirements;
      loadReturned = b.loadReturned;
      completedAt = b.completedAt;
      mcAtCompletion = b.mcAtCompletion;
      currentAttempt = switch (b.currentAttempt) {
        case (?a) { ?attemptView(profiles, a) };
        case null { null };
      };
      frozenRules = switch (b.currentAttempt) {
        case (?a) { ?a.rules };
        case null { null };
      };
      attempts = allAttempts(b).map(func a = attemptView(profiles, a));
      contributions = contributionViews;
      contributors = summaries.sort(func(x, y) = Nat.compare(y.total, x.total));
      moderation = b.moderation;
      finalOutcome = b.finalOutcome;
      finalizedAt = b.finalizedAt;
    };
  };

  public func getStats(
    bounties : Map.Map<Nat, Types.Bounty>,
    pledgeState : PledgeTypes.PledgeState,
    inspections : InspectionTypes.InspectionState,
    now : Int,
  ) : Types.BountyBoardStats {
    var totalLoad = 0;
    var openCount = 0;
    var activeAttempts = 0;
    var completedCount = 0;
    for (raw in bounties.values()) {
      if (raw.moderation == #visible) {
        let b = resolve(raw, inspections, now);
        if (b.status != #cancelled and not b.loadReturned) { totalLoad += b.loadTotal };
        switch (b.status) {
          case (#open) { openCount += 1 };
          case (#awaitingClimax or #active or #proofSubmitted or #inInspection or #awaitingFinalization or #disputed) {
            activeAttempts += 1;
          };
          case (#completed) { completedCount += 1 };
          case (#wentSoft or #cancelled) {};
        };
      };
    };
    {
      totalLoad;
      openCount;
      activeAttempts;
      completedCount;
      demoMarketCap = pledgeState.demoMarketCap;
    };
  };

  public func getForProfile(
    profile : ProfileTypes.Profile,
    bounties : Map.Map<Nat, Types.Bounty>,
    contributions : List.List<Types.BountyContribution>,
    profiles : Map.Map<Principal, ProfileTypes.Profile>,
    inspections : InspectionTypes.InspectionState,
    now : Int,
  ) : Types.ProfileBounties {
    let owner = profile.owner;
    let created = List.empty<Types.BountyCard>();
    let accepted = List.empty<Types.AcceptedBounty>();
    let contributed = List.empty<Types.ContributedBounty>();
    for (raw in bounties.values()) {
      if (raw.moderation == #visible) {
        let b = resolve(raw, inspections, now);
        let mine = allAttempts(b).filter(func a = a.participant == owner);
        var total = 0;
        for (c in contributions.values()) {
          if (c.bountyId == b.id and c.contributor == owner) { total += c.amount };
        };
        if (b.creator == owner or mine.size() > 0 or total > 0) {
          let card = cardOf(b, contributions, profiles, now);
          if (b.creator == owner) { created.add(card) };
          for (a in mine.values()) { accepted.add({ card; attempt = a }) };
          if (total > 0) { contributed.add({ card; totalContributed = total }) };
        };
      };
    };
    {
      created = created.toArray();
      accepted = accepted.toArray();
      contributed = contributed.toArray();
    };
  };
};
