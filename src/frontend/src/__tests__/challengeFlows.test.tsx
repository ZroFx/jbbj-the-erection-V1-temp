import "@testing-library/jest-dom/vitest";
import { ExternalBlob, PledgeStatus, PostMediaKind } from "@/backend";
import { CreatorTeaserDialog } from "@/components/admin/CreatorTeaserDialog";
import { ProposalsCarousel } from "@/components/chat/ProposalsCarousel";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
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
import { mcToProgress, trackY } from "../lib/ascension/scale";
import { useAscensionStore } from "../lib/ascension/store";
import { resetMarketStore } from "../lib/market/marketStore";
import AscensionPage from "../pages/Ascension";
import CreatePledgePage from "../pages/CreatePledge";
import TimelineHarness from "./TimelineHarness";
import { ALICE, BOB, CAROL, type FakeBackend } from "./fakeBackend";
import {
  QueryWrapper,
  infraModule,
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
 * Component/integration coverage of the challenge flows against the in-memory
 * FakeBackend: create-page modes, LOAD ME UP (pending only), WHO'S HARD ENOUGH?
 * (form + drawer carousel + accept-once), teaser upload/edit/remove, and the
 * timeline card media rule (teaser, then approved proof, never a placeholder).
 * The real canister, real funding verification and real uploads are NOT
 * exercised here.
 */

let backend: FakeBackend;

beforeAll(() => {
  installMatchMedia(true);
  installDomShims();
});
beforeEach(() => {
  resetAscensionStore();
  backend = resetInfra();
});
afterEach(() => {
  cleanup();
  resetMarketStore();
});

const ocid = (id: string) =>
  document.querySelector<HTMLElement>(`[data-ocid="${id}"]`);

const create = (url: string) =>
  renderWithRouter(CreatePledgePage, {
    path: "/pledge/new",
    url,
    routes: [
      { path: "/", component: AscensionPage },
      { path: "/challenge/$id", component: () => <p>challenge</p> },
      { path: "/profile/edit", component: () => <p>edit</p> },
    ],
  });

async function showTimeline() {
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

describe("create page mode switching", () => {
  beforeEach(() => {
    backend.seedProfile(ALICE, "alice_climbs");
    signIn(ALICE);
  });

  it("shows the I'M IN pledge form by default and for mode=in", async () => {
    create("/pledge/new");
    await waitFor(() => expect(ocid("pledge_form.panel")).not.toBeNull());
    expect(ocid("load_form.panel")).toBeNull();
    expect(ocid("proposal_form.panel")).toBeNull();
    for (const label of ["I'M IN", "LOAD ME UP", "WHO'S HARD ENOUGH?"])
      expect(screen.getByRole("tab", { name: label })).toBeInTheDocument();
  });

  it("shows the LOAD ME UP form for mode=load", async () => {
    create("/pledge/new?mode=load");
    await waitFor(() => expect(ocid("load_form.panel")).not.toBeNull());
    expect(ocid("pledge_form.panel")).toBeNull();
  });

  it("shows the proposal form for mode=hard", async () => {
    create("/pledge/new?mode=hard");
    await waitFor(() => expect(ocid("proposal_form.panel")).not.toBeNull());
    expect(ocid("pledge_form.panel")).toBeNull();
  });

  it("switches mode from the tabs", async () => {
    const user = userEvent.setup();
    create("/pledge/new");
    await user.click(await screen.findByRole("tab", { name: "LOAD ME UP" }));
    await waitFor(() => expect(ocid("load_form.panel")).not.toBeNull());
    await user.click(screen.getByRole("tab", { name: "WHO'S HARD ENOUGH?" }));
    await waitFor(() => expect(ocid("proposal_form.panel")).not.toBeNull());
  });

  it("asks guests to sign in on every mode", async () => {
    cleanup();
    resetInfra();
    create("/pledge/new?mode=hard");
    expect(
      await screen.findByText("Sign in to start a challenge."),
    ).toBeInTheDocument();
    expect(ocid("proposal_form.panel")).toBeNull();
  });
});

describe("I'M IN with an optional teaser", () => {
  async function fillBasics(user: ReturnType<typeof userEvent.setup>) {
    await user.type(await screen.findByLabelText("Title"), "Teased Climb");
    await user.type(screen.getByLabelText("Description"), "Climb it.");
    await user.click(screen.getByRole("button", { name: "$500K" }));
    await user.type(screen.getByLabelText("Proof requirements"), "Video.");
  }
  const submit = () =>
    screen.getByRole("button", { name: /put it on the line/i });

  beforeEach(() => {
    backend.seedProfile(ALICE, "alice_climbs");
    signIn(ALICE);
  });

  it("creates with the chosen teaser and stores it on the pledge", async () => {
    const user = userEvent.setup();
    create("/pledge/new");
    await fillBasics(user);
    await user.upload(
      ocid("pledge_form.teaser.upload_button") as HTMLInputElement,
      new File(["img"], "teaser.png", { type: "image/png" }),
    );
    expect(ocid("pledge_form.teaser.card")).toHaveTextContent("teaser.png");
    await user.click(submit());

    await waitFor(() =>
      expect(backend.flowCalls.createPledgeWithTeaser).toHaveBeenCalledTimes(1),
    );
    const [input, teaser] =
      backend.flowCalls.createPledgeWithTeaser.mock.calls[0];
    expect(input).toMatchObject({ title: "Teased Climb", mcTarget: 500_000n });
    expect(teaser).toMatchObject({ mediaKind: PostMediaKind.image });
    expect(backend.pledgeMedia.get(1n)).toBeDefined();
  });

  it("maps a video file to the video media kind", async () => {
    const user = userEvent.setup();
    create("/pledge/new");
    await fillBasics(user);
    await user.upload(
      ocid("pledge_form.teaser.upload_button") as HTMLInputElement,
      new File(["vid"], "clip.mp4", { type: "video/mp4" }),
    );
    await user.click(submit());
    await waitFor(() =>
      expect(backend.flowCalls.createPledgeWithTeaser).toHaveBeenCalled(),
    );
    expect(
      backend.flowCalls.createPledgeWithTeaser.mock.calls[0][1],
    ).toMatchObject({ mediaKind: PostMediaKind.video });
  });

  it("creates without any teaser call or stored media when none is chosen", async () => {
    const user = userEvent.setup();
    create("/pledge/new");
    await fillBasics(user);
    await user.click(submit());
    await waitFor(() => expect(backend.calls.createPledge).toHaveBeenCalled());
    expect(backend.flowCalls.createPledgeWithTeaser).not.toHaveBeenCalled();
    expect(backend.pledgeMedia.size).toBe(0);
  });

  it("drops a removed teaser before submitting", async () => {
    const user = userEvent.setup();
    create("/pledge/new");
    await fillBasics(user);
    await user.upload(
      ocid("pledge_form.teaser.upload_button") as HTMLInputElement,
      new File(["img"], "teaser.png", { type: "image/png" }),
    );
    await user.click(screen.getByRole("button", { name: /^remove$/i }));
    expect(ocid("pledge_form.teaser.card")).toBeNull();
    await user.click(submit());
    await waitFor(() => expect(backend.calls.createPledge).toHaveBeenCalled());
    expect(backend.flowCalls.createPledgeWithTeaser).not.toHaveBeenCalled();
  });

  it("rejects a non-image/video file with a readable error", async () => {
    const user = userEvent.setup({ applyAccept: false });
    create("/pledge/new");
    await screen.findByLabelText("Title");
    await user.upload(
      ocid("pledge_form.teaser.upload_button") as HTMLInputElement,
      new File(["txt"], "notes.txt", { type: "text/plain" }),
    );
    expect(ocid("pledge_form.teaser.field_error")).toHaveTextContent(
      "Upload an image, GIF or video file.",
    );
    expect(ocid("pledge_form.teaser.card")).toBeNull();
  });
});

describe("LOAD ME UP", () => {
  async function fill(user: ReturnType<typeof userEvent.setup>) {
    await user.type(await screen.findByLabelText("Title"), "Cold Plunge");
    await user.type(screen.getByLabelText("Description"), "Whole timeline.");
    await user.type(screen.getByLabelText(/minimum jbbj load/i), "10000");
    await user.type(screen.getByLabelText("Proof requirements"), "Video.");
  }

  beforeEach(() => {
    backend.seedProfile(ALICE, "alice_climbs");
    signIn(ALICE);
  });

  it("validates required fields before calling the backend", async () => {
    const user = userEvent.setup();
    create("/pledge/new?mode=load");
    await user.click(
      await screen.findByRole("button", { name: /request a load/i }),
    );
    expect(screen.getByText("Give your challenge a title.")).toBeVisible();
    expect(
      screen.getByText("Enter a whole number of JBBJ greater than zero."),
    ).toBeVisible();
    expect(backend.flowCalls.createLoadMeUp).not.toHaveBeenCalled();
  });

  it("saves a pending request that is awaiting funding and never marked funded", async () => {
    const user = userEvent.setup();
    create("/pledge/new?mode=load");
    expect(ocid("load_form.notice.card")).toBeNull();
    await fill(user);
    await user.click(screen.getByRole("button", { name: /request a load/i }));

    await waitFor(() =>
      expect(backend.flowCalls.createLoadMeUp).toHaveBeenCalledTimes(1),
    );
    expect(backend.flowCalls.createLoadMeUp.mock.calls[0][0]).toMatchObject({
      title: "Cold Plunge",
      minLoad: 10_000n,
      proofRequirements: "Video.",
    });

    const item = await waitFor(() => {
      const el = ocid("load_form.item.1");
      expect(el).not.toBeNull();
      return el as HTMLElement;
    });
    expect(item).toHaveTextContent("Cold Plunge");
    expect(item).toHaveTextContent(/pending/i);
    expect(item).toHaveTextContent(/awaiting verified funding/i);
    // No funded / transaction indicator anywhere on the page.
    expect(screen.queryByText(/\bfunded\b/i)).toBeNull();
    expect(screen.queryByText(/transaction/i)).toBeNull();
    expect(backend.pendingLoads[0].fundingStatus).toBe(
      "awaitingVerifiedFunding",
    );
    // Nothing went live: no pledge exists for it.
    expect(backend.pledges.size).toBe(0);
  });

  it("does not put a pending request on the timeline", async () => {
    await backend.createLoadMeUp({
      title: "Pending Only",
      description: "d",
      minLoad: 5n,
      proofRequirements: "p",
      mcTarget: 600_000n,
      durationSeconds: 86_400n,
    });
    await showTimeline();
    expect(screen.queryByText("Pending Only")).toBeNull();
    expect(
      document.querySelector('[data-testid^="challenge-marker-pledge-"]'),
    ).toBeNull();
  });

  it("lists only the caller's own pending requests", async () => {
    backend.seedProfile(BOB, "bob_backs");
    signIn(BOB);
    await backend.createLoadMeUp({
      title: "Bobs Load",
      description: "d",
      minLoad: 5n,
      proofRequirements: "p",
      durationSeconds: 86_400n,
    });
    signIn(ALICE);
    create("/pledge/new?mode=load");
    expect(await screen.findByText(/nothing pending yet/i)).toBeVisible();
    expect(screen.queryByText("Bobs Load")).toBeNull();
  });
});

describe("WHO'S HARD ENOUGH? proposal form", () => {
  beforeEach(() => {
    backend.seedProfile(ALICE, "alice_climbs");
    signIn(ALICE);
  });

  it("validates required fields", async () => {
    const user = userEvent.setup();
    create("/pledge/new?mode=hard");
    await user.click(
      await screen.findByRole("button", { name: /ask who's hard enough/i }),
    );
    expect(screen.getByText("Give your proposal a title.")).toBeVisible();
    expect(backend.flowCalls.createProposal).not.toHaveBeenCalled();
  });

  it("posts an open proposal and shows the success state", async () => {
    const user = userEvent.setup();
    create("/pledge/new?mode=hard");
    await user.type(await screen.findByLabelText("Title"), "Ghost Pepper");
    await user.type(screen.getByLabelText("Description"), "Eat it.");
    await user.type(screen.getByLabelText("Proof requirements"), "Video.");
    await user.click(
      screen.getByRole("button", { name: /ask who's hard enough/i }),
    );
    await waitFor(() =>
      expect(ocid("proposal_form.success_state")).not.toBeNull(),
    );
    expect(backend.flowCalls.createProposal.mock.calls[0][0]).toMatchObject({
      title: "Ghost Pepper",
      mcTarget: 1_000_000n,
    });
    expect([...backend.proposals.values()]).toHaveLength(1);
    // It is not a pledge until someone accepts.
    expect(backend.pledges.size).toBe(0);
  });
});

describe("ProposalsCarousel", () => {
  const renderCarousel = () =>
    renderWithRouter(() => <ProposalsCarousel />, {
      routes: [{ path: "/profile/edit", component: () => <p>edit</p> }],
    });

  it("lists open proposals as cards with the open count", async () => {
    backend.seedProposal(CAROL, "Ghost Pepper", { mcTarget: 750_000n });
    backend.seedProposal(CAROL, "Cold Plunge");
    renderCarousel();
    expect(await screen.findByText("Ghost Pepper")).toBeVisible();
    expect(screen.getByText("Cold Plunge")).toBeVisible();
    expect(ocid("proposals.count")).toHaveTextContent("2");
    expect(ocid("proposals.list")?.children).toHaveLength(2);
  });

  it("shows an empty state when nothing is open", async () => {
    renderCarousel();
    expect(await screen.findByText(/no open proposals/i)).toBeVisible();
  });

  it("gives guests a sign-in prompt and asks them to sign in on accept", async () => {
    const user = userEvent.setup();
    backend.seedProposal(CAROL, "Ghost Pepper");
    renderCarousel();
    expect(await screen.findByText("LOGIN TO ACCEPT")).toBeVisible();
    await user.click(await screen.findByRole("button", { name: "Accept" }));
    expect(infraModule.login).toHaveBeenCalled();
    expect(backend.flowCalls.acceptProposal).not.toHaveBeenCalled();
    expect(
      await screen.findByText(/sign in to accept this proposal/i),
    ).toBeVisible();
  });

  it("disables the proposer's own card", async () => {
    const user = userEvent.setup();
    backend.seedProfile(ALICE, "alice_climbs");
    backend.seedProposal(ALICE, "My Dare");
    signIn(ALICE);
    renderCarousel();
    const btn = await screen.findByRole("button", { name: "Your proposal" });
    expect(btn).toBeDisabled();
    await user.click(btn);
    expect(backend.flowCalls.acceptProposal).not.toHaveBeenCalled();
  });

  it("asks a profile-less user to set up a profile instead of accepting", async () => {
    const user = userEvent.setup();
    backend.seedProposal(CAROL, "Ghost Pepper");
    signIn(BOB);
    renderCarousel();
    await user.click(await screen.findByRole("button", { name: "Accept" }));
    expect(
      await screen.findByText(/set up your profile before taking part/i),
    ).toBeVisible();
    expect(
      screen.getByRole("link", { name: /set up profile/i }),
    ).toHaveAttribute("href", "/profile/edit");
    expect(backend.flowCalls.acceptProposal).not.toHaveBeenCalled();
  });

  it("lets a signed-in non-proposer accept once; the card leaves and the challenge lands on the timeline at its MC", async () => {
    const user = userEvent.setup();
    backend.seedProfile(BOB, "bob_backs");
    const proposalId = backend.seedProposal(CAROL, "Ghost Pepper", {
      mcTarget: 750_000n,
    });
    signIn(BOB);
    renderCarousel();
    await user.click(await screen.findByRole("button", { name: "Accept" }));

    await waitFor(() => expect(screen.queryByText("Ghost Pepper")).toBeNull());
    expect(backend.flowCalls.acceptProposal).toHaveBeenCalledTimes(1);
    expect(backend.flowCalls.acceptProposal).toHaveBeenCalledWith(proposalId);
    expect(await screen.findByText(/no open proposals/i)).toBeVisible();

    const pledgeId = backend.proposals.get(proposalId)?.pledgeId;
    if (pledgeId === undefined) throw new Error("accept created no pledge");
    const pledge = backend.pledges.get(pledgeId);
    expect(pledge?.title).toBe("Ghost Pepper");
    expect(pledge?.creator.toText()).toBe(BOB.toText());

    // A second accept is blocked by the backend and the proposal is gone.
    signIn(CAROL);
    backend.seedProfile(CAROL, "carol_dares");
    const second = await backend.acceptProposal(proposalId);
    expect(second.__kind__).toBe("err");
    expect(await backend.listOpenProposals()).toHaveLength(0);

    cleanup();
    signIn(BOB);
    await showTimeline();
    await screen.findByTestId(`challenge-marker-pledge-${pledgeId}`);
    const marker = screen.getByTestId(`marker-glyph-pledge-${pledgeId}`);
    expect(Number.parseFloat(marker.style.top)).toBeCloseTo(
      trackY(mcToProgress(750_000), window.innerHeight),
      3,
    );
  });

  it("handles an already-accepted error by blocking the card", async () => {
    const user = userEvent.setup();
    backend.seedProfile(BOB, "bob_backs");
    const id = backend.seedProposal(CAROL, "Contested");
    signIn(BOB);
    renderCarousel();
    await screen.findByText("Contested");
    // Someone else wins the race after the list was fetched. The post-error
    // refetch is pinned to the stale list so the card's own message is visible.
    const stored = backend.proposals.get(id);
    if (!stored) throw new Error("not seeded");
    const stale = await backend.listOpenProposals();
    stored.acceptedBy = ALICE;
    vi.spyOn(backend, "listOpenProposals").mockResolvedValue(stale);

    await user.click(screen.getByRole("button", { name: "Accept" }));
    expect(
      await screen.findByText("Someone already accepted this proposal."),
    ).toBeVisible();
    const btn = screen.getByRole("button", { name: "Already accepted" });
    expect(btn).toBeDisabled();
    expect(backend.pledges.size).toBe(0);
    await user.click(btn);
    expect(backend.flowCalls.acceptProposal).toHaveBeenCalledTimes(1);
  });
});

describe("CreatorTeaserDialog", () => {
  const mount = (
    pledgeId: bigint,
    current?: { media?: ExternalBlob; link?: string; mediaKind: string },
    onOpenChange = vi.fn(),
  ) => {
    render(
      <QueryWrapper>
        <CreatorTeaserDialog
          pledgeId={pledgeId}
          pledgeTitle="My Climb"
          current={current ? { pledgeId, ...current } : undefined}
          open
          onOpenChange={onOpenChange}
        />
      </QueryWrapper>,
    );
    return onOpenChange;
  };

  beforeEach(() => {
    backend.seedProfile(ALICE, "alice_climbs");
    signIn(ALICE);
  });

  it("adds a teaser from a link and closes", async () => {
    const user = userEvent.setup();
    const id = backend.seedPledge(ALICE, "My Climb", { mcTarget: 500_000n });
    const onOpenChange = mount(id);
    expect(await screen.findByText(/no teaser yet/i)).toBeVisible();
    await user.type(
      screen.getByLabelText("Teaser link"),
      "https://example.com/teaser.png",
    );
    await user.click(screen.getByRole("button", { name: "Save teaser" }));
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(backend.flowCalls.setPledgeTeaser).toHaveBeenCalledWith(id, {
      link: "https://example.com/teaser.png",
      mediaKind: "link",
    });
    expect(backend.pledgeMedia.get(id)?.link).toBe(
      "https://example.com/teaser.png",
    );
  });

  it("replaces an existing teaser with an uploaded file", async () => {
    const user = userEvent.setup();
    const id = backend.seedPledge(ALICE, "My Climb", { mcTarget: 500_000n });
    backend.seedPledgeMedia(id, {
      media: ExternalBlob.fromURL("https://old.test/old.png"),
      mediaKind: "image",
    });
    const onOpenChange = mount(id, {
      media: ExternalBlob.fromURL("https://old.test/old.png"),
      mediaKind: "image",
    });
    expect(await screen.findByText("Replace teaser")).toBeVisible();
    await user.upload(
      ocid("teaser.upload_button") as HTMLInputElement,
      new File(["new"], "new.gif", { type: "image/gif" }),
    );
    await user.click(screen.getByRole("button", { name: "Save teaser" }));
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(backend.flowCalls.setPledgeTeaser.mock.calls[0][1]).toMatchObject({
      mediaKind: PostMediaKind.gif,
    });
    expect(backend.pledgeMedia.get(id)?.link).toBeUndefined();
  });

  it("removes the teaser by saving null", async () => {
    const user = userEvent.setup();
    const id = backend.seedPledge(ALICE, "My Climb", { mcTarget: 500_000n });
    const current = {
      media: ExternalBlob.fromURL("https://old.test/old.png"),
      mediaKind: "image",
    };
    backend.seedPledgeMedia(id, current);
    const onOpenChange = mount(id, current);
    await user.click(
      await screen.findByRole("button", { name: "Remove teaser" }),
    );
    expect(screen.getByText(/will be removed when you save/i)).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Save teaser" }));
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(backend.flowCalls.setPledgeTeaser).toHaveBeenCalledWith(id, null);
    expect(backend.pledgeMedia.has(id)).toBe(false);
  });

  it("refuses to save with nothing chosen", async () => {
    const user = userEvent.setup();
    const id = backend.seedPledge(ALICE, "My Climb", { mcTarget: 500_000n });
    mount(id);
    await user.click(
      await screen.findByRole("button", { name: "Save teaser" }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      /choose a file or link/i,
    );
    expect(backend.flowCalls.setPledgeTeaser).not.toHaveBeenCalled();
  });

  it("only lets the creator change the teaser", async () => {
    const user = userEvent.setup();
    const id = backend.seedPledge(ALICE, "My Climb", { mcTarget: 500_000n });
    backend.seedProfile(BOB, "bob_backs");
    signIn(BOB);
    const onOpenChange = mount(id);
    await user.type(
      await screen.findByLabelText("Teaser link"),
      "https://example.com/x.png",
    );
    await user.click(screen.getByRole("button", { name: "Save teaser" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Only the creator can change this teaser.",
    );
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(backend.pledgeMedia.has(id)).toBe(false);
  });
});

describe("timeline card media", () => {
  beforeEach(() => {
    backend.seedProfile(ALICE, "alice_climbs");
  });

  it("shows the teaser on a challenge created with one", async () => {
    const id = backend.seedPledge(ALICE, "Teased", { mcTarget: 500_000n });
    backend.seedPledgeMedia(id, {
      media: ExternalBlob.fromURL("https://teaser.test/t.png"),
      mediaKind: "image",
    });
    await showTimeline();
    await screen.findByTestId(`challenge-marker-pledge-${id}`);
    const images = cardOf(`pledge-${id}`).querySelectorAll("img");
    expect(images).toHaveLength(1);
    expect(images[0].getAttribute("src")).toContain("teaser.test/t.png");
  });

  it("renders no media and no placeholder when there is no teaser", async () => {
    const id = backend.seedPledge(ALICE, "Bare", { mcTarget: 500_000n });
    await showTimeline();
    await screen.findByTestId(`challenge-marker-pledge-${id}`);
    const card = cardOf(`pledge-${id}`);
    expect(card.querySelector("img, video, iframe")).toBeNull();
    expect(card.querySelector('[data-ocid*="media"]')).toBeNull();
  });

  it("shows the approved proof instead of the teaser once completed", async () => {
    const id = backend.seedPledge(ALICE, "Finished", {
      mcTarget: 500_000n,
      status: PledgeStatus.completed,
    });
    backend.seedPledgeMedia(id, {
      media: ExternalBlob.fromURL("https://teaser.test/t.png"),
      mediaKind: "image",
    });
    const stored = backend.pledges.get(id);
    if (!stored?.completion) throw new Error("completed pledge not seeded");
    stored.completion = {
      ...stored.completion,
      proofMedia: ExternalBlob.fromURL("https://proof.test/final.png"),
      proofMediaKind: "image/png",
    };
    await showTimeline();
    await screen.findByTestId(`challenge-marker-pledge-${id}`);
    const images = cardOf(`pledge-${id}`).querySelectorAll("img");
    expect(images).toHaveLength(1);
    expect(images[0].getAttribute("src")).toContain("proof.test/final.png");
    expect(images[0].getAttribute("src")).not.toContain("teaser.test");
  });

  it("keeps the teaser on a completed challenge that has no proof media", async () => {
    const id = backend.seedPledge(ALICE, "No Proof Media", {
      mcTarget: 500_000n,
      status: PledgeStatus.completed,
    });
    backend.seedPledgeMedia(id, {
      media: ExternalBlob.fromURL("https://teaser.test/t.png"),
      mediaKind: "image",
    });
    await showTimeline();
    await screen.findByTestId(`challenge-marker-pledge-${id}`);
    const images = cardOf(`pledge-${id}`).querySelectorAll("img");
    expect(images).toHaveLength(1);
    expect(images[0].getAttribute("src")).toContain("teaser.test/t.png");
  });
});
