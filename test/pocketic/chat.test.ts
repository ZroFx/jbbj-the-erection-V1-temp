import { PocketIc, createIdentity } from "@dfinity/pic";
import type { Actor, CanisterFixture } from "@dfinity/pic";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { idlFactory } from "../../src/frontend/src/declarations/backend.did.js";
import type { ProfileInput, _SERVICE } from "../../src/frontend/src/declarations/backend.did";

const PIC_URL = process.env.POCKET_IC_URL ?? "";
const BACKEND_WASM = process.env.BACKEND_WASM ?? "";
const BASELINE_WASM = process.env.BACKEND_WASM_BASELINE;

let pic: PocketIc;
let actor: Actor<_SERVICE>;
let canisterId: CanisterFixture<_SERVICE>["canisterId"];

const admin = createIdentity("chat-admin");
const alice = createIdentity("chat-alice");
const bob = createIdentity("chat-bob");
const carol = createIdentity("chat-carol"); // never saves a profile
const spammer = createIdentity("chat-spammer"); // dedicated to the paging/rate-limit run

function profileInput(username: string): ProfileInput {
  return { username, bio: "", x: [], youtube: [], tiktok: [], instagram: [], avatar: [] };
}

function okVal<T>(r: { ok: T } | { err: unknown }): T {
  if (!("ok" in r)) throw new Error(`expected ok, got ${JSON.stringify(r)}`);
  return r.ok;
}

/** Moves the replica clock forward past the 2s minimum post interval. */
async function wait(seconds = 3): Promise<void> {
  await pic.advanceTime(seconds * 1_000);
  await pic.tick();
}

const spamIds: bigint[] = [];

async function post(who: ReturnType<typeof createIdentity>, channel: string, text: string) {
  actor.setIdentity(who);
  return actor.postChatMessage(channel, text);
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
  actor.setIdentity(admin);
  await actor._initialize_access_control(); // first caller becomes admin
  for (const [id, name] of [
    [alice, "chat_alice"],
    [bob, "chat_bob"],
    [spammer, "chat_spammer"],
  ] as const) {
    actor.setIdentity(id);
    expect(await actor.saveCallerProfile(profileInput(name))).toHaveProperty("ok");
  }
});

afterAll(async () => {
  await pic?.tearDown();
});

describe("posting", () => {
  it("rejects anonymous and profile-less callers", async () => {
    const guest = pic.createActor<_SERVICE>(idlFactory, canisterId);
    await expect(guest.postChatMessage("general", "hi")).resolves.toEqual({
      err: { anonymous: null },
    });
    await expect(post(carol, "general", "hi")).resolves.toEqual({
      err: { profileRequired: null },
    });
  });

  it("validates channel id and message text", async () => {
    await expect(post(alice, "Bad Channel!", "hi")).resolves.toEqual({
      err: { invalidChannel: null },
    });
    await expect(post(alice, "general", "   ")).resolves.toEqual({ err: { emptyMessage: null } });
    await expect(post(alice, "general", "x".repeat(501))).resolves.toEqual({
      err: { messageTooLong: null },
    });
  });

  it("stores a trimmed message with the author's username, then rejects tooFast and duplicate", async () => {
    await wait();
    const msg = okVal(await post(alice, "general", "  hello world  "));
    expect(msg).toMatchObject({
      channelId: "general",
      text: "hello world",
      authorUsername: "chat_alice",
      deleted: false,
    });
    await expect(post(alice, "general", "another")).resolves.toEqual({ err: { tooFast: null } });
    await wait();
    await expect(post(alice, "general", "hello world")).resolves.toEqual({
      err: { duplicate: null },
    });
  });
});

describe("channels, paging and latest", () => {
  it("keeps channels isolated", async () => {
    await wait();
    okVal(await post(bob, "other", "bob in other"));
    const general = await actor.listChatMessages("general", [], 50n);
    expect(general.messages.map((m) => m.text)).toEqual(["hello world"]);
    const other = await actor.listChatMessages("other", [], 50n);
    expect(other.messages.map((m) => m.text)).toEqual(["bob in other"]);
    await expect(actor.listChatMessages("empty-channel", [], 50n)).resolves.toEqual({
      messages: [],
      hasMore: false,
    });
  });

  it("pages oldest-first with hasMore and returns only newer messages from getChatLatest", async () => {
    for (let i = 0; i < 10; i++) {
      await wait();
      spamIds.push(okVal(await post(spammer, "spam", `msg ${i}`)).id);
    }
    const newest = await actor.listChatMessages("spam", [], 4n);
    expect(newest.messages.map((m) => m.text)).toEqual(["msg 6", "msg 7", "msg 8", "msg 9"]);
    expect(newest.hasMore).toBe(true);

    const older = await actor.listChatMessages("spam", [newest.messages[0].id], 4n);
    expect(older.messages.map((m) => m.text)).toEqual(["msg 2", "msg 3", "msg 4", "msg 5"]);
    expect(older.hasMore).toBe(true);

    const all = await actor.listChatMessages("spam", [], 50n);
    expect(all.messages).toHaveLength(10);
    expect(all.hasMore).toBe(false);

    const latest = await actor.getChatLatest("spam", [spamIds[6]]);
    expect(latest.map((m) => m.text)).toEqual(["msg 7", "msg 8", "msg 9"]);
    await expect(actor.getChatLatest("spam", [spamIds[9]])).resolves.toEqual([]);
  });

  it("rate limits an eleventh post inside the rolling minute", async () => {
    await wait();
    await expect(post(spammer, "spam", "one too many")).resolves.toEqual({
      err: { rateLimited: null },
    });
  });
});

describe("admin soft delete", () => {
  it("rejects non-admins, unknown ids and wrong channels, then hides the message for everyone", async () => {
    const target = spamIds[9];
    actor.setIdentity(alice);
    await expect(actor.deleteChatMessage("spam", target)).resolves.toEqual({
      err: { notAdmin: null },
    });

    actor.setIdentity(admin);
    await expect(actor.deleteChatMessage("spam", 999_999n)).resolves.toEqual({
      err: { notFound: null },
    });
    await expect(actor.deleteChatMessage("general", target)).resolves.toEqual({
      err: { notFound: null },
    });
    await expect(actor.deleteChatMessage("spam", target)).resolves.toEqual({ ok: null });

    const guest = pic.createActor<_SERVICE>(idlFactory, canisterId);
    const page = await guest.listChatMessages("spam", [], 50n);
    expect(page.messages.map((m) => m.text)).not.toContain("msg 9");
    expect(page.messages).toHaveLength(9);
    const latest = await guest.getChatLatest("spam", []);
    expect(latest.map((m) => m.text)).not.toContain("msg 9");
  });
});
