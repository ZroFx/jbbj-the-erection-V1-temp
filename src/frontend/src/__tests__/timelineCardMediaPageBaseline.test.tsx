import "@testing-library/jest-dom/vitest";
import { ExternalBlob, PledgeStatus } from "@/backend";
import { act, cleanup, screen } from "@testing-library/react";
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
import { ALICE, type FakeBackend } from "./fakeBackend";
import { installDomShims, renderWithRouter, resetInfra } from "./mockInfra";
import { installMatchMedia, resetAscensionStore } from "./testUtils";

vi.mock(
  "@caffeineai/core-infrastructure",
  async () => (await import("./mockInfra")).infraModule,
);

/**
 * Characterized baseline (page level) for timeline cards of user challenges:
 * a challenge without media renders no media element or placeholder, and a
 * completed challenge renders its approved proof image. Component/integration
 * coverage against FakeBackend; the real canister is not exercised.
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

const cardOf = (markerId: string): HTMLElement =>
  screen
    .getByTestId(`challenge-marker-${markerId}`)
    .closest("article") as HTMLElement;

describe("user challenge cards on the timeline (page level)", () => {
  it("renders an open challenge without any media element or placeholder", async () => {
    const id = backend.seedPledge(ALICE, "Bare Pledge", {
      mcTarget: 500_000n,
    });
    await renderTimeline();
    await screen.findByTestId(`challenge-marker-pledge-${id}`);

    const card = cardOf(`pledge-${id}`);
    expect(card).toHaveTextContent("Bare Pledge");
    expect(card.querySelector("img, video, iframe")).toBeNull();
    expect(
      screen.getByTestId(`challenge-marker-pledge-${id}`),
    ).not.toHaveTextContent(/completed/i);
  });

  it("renders the approved proof image on a completed challenge card", async () => {
    const id = backend.seedPledge(ALICE, "Done Pledge", {
      mcTarget: 500_000n,
      status: PledgeStatus.completed,
    });
    const stored = backend.pledges.get(id);
    if (!stored?.completion) throw new Error("completed pledge not seeded");
    stored.completion = {
      ...stored.completion,
      proofMedia: ExternalBlob.fromURL("https://proof.test/done.png"),
      proofMediaKind: "image/png",
    };
    await renderTimeline();
    await screen.findByTestId(`challenge-marker-pledge-${id}`);

    const card = cardOf(`pledge-${id}`);
    const images = card.querySelectorAll("img");
    expect(images).toHaveLength(1);
    expect(images[0].getAttribute("src")).toContain("proof.test/done.png");
  });
});
