// THE INSPECTION, admin finalization, claims, escrow, moderation, settings and
// notifications against the real canister.
import { PocketIc, createIdentity } from "@dfinity/pic";
import type { Actor, CanisterFixture } from "@dfinity/pic";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { idlFactory } from "../../src/frontend/src/declarations/backend.did.js";
import type {
  BountyInput,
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

const admin = createIdentity("insp-admin");
const creator = createIdentity("insp-creator");
const hunter = createIdentity("insp-hunter");
const backer = createIdentity("insp-backer");
const voters = [1, 2, 3, 4].map((n) => createIdentity(`insp-voter-${n}`));

const WINDOW_MS = 172_800_000; // 48h
const DISPUTE_MS = 86_400_000; // 24h

function profileInput(username: string): ProfileInput {
  return { username, bio: "", x: [], youtube: [], tiktok: [], instagram: [], avatar: [] };
}

function bountyInput(extra: Partial<BountyInput> = {}): BountyInput {
  return {
    title: "Inspection Plunge",
    description: "Cold water.",
    proofRequirements: "Video.",
    bountyType: { immediate: null },
    mcTarget: [],
    durationSeconds: 7n * 86_400n,
    reopenRule: { noReopen: null },
    initialLoad: 0n,
    ...extra,
  };
}

const textProof: ProofInput = { text: "I did it.", links: [], media: [] };
const linkProof: ProofInput = { text: "", links: ["https://example.com/post/1"], media: [] };

function ok<T>(r: { ok: T } | { err: unknown }): T {
  if (!("ok" in r)) throw new Error(`expected ok, got ${JSON.stringify(r)}`);
  return r.ok;
}

const key = (v: object) => Object.keys(v)[0];

async function detail(id: bigint) {
  const d = (await actor.getBounty(id))[0];
  if (!d) throw new Error(`bounty ${id} missing`);
  return d;
}

/** Creator makes a bounty with a starting LOAD, backer adds to it, hunter accepts. */
async function acceptedBounty(extra: Partial<BountyInput> = {}, backerAmount = 300n): Promise<bigint> {
  actor.setIdentity(creator);
  const id = ok(await actor.createBounty(bountyInput({ initialLoad: 700n, ...extra })));
  if (backerAmount > 0n) {
    actor.setIdentity(backer);
    ok(await actor.addToTheLoad(id, backerAmount));
  }
  actor.setIdentity(hunter);
  ok(await actor.getHard(id));
  return id;
}

async function inInspection(extra: Partial<BountyInput> = {}, backerAmount = 300n): Promise<bigint> {
  const id = await acceptedBounty(extra, backerAmount);
  actor.setIdentity(hunter);
  ok(await actor.submitBountyProof(id, textProof));
  return id;
}

async function vote(id: bigint, ballots: boolean[]) {
  for (const [i, satisfied] of ballots.entries()) {
    actor.setIdentity(voters[i]);
    expect(await actor.castVote(id, satisfied)).toEqual({ ok: null });
  }
}

async function closeWindow() {
  await pic.advanceTime(WINDOW_MS + 1_000);
  await pic.tick();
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
  // First registered principal becomes #admin; everyone after is #user.
  actor.setIdentity(admin);
  await actor._initialize_access_control();
  const named: [ReturnType<typeof createIdentity>, string][] = [
    [admin, "insp_admin"],
    [creator, "insp_creator"],
    [hunter, "insp_hunter"],
    [backer, "insp_backer"],
    ...voters.map((v, i) => [v, `insp_voter_${i + 1}`] as [ReturnType<typeof createIdentity>, string]),
  ];
  for (const [id, name] of named) {
    actor.setIdentity(id);
    if (id !== admin) await actor._initialize_access_control();
    expect(await actor.saveCallerProfile(profileInput(name))).toHaveProperty("ok");
  }
});

afterAll(async () => {
  await pic?.tearDown();
});

