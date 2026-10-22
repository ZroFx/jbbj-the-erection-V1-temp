import Map "mo:core/Map";
import List "mo:core/List";
import Nat "mo:core/Nat";
import Text "mo:core/Text";
import Principal "mo:core/Principal";
import Time "mo:core/Time";

module {
  type Profile = {
    owner : Principal;
    username : Text;
    avatar : ?Blob;
    bio : Text;
    x : ?Text;
    youtube : ?Text;
    tiktok : ?Text;
    instagram : ?Text;
    createdAt : Int;
    isDemo : Bool;
  };

  type PledgeStatus = { #open; #completed; #expired };

  type Completion = {
    proofMedia : ?Blob;
    proofMediaKind : ?Text;
    proofLink : ?Text;
    note : Text;
    completedAt : Int;
    mcAtCompletion : Nat;
    jbbjEarned : Nat;
  };

  type Pledge = {
    id : Nat;
    creator : Principal;
    title : Text;
    description : Text;
    mcTarget : ?Nat;
    deadline : Int;
    proofRequirements : Text;
    initialPool : Nat;
    poolTotal : Nat;
    status : PledgeStatus;
    createdAt : Int;
    completion : ?Completion;
    isDemo : Bool;
  };

  type Contribution = {
    id : Nat;
    pledgeId : Nat;
    contributor : Principal;
    amount : Nat;
    timestamp : Int;
  };

  type ActivityKind = { #created; #contributed; #completed };

  type ActivityEvent = {
    pledgeId : Nat;
    kind : ActivityKind;
    actorId : Principal;
    amount : ?Nat;
    timestamp : Int;
  };

  type PledgeState = {
    var nextPledgeId : Nat;
    var nextContributionId : Nat;
    var demoMarketCap : Nat;
  };

  type OldActor = {};

  type NewActor = {
    profiles : Map.Map<Principal, Profile>;
    usernames : Map.Map<Text, Principal>;
    pledges : Map.Map<Nat, Pledge>;
    contributions : List.List<Contribution>;
    activity : List.List<ActivityEvent>;
    pledgeState : PledgeState;
  };

  let day : Int = 86_400_000_000_000;

  // Init-once seed of clearly flagged demo content (isDemo = true, synthetic principals).
  public func migration(_ : OldActor) : NewActor {
    let now = Time.now();
    let profiles = Map.empty<Principal, Profile>();
    let usernames = Map.empty<Text, Principal>();
    let pledges = Map.empty<Nat, Pledge>();
    let contributions = List.empty<Contribution>();
    let activity = List.empty<ActivityEvent>();
    var nextContributionId = 0;

    func profile(owner : Principal, username : Text, bio : Text, x : ?Text, youtube : ?Text, tiktok : ?Text, instagram : ?Text, joined : Int) {
      profiles.add(owner, { owner; username; avatar = null; bio; x; youtube; tiktok; instagram; createdAt = joined; isDemo = true });
      usernames.add(username.toLower(), owner);
    };

    func pledge(id : Nat, creator : Principal, title : Text, description : Text, mcTarget : ?Nat, deadline : Int, proofRequirements : Text, initialPool : Nat, createdAt : Int) {
      pledges.add(id, { id; creator; title; description; mcTarget; deadline; proofRequirements; initialPool; poolTotal = initialPool; status = #open; createdAt; completion = null; isDemo = true });
      activity.add({ pledgeId = id; kind = #created; actorId = creator; amount = ?initialPool; timestamp = createdAt });
    };

    func contribute(pledgeId : Nat, contributor : Principal, amount : Nat, timestamp : Int) {
      switch (pledges.get(pledgeId)) {
        case (?p) { pledges.add(pledgeId, { p with poolTotal = p.poolTotal + amount }) };
        case null {};
      };
      contributions.add({ id = nextContributionId; pledgeId; contributor; amount; timestamp });
      nextContributionId += 1;
      activity.add({ pledgeId; kind = #contributed; actorId = contributor; amount = ?amount; timestamp });
    };

    func complete(pledgeId : Nat, mcAtCompletion : Nat, note : Text, proofLink : ?Text, completedAt : Int) {
      switch (pledges.get(pledgeId)) {
        case (?p) {
          let completion : Completion = { proofMedia = null; proofMediaKind = null; proofLink; note; completedAt; mcAtCompletion; jbbjEarned = p.poolTotal };
          pledges.add(pledgeId, { p with status = #completed; completion = ?completion });
          activity.add({ pledgeId; kind = #completed; actorId = p.creator; amount = ?p.poolTotal; timestamp = completedAt });
        };
        case null {};
      };
    };

    let stickerQueen = Principal.fromBlob("\de\a0\00\00\00\00\00\01\01");
    let loadLord = Principal.fromBlob("\de\a0\00\00\00\00\00\02\01");
    let hodlHank = Principal.fromBlob("\de\a0\00\00\00\00\00\03\01");
    let moonMaxi = Principal.fromBlob("\de\a0\00\00\00\00\00\04\01");
    let plungeQueen = Principal.fromBlob("\de\a0\00\00\00\00\00\05\01");

    profile(stickerQueen, "StickerQueen", "Demo profile. Will put JBBJ on anything that moves.", ?"https://x.com/stickerqueen_demo", null, ?"https://tiktok.com/@stickerqueen_demo", null, now - 60 * day);
    profile(loadLord, "LoadLord", "Demo profile. Professional contributor to THE LOAD.", ?"https://x.com/loadlord_demo", ?"https://youtube.com/@loadlord_demo", null, null, now - 55 * day);
    profile(hodlHank, "HodlHank", "Demo profile. Diamond hands, questionable decisions.", null, ?"https://youtube.com/@hodlhank_demo", null, ?"https://instagram.com/hodlhank_demo", now - 50 * day);
    profile(moonMaxi, "MoonMaxi", "Demo profile. Every chart is a mountain to climb.", ?"https://x.com/moonmaxi_demo", null, null, ?"https://instagram.com/moonmaxi_demo", now - 45 * day);
    profile(plungeQueen, "PlungeQueen", "Demo profile. Ice baths for every milestone.", null, null, ?"https://tiktok.com/@plungequeen_demo", ?"https://instagram.com/plungequeen_demo", now - 40 * day);

    // Open pledges at future market-cap targets (demo current MC = 420K). 480K/500K/520K cluster.
    pledge(0, stickerQueen, "Giant Jerry Banfield sticker on my car", "At $500K MC, I'll put a giant Jerry Banfield sticker on my car and drive it for a month.", ?500_000, now + 45 * day, "Photo of the car with the sticker plus a 30-second drive-by video.", 50_000, now - 20 * day);
    pledge(1, hodlHank, "JBBJ logo shaved into my hair", "At $480K MC, the JBBJ logo goes on the back of my head.", ?480_000, now + 30 * day, "Video of the barber shaving it in, start to finish.", 25_000, now - 18 * day);
    pledge(2, moonMaxi, "Marathon in a JBBJ costume", "At $520K MC, I run a full marathon dressed as the JBBJ mascot.", ?520_000, now + 90 * day, "Official finish time plus race-day photos in costume.", 40_000, now - 15 * day);
    pledge(3, loadLord, "Billboard in my hometown", "At $1M MC, I rent a billboard that says HOW HARD R U?", ?1_000_000, now + 120 * day, "Photo of the billboard with that day's newspaper.", 100_000, now - 12 * day);
    pledge(4, plungeQueen, "24-hour JBBJ livestream", "At $750K MC, 24 hours live, no breaks, all JBBJ.", ?750_000, now + 60 * day, "Link to the full VOD.", 30_000, now - 10 * day);

    // Completed pledges. Two Immediate ones (mcTarget = null) placed at their recorded MC.
    pledge(5, plungeQueen, "Cold plunge livestream", "Immediate: 10 minutes in an ice bath, live.", null, now - 20 * day, "Unedited livestream link.", 20_000, now - 35 * day);
    pledge(6, hodlHank, "Read the whitepaper in a tuxedo", "At $300K MC, a dramatic reading in black tie.", ?300_000, now - 5 * day, "Full video of the reading.", 15_000, now - 34 * day);
    pledge(7, stickerQueen, "JBBJ tattoo (temporary... for now)", "At $310K MC, a JBBJ temporary tattoo on my forehead for a week.", ?310_000, now - 3 * day, "Daily selfies for 7 days.", 10_000, now - 33 * day);
    pledge(8, moonMaxi, "Shouted HOW HARD R U? in a mall", "Immediate: yell the slogan in a crowded mall food court.", null, now - 25 * day, "Video showing the crowd reaction.", 5_000, now - 38 * day);

    contribute(0, loadLord, 40_000, now - 17 * day);
    contribute(0, hodlHank, 20_000, now - 14 * day);
    contribute(0, moonMaxi, 10_000, now - 9 * day);
    contribute(1, loadLord, 15_000, now - 16 * day);
    contribute(1, stickerQueen, 5_000, now - 11 * day);
    contribute(2, plungeQueen, 12_000, now - 13 * day);
    contribute(3, stickerQueen, 25_000, now - 8 * day);
    contribute(4, loadLord, 18_000, now - 6 * day);
    contribute(5, loadLord, 30_000, now - 34 * day);
    contribute(5, moonMaxi, 8_000, now - 33 * day);
    contribute(6, loadLord, 22_000, now - 32 * day);
    contribute(6, plungeQueen, 6_000, now - 31 * day);
    contribute(7, hodlHank, 9_000, now - 30 * day);
    contribute(8, plungeQueen, 4_000, now - 37 * day);

    complete(5, 312_000, "Ten minutes, no screaming. Mostly.", ?"https://example.com/demo/cold-plunge", now - 30 * day);
    complete(6, 305_000, "Read every word. The bow tie stayed on.", ?"https://example.com/demo/tux-reading", now - 26 * day);
    complete(7, 318_000, "Seven days, seven selfies, zero regrets.", ?"https://example.com/demo/forehead", now - 24 * day);
    complete(8, 150_000, "Security asked us to leave. Worth it.", ?"https://example.com/demo/mall", now - 36 * day);

    {
      profiles;
      usernames;
      pledges;
      contributions;
      activity;
      pledgeState = {
        var nextPledgeId = 9;
        var nextContributionId = nextContributionId;
        var demoMarketCap = 420_000;
      };
    };
  };
};
