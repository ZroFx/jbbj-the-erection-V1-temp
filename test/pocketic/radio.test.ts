import { PocketIc, createIdentity } from "@dfinity/pic";
import type { Actor, CanisterFixture } from "@dfinity/pic";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { idlFactory } from "../../src/frontend/src/declarations/backend.did.js";
import type {
  ProfileInput,
  TrackInput,
  _SERVICE,
} from "../../src/frontend/src/declarations/backend.did";

const PIC_URL = process.env.POCKET_IC_URL ?? "";
const BACKEND_WASM = process.env.BACKEND_WASM ?? "";
const BASELINE_WASM = process.env.BACKEND_WASM_BASELINE;

let pic: PocketIc;
let actor: Actor<_SERVICE>;
let canisterId: CanisterFixture<_SERVICE>["canisterId"];

const admin = createIdentity("radio-admin");
const alice = createIdentity("radio-alice");
const bob = createIdentity("radio-bob");
const dave = createIdentity("radio-dave");
const noProfile = createIdentity("radio-noprofile");

function profileInput(username: string): ProfileInput {
  return { username, bio: "", x: [], youtube: [], tiktok: [], instagram: [], avatar: [] };
}

function trackInput(extra: Partial<TrackInput> = {}): TrackInput {
  return {
    title: "Rise",
    artist: "Alice",
    audio: new Uint8Array([1, 2, 3]),
    mimeType: "audio/mpeg",
    sizeBytes: 3n,
    permissionConfirmed: true,
    ...extra,
  };
}

function okVal<T>(r: { ok: T } | { err: unknown }): T {
  if (!("ok" in r)) throw new Error(`expected ok, got ${JSON.stringify(r)}`);
  return r.ok;
}

async function submit(who: ReturnType<typeof createIdentity>, extra: Partial<TrackInput> = {}) {
  actor.setIdentity(who);
  return actor.submitTrack(trackInput(extra));
}

const ids = (tracks: { id: bigint }[]) => tracks.map((t) => t.id);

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
  actor.setIdentity(admin);
  await actor._initialize_access_control(); // first caller becomes admin
  for (const [id, name] of [
    [alice, "radio_alice"],
    [bob, "radio_bob"],
    [dave, "radio_dave"],
  ] as const) {
    actor.setIdentity(id);
    expect(await actor.saveCallerProfile(profileInput(name))).toHaveProperty("ok");
  }
});

afterAll(async () => {
  await pic?.tearDown();
});

describe("submitTrack validation", () => {
  it("rejects anonymous and profile-less callers", async () => {
    const guest = pic.createActor<_SERVICE>(idlFactory, canisterId);
    await expect(guest.submitTrack(trackInput())).resolves.toEqual({ err: { anonymous: null } });
    await expect(submit(noProfile)).resolves.toEqual({ err: { profileRequired: null } });
  });

  it("rejects invalid title, artist, permission, type and size", async () => {
    await expect(submit(alice, { title: "   " })).resolves.toEqual({ err: { invalidTitle: null } });
    await expect(submit(alice, { artist: "" })).resolves.toEqual({ err: { invalidArtist: null } });
    await expect(submit(alice, { permissionConfirmed: false })).resolves.toEqual({
      err: { permissionRequired: null },
    });
    await expect(submit(alice, { mimeType: "video/mp4" })).resolves.toEqual({
      err: { unsupportedType: null },
    });
    await expect(submit(alice, { sizeBytes: 15_728_641n })).resolves.toEqual({
      err: { tooLarge: null },
    });
  });

  it("caps pending submissions at five per user", async () => {
    for (let i = 0; i < 5; i++) okVal(await submit(dave, { title: `Dave ${i}` }));
    await expect(submit(dave, { title: "Dave 6" })).resolves.toEqual({
      err: { tooManyPending: null },
    });
  });
});