describe("admin role", () => {
  it("first registered principal is admin; others are not", async () => {
    actor.setIdentity(admin);
    await expect(actor.isCallerAdmin()).resolves.toBe(true);
    actor.setIdentity(creator);
    await expect(actor.isCallerAdmin()).resolves.toBe(false);
  });

  it("admin-only actions reject non-admins without trapping", async () => {
    const guest = pic.createActor<_SERVICE>(idlFactory, canisterId);
    const unregistered = createIdentity("insp-unregistered");
    for (const who of [creator, unregistered]) {
      actor.setIdentity(who);
      await expect(actor.setDemoMarketCap(1n)).resolves.toEqual({ err: { unauthorized: null } });
      await expect(actor.finalizeInspection(0n, true, "")).resolves.toEqual({ err: { unauthorized: null } });
      await expect(actor.hideBounty(0n)).resolves.toEqual({ err: { unauthorized: null } });
      await expect(actor.setSettlementConfig([], [])).resolves.toEqual({ err: { unauthorized: null } });
      await expect(actor.listJuryQueue()).resolves.toEqual([]);
      await expect(actor.listReports()).resolves.toEqual([]);
    }
    expect(await guest.setDemoMarketCap(1n)).toHaveProperty("err");
    actor.setIdentity(admin);
    await expect(actor.setDemoMarketCap(420_000n)).resolves.toEqual({ ok: null });
  });

  it("token settings keep the candidate ledger unverified with real settlement off", async () => {
    const cfg = await actor.getSettlementConfig();
    expect(cfg.verificationStatus).toEqual({ unverified: null });
    expect(cfg.realSettlementEnabled).toBe(false);
    actor.setIdentity(admin);
    await expect(actor.setSettlementConfig(["ryjl3-tyaaa-aaaaa-aaaba-cai"], ["ICRC-1"])).resolves.toEqual({
      ok: null,
    });
    const after = await actor.getSettlementConfig();
    expect(after).toMatchObject({
      ledgerCanisterId: ["ryjl3-tyaaa-aaaaa-aaaba-cai"],
      verificationStatus: { unverified: null },
      realSettlementEnabled: false,
    });
  });
});

describe("superseded creator review", () => {
  it("approveBountyProof / rejectBountyProof no longer settle a bounty", async () => {
    const id = await inInspection();
    actor.setIdentity(creator);
    expect(await actor.approveBountyProof(id)).toHaveProperty("err.invalidState");
    expect(await actor.rejectBountyProof(id)).toHaveProperty("err.invalidState");
    expect(key((await detail(id)).card.status)).toBe("inInspection");
  });
});

describe("proof submission and THE INSPECTION", () => {
  it("rejects empty proof and non-participants; text or link alone opens a 48h INSPECTION", async () => {
    const id = await acceptedBounty();
    actor.setIdentity(hunter);
    expect(await actor.submitBountyProof(id, { text: " ", links: [], media: [] })).toHaveProperty(
      "err.invalidInput",
    );
    actor.setIdentity(backer);
    await expect(actor.submitBountyProof(id, textProof)).resolves.toEqual({ err: { unauthorized: null } });
    actor.setIdentity(hunter);
    await expect(actor.submitBountyProof(id, linkProof)).resolves.toEqual({ ok: null });
    const d = await detail(id);
    expect(d.card.status).toEqual({ inInspection: null });
    expect(d.currentAttempt[0]?.attempt.proof[0]?.links).toEqual(["https://example.com/post/1"]);
    const insp = (await actor.getInspection(id))[0];
    expect(insp?.isOpen).toBe(true);
    expect(insp && insp.closesAt - insp.openedAt).toBe(172_800n * 1_000_000_000n);
    expect(insp?.proposed).toEqual([]);
  });

  it("creator and participant are blocked; an eligible member votes exactly once", async () => {
    const id = await inInspection();
    actor.setIdentity(creator);
    expect(await actor.castVote(id, true)).toHaveProperty("err.notEligible");
    expect((await actor.canCallerVote(id)).eligible).toBe(false);
    actor.setIdentity(hunter);
    expect(await actor.castVote(id, true)).toHaveProperty("err.notEligible");

    actor.setIdentity(voters[0]);
    expect((await actor.canCallerVote(id)).eligible).toBe(true);
    await expect(actor.castVote(id, true)).resolves.toEqual({ ok: null });
    await expect(actor.castVote(id, false)).resolves.toEqual({ err: { alreadyVoted: null } });
    const status = await actor.canCallerVote(id);
    expect(status).toMatchObject({ eligible: false, myVote: [true] });
    const insp = (await actor.getInspection(id))[0];
    expect(insp).toMatchObject({ yes: 1n, no: 0n, totalVotes: 1n });
  });

  it("participant may withdraw proof only before the first vote", async () => {
    const id = await inInspection();
    actor.setIdentity(backer);
    await expect(actor.withdrawProof(id)).resolves.toEqual({ err: { unauthorized: null } });
    actor.setIdentity(hunter);
    await expect(actor.withdrawProof(id)).resolves.toEqual({ ok: null });
    expect(key((await detail(id)).card.status)).toBe("active");

    ok(await actor.submitBountyProof(id, textProof));
    await vote(id, [true]);
    actor.setIdentity(hunter);
    expect(await actor.withdrawProof(id)).toHaveProperty("err.invalidState");
    expect(key((await detail(id)).card.status)).toBe("inInspection");
  });
});

