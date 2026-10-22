import { PocketIc, createIdentity } from "@dfinity/pic";
import type { Actor, CanisterFixture } from "@dfinity/pic";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { idlFactory } from "../../src/frontend/src/declarations/backend.did.js";
import type {
  BountyInput,
  BountyStatus,
  ProfileInput,
  ProofInput,
  _SERVICE,
} from "../../src/frontend/src/declarations/backend.did";

const PIC_URL = process.env.POCKET_IC_URL ?? "";
const BACKEND_WASM = process.env.BACKEND_WASM ?? "";
const BASELINE_WASM = process.env.BACKEND_WASM_BASELINE;

let pic: PocketIc;
let actor: Actor<_SERVICE>;
let canisterId: CanisterFixture<_SERVICE>["canisterId"];

const admin = createIdentity("bounty-admin");
const creator = createIdentity("bounty-creator");
const hunter = createIdentity("bounty-hunter");
const rival = createIdentity("bounty-rival");
const noProfile = createIdentity("bounty-noprofile");

const HOUR_S = 3_600n;

function profileInput(username: string): ProfileInput {
  return { username, bio: "", x: [], youtube: [], tiktok: [], instagram: [], avatar: [] };
}

function bountyInput(extra: Partial<BountyInput> = {}): BountyInput {
  return {
    title: "Ice Bath",
    description: "Ten minutes in ice water.",
    proofRequirements: "Unedited video.",
    bountyType: { immediate: null },
    mcTarget: [],
    durationSeconds: 24n * HOUR_S,
    reopenRule: { autoReopen: null },
    initialLoad: 0n,
    ...extra,
  };
}

const proof: ProofInput = { text: "Did it.", links: ["https://example.com/v"], media: [] };

function okId(r: { ok: bigint } | { err: unknown }): bigint {
  if (!("ok" in r)) throw new Error(`expected ok, got ${JSON.stringify(r)}`);
  return r.ok;
}

async function create(extra: Partial<BountyInput> = {}): Promise<bigint> {
  actor.setIdentity(creator);
  return okId(await actor.createBounty(bountyInput(extra)));
}

async function detail(id: bigint) {
  const d = (await actor.getBounty(id))[0];
  if (!d) throw new Error(`bounty ${id} missing`);
  return d;
}

const statusOf = async (id: bigint): Promise<keyof BountyStatus> =>
  Object.keys((await detail(id)).card.status)[0] as keyof BountyStatus;

/** Lets THE INSPECTION window close (no votes → inconclusive), then the admin finalizes. */
async function finalize(id: bigint, pass: boolean) {
  await pic.advanceTime(172_800_000 + 1_000);
  await pic.tick();
  actor.setIdentity(admin);
  await expect(actor.finalizeInspection(id, pass, "")).resolves.toEqual({ ok: null });
}

beforeAll(async () => {
  pic = await PocketIc.create(PIC_URL);
  if (BASELINE_WASM === undefined) {
    ({ actor, canisterId } = await pic.setupCanister<_SERVICE>({ idlFactory, wasm: BACKEND_WASM }));
  } else {
    const installed = await pic.setupCanister<_SERVICE>({ idlFactory, wasm: BASELINE_WASM });
    await pic.upgradeCanister({
      canisterId: installed.canisterId,
      wasm: BACKEND_WASM,
      arg: new Uint8Array(),
    });
    ({ actor, canisterId } = installed);
  }
  // First registered principal becomes #admin (needed for setDemoMarketCap / finalize).
  actor.setIdentity(admin);
  await actor._initialize_access_control();
  for (const [id, name] of [
    [creator, "bounty_creator"],
    [hunter, "bounty_hunter"],
    [rival, "bounty_rival"],
  ] as const) {
    actor.setIdentity(id);
    expect(await actor.saveCallerProfile(profileInput(name))).toHaveProperty("ok");
  }
});

afterAll(async () => {
  await pic?.tearDown();
});

describe("seeded demo bounties", () => {
  it("lists the 13 demo bounties across every lifecycle state", async () => {
    const cards = (await actor.listBounties()).filter((c) => c.isDemo);
    const byId = new Map(cards.map((c) => [c.id, c]));
    const status = (id: bigint) => Object.keys(byId.get(id)?.status ?? {})[0];
    for (const id of [0n, 1n, 2n]) expect(status(id)).toBe("open");
    expect([3n, 4n, 5n].map((id) => byId.get(id)?.mcTarget[0])).toEqual([
      500_000n,
      690_000n,
      1_000_000n,
    ]);
    for (const id of [3n, 4n, 5n]) expect(status(id)).toBe("awaitingClimax");
    // Migrated: the formerly #proofSubmitted demo bounty now sits in THE INSPECTION.
    expect(status(7n)).toBe("inInspection");
    expect((await actor.getInspection(7n))[0]?.isOpen).toBe(true);
    for (const id of [8n, 9n]) expect(status(id)).toBe("completed");
    expect((await detail(8n)).mcAtCompletion).toEqual([180_000n]);
    expect((await detail(9n)).mcAtCompletion).toEqual([350_000n]);
    expect(status(10n)).toBe("wentSoft");
    expect(byId.get(10n)?.reopenRule).toEqual({ creatorMayReopen: null });
    expect(status(11n)).toBe("wentSoft");
    expect(byId.get(11n)?.reopenRule).toEqual({ noReopen: null });
    expect(status(12n)).toBe("cancelled");
  });
});

