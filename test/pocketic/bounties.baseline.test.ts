// Characterization baseline for bounty reads and ADD TO THE LOAD guards that
// the proof/voting/moderation change must keep working on the real canister.
import { PocketIc, createIdentity } from "@dfinity/pic";
import type { Actor, CanisterFixture } from "@dfinity/pic";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { idlFactory } from "../../src/frontend/src/declarations/backend.did.js";
import type {
  BountyInput,
  ProfileInput,
  _SERVICE,
} from "../../src/frontend/src/declarations/backend.did";

const PIC_URL = process.env.POCKET_IC_URL ?? "";
const BACKEND_WASM = process.env.BACKEND_WASM ?? "";
const BASELINE_WASM = process.env.BACKEND_WASM_BASELINE;

let pic: PocketIc | undefined;
let actor: Actor<_SERVICE>;
let canisterId: CanisterFixture<_SERVICE>["canisterId"];

const owner = createIdentity("baseline-owner");
const backer = createIdentity("baseline-backer");
const stranger = createIdentity("baseline-stranger");

function profileInput(username: string): ProfileInput {
  return { username, bio: "", x: [], youtube: [], tiktok: [], instagram: [], avatar: [] };
}

function bountyInput(extra: Partial<BountyInput> = {}): BountyInput {
  return {
    title: "Baseline Plunge",
    description: "Cold water.",
    proofRequirements: "Video.",
    bountyType: { immediate: null },
    mcTarget: [],
    durationSeconds: 86_400n,
    reopenRule: { autoReopen: null },
    initialLoad: 0n,
    ...extra,
  };
}

async function create(extra: Partial<BountyInput> = {}): Promise<bigint> {
  actor.setIdentity(owner);
  const r = await actor.createBounty(bountyInput(extra));
  if (!("ok" in r)) throw new Error(`createBounty failed: ${JSON.stringify(r)}`);
  return r.ok;
}

beforeAll(async () => {
  pic = await PocketIc.create(PIC_URL);
  if (BASELINE_WASM === undefined) {
    ({ actor, canisterId } = await pic.setupCanister<_SERVICE>({ idlFactory, wasm: BACKEND_WASM }));
  } else {
    const installed = await pic.setupCanister<_SERVICE>({ idlFactory, wasm: BASELINE_WASM });
    await pic.upgradeCanister({ canisterId: installed.canisterId, wasm: BACKEND_WASM, arg: new Uint8Array() });
    ({ actor, canisterId } = installed);
  }
  for (const [id, name] of [
    [owner, "baseline_owner"],
    [backer, "baseline_backer"],
  ] as const) {
    actor.setIdentity(id);
    expect(await actor.saveCallerProfile(profileInput(name))).toHaveProperty("ok");
  }
});

afterAll(async () => {
  await pic?.tearDown();
});

describe("bounty reads", () => {
  it("returns empty optionals for an unknown bounty or username", async () => {
    await expect(actor.getBounty(999_999n)).resolves.toEqual([]);
    await expect(actor.getBountiesForProfile("nobody_here")).resolves.toEqual([]);
  });

  it("lists a newly created bounty on the board with its creator profile and LOAD", async () => {
    const id = await create({ title: "Board Visible", initialLoad: 750n });
    const card = (await actor.listBounties()).find((c) => c.id === id);
    expect(card).toMatchObject({
      title: "Board Visible",
      loadTotal: 750n,
      status: { open: null },
      bountyType: { immediate: null },
      isDemo: false,
      contributorCount: 1n,
      attemptCount: 0n,
    });
    expect(card?.creatorProfile[0]?.username).toBe("baseline_owner");
    const mine = (await actor.getBountiesForProfile("baseline_owner"))[0];
    expect(mine?.created.map((c) => c.id)).toContain(id);
  });
});

describe("ADD TO THE LOAD guards", () => {
  it("rejects anonymous, profile-less and unknown-bounty contributions", async () => {
    const id = await create();
    const guest = pic!.createActor<_SERVICE>(idlFactory, canisterId);
    await expect(guest.addToTheLoad(id, 10n)).resolves.toEqual({ err: { anonymous: null } });
    actor.setIdentity(stranger);
    await expect(actor.addToTheLoad(id, 10n)).resolves.toEqual({ err: { profileRequired: null } });
    actor.setIdentity(backer);
    await expect(actor.addToTheLoad(999_999n, 10n)).resolves.toEqual({ err: { notFound: null } });
    expect((await actor.getBounty(id))[0]?.card.loadTotal).toBe(0n);
  });

  it("accepts contributions while a challenger holds the bounty and lists the backer's total", async () => {
    const id = await create({ initialLoad: 100n });
    actor.setIdentity(stranger);
    expect(await actor.saveCallerProfile(profileInput("baseline_hunter"))).toHaveProperty("ok");
    await expect(actor.getHard(id)).resolves.toEqual({ ok: null });

    actor.setIdentity(backer);
    await expect(actor.addToTheLoad(id, 400n)).resolves.toEqual({ ok: null });
    await expect(actor.addToTheLoad(id, 500n)).resolves.toEqual({ ok: null });
    const d = (await actor.getBounty(id))[0];
    expect(d?.card.status).toEqual({ active: null });
    expect(d?.card.loadTotal).toBe(1_000n);
    const mine = d?.contributors.find((c) => c.profile[0]?.username === "baseline_backer");
    expect(mine).toMatchObject({ total: 900n, count: 2n });
    const profile = (await actor.getBountiesForProfile("baseline_backer"))[0];
    expect(profile?.contributed.find((c) => c.card.id === id)?.totalContributed).toBe(900n);
  });

  it("refuses contributions once a bounty is cancelled", async () => {
    const id = await create({ initialLoad: 50n });
    actor.setIdentity(owner);
    await expect(actor.cancelBounty(id)).resolves.toEqual({ ok: null });
    actor.setIdentity(backer);
    expect(await actor.addToTheLoad(id, 10n)).toHaveProperty("err.invalidState");
    expect((await actor.getBounty(id))[0]?.card.status).toEqual({ cancelled: null });
  });
});