describe("window close → recommendation only", () => {
  let pass: bigint;
  let fail: bigint;
  let thin: bigint;

  it("Proposed Pass at ≥70% with min votes, Proposed Fail below 70%, Inconclusive below min votes", async () => {
    pass = await inInspection({ title: "Will pass" });
    fail = await inInspection({ title: "Will fail" });
    thin = await inInspection({ title: "Too thin" });
    await vote(pass, [true, true, true, false]); // 75%
    await vote(fail, [true, true, false, false]); // 50%
    await vote(thin, [true, true]); // below minVotes 3
    await closeWindow();

    for (const [id, proposed] of [
      [pass, "proposedPass"],
      [fail, "proposedFail"],
      [thin, "inconclusive"],
    ] as const) {
      const insp = (await actor.getInspection(id))[0];
      expect(insp?.isOpen).toBe(false);
      expect(key(insp?.proposed[0] ?? {})).toBe(proposed);
      expect(key((await detail(id)).card.status)).toBe("awaitingFinalization");
    }
    actor.setIdentity(voters[3]);
    expect(await actor.castVote(thin, true)).toHaveProperty("err.invalidState");
  });

  it("nothing is paid out until an admin finalizes", async () => {
    actor.setIdentity(hunter);
    const claims = await actor.listMyClaims();
    expect(claims.filter((c) => c.bountyId === pass)).toEqual([]);
    expect((await detail(pass)).finalOutcome).toEqual([]);
    const ledger = await actor.getEscrowLedger(pass);
    expect(ledger.map((e) => key(e.kind))).toEqual(["deposit", "deposit"]);
  });

  it("a dispute is filed by the participant and shows up in THE JBBJ JURY queue", async () => {
    actor.setIdentity(voters[0]);
    await expect(actor.fileDispute(fail, "I just voted")).resolves.toEqual({ err: { unauthorized: null } });
    actor.setIdentity(hunter);
    expect(await actor.fileDispute(fail, " ")).toHaveProperty("err.invalidInput");
    const disputeId = ok(await actor.fileDispute(fail, "The video clearly shows it."));
    expect(key((await detail(fail)).card.status)).toBe("disputed");

    actor.setIdentity(admin);
    const queue = await actor.listJuryQueue();
    const mine = queue.find((c) => c.dispute.id === disputeId);
    expect(mine).toMatchObject({ bountyTitle: "Will fail", dispute: { reason: "The video clearly shows it." } });
    expect(await actor.finalizeInspection(fail, false, "")).toHaveProperty("err.invalidState");
    await expect(actor.resolveDispute(disputeId, "Reviewed")).resolves.toEqual({ ok: null });
    expect((await actor.listJuryQueue()).some((c) => c.dispute.id === disputeId)).toBe(false);
    expect(key((await detail(fail)).card.status)).toBe("awaitingFinalization");
  });

  it("final pass: FINISHED, a reward claim for THE LOAD that pays out once, escrow reconciles", async () => {
    actor.setIdentity(creator);
    await expect(actor.finalizeInspection(pass, true, "")).resolves.toEqual({ err: { unauthorized: null } });
    actor.setIdentity(admin);
    await expect(actor.finalizeInspection(pass, true, "Clear proof")).resolves.toEqual({ ok: null });
    const d = await detail(pass);
    expect(d.card.status).toEqual({ completed: null });
    expect(d.finalOutcome).toEqual([{ pass: null }]);

    actor.setIdentity(hunter);
    const reward = (await actor.listMyClaims()).find((c) => c.bountyId === pass);
    expect(reward).toMatchObject({ kind: { reward: null }, status: { claimable: null }, amount: 1_000n });
    if (!reward) throw new Error("no reward");
    actor.setIdentity(backer);
    await expect(actor.claimPayout(reward.id)).resolves.toEqual({ err: { unauthorized: null } });
    actor.setIdentity(hunter);
    expect(ok(await actor.claimPayout(reward.id)).status).toEqual({ claimed: null });
    await expect(actor.claimPayout(reward.id)).resolves.toEqual({ err: { alreadyClaimed: null } });

    const ledger = await actor.getEscrowLedger(pass);
    const sum = (kind: string) =>
      ledger.filter((e) => key(e.kind) === kind).reduce((s, e) => s + e.amount, 0n);
    expect(sum("deposit")).toBe(d.card.loadTotal);
    expect(sum("release")).toBe(d.card.loadTotal);

    const notes = await actor.listMyNotifications();
    expect(
      notes.some(
        (n) => key(n.kind) === "claimAvailable" && n.message.includes("FINISHED ✓ THE LOAD HAS BEEN RELEASED 💦"),
      ),
    ).toBe(true);
  });

  it("final fail on a no-reopen bounty refunds each contributor exactly what they added", async () => {
    actor.setIdentity(admin);
    await expect(actor.finalizeInspection(fail, false, "Not enough")).resolves.toEqual({ ok: null });
    const d = await detail(fail);
    expect(d.card.status).toEqual({ wentSoft: null });
    expect(d.finalOutcome).toEqual([{ fail: null }]);
    actor.setIdentity(creator);
    expect((await actor.listMyClaims()).find((c) => c.bountyId === fail)).toMatchObject({
      kind: { refund: null },
      amount: 700n,
    });
    actor.setIdentity(backer);
    expect((await actor.listMyClaims()).find((c) => c.bountyId === fail)).toMatchObject({
      kind: { refund: null },
      amount: 300n,
    });
    actor.setIdentity(hunter);
    expect((await actor.listMyClaims()).some((c) => c.bountyId === fail)).toBe(false);
    actor.setIdentity(admin);
    expect(await actor.finalizeInspection(fail, true, "")).toHaveProperty("err.invalidState");
  });

  it("final fail on an auto-reopen bounty reopens it and creates no refunds", async () => {
    const id = await inInspection({ title: "Auto reopen", reopenRule: { autoReopen: null } });
    await vote(id, [false, false, false]);
    await closeWindow();
    await pic.advanceTime(DISPUTE_MS);
    actor.setIdentity(admin);
    await expect(actor.finalizeInspection(id, false, "")).resolves.toEqual({ ok: null });
    const d = await detail(id);
    expect(d.card.status).toEqual({ open: null });
    expect(d.card.participant).toEqual([]);
    actor.setIdentity(backer);
    expect((await actor.listMyClaims()).some((c) => c.bountyId === id)).toBe(false);
  });
});

