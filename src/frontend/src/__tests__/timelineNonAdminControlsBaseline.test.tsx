import "@testing-library/jest-dom/vitest";
import { act, cleanup, screen, within } from "@testing-library/react";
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
import { resetMarketStore } from "../lib/market/marketStore";
import TimelineHarness from "./TimelineHarness";
import { ALICE, BOB, type FakeBackend } from "./fakeBackend";
import {
  installDomShims,
  renderWithRouter,
  resetInfra,
  signIn,
} from "./mockInfra";
import { installMatchMedia, resetAscensionStore } from "./testUtils";

vi.mock(
  "@caffeineai/core-infrastructure",
  async () => (await import("./mockInfra")).infraModule,
);

/**
 * Characterization of what visitors who are NOT admins see on the timeline
 * today, which must stay true after admin Edit/Delete and POST publishing are
 * added: challenge cards and the hardcoded milestone cards open the details
 * modal, and neither the cards nor the modal carry Edit, Delete or POST
 * controls for signed-out or signed-in non-admin users. Component-level, with
 * the in-memory FakeBackend; no admin behavior is asserted here.
 */

let backend: FakeBackend;

beforeAll(() => {
  installMatchMedia(true);
  installDomShims();
});
beforeEach(() => {
  resetAscensionStore();
  backend = resetInfra();
  backend.seedProfile(ALICE, "alice_climbs");
});
afterEach(() => {
  cleanup();
  resetMarketStore();
});

async function renderTimeline() {
  renderWithRouter(TimelineHarness, {
    routes: [{ path: "/challenge/$id", component: () => <p>challenge</p> }],
  });
  await screen.findByTestId("layer-timeline");
  act(() => {
    useAscensionStore.setState({ target: 0.06, progress: 0.06 });
  });
}

function expectNoModerationControls(root: HTMLElement | Document): void {
  const scope = within(root as HTMLElement);
  expect(scope.queryByRole("button", { name: /\bedit\b/i })).toBeNull();
  expect(scope.queryByRole("button", { name: /\bdelete\b/i })).toBeNull();
  expect(scope.queryByRole("button", { name: /^post$/i })).toBeNull();
  expect(scope.queryByRole("menuitem", { name: /^post$/i })).toBeNull();
}

describe("timeline controls for non-admin visitors", () => {
  it("shows a signed-out visitor challenge and milestone cards but no Edit/Delete/POST controls, in the modal either", async () => {
    const user = userEvent.setup();
    const id = backend.seedPledge(ALICE, "Plain Challenge", {
      mcTarget: 500_000n,
    });
    await renderTimeline();

    const challenge = await screen.findByTestId(
      `challenge-marker-pledge-${id}`,
    );
    const milestone = screen.getByTestId("challenge-marker-first-light");
    expect(challenge).toBeInTheDocument();
    expect(milestone).toBeInTheDocument();
    const cards = document.querySelectorAll<HTMLElement>(
      "[data-timeline-card]",
    );
    expect(cards.length).toBeGreaterThan(1);
    for (const card of Array.from(cards)) expectNoModerationControls(card);

    await user.click(challenge);
    const panel = await screen.findByTestId("challenge-details-panel");
    expect(panel).toHaveTextContent("Plain Challenge");
    expectNoModerationControls(panel);
  });

  it("shows a signed-in non-admin the same cards and milestone modal without Edit/Delete/POST controls", async () => {
    const user = userEvent.setup();
    const id = backend.seedPledge(ALICE, "Mine", { mcTarget: 500_000n });
    backend.seedProfile(BOB, "bob_watches");
    signIn(BOB);
    await renderTimeline();

    const card = await screen.findByTestId(`challenge-marker-pledge-${id}`);
    for (const el of Array.from(
      document.querySelectorAll<HTMLElement>("[data-timeline-card]"),
    ))
      expectNoModerationControls(el);

    await user.click(card);
    const panel = await screen.findByTestId("challenge-details-panel");
    expectNoModerationControls(panel);
    await user.click(within(panel).getByTestId("details-close-button"));

    await user.click(screen.getByTestId("challenge-marker-first-light"));
    const milestonePanel = await screen.findByTestId("challenge-details-panel");
    expectNoModerationControls(milestonePanel);
  });
});
