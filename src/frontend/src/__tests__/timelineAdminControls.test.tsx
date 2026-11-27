import "@testing-library/jest-dom/vitest";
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
import { resetMarketStore } from "../lib/market/marketStore";
import TimelineHarness from "./TimelineHarness";
import { ADMIN, ALICE, BOB, type FakeBackend } from "./fakeBackend";
import {
  installDomShims,
  renderWithRouter,
  resetInfra,
  signIn,
  signOut,
} from "./mockInfra";
import { installMatchMedia, resetAscensionStore } from "./testUtils";

vi.mock(
  "@caffeineai/core-infrastructure",
  async () => (await import("./mockInfra")).infraModule,
);

/**
 * Admin Edit/Delete on the timeline: challenges, posts and hardcoded demo
 * milestones. Every delete is confirmed first and survives a simulated refresh
 * (tree and query cache rebuilt against the same in-memory backend); edits show
 * after that refresh. Non-admin and signed-out visitors get no controls.
 * Component/integration coverage with FakeBackend: the real canister's
 * authorization and persistence are not exercised here.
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

/** Simulated page refresh. */
async function refresh() {
  cleanup();
  await renderTimeline();
}

function signInAdmin() {
  backend.admins.add(ADMIN.toText());
  signIn(ADMIN);
}

const cardOf = (markerId: string): HTMLElement =>
  screen
    .getByTestId(`challenge-marker-${markerId}`)
    .closest("article") as HTMLElement;

async function adminCard(markerId: string): Promise<HTMLElement> {
  await screen.findByTestId(`challenge-marker-${markerId}`);
  return cardOf(markerId);
}

async function confirmDelete(
  user: ReturnType<typeof userEvent.setup>,
  card: HTMLElement,
  title: string,
) {
  await user.click(
    await within(card).findByRole("button", { name: `Delete ${title}` }),
  );
  const dialog = await screen.findByRole("dialog");
  expect(dialog).toHaveTextContent("Delete this?");
  expect(dialog).toHaveTextContent(`Delete "${title}"? This cannot be undone.`);
  return dialog;
}

function seedAll() {
  const pledgeId = backend.seedPledge(ALICE, "User Challenge", {
    mcTarget: 500_000n,
  });
  const post = backend.seedPost(ALICE, "Timeline Post", {
    mcSnapshot: 300_000n,
    description: "post body",
  });
  return { pledgeId, postId: post.id };
}

function expectNoControls(root: HTMLElement) {
  const scope = within(root);
  expect(scope.queryByRole("button", { name: /^edit\b/i })).toBeNull();
  expect(scope.queryByRole("button", { name: /^delete\b/i })).toBeNull();
  expect(root.querySelector('[data-ocid="entry.admin.panel"]')).toBeNull();
}

describe("admin controls visibility", () => {
  it("shows Edit and Delete on challenge, post and milestone cards for an admin, and in the modal", async () => {
    const { pledgeId } = seedAll();
    signInAdmin();
    const user = userEvent.setup();
    await renderTimeline();

    for (const [marker, title] of [
      [`pledge-${pledgeId}`, "User Challenge"],
      ["post-0", "Timeline Post"],
      ["first-light", "First Light"],
    ] as const) {
      const card = await adminCard(marker);
      expect(
        await within(card).findByRole("button", { name: `Edit ${title}` }),
      ).toBeInTheDocument();
      expect(
        within(card).getByRole("button", { name: `Delete ${title}` }),
      ).toBeInTheDocument();
    }

    await user.click(screen.getByTestId("challenge-marker-post-0"));
    const panel = await screen.findByTestId("challenge-details-panel");
    expect(
      await within(panel).findByRole("button", { name: "Edit Timeline Post" }),
    ).toBeInTheDocument();
    expect(
      within(panel).getByRole("button", { name: "Delete Timeline Post" }),
    ).toBeInTheDocument();
  });

  it("shows a signed-in non-admin no controls on any entry kind, card or modal", async () => {
    const { pledgeId } = seedAll();
    backend.seedProfile(BOB, "bob_watches");
    signIn(BOB);
    const user = userEvent.setup();
    await renderTimeline();

    for (const marker of [`pledge-${pledgeId}`, "post-0", "first-light"]) {
      expectNoControls(await adminCard(marker));
    }
    await user.click(screen.getByTestId("challenge-marker-post-0"));
    expectNoControls(await screen.findByTestId("challenge-details-panel"));
  });

  it("shows a signed-out visitor no controls on any entry kind", async () => {
    const { pledgeId } = seedAll();
    signOut();
    const user = userEvent.setup();
    await renderTimeline();

    for (const marker of [`pledge-${pledgeId}`, "post-0", "first-light"]) {
      expectNoControls(await adminCard(marker));
    }
    await user.click(screen.getByTestId("challenge-marker-post-0"));
    expectNoControls(await screen.findByTestId("challenge-details-panel"));
  });
});