describe("cancel refunds", () => {
  it("cancelling an open bounty creates a refund claim per contributor", async () => {
    actor.setIdentity(creator);
    const id = ok(await actor.createBounty(bountyInput({ title: "Cancel me", initialLoad: 40n })));
    actor.setIdentity(backer);
    ok(await actor.addToTheLoad(id, 60n));
    actor.setIdentity(creator);
    await expect(actor.cancelBounty(id)).resolves.toEqual({ ok: null });
    expect((await actor.listMyClaims()).find((c) => c.bountyId === id)?.amount).toBe(40n);
    actor.setIdentity(backer);
    expect((await actor.listMyClaims()).find((c) => c.bountyId === id)?.amount).toBe(60n);
  });
});

describe("reports and moderation", () => {
  it("a user report reaches the admin queue; a hidden bounty leaves the board and blocks actions", async () => {
    actor.setIdentity(creator);
    const id = ok(await actor.createBounty(bountyInput({ title: "Report me" })));
    actor.setIdentity(backer);
    const reportId = ok(await actor.reportContent({ bounty: id }, { abusive: null }, "Nope"));

    actor.setIdentity(admin);
    const reports = await actor.listReports();
    expect(reports.find((r) => r.report.id === reportId)?.bountyTitle).toEqual(["Report me"]);
    await expect(actor.hideBounty(id)).resolves.toEqual({ ok: null });

    expect((await actor.listBounties()).some((c) => c.id === id)).toBe(false);
    expect((await detail(id)).moderation).toEqual({ hidden: null });
    actor.setIdentity(backer);
    await expect(actor.addToTheLoad(id, 5n)).resolves.toEqual({ err: { moderated: null } });

    actor.setIdentity(creator);
    const notes = await actor.listMyNotifications();
    expect(notes.some((n) => key(n.kind) === "moderationAction" && n.bountyId[0] === id)).toBe(true);
  });
});

describe("notifications", () => {
  it("workflow events raise the unread count, link to the bounty, and can be marked read", async () => {
    actor.setIdentity(creator);
    await actor.markAllNotificationsRead();
    await expect(actor.getUnreadNotificationCount()).resolves.toBe(0n);
    const id = await inInspection({ title: "Notify me" }, 0n);

    actor.setIdentity(creator);
    const unread = await actor.getUnreadNotificationCount();
    expect(unread).toBeGreaterThanOrEqual(2n);
    const notes = (await actor.listMyNotifications()).filter((n) => !n.read);
    const kinds = notes.map((n) => key(n.kind));
    expect(kinds).toEqual(expect.arrayContaining(["bountyAccepted", "proofSubmitted", "inspectionOpened"]));
    expect(notes.every((n) => n.bountyId[0] === id)).toBe(true);

    await expect(actor.markNotificationRead(notes[0].id)).resolves.toBe(true);
    await expect(actor.getUnreadNotificationCount()).resolves.toBe(unread - 1n);
    await actor.markAllNotificationsRead();
    await expect(actor.getUnreadNotificationCount()).resolves.toBe(0n);
  });
});
