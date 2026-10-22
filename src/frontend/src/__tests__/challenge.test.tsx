import "@testing-library/jest-dom/vitest";
import { PledgeStatus } from "@/backend";
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import ChallengePage from "../pages/Challenge";
import { ALICE, BOB, type FakeBackend } from "./fakeBackend";
import {
  infraModule,
  installDomShims,
  renderWithRouter,
  resetInfra,
  signIn,
} from "./mockInfra";
import { installMatchMedia } from "./testUtils";

vi.mock(
  "@caffeineai/core-infrastructure",
  async () => (await import("./mockInfra")).infraModule,
);

let backend: FakeBackend;
let pledgeId: bigint;

beforeAll(() => {
  installMatchMedia(true);
  installDomShims();
});
beforeEach(() => {
  backend = resetInfra();
  backend.seedProfile(ALICE, "alice_climbs");
  backend.seedProfile(BOB, "bob_backs");
  pledgeId = backend.seedPledge(ALICE, "Half a Million", {
    mcTarget: 500_000n,
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const ocid = (id: string) =>
  document.querySelector<HTMLElement>(`[data-ocid="${id}"]`);

function must(id: string): HTMLElement {
  const el = ocid(id);
  if (!el) throw new Error(`missing [data-ocid="${id}"]`);
  return el;
}

async function renderChallenge(id: bigint | string = pledgeId) {
  renderWithRouter(ChallengePage, {
    path: "/challenge/$id",
    url: `/challenge/${id}`,
    routes: [
      { path: "/", component: () => <p>home</p> },
      { path: "/u/$username", component: () => <p>profile</p> },
    ],
  });
}

describe("challenge page", () => {
  it("shows details, DEMO-labelled LOAD, empty contributors and a sign-in prompt to guests", async () => {
    await renderChallenge();
    expect(
      await screen.findByRole("heading", { name: /Half a Million/ }),
    ).toBeInTheDocument();
    const load = must("challenge.load.panel");
    expect(load).toHaveTextContent(/demo/i);
    expect(load).toHaveTextContent("No one has added to THE LOAD yet.");
    expect(must("challenge.signin.primary_button")).toBeInTheDocument();
    expect(ocid("challenge.contribute.open_modal_button")).toBeNull();
    expect(ocid("challenge.complete.open_modal_button")).toBeNull();
    expect(must("challenge.creator.link")).toHaveTextContent("@alice_climbs");
  });

  it("a second user adds 1000 JBBJ and THE LOAD total and contributor list update", async () => {
    signIn(BOB);
    const user = userEvent.setup();
    await renderChallenge();
    await screen.findByRole("heading", { name: /Half a Million/ });
    // Only the creator can complete.
    expect(ocid("challenge.complete.open_modal_button")).toBeNull();

    await user.click(must("challenge.contribute.open_modal_button"));
    const amount = await screen.findByLabelText("Amount (JBBJ)");
    await user.clear(amount);
    await user.type(amount, "1000");
    await user.click(must("contribute.submit_button"));

    await waitFor(() =>
      expect(backend.calls.contributeToPledge).toHaveBeenCalledWith(
        pledgeId,
        1000n,
      ),
    );
    const list = await waitFor(() => must("challenge.contributors.list"));
    expect(within(list).getByText("@bob_backs")).toBeInTheDocument();
    expect(list).toHaveTextContent("+1,000");
    const load = must("challenge.load.panel");
    expect(load).toHaveTextContent("1 contributor");
    expect(load).toHaveTextContent(/^The Load1,000JBBJ/);
    // Activity history records the contribution.
    expect(document.body).toHaveTextContent(/bob_backs/);
  });

  it("the creator submits uploaded proof and the challenge shows as completed with recorded demo values", async () => {
    signIn(ALICE);
    backend.caller = BOB;
    await backend.contributeToPledge(pledgeId, 1000n);
    backend.caller = ALICE;
    const user = userEvent.setup();
    await renderChallenge();
    await screen.findByRole("heading", { name: /Half a Million/ });

    await user.click(must("challenge.complete.open_modal_button"));
    const submit = await waitFor(() => must("complete.submit_button"));
    expect(submit).toBeDisabled(); // proof is required

    const file = new File([new Uint8Array([1, 2, 3])], "proof.png", {
      type: "image/png",
    });
    const input = document.getElementById("complete-file") as HTMLInputElement;
    await user.upload(input, file);
    await user.type(screen.getByLabelText(/note/i), "Did it live.");
    expect(submit).toBeEnabled();
    await user.click(submit);

    await waitFor(() =>
      expect(backend.calls.completePledge).toHaveBeenCalled(),
    );
    const [calledId, completion] = backend.calls.completePledge.mock.calls[0];
    expect(calledId).toBe(pledgeId);
    expect(completion.proofMediaKind).toBe("image/png");
    expect(completion.proofMedia).toBeDefined();
    expect(completion.note).toBe("Did it live.");

    const proof = await waitFor(() => must("challenge.proof.section"));
    expect(proof).toHaveTextContent("Proof submitted");
    expect(proof).toHaveTextContent(/MC at completion/i);
    expect(proof).toHaveTextContent("1,000"); // JBBJ earned = THE LOAD
    expect(proof).toHaveTextContent("Did it live.");
    expect(
      screen.getByText("This challenge is complete. THE LOAD is closed."),
    ).toBeInTheDocument();
    expect(backend.pledges.get(pledgeId)?.status).toBe(PledgeStatus.completed);
  });

  it("offers copy-link and share-to-X controls for the challenge URL", async () => {
    const user = userEvent.setup();
    const open = vi.spyOn(window, "open").mockImplementation(() => null);
    await renderChallenge();
    await screen.findByRole("heading", { name: /Half a Million/ });

    await user.click(must("challenge.share.copy.button"));
    await waitFor(async () =>
      expect(await navigator.clipboard.readText()).toBe(
        `${window.location.origin}/challenge/${pledgeId}`,
      ),
    );

    await user.click(must("challenge.share.x.button"));
    expect(open).toHaveBeenCalledTimes(1);
    const intent = new URL(String(open.mock.calls[0][0]));
    expect(intent.origin).toBe("https://x.com");
    expect(intent.searchParams.get("url")).toBe(
      `${window.location.origin}/challenge/${pledgeId}`,
    );
    expect(intent.searchParams.get("text")).toContain("Half a Million");
  });

  it("shows an expired pledge as closed and a missing id as not found", async () => {
    const expired = backend.seedPledge(ALICE, "Too Late", {
      mcTarget: 900_000n,
      deadline: 1n,
    });
    signIn(BOB);
    await renderChallenge(expired);
    expect(
      await screen.findByText("The deadline passed. THE LOAD is closed."),
    ).toBeInTheDocument();
    expect(ocid("challenge.contribute.open_modal_button")).toBeNull();
    cleanup();

    await renderChallenge(999n);
    expect(
      await screen.findByRole("heading", { name: "Not on the timeline." }),
    ).toBeInTheDocument();
    expect(infraModule.login).not.toHaveBeenCalled();
  });
});
