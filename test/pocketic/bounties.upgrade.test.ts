// Upgrade from the previous revision (pre-bounties) to the current build.
// The lane runner only provides BACKEND_WASM_PREVIOUS on a modification build
// whose previous tree is available; otherwise it excludes this file.
import { PocketIc, createIdentity } from "@dfinity/pic";
import type { Actor } from "@dfinity/pic";
import { afterAll, beforeAll, expect, it } from "vitest";

import { idlFactory } from "../../src/frontend/src/declarations/backend.did.js";
import type { _SERVICE } from "../../src/frontend/src/declarations/backend.did";

const PIC_URL = process.env.POCKET_IC_URL ?? "";
const BACKEND_WASM = process.env.BACKEND_WASM ?? "";
const PREVIOUS_WASM = process.env.BACKEND_WASM_PREVIOUS ?? "";

let pic: PocketIc;
let actor: Actor<_SERVICE>;
const alice = createIdentity("upgrade-alice");
const bob = createIdentity("upgrade-bob");
let pledgeId: bigint;

beforeAll(async () => {
  pic = await PocketIc.create(PIC_URL);
  const installed = await pic.setupCanister<_SERVICE>({ idlFactory, wasm: PREVIOUS_WASM });
  actor = installed.actor;

  actor.setIdentity(alice);
  const saved = await actor.saveCallerProfile({
    username: "upgrade_alice",
    bio: "before upgrade",
    x: ["https://x.com/upgrade_alice"],
    youtube: [],
    tiktok: [],
    instagram: [],
    avatar: [],
  });
  expect(saved).toHaveProperty("ok");
  const now = BigInt(Math.floor(await pic.getTime())) * 1_000_000n;
  const created = await actor.createPledge({
    title: "Survive the upgrade",
    description: "Keep my pledge.",
    mcTarget: [600_000n],
    deadline: now + 30n * 86_400_000_000_000n,
    proofRequirements: "Video.",
    initialPool: 1_234n,
  });
  if (!("ok" in created)) throw new Error(JSON.stringify(created));
  pledgeId = created.ok;

  await pic.upgradeCanister({
    canisterId: installed.canisterId,
    wasm: BACKEND_WASM,
    upgradeModeOptions: { skip_pre_upgrade: [], wasm_memory_persistence: [{ keep: null }] },
  });
  actor = pic.createActor<_SERVICE>(idlFactory, installed.canisterId);
});

afterAll(async () => {
  await pic?.tearDown();
});

it("preserves profiles and pledges across the upgrade", async () => {
  const profile = (await actor.getProfileByUsername("upgrade_alice"))[0];
  expect(profile).toMatchObject({ bio: "before upgrade", x: ["https://x.com/upgrade_alice"] });
  const pledge = (await actor.getPledge(pledgeId))[0]?.pledge;
  expect(pledge).toMatchObject({
    title: "Survive the upgrade",
    poolTotal: 1_234n,
    mcTarget: [600_000n],
    status: { open: null },
  });
});

it("seeds demo bounties and accepts new bounties for pre-existing profiles after upgrade", async () => {
  expect((await actor.listBounties()).filter((b) => b.isDemo).length).toBeGreaterThanOrEqual(13);
  // The proof awaiting creator review moves into THE INSPECTION with an open window.
  const seven = (await actor.getBounty(7n))[0];
  expect(seven?.card.status).toEqual({ inInspection: null });
  expect(seven?.moderation).toEqual({ visible: null });
  expect((await actor.getInspection(7n))[0]?.isOpen).toBe(true);
  actor.setIdentity(alice);
  const created = await actor.createBounty({
    title: "Post-upgrade",
    description: "First bounty.",
    proofRequirements: "Photo.",
    bountyType: { immediate: null },
    mcTarget: [],
    durationSeconds: 3_600n,
    reopenRule: { autoReopen: null },
    initialLoad: 0n,
  });
  expect(created).toHaveProperty("ok");
  actor.setIdentity(bob);
  expect(await actor.contributeToPledge(pledgeId, 10n)).toEqual({ ok: null });
});