describe("bounty creation and editing", () => {
  it("requires sign-in, a profile, and valid rules", async () => {
    const guest = pic.createActor<_SERVICE>(idlFactory, canisterId);
    await expect(guest.createBounty(bountyInput())).resolves.toEqual({ err: { anonymous: null } });
    actor.setIdentity(noProfile);
    await expect(actor.createBounty(bountyInput())).resolves.toEqual({
      err: { profileRequired: null },
    });
    actor.setIdentity(creator);
    expect(await actor.createBounty(bountyInput({ title: " " }))).toHaveProperty("err.invalidInput");
    expect(await actor.createBounty(bountyInput({ durationSeconds: 60n }))).toHaveProperty(
      "err.invalidInput",
    );
    expect(
      await actor.createBounty(bountyInput({ bountyType: { mcTriggered: null }, mcTarget: [] })),
    ).toHaveProperty("err.invalidInput");
  });

  it("creates with a starting LOAD and lets only the creator edit or cancel while Open", async () => {
    const id = await create({ initialLoad: 500n });
    let d = await detail(id);
    expect(d.card).toMatchObject({ status: { open: null }, loadTotal: 500n, isDemo: false });
    expect(d.card.creatorProfile[0]?.username).toBe("bounty_creator");

    actor.setIdentity(hunter);
    await expect(actor.updateBounty(id, { ...bountyInput(), title: "Hijack" })).resolves.toEqual({
      err: { unauthorized: null },
    });
    await expect(actor.cancelBounty(id)).resolves.toEqual({ err: { unauthorized: null } });

    actor.setIdentity(creator);
    await expect(actor.updateBounty(id, { ...bountyInput(), title: "Ice Bath XL" })).resolves.toEqual(
      { ok: null },
    );
    d = await detail(id);
    expect(d.card.title).toBe("Ice Bath XL");
    await expect(actor.cancelBounty(id)).resolves.toEqual({ ok: null });
    expect(await statusOf(id)).toBe("cancelled");
  });
});

describe("Immediate bounty lifecycle", () => {
  let id: bigint;

  it("ADD TO THE LOAD accumulates contributions and contributors", async () => {
    id = await create({ initialLoad: 1_000n });
    actor.setIdentity(rival);
    await expect(actor.addToTheLoad(id, 0n)).resolves.toEqual({ err: { invalidAmount: null } });
    await expect(actor.addToTheLoad(id, 2_000n)).resolves.toEqual({ ok: null });
    const d = await detail(id);
    expect(d.card.loadTotal).toBe(3_000n);
    expect(d.contributors.map((c) => c.profile[0]?.username)).toEqual(
      expect.arrayContaining(["bounty_creator", "bounty_rival"]),
    );
  });

  it("GET HARD: creator cannot accept; one participant starts the countdown immediately; a second is rejected", async () => {
    actor.setIdentity(creator);
    await expect(actor.getHard(id)).resolves.toEqual({ err: { unauthorized: null } });

    actor.setIdentity(hunter);
    await expect(actor.getHard(id)).resolves.toEqual({ ok: null });
    const d = await detail(id);
    expect(d.card.status).toEqual({ active: null });
    expect(d.card.participant[0]?.toText()).toBe(hunter.getPrincipal().toText());
    expect(d.card.currentDeadline).toHaveLength(1);
    expect(d.frozenRules[0]?.title).toBe("Ice Bath");

    actor.setIdentity(rival);
    expect(await actor.getHard(id)).toHaveProperty("err.invalidState");
    actor.setIdentity(creator);
    expect(
      await actor.updateBounty(id, { ...bountyInput(), title: "Changed rules" }),
    ).toHaveProperty("err.invalidState");
    expect(await actor.cancelBounty(id)).toHaveProperty("err.invalidState");
  });

  it("participant submits proof → THE INSPECTION; admin finalizes pass → Completed at the demo MC", async () => {
    actor.setIdentity(rival);
    await expect(actor.submitBountyProof(id, proof)).resolves.toEqual({
      err: { unauthorized: null },
    });
    actor.setIdentity(hunter);
    await expect(actor.submitBountyProof(id, proof)).resolves.toEqual({ ok: null });
    expect(await statusOf(id)).toBe("inInspection");

    actor.setIdentity(creator);
    expect(await actor.approveBountyProof(id)).toHaveProperty("err.invalidState");
    await finalize(id, true);
    const d = await detail(id);
    const mc = await actor.getDemoMarketCap();
    expect(d.card.status).toEqual({ completed: null });
    expect(d.mcAtCompletion).toEqual([mc]);
    expect(d.attempts.map((a) => Object.keys(a.attempt.outcome)[0])).toEqual(["completed"]);

    const profile = (await actor.getBountiesForProfile("bounty_hunter"))[0];
    expect(profile?.accepted.map((a) => a.card.id)).toContain(id);
    const backer = (await actor.getBountiesForProfile("bounty_rival"))[0];
    expect(backer?.contributed.find((c) => c.card.id === id)?.totalContributed).toBe(2_000n);
    const owner = (await actor.getBountiesForProfile("bounty_creator"))[0];
    expect(owner?.created.map((c) => c.id)).toContain(id);
  });
});

