import "@testing-library/jest-dom/vitest";
import { PledgeStatus } from "@/backend";
import { act, cleanup, screen, waitFor, within } from "@testing-library/react";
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
import { useAscensionStore } from "../lib/ascension/store";
import TimelineHarness from "./TimelineHarness";
import { ALICE, BOB, type FakeBackend } from "./fakeBackend";
import {
  installDomShims,
  renderWithRouter,
  resetInfra,
  signIn,
} from "./mockInfra";
import { installMatchMedia, resetAscensionStore } from "./testUtils";

/**
 * Baseline for what the challenge details modal keeps doing when the timeline
 * cards and the popup layout are reworked: backing a challenge, submitting
 * proof (creator only), the sign-in prompt, the link to the full challenge
 * page, the creator link, the status badge and the close control.
 *
 * Deliberately NOT asserted (intentionally changing): the "Proof gallery" and
 * "Submission history" sections, the deadline display, card size or layout.
 */

vi.mock(
  "@caffeineai/core-infrastructure",
  async () => (await import("./mockInfra")).infraModule,
);

let backend: FakeBackend;

beforeAll(() => {
  installMatchMedia(true);
  installDomShims();
});
beforeEach(() => {
  resetAscensionStore();
  backend = resetInfra();
  backend.seedProfile(ALICE, "alice_climbs");
  backend.seedProfile(BOB, "bob_backs");
});
afterEach(() => cleanup());

const ocid = (id: string) =>
  document.querySelector<HTMLElement>(`[data-ocid="${id}"]`);

function must(id: string): HTMLElement {
  const el = ocid(id);
  if (!el) throw new Error(`missing [data-ocid="${id}"]`);
  return el;
}

async function openModalFor(id: bigint) {
  const user = userEvent.setup();
  renderWithRouter(TimelineHarness, {
    routes: [{ path: "/challenge/$id", component: () => <p>challenge</p> }],
  });
  await screen.findByTestId("layer-timeline");
  act(() => {
    useAscensionStore.setState({ target: 0.06, progress: 0.06 });
  });
  await user.click(await screen.findByTestId(`challenge-marker-pledge-${id}`));
  const panel = await screen.findByTestId("challenge-details-panel");
  return { user, panel };
}

describe("challenge details modal actions (unchanged by the timeline rework)", () => {
  it("lets a signed-in backer open the contribute dialog and back the challenge", async () => {
    const id = backend.seedPledge(ALICE, "Half a Million", {
      mcTarget: 500_000n,
    });
    signIn(BOB);
    const { user, panel } = await openModalFor(id);

    // Only the creator may submit proof.
    expect(ocid("challenge.complete.open_modal_button")).toBeNull();
    await user.click(
      await within(panel).findByRole("button", {
        name: /back this challenge/i,
      }),
    );
    const amount = await screen.findByLabelText("Amount (JBBJ)");
    await user.clear(amount);
    await user.type(amount, "250");
    await user.click(must("contribute.submit_button"));

    await waitFor(() =>
      expect(backend.calls.contributeToPledge).toHaveBeenCalledWith(id, 250n),
    );
    expect(backend.pledges.get(id)?.poolTotal).toBe(250n);
  });

  it("offers the creator a Submit proof action on their own open challenge", async () => {
    const id = backend.seedPledge(ALICE, "My Climb", { mcTarget: 500_000n });
    signIn(ALICE);
    const { user, panel } = await openModalFor(id);

    await user.click(
      await within(panel).findByRole("button", { name: /submit proof/i }),
    );
    // The proof dialog requires a file before it can be submitted.
    const submit = await waitFor(() => must("complete.submit_button"));
    expect(submit).toBeDisabled();
    expect(backend.calls.completePledge).not.toHaveBeenCalled();
  });

  it("shows signed-out visitors a sign-in prompt instead of action buttons", async () => {
    const id = backend.seedPledge(ALICE, "Guest View", { mcTarget: 500_000n });
    const { panel } = await openModalFor(id);

    expect(
      within(panel).queryByRole("button", { name: /back this challenge/i }),
    ).toBeNull();
    expect(ocid("challenge.complete.open_modal_button")).toBeNull();
    expect(must("challenge.signin_prompt.panel")).toBeInTheDocument();
  });

  it("does not offer backing or proof on a challenge that is no longer open", async () => {
    const id = backend.seedPledge(ALICE, "Done Deal", {
      mcTarget: 500_000n,
      status: PledgeStatus.completed,
      pool: 1_000n,
    });
    signIn(ALICE);
    const { panel } = await openModalFor(id);

    expect(within(panel).getByTestId("details-status")).toHaveTextContent(
      "Completed",
    );
    expect(ocid("challenge.contribute.open_modal_button")).toBeNull();
    expect(ocid("challenge.complete.open_modal_button")).toBeNull();
  });

  it("links to the creator profile and the full challenge page", async () => {
    const id = backend.seedPledge(ALICE, "Linked", { mcTarget: 500_000n });
    const { panel } = await openModalFor(id);

    expect(
      within(panel).getByRole("link", { name: /view full challenge/i }),
    ).toHaveAttribute("href", `/challenge/${id}`);
    expect(must("challenge.creator.link")).toHaveAttribute(
      "href",
      "/u/alice_climbs",
    );
    expect(must("challenge.creator.link")).toHaveTextContent("@alice_climbs");
  });

  it("shows the challenge title, target and an expired status, and closes on request", async () => {
    const id = backend.seedPledge(ALICE, "Too Late", {
      mcTarget: 3_000_000n,
      status: PledgeStatus.expired,
    });
    const { user, panel } = await openModalFor(id);

    expect(panel).toHaveTextContent("Too Late");
    expect(within(panel).getByTestId("details-target")).toHaveTextContent(
      "$3,000,000",
    );
    expect(within(panel).getByTestId("details-status")).toHaveTextContent(
      "Expired",
    );
    await user.click(within(panel).getByTestId("details-close-button"));
    await waitFor(() =>
      expect(screen.queryByTestId("challenge-details-panel")).toBeNull(),
    );
  });
});