describe("admin delete asks first and sticks after refresh", () => {
  it("cancelling the confirmation deletes nothing", async () => {
    seedAll();
    signInAdmin();
    const user = userEvent.setup();
    await renderTimeline();

    const dialog = await confirmDelete(
      user,
      await adminCard("post-0"),
      "Timeline Post",
    );
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(backend.contentCalls.deletePost).not.toHaveBeenCalled();
    expect(backend.posts.size).toBe(1);
    expect(screen.getByTestId("challenge-marker-post-0")).toBeInTheDocument();
  });

  it("deletes a post", async () => {
    seedAll();
    signInAdmin();
    const user = userEvent.setup();
    await renderTimeline();

    const dialog = await confirmDelete(
      user,
      await adminCard("post-0"),
      "Timeline Post",
    );
    expect(backend.contentCalls.deletePost).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole("button", { name: "Delete" }));

    await waitFor(() =>
      expect(screen.queryByTestId("challenge-marker-post-0")).toBeNull(),
    );
    expect(backend.contentCalls.deletePost).toHaveBeenCalledWith(0n);
    expect(backend.posts.size).toBe(0);

    await refresh();
    await screen.findByTestId("challenge-marker-first-light");
    expect(screen.queryByTestId("challenge-marker-post-0")).toBeNull();
  });

  it("deletes a user challenge", async () => {
    const { pledgeId } = seedAll();
    signInAdmin();
    const user = userEvent.setup();
    await renderTimeline();
    const marker = `pledge-${pledgeId}`;

    const dialog = await confirmDelete(
      user,
      await adminCard(marker),
      "User Challenge",
    );
    expect(backend.contentCalls.deletePledge).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole("button", { name: "Delete" }));

    await waitFor(() =>
      expect(screen.queryByTestId(`challenge-marker-${marker}`)).toBeNull(),
    );
    expect(backend.contentCalls.deletePledge).toHaveBeenCalledWith(pledgeId);
    expect(backend.pledges.has(pledgeId)).toBe(false);

    await refresh();
    await screen.findByTestId("challenge-marker-first-light");
    expect(screen.queryByTestId(`challenge-marker-${marker}`)).toBeNull();
    // The sibling post is untouched.
    expect(screen.getByTestId("challenge-marker-post-0")).toBeInTheDocument();
  });

  it("deletes a hardcoded milestone (hide) and keeps the others", async () => {
    seedAll();
    signInAdmin();
    const user = userEvent.setup();
    await renderTimeline();

    const dialog = await confirmDelete(
      user,
      await adminCard("first-light"),
      "First Light",
    );
    expect(backend.contentCalls.hideMilestone).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole("button", { name: "Delete" }));

    await waitFor(() =>
      expect(screen.queryByTestId("challenge-marker-first-light")).toBeNull(),
    );
    expect(backend.contentCalls.hideMilestone).toHaveBeenCalledWith(
      "first-light",
    );
    expect(backend.hiddenMilestones.has("first-light")).toBe(true);

    await refresh();
    await screen.findByTestId("challenge-marker-cold-plunge");
    expect(screen.queryByTestId("challenge-marker-first-light")).toBeNull();
  });

  it("surfaces a backend refusal in the dialog and keeps the entry", async () => {
    seedAll();
    signInAdmin();
    const user = userEvent.setup();
    await renderTimeline();
    const dialog = await confirmDelete(
      user,
      await adminCard("post-0"),
      "Timeline Post",
    );
    backend.admins.delete(ADMIN.toText());
    await user.click(within(dialog).getByRole("button", { name: "Delete" }));

    expect(
      await screen.findByRole("alert", {}, { timeout: 3000 }),
    ).toBeInTheDocument();
    expect(backend.posts.size).toBe(1);
  });
});