describe("WENT SOFT and reopen rules", () => {
  it("final fail with autoReopen returns to Open with the attempt in history", async () => {
    const id = await create({ reopenRule: { autoReopen: null } });
    actor.setIdentity(hunter);
    await actor.getHard(id);
    await actor.submitBountyProof(id, proof);
    await finalize(id, false);
    const d = await detail(id);
    expect(d.card.status).toEqual({ open: null });
    expect(d.card.participant).toEqual([]);
    expect(d.attempts.map((a) => Object.keys(a.attempt.outcome)[0])).toEqual(["wentSoft"]);
  });

  it("final fail with creatorMayReopen goes soft until the creator reopens it", async () => {
    const id = await create({ reopenRule: { creatorMayReopen: null } });
    actor.setIdentity(hunter);
    await actor.getHard(id);
    await actor.submitBountyProof(id, proof);
    await finalize(id, false);
    expect(await statusOf(id)).toBe("wentSoft");
    actor.setIdentity(hunter);
    expect(await actor.getHard(id)).toHaveProperty("err.invalidState");
    await expect(actor.reopenBounty(id)).resolves.toEqual({ err: { unauthorized: null } });
    actor.setIdentity(creator);
    await expect(actor.reopenBounty(id)).resolves.toEqual({ ok: null });
    expect(await statusOf(id)).toBe("open");
    expect((await detail(id)).attempts).toHaveLength(1);
  });

  it("an expired attempt with noReopen goes soft for good", async () => {
    const id = await create({ reopenRule: { noReopen: null }, durationSeconds: HOUR_S });
    actor.setIdentity(hunter);
    await actor.getHard(id);
    await pic.advanceTime(2 * 3_600_000);
    await pic.tick();
    const d = await detail(id);
    expect(d.card.status).toEqual({ wentSoft: null });
    expect(d.attempts.map((a) => Object.keys(a.attempt.outcome)[0])).toEqual(["wentSoft"]);
    actor.setIdentity(hunter);
    expect(await actor.submitBountyProof(id, proof)).toHaveProperty("err");
    actor.setIdentity(creator);
    expect(await actor.reopenBounty(id)).toHaveProperty("err.invalidState");
  });
});

describe("MC-triggered bounty and Demo Market Cap", () => {
  it("awaits climax below target, activates when MC crosses it, and stays active when lowered", async () => {
    actor.setIdentity(admin);
    await expect(actor.setDemoMarketCap(420_000n)).resolves.toEqual({ ok: null });
    const id = await create({ bountyType: { mcTriggered: null }, mcTarget: [2_000_000n] });
    actor.setIdentity(hunter);
    await expect(actor.getHard(id)).resolves.toEqual({ ok: null });
    let d = await detail(id);
    expect(d.card.status).toEqual({ awaitingClimax: null });
    expect(d.card.currentDeadline).toEqual([]);

    const guest = pic.createActor<_SERVICE>(idlFactory, canisterId);
    expect(await guest.setDemoMarketCap(3_000_000n)).toHaveProperty("err");
    actor.setIdentity(rival);
    await expect(actor.setDemoMarketCap(3_000_000n)).resolves.toEqual({ err: { unauthorized: null } });
    await expect(actor.getDemoMarketCap()).resolves.toBe(420_000n);

    actor.setIdentity(admin);
    await expect(actor.setDemoMarketCap(2_100_000n)).resolves.toEqual({ ok: null });
    await expect(actor.getDemoMarketCap()).resolves.toBe(2_100_000n);
    d = await detail(id);
    expect(d.card.status).toEqual({ active: null });
    const deadline = d.card.currentDeadline[0];
    expect(deadline).toBeDefined();
    expect(d.currentAttempt[0]?.attempt.mcAtActivation).toEqual([2_100_000n]);

    await expect(actor.setDemoMarketCap(100_000n)).resolves.toEqual({ ok: null });
    d = await detail(id);
    expect(d.card.status).toEqual({ active: null });
    expect(d.card.currentDeadline).toEqual([deadline]);
  });

  it("GET HARD when MC is already past the target activates immediately", async () => {
    actor.setIdentity(admin);
    await actor.setDemoMarketCap(800_000n);
    const id = await create({ bountyType: { mcTriggered: null }, mcTarget: [700_000n] });
    actor.setIdentity(hunter);
    await actor.getHard(id);
    expect(await statusOf(id)).toBe("active");
  });

  it("board stats reflect the demo MC", async () => {
    actor.setIdentity(admin);
    await actor.setDemoMarketCap(555_000n);
    const stats = await actor.getBountyBoardStats();
    expect(stats.demoMarketCap).toBe(555_000n);
    expect(stats.totalLoad).toBeGreaterThan(0n);
  });
});
