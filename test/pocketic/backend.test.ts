import { PocketIc, createIdentity } from "@dfinity/pic";
import type { Actor, CanisterFixture } from "@dfinity/pic";
import { afterAll, beforeAll, expect, it } from "vitest";

import { idlFactory } from "../../src/frontend/src/declarations/backend.did.js";
import type { _SERVICE } from "../../src/frontend/src/declarations/backend.did";

const PIC_URL = process.env.POCKET_IC_URL ?? "";
const BACKEND_WASM = process.env.BACKEND_WASM ?? "";
const BASELINE_WASM = process.env.BACKEND_WASM_BASELINE;

let pic: PocketIc | undefined;
let actor: Actor<_SERVICE>;
let canisterId: CanisterFixture<_SERVICE>["canisterId"];

const alice = createIdentity("alice");
const bob = createIdentity("bob");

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

it("serves the API doc describing the demo-valued JBBJ backend", async () => {
  const doc = await actor.getApiDoc();
  expect(doc).toContain("JBBJ");
  expect(doc).toContain("THE LOAD");
  // The doc still labels every amount as demo/simulated (wording rewritten for THE INSPECTION).
  expect(doc).toMatch(/SIMULATED demo/i);
  expect(doc).toContain("no funds are ever released automatically by community votes");
});

it("answers schema and execute queries without trapping", async () => {
  await expect(actor.schema()).resolves.toEqual(expect.any(String));
  await expect(actor.execute("not json")).rejects.toThrow();
});

it("treats anonymous callers as guests", async () => {
  const guest = pic!.createActor<_SERVICE>(idlFactory, canisterId);
  await expect(guest.getCallerUserRole()).resolves.toEqual({ guest: null });
  await expect(guest.isCallerAdmin()).resolves.toBe(false);
});

it("registers the first signed-in caller as admin and later callers as users", async () => {
  actor.setIdentity(alice);
  await expect(actor._initialize_access_control()).resolves.toBeNull();
  await expect(actor.getCallerUserRole()).resolves.toEqual({ admin: null });
  await expect(actor.isCallerAdmin()).resolves.toBe(true);

  actor.setIdentity(bob);
  await actor._initialize_access_control();
  await expect(actor.getCallerUserRole()).resolves.toEqual({ user: null });
  await expect(actor.isCallerAdmin()).resolves.toBe(false);

  // A non-admin cannot assign roles.
  await expect(
    actor.assignCallerUserRole(alice.getPrincipal(), { user: null }),
  ).rejects.toThrow();
});