describe("admin edit shows after refresh", () => {
  async function openEdit(
    user: ReturnType<typeof userEvent.setup>,
    marker: string,
    title: string,
  ) {
    const card = await adminCard(marker);
    await user.click(
      await within(card).findByRole("button", { name: `Edit ${title}` }),
    );
    return screen.findByRole("dialog");
  }

  it("edits a post (title, description, placement override)", async () => {
    seedAll();
    signInAdmin();
    const user = userEvent.setup();
    await renderTimeline();

    const dialog = await openEdit(user, "post-0", "Timeline Post");
    const title = within(dialog).getByLabelText("Title");
    await user.clear(title);
    await user.type(title, "Renamed Post");
    const desc = within(dialog).getByLabelText("Description");
    await user.clear(desc);
    await user.type(desc, "new body");
    await user.type(
      within(dialog).getByLabelText(/Placement override/),
      "750000",
    );
    await user.click(
      within(dialog).getByRole("button", { name: "Save changes" }),
    );

    await waitFor(() =>
      expect(backend.contentCalls.updatePost).toHaveBeenCalledTimes(1),
    );
    expect(backend.contentCalls.updatePost.mock.calls[0]).toMatchObject([
      0n,
      { title: "Renamed Post", description: "new body", mcOverride: 750_000n },
    ]);
    expect(backend.posts.get(0n)?.mc).toBe(750_000n);

    await refresh();
    const card = await adminCard("post-0");
    expect(card).toHaveTextContent("Renamed Post");
    expect(card).not.toHaveTextContent("Timeline Post");
  });

  it("edits a user challenge (title, description)", async () => {
    const { pledgeId } = seedAll();
    signInAdmin();
    const user = userEvent.setup();
    await renderTimeline();
    const marker = `pledge-${pledgeId}`;

    const dialog = await openEdit(user, marker, "User Challenge");
    const title = within(dialog).getByLabelText("Title");
    await user.clear(title);
    await user.type(title, "Edited Challenge");
    const desc = within(dialog).getByLabelText("Description");
    await user.clear(desc);
    await user.type(desc, "Edited details.");
    await user.click(
      within(dialog).getByRole("button", { name: "Save changes" }),
    );

    await waitFor(() =>
      expect(backend.contentCalls.updatePledge).toHaveBeenCalledTimes(1),
    );
    expect(backend.contentCalls.updatePledge.mock.calls[0][0]).toBe(pledgeId);
    expect(backend.contentCalls.updatePledge.mock.calls[0][1]).toMatchObject({
      title: "Edited Challenge",
      description: "Edited details.",
      mcTarget: 500_000n,
    });

    await refresh();
    expect(await adminCard(marker)).toHaveTextContent("Edited Challenge");
    expect(backend.pledges.get(pledgeId)?.title).toBe("Edited Challenge");
  });

  it("edits a hardcoded milestone title", async () => {
    seedAll();
    signInAdmin();
    const user = userEvent.setup();
    await renderTimeline();

    const dialog = await openEdit(user, "first-light", "First Light");
    const title = within(dialog).getByLabelText("Title");
    await user.clear(title);
    await user.type(title, "Dawn Edit");
    await user.click(
      within(dialog).getByRole("button", { name: "Save changes" }),
    );

    await waitFor(() =>
      expect(backend.contentCalls.updateMilestone).toHaveBeenCalledTimes(1),
    );
    expect(backend.contentCalls.updateMilestone.mock.calls[0][0]).toBe(
      "first-light",
    );

    await refresh();
    expect(await adminCard("first-light")).toHaveTextContent("Dawn Edit");
  });

  it("rejects an empty title without calling the backend", async () => {
    seedAll();
    signInAdmin();
    const user = userEvent.setup();
    await renderTimeline();

    const dialog = await openEdit(user, "post-0", "Timeline Post");
    await user.clear(within(dialog).getByLabelText("Title"));
    await user.click(
      within(dialog).getByRole("button", { name: "Save changes" }),
    );
    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "Add a title.",
    );
    expect(backend.contentCalls.updatePost).not.toHaveBeenCalled();
  });
});