describe("public visibility and moderation", () => {
  let pendingId: bigint;
  let rejectedId: bigint;

  it("shows a pending track only to its uploader, never in listApprovedTracks", async () => {
    const track = okVal(await submit(alice));
    pendingId = track.id;
    expect(track).toMatchObject({ status: { pending: null }, uploaderUsername: "radio_alice" });

    const guest = pic.createActor<_SERVICE>(idlFactory, canisterId);
    expect(ids(await guest.listApprovedTracks())).not.toContain(pendingId);
    actor.setIdentity(bob);
    expect(ids(await actor.listMyTracks())).not.toContain(pendingId);
    expect(ids(await actor.listApprovedTracks())).not.toContain(pendingId);
    actor.setIdentity(alice);
    expect(ids(await actor.listMyTracks())).toContain(pendingId);
  });

  it("refuses non-admins every moderation and admin listing call", async () => {
    actor.setIdentity(alice);
    const notAdmin = { err: { notAdmin: null } };
    await expect(actor.approveTrack(pendingId)).resolves.toEqual(notAdmin);
    await expect(actor.rejectTrack(pendingId)).resolves.toEqual(notAdmin);
    await expect(actor.removeTrack(pendingId)).resolves.toEqual(notAdmin);
    await expect(actor.listPendingTracks()).resolves.toEqual(notAdmin);
    await expect(actor.listAllTracks()).resolves.toEqual(notAdmin);
    const guest = pic.createActor<_SERVICE>(idlFactory, canisterId);
    await expect(guest.approveTrack(pendingId)).resolves.toEqual(notAdmin);
    expect(ids(await guest.listApprovedTracks())).not.toContain(pendingId);
  });

  it("lets the admin list pending, approve a track into the public list, and answer notFound", async () => {
    actor.setIdentity(admin);
    expect(ids(okVal(await actor.listPendingTracks()))).toContain(pendingId);
    const approved = okVal(await actor.approveTrack(pendingId));
    expect(approved.status).toEqual({ approved: null });
    expect(approved.reviewedAt).toHaveLength(1);

    const guest = pic.createActor<_SERVICE>(idlFactory, canisterId);
    expect(ids(await guest.listApprovedTracks())).toContain(pendingId);
    expect(ids(okVal(await actor.listPendingTracks()))).not.toContain(pendingId);

    await expect(actor.approveTrack(999_999n)).resolves.toEqual({ err: { notFound: null } });
    await expect(actor.rejectTrack(999_999n)).resolves.toEqual({ err: { notFound: null } });
    await expect(actor.removeTrack(999_999n)).resolves.toEqual({ err: { notFound: null } });
  });

  it("keeps a rejected track out of the public list but visible to its uploader and the admin", async () => {
    rejectedId = okVal(await submit(bob)).id;
    actor.setIdentity(admin);
    expect(okVal(await actor.rejectTrack(rejectedId)).status).toEqual({ rejected: null });

    const guest = pic.createActor<_SERVICE>(idlFactory, canisterId);
    expect(ids(await guest.listApprovedTracks())).not.toContain(rejectedId);
    actor.setIdentity(bob);
    const mine = (await actor.listMyTracks()).find((t) => t.id === rejectedId);
    expect(mine?.status).toEqual({ rejected: null });
    actor.setIdentity(admin);
    expect(ids(okVal(await actor.listAllTracks()))).toEqual(
      expect.arrayContaining([pendingId, rejectedId]),
    );
  });

  it("lets the admin remove a track in any status", async () => {
    actor.setIdentity(admin);
    await expect(actor.removeTrack(pendingId)).resolves.toEqual({ ok: null });
    await expect(actor.removeTrack(rejectedId)).resolves.toEqual({ ok: null });
    const guest = pic.createActor<_SERVICE>(idlFactory, canisterId);
    expect(ids(await guest.listApprovedTracks())).not.toContain(pendingId);
    expect(ids(okVal(await actor.listAllTracks()))).not.toContain(rejectedId);
    await expect(actor.removeTrack(pendingId)).resolves.toEqual({ err: { notFound: null } });
  });
});
