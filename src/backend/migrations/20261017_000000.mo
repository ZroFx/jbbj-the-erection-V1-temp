import Map "mo:core/Map";
import List "mo:core/List";
import Nat "mo:core/Nat";
import Principal "mo:core/Principal";
import Time "mo:core/Time";

module {
  type BountyType = { #immediate; #mcTriggered };
  type ReopenRule = { #autoReopen; #creatorMayReopen; #noReopen };
  type BountyStatus = {
    #open;
    #awaitingClimax;
    #active;
    #proofSubmitted;
    #completed;
    #wentSoft;
    #cancelled;
  };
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

  type BountyProof = {
    text : Text;
    link : ?Text;
    image : ?Blob;
    submittedAt : Int;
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
  };

  type BountyContribution = {
    id : Nat;
    bountyId : Nat;
    contributor : Principal;
    amount : Nat;
    timestamp : Int;
  };

  type BountyState = {
    var nextBountyId : Nat;
    var nextContributionId : Nat;
  };

  // Subset form: existing fields carry through unchanged.
  type OldActor = {};

  type NewActor = {
    bounties : Map.Map<Nat, Bounty>;
    bountyContributions : List.List<BountyContribution>;
    bountyState : BountyState;
  };

  let second : Int = 1_000_000_000;
  let hour : Int = 3_600_000_000_000;
  let day : Int = 86_400_000_000_000;

  // Init-once seed of clearly flagged demo bounties (isDemo = true). Simulated JBBJ only.
  // Uses the deterministic demo principals seeded as profiles by 20261016_000000.
  public func migration(_ : OldActor) : NewActor {
    let now = Time.now();
    let bounties = Map.empty<Nat, Bounty>();
    let bountyContributions = List.empty<BountyContribution>();

    let stickerQueen = Principal.fromBlob("\de\a0\00\00\00\00\00\01\01");
    let loadLord = Principal.fromBlob("\de\a0\00\00\00\00\00\02\01");
    let hodlHank = Principal.fromBlob("\de\a0\00\00\00\00\00\03\01");
    let moonMaxi = Principal.fromBlob("\de\a0\00\00\00\00\00\04\01");
    let plungeQueen = Principal.fromBlob("\de\a0\00\00\00\00\00\05\01");

    func base(
      id : Nat,
      creator : Principal,
      title : Text,
      description : Text,
      proofRequirements : Text,
      bountyType : BountyType,
      mcTarget : ?Nat,
      durationSeconds : Nat,
      reopenRule : ReopenRule,
      createdAt : Int,
    ) : Bounty {
      {
        id;
        creator;
        title;
        description;
        proofRequirements;
        bountyType;
        mcTarget;
        durationSeconds;
        reopenRule;
        loadTotal = 0;
        loadReturned = false;
        status = #open;
        createdAt;
        participant = null;
        currentAttempt = null;
        attempts = [];
        completedAt = null;
        mcAtCompletion = null;
        isDemo = true;
      };
    };

    func attempt(
      b : Bounty,
      participant : Principal,
      startedAt : Int,
      activatedAt : ?Int,
      mcAtActivation : ?Nat,
      outcome : AttemptOutcome,
      endedAt : ?Int,
      proof : ?BountyProof,
      mcAtCompletion : ?Nat,
    ) : Attempt {
      let durationNs : Int = b.durationSeconds * second;
      {
        participant;
        startedAt;
        activatedAt;
        mcAtActivation;
        deadline = switch (activatedAt) {
          case (?t) { ?(t + durationNs) };
          case null { null };
        };
        endedAt;
        outcome;
        proof;
        mcAtCompletion;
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
    };

    func proof(text : Text, link : ?Text, submittedAt : Int) : ?BountyProof {
      ?{ text; link; image = null; submittedAt };
    };

    func put(b : Bounty) { bounties.add(b.id, b) };

    func contribute(bountyId : Nat, contributor : Principal, amount : Nat, timestamp : Int) {
      switch (bounties.get(bountyId)) {
        case (?b) { bounties.add(bountyId, { b with loadTotal = b.loadTotal + amount }) };
        case null {};
      };
      bountyContributions.add({
        id = bountyContributions.size();
        bountyId;
        contributor;
        amount;
        timestamp;
      });
    };

    // 0. Open, Immediate, fresh momentum.
    put(base(0, stickerQueen, "JBBJ tuxedo to a job interview", "Show up to a real job interview in a full JBBJ-branded tuxedo and say HOW HARD R U? at the handshake.", "Photo outside the building in the tux plus a short audio clip of the handshake line.", #immediate, null, 7 * 86_400, #autoReopen, now - 6 * day));
    contribute(0, stickerQueen, 20_000, now - 6 * day);
    contribute(0, loadLord, 35_000, now - 3 * day);
    contribute(0, moonMaxi, 10_000, now - 1 * day);
    contribute(0, hodlHank, 7_500, now - 5 * hour);

    // 1. Open, MC-triggered at 600K.
    put(base(1, loadLord, "Skydive with a HOW HARD R U? banner", "When THE LOAD's MC target is hit, jump out of a plane holding a HOW HARD R U? banner.", "Helmet-cam video of the jump with the banner clearly visible.", #mcTriggered, ?600_000, 3 * 86_400, #creatorMayReopen, now - 10 * day));
    contribute(1, loadLord, 80_000, now - 10 * day);
    contribute(1, hodlHank, 25_000, now - 8 * day);
    contribute(1, plungeQueen, 15_000, now - 2 * day);

    // 2. Open, Immediate, auto-reopen with two WENT SOFT attempts in history.
    let chili = base(2, hodlHank, "Hottest chili on stream, no milk", "Eat the world's hottest chili pepper live and stay on camera for 10 minutes without milk.", "Unedited livestream VOD link with the full 10 minutes.", #immediate, null, 86_400, #autoReopen, now - 14 * day);
    put({
      chili with
      attempts = [
        attempt(chili, moonMaxi, now - 12 * day, ?(now - 12 * day), ?410_000, #wentSoft, ?(now - 11 * day), null, null),
        attempt(chili, plungeQueen, now - 9 * day, ?(now - 9 * day), ?415_000, #wentSoft, ?(now - 9 * day + 20 * hour), proof("Made it 4 minutes. Cried a lot.", ?"https://example.com/demo/chili", now - 9 * day + 18 * hour), null),
      ];
    });
    contribute(2, hodlHank, 15_000, now - 14 * day);
    contribute(2, loadLord, 10_000, now - 5 * day);
    contribute(2, stickerQueen, 5_000, now - 1 * day);

    // 3. Awaiting CLIMAX at 500K.
    let plunge = base(3, moonMaxi, "North Sea polar plunge", "At $500K MC, swim 100 meters in the North Sea in winter wearing JBBJ trunks.", "Drone footage of the full swim plus a timestamped selfie on the beach.", #mcTriggered, ?500_000, 2 * 86_400, #noReopen, now - 15 * day);
    put({
      plunge with
      status = #awaitingClimax;
      participant = ?plungeQueen;
      currentAttempt = ?attempt(plunge, plungeQueen, now - 4 * day, null, null, #inProgress, null, null, null);
    });
    contribute(3, moonMaxi, 30_000, now - 15 * day);
    contribute(3, loadLord, 20_000, now - 6 * day);
    contribute(3, stickerQueen, 6_000, now - 2 * day);

    // 4. Awaiting CLIMAX at 690K.
    let tattoo = base(4, plungeQueen, "A real JBBJ tattoo", "At $690K MC, a permanent JBBJ tattoo. No take-backs.", "Video from the tattoo chair through the final reveal.", #mcTriggered, ?690_000, 14 * 86_400, #autoReopen, now - 9 * day);
    put({
      tattoo with
      status = #awaitingClimax;
      participant = ?hodlHank;
      currentAttempt = ?attempt(tattoo, hodlHank, now - 2 * day, null, null, #inProgress, null, null, null);
    });
    contribute(4, plungeQueen, 50_000, now - 9 * day);
    contribute(4, stickerQueen, 30_000, now - 5 * day);
    contribute(4, loadLord, 40_000, now - 1 * day);

    // 5. Awaiting CLIMAX at 1M.
    let rename = base(5, loadLord, "Legally change my middle name to JBBJ", "At $1M MC, file the paperwork and make JBBJ my legal middle name.", "Photo of the stamped name-change document.", #mcTriggered, ?1_000_000, 30 * 86_400, #creatorMayReopen, now - 20 * day);
    put({
      rename with
      status = #awaitingClimax;
      participant = ?stickerQueen;
      currentAttempt = ?attempt(rename, stickerQueen, now - 6 * day, null, null, #inProgress, null, null, null);
    });
    contribute(5, loadLord, 150_000, now - 20 * day);
    contribute(5, moonMaxi, 50_000, now - 7 * day);

    // 6. Active, Immediate, 14-day window.
    let iceBath = base(6, stickerQueen, "Ice bath every morning for two weeks", "Fourteen mornings in a row, five minutes in an ice bath, JBBJ mug in hand.", "One timestamped clip per morning, all fourteen.", #immediate, null, 14 * 86_400, #noReopen, now - 3 * day);
    put({
      iceBath with
      status = #active;
      participant = ?loadLord;
      currentAttempt = ?attempt(iceBath, loadLord, now - 1 * day, ?(now - 1 * day), ?420_000, #inProgress, null, null, null);
    });
    contribute(6, stickerQueen, 25_000, now - 3 * day);
    contribute(6, hodlHank, 12_000, now - 2 * day);

    // 7. Proof submitted, awaiting creator review.
    let brows = base(7, moonMaxi, "Shave my eyebrows on livestream", "Go live and shave off both eyebrows while chanting HOW HARD R U?", "Livestream VOD link plus a before/after photo.", #immediate, null, 14 * 86_400, #autoReopen, now - 7 * day);
    put({
      brows with
      status = #proofSubmitted;
      participant = ?hodlHank;
      currentAttempt = ?attempt(brows, hodlHank, now - 5 * day, ?(now - 5 * day), ?418_000, #inProgress, null, proof("Both gone. My mom is not speaking to me.", ?"https://example.com/demo/eyebrows", now - 1 * day), null);
    });
    contribute(7, moonMaxi, 18_000, now - 7 * day);
    contribute(7, plungeQueen, 9_000, now - 6 * day);

    // 8. Completed, Immediate, at 180K MC.
    let anthem = base(8, hodlHank, "Sing the JBBJ anthem in Times Square", "Stand on a crate in Times Square and sing the JBBJ anthem at full volume.", "Video showing the crowd and the full song.", #immediate, null, 7 * 86_400, #noReopen, now - 60 * day);
    put({
      anthem with
      status = #completed;
      participant = ?moonMaxi;
      attempts = [
        attempt(anthem, moonMaxi, now - 50 * day, ?(now - 50 * day), ?175_000, #completed, ?(now - 48 * day), proof("Three verses. A tourist joined in.", ?"https://example.com/demo/anthem", now - 49 * day), ?180_000),
      ];
      completedAt = ?(now - 48 * day);
      mcAtCompletion = ?180_000;
    });
    contribute(8, hodlHank, 12_000, now - 60 * day);
    contribute(8, loadLord, 8_000, now - 55 * day);

    // 9. Completed, Immediate, at 350K MC.
    let gold = base(9, plungeQueen, "Dye my hair JBBJ gold", "Bleach and dye my whole head JBBJ gold and keep it for a month.", "Salon video plus a photo every week for four weeks.", #immediate, null, 30 * 86_400, #autoReopen, now - 30 * day);
    put({
      gold with
      status = #completed;
      participant = ?stickerQueen;
      attempts = [
        attempt(gold, stickerQueen, now - 28 * day, ?(now - 28 * day), ?330_000, #completed, ?(now - 22 * day), proof("Gold. Very gold. Blinding, even.", ?"https://example.com/demo/gold-hair", now - 23 * day), ?350_000),
      ];
      completedAt = ?(now - 22 * day);
      mcAtCompletion = ?350_000;
    });
    contribute(9, plungeQueen, 20_000, now - 30 * day);
    contribute(9, moonMaxi, 14_000, now - 29 * day);

    // 10. WENT SOFT (expired), creator may reopen.
    let marathon = base(10, loadLord, "Half marathon in a JBBJ mascot suit", "At $400K MC, run a half marathon in the full foam mascot suit.", "Official finish time and race photos in costume.", #mcTriggered, ?400_000, 2 * 86_400, #creatorMayReopen, now - 12 * day);
    put({
      marathon with
      status = #wentSoft;
      attempts = [
        attempt(marathon, hodlHank, now - 8 * day, ?(now - 5 * day), ?420_000, #wentSoft, ?(now - 3 * day), null, null),
      ];
    });
    contribute(10, loadLord, 30_000, now - 12 * day);
    contribute(10, plungeQueen, 10_000, now - 7 * day);

    // 11. WENT SOFT (proof rejected), no reopen.
    let heels = base(11, stickerQueen, "Climb a mountain in high heels", "Summit a real hiking trail wearing 10cm heels the whole way.", "GPS track plus summit photo with the heels visible.", #immediate, null, 3 * 86_400, #noReopen, now - 18 * day);
    put({
      heels with
      status = #wentSoft;
      attempts = [
        attempt(heels, plungeQueen, now - 16 * day, ?(now - 16 * day), ?400_000, #wentSoft, ?(now - 14 * day), proof("Halfway counts, right?", ?"https://example.com/demo/heels", now - 14 * day - 2 * hour), null),
      ];
    });
    contribute(11, stickerQueen, 16_000, now - 18 * day);
    contribute(11, moonMaxi, 4_000, now - 17 * day);

    // 12. Cancelled, THE LOAD returned.
    put({
      base(12, moonMaxi, "Live in a tent on my roof for a week", "Seven days on the roof, JBBJ flag flying.", "Daily check-in video from the roof.", #immediate, null, 7 * 86_400, #autoReopen, now - 25 * day) with
      status = #cancelled;
      loadReturned = true;
    });
    contribute(12, moonMaxi, 10_000, now - 25 * day);

    {
      bounties;
      bountyContributions;
      bountyState = {
        var nextBountyId = bounties.size();
        var nextContributionId = bountyContributions.size();
      };
    };
  };
};
