import { PocketIc, createIdentity } from "@dfinity/pic";
import type { Actor, CanisterFixture } from "@dfinity/pic";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { idlFactory } from "../../src/frontend/src/declarations/backend.did.js";
import type {
  PledgeInput,
  ProfileInput,
  _SERVICE,
} from "../../src/frontend/src/declarations/backend.did";

const PIC_URL = process.env.POCKET_IC_URL ?? "";
const BACKEND_WASM = process.env.BACKEND_WASM ?? "";
const BASELINE_WASM = process.env.BACKEND_WASM_BASELINE;

let pic: PocketIc;
let actor: Actor<_SERVICE>;
let canisterId: CanisterFixture<_SERVICE>["canisterId"];

const alice = createIdentity("pledge-alice");
const bob = createIdentity("pledge-bob");
const carol = createIdentity("pledge-carol");

const DAY_NS = 86_400_000_000_000n;

async function nowNs(): Promise<bigint> {
  return BigInt(Math.floor(await pic.getTime())) * 1_000_000n;
}

function profileInput(username: string, extra: Partial<ProfileInput> = {}): ProfileInput {
  return {
    username,
    bio: "",
    x: [],
    youtube: [],
    tiktok: [],
    instagram: [],
    avatar: [],
    ...extra,
  };
}

async function pledgeInput(extra: Partial<PledgeInput> = {}): Promise<PledgeInput> {
  return {
    title: "Half a Million",
    description: "Shave my head live.",
    mcTarget: [500_000n],
    deadline: (await nowNs()) + 30n * DAY_NS,
    proofRequirements: "Unedited video.",
    initialPool: 0n,
    ...extra,
  };
}

function okId(r: { ok: bigint } | { err: unknown }): bigint {
  if (!("ok" in r)) throw new Error(`expected ok, got ${JSON.stringify(r)}`);
  return r.ok;
}

beforeAll(async () => {
  pic = await PocketIc.create(PIC_URL);
  if (BASELINE_WASM === undefined) {
    ({ actor, canisterId } = await pic.setupCanister<_SERVICE>({
      idlFactory,
      wasm: BACKEND_WASM,
    }));
    return;
  }
  const installed = await pic.setupCanister<_SERVICE>({
    idlFactory,
    wasm: BASELINE_WASM,
  });
  await pic.upgradeCanister({
    canisterId: installed.canisterId,
    wasm: BACKEND_WASM,
    arg: new Uint8Array(),
  });
  ({ actor, canisterId } = installed);
});

afterAll(async () => {
  await pic?.tearDown();
});

describe("profiles", () => {
  it("rejects anonymous saves and invalid usernames", async () => {
    const guest = pic.createActor<_SERVICE>(idlFactory, canisterId);
    await expect(guest.saveCallerProfile(profileInput("ghost_user"))).resolves.toEqual({
      err: { anonymous: null },
    });
    actor.setIdentity(alice);
    const bad = await actor.saveCallerProfile(profileInput("a!"));
    expect(bad).toHaveProperty("err.invalidUsername");
  });

  it("saves a profile retrievable by caller and by public username", async () => {
    actor.setIdentity(alice);
    const saved = await actor.saveCallerProfile(
      profileInput("alice_climbs", {
        bio: "Pain is temporary.",
        x: ["https://x.com/alice"],
        avatar: [new Uint8Array([1, 2, 3])],
      }),
    );
    expect(saved).toHaveProperty("ok.username", "alice_climbs");

    const mine = await actor.getCallerProfile();
    expect(mine[0]?.bio).toBe("Pain is temporary.");
    expect(mine[0]?.owner.toText()).toBe(alice.getPrincipal().toText());

    const pub = await actor.getProfileByUsername("alice_climbs");
    expect(pub[0]?.x).toEqual(["https://x.com/alice"]);
    expect(Array.from(pub[0]?.avatar[0] ?? [])).toEqual([1, 2, 3]);
    await expect(actor.getProfileByUsername("nobody_here_xyz")).resolves.toEqual([]);
  });

  it("enforces case-insensitive username uniqueness but lets the owner keep theirs", async () => {
    actor.setIdentity(bob);
    await expect(actor.isUsernameAvailable("ALICE_climbs")).resolves.toBe(false);
    await expect(actor.saveCallerProfile(profileInput("ALICE_climbs"))).resolves.toEqual({
      err: { usernameTaken: null },
    });
    await expect(actor.isUsernameAvailable("bob_backs")).resolves.toBe(true);
    expect(await actor.saveCallerProfile(profileInput("bob_backs"))).toHaveProperty("ok");

    actor.setIdentity(alice);
    expect(
      await actor.saveCallerProfile(profileInput("alice_climbs", { bio: "edited" })),
    ).toHaveProperty("ok.bio", "edited");
  });
});

