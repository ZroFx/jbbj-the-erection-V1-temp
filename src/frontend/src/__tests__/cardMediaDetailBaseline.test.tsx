import "@testing-library/jest-dom/vitest";
import { ExternalBlob, PledgeStatus } from "@/backend";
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
import { ALICE, type FakeBackend } from "./fakeBackend";
import { installDomShims, renderWithRouter, resetInfra } from "./mockInfra";
import { installMatchMedia, resetAscensionStore } from "./testUtils";

/**
 * Baseline for what the card placeholder / card-height rework must keep:
 * a card whose challenge carries an image proof shows that one image, a click
 * on the card opens the details modal, and the modal shows the same proof
 * image. Component/integration cover in jsdom with a fake backend: it does not
 * measure card heights or connector geometry, and nothing here plays video.
 */

vi.mock(
  "@caffeineai/core-infrastructure",
  async () => (await import("./mockInfra")).infraModule,
);

const IMAGE_URL = "https://proof.test/baseline-proof.png";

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
afterEach(() => cleanup());

function seedCompletedWithImage(title: string): bigint {
  const id = backend.seedPledge(ALICE, title, {
    mcTarget: 500_000n,
    status: PledgeStatus.completed,
  });
  const stored = backend.pledges.get(id);
  if (!stored?.completion) throw new Error("completion missing");
  stored.completion = {
    ...stored.completion,
    proofMedia: ExternalBlob.fromURL(IMAGE_URL),
    proofMediaKind: "image/png",
  };
  return id;
}

async function renderTimeline() {
  const user = userEvent.setup();
  renderWithRouter(TimelineHarness, {
    routes: [{ path: "/challenge/$id", component: () => <p>challenge</p> }],
  });
  await screen.findByTestId("layer-timeline");
  act(() => {
    useAscensionStore.setState({ target: 0.06, progress: 0.06 });
  });
  return user;
}

describe("timeline card with image proof (unchanged by the card rework)", () => {
  it("shows exactly one proof image on the card, and no video", async () => {
    const id = seedCompletedWithImage("Pic Climb");
    await renderTimeline();
    const marker = await screen.findByTestId(`challenge-marker-pledge-${id}`);
    const card = marker.closest("article") as HTMLElement;
    expect(card).toHaveAttribute("data-timeline-card");
    expect(card).toHaveTextContent("Pic Climb");

    const images = within(card).getAllByTestId("preview-image");
    expect(images).toHaveLength(1);
    expect(images[0]).toHaveAttribute("src", IMAGE_URL);
    expect(within(card).queryByTestId("preview-video")).toBeNull();
    expect(
      within(card).queryByRole("button", { name: "Play video" }),
    ).toBeNull();
  });

  it("opens the details modal on click and shows the proof image there", async () => {
    const id = seedCompletedWithImage("Pic Climb");
    const user = await renderTimeline();
    await user.click(
      await screen.findByTestId(`challenge-marker-pledge-${id}`),
    );

    const panel = await screen.findByTestId("challenge-details-panel");
    expect(panel).toHaveTextContent("Pic Climb");
    expect(within(panel).getByTestId("details-status")).toHaveTextContent(
      "Completed",
    );
    await waitFor(() => {
      const img = panel.querySelector<HTMLImageElement>(
        '[data-ocid="challenge.media.image"]',
      );
      expect(img).not.toBeNull();
      expect(img).toHaveAttribute("src", IMAGE_URL);
    });
  });
});