describe("pledges", () => {
  let pledgeId: bigint;

  it("requires a signed-in caller with a profile and valid input", async () => {
    const guest = pic.createActor<_SERVICE>(idlFactory, canisterId);
    await expect(guest.createPledge(await pledgeInput())).resolves.toEqual({
      err: { anonymous: null },
    });
    actor.setIdentity(carol);
    await expect(actor.createPledge(await pledgeInput())).resolves.toEqual({
      err: { profileRequired: null },
    });
    actor.setIdentity(alice);
    expect(await actor.createPledge(await pledgeInput({ title: "" }))).toHaveProperty(
      "err.invalidInput",
    );
    expect(
      await actor.createPledge(await pledgeInput({ deadline: (await nowNs()) - DAY_NS })),
    ).toHaveProperty("err.invalidInput");
  });

  it("creates a $500K pledge that is listed as open with its target", async () => {
    actor.setIdentity(alice);
    pledgeId = okId(await actor.createPledge(await pledgeInput({ initialPool: 2_500n })));
    const listed = (await actor.listPledges()).find((p) => p.id === pledgeId);
    expect(listed).toMatchObject({
      title: "Half a Million",
      mcTarget: [500_000n],
      status: { open: null },
      poolTotal: 2_500n,
      isDemo: false,
    });
    expect(listed?.creatorProfile[0]?.username).toBe("alice_climbs");
  });

  it("adds a second user's 1000 JBBJ to THE LOAD and the contributor list", async () => {
    actor.setIdentity(bob);
    await expect(actor.contributeToPledge(pledgeId, 0n)).resolves.toEqual({
      err: { invalidAmount: null },
    });
    await expect(actor.contributeToPledge(999_999n, 10n)).resolves.toEqual({
      err: { notFound: null },
    });
    await expect(actor.contributeToPledge(pledgeId, 1_000n)).resolves.toEqual({ ok: null });

    const detail = (await actor.getPledge(pledgeId))[0];
    expect(detail?.pledge.poolTotal).toBe(3_500n);
    expect(detail?.pledge.contributorCount).toBe(1n);
    expect(detail?.contributions).toHaveLength(1);
    expect(detail?.contributions[0]).toMatchObject({
      amount: 1_000n,
      contributorUsername: ["bob_backs"],
    });
    expect(detail?.activity.map((a) => Object.keys(a.kind)[0])).toEqual(
      expect.arrayContaining(["created", "contributed"]),
    );
  });

  it("only the creator completes; completion records demo MC and JBBJ earned and closes THE LOAD", async () => {
    const proof = {
      note: "Done.",
      proofLink: [] as [],
      proofMedia: [new Uint8Array([7, 7])] as [Uint8Array],
      proofMediaKind: ["image"] as [string],
    };
    actor.setIdentity(bob);
    await expect(actor.completePledge(pledgeId, proof)).resolves.toEqual({
      err: { notCreator: null },
    });

    actor.setIdentity(alice);
    await expect(actor.completePledge(pledgeId, proof)).resolves.toEqual({ ok: null });
    const pledge = (await actor.getPledge(pledgeId))[0]?.pledge;
    expect(pledge?.status).toEqual({ completed: null });
    const demoMc = await actor.getDemoMarketCap();
    expect(pledge?.completion[0]).toMatchObject({
      mcAtCompletion: demoMc,
      jbbjEarned: 3_500n,
      proofMediaKind: ["image"],
    });

    actor.setIdentity(bob);
    await expect(actor.contributeToPledge(pledgeId, 5n)).resolves.toEqual({
      err: { notOpen: null },
    });
  });

  it("reports profile activity: created, completed, contributions and rewards", async () => {
    const aliceActivity = (await actor.getProfileActivity("alice_climbs"))[0];
    expect(aliceActivity?.createdPledges.map((p) => p.id)).toContain(pledgeId);
    expect(aliceActivity?.completedChallenges.map((p) => p.id)).toContain(pledgeId);
    expect(aliceActivity?.rewardsEarned).toBe(3_500n);

    const bobActivity = (await actor.getProfileActivity("bob_backs"))[0];
    expect(bobActivity?.contributions).toEqual([
      expect.objectContaining({ pledgeId, amount: 1_000n, pledgeTitle: "Half a Million" }),
    ]);
    await expect(actor.getProfileActivity("nobody_here_xyz")).resolves.toEqual([]);
  });

  it("reports a past-deadline open pledge as expired at read time and refuses contributions", async () => {
    actor.setIdentity(alice);
    const id = okId(
      await actor.createPledge(
        await pledgeInput({ title: "Soon", mcTarget: [], deadline: (await nowNs()) + DAY_NS }),
      ),
    );
    await pic.advanceTime(2 * 86_400_000);
    await pic.tick();
    const pledge = (await actor.getPledge(id))[0]?.pledge;
    expect(pledge?.status).toEqual({ expired: null });
    expect(pledge?.mcTarget).toEqual([]);
    actor.setIdentity(bob);
    await expect(actor.contributeToPledge(id, 10n)).resolves.toEqual({
      err: { notOpen: null },
    });
  });
});
