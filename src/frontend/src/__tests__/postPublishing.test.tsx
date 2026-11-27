import "@testing-library/jest-dom/vitest";
import { PostMediaKind } from "@/backend";
import { QueryClientProvider } from "@tanstack/react-query";
import {
  act,
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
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
import App from "../App";
import { CHALLENGES } from "../lib/ascension/challenges";
import { resetMarketStore } from "../lib/market/marketStore";
import { useSpatialNavStore } from "../lib/ui/spatialNavStore";
import { ADMIN, ALICE, BOB, type FakeBackend } from "./fakeBackend";
import {
  installFakeClient,
  makeFakeClient,
  tokenJson,
} from "./marketTestUtils";
import {
  installDomShims,
  makeQueryClient,
  resetInfra,
  signIn,
} from "./mockInfra";
import { installMatchMedia, resetAscensionStore } from "./testUtils";

vi.mock(
  "@caffeineai/core-infrastructure",
  async () => (await import("./mockInfra")).infraModule,
);

/**
 * Admin-only POST publishing through the real App shell: the CREATE chooser,
 * the /post/new gate, the form (upload / link / MC snapshot / override), and
 * the post showing on the timeline, including after a simulated refresh (the
 * React tree and query cache are rebuilt against the same in-memory backend).
 * Component/integration coverage against FakeBackend; no real canister,
 * object storage, network market feed or browser layout.
 */

let backend: FakeBackend;

beforeAll(() => {
  installMatchMedia(true);
  installDomShims();
});
beforeEach(() => {
  resetAscensionStore();
  backend = resetInfra();
  // Live MC = price 0.05 x supply 8,000,000 = $400,000.
  installFakeClient(
    makeFakeClient({
      token: tokenJson(0.05),
      ledger: { totalSupply: 8_000_000n, decimals: 0 },
    }),
  );
  window.history.replaceState(null, "", "/");
});
afterEach(() => {
  cleanup();
  resetMarketStore();
  useSpatialNavStore.setState({
    section: "jbbj",
    mainSection: "jbbj",
    navigator: null,
  });
});

const ocid = (id: string) =>
  document.querySelector<HTMLElement>(`[data-ocid="${id}"]`);

function renderApp() {
  return render(
    <QueryClientProvider client={makeQueryClient()}>
      <App />
    </QueryClientProvider>,
  );
}

/** Simulated page refresh: drop the tree and cache, keep the backend. */
function refresh() {
  cleanup();
  window.history.replaceState(null, "", "/");
  return renderApp();
}

function signInAdmin() {
  backend.admins.add(ADMIN.toText());
  backend.seedProfile(ADMIN, "the_admin");
  signIn(ADMIN);
}

describe("CREATE chooser -> POST", () => {
  it("opens /post/new from the chooser POST option and shows the form to an admin", async () => {
    signInAdmin();
    const user = userEvent.setup();
    renderApp();

    // CREATE is visible only on the ERECTION tab.
    await user.click(await screen.findByTestId("nav-erection"));
    await user.click(await waitForOcid("nav.create.link"));
    const chooser = await screen.findByRole("dialog");
    await user.click(within(chooser).getByRole("button", { name: "POST" }));

    await waitFor(() => expect(window.location.pathname).toBe("/post/new"));
    expect(await waitForOcid("post.form")).toBeInTheDocument();
    expect(ocid("post.submit.button")).toHaveTextContent("Publish post");
    expect(ocid("post.mc_override.input")).not.toBeNull();
  });

  it("shows a signed-in non-admin an admin-only message and no form", async () => {
    backend.seedProfile(BOB, "bob_watches");
    signIn(BOB);
    window.history.replaceState(null, "", "/post/new");
    renderApp();

    const alert = await waitForOcid("create_post.error_state");
    expect(alert).toHaveTextContent("Admins only");
    expect(ocid("post.form")).toBeNull();
    expect(screen.queryByRole("button", { name: /publish post/i })).toBeNull();
  });

  it("shows a signed-out visitor a sign-in prompt and no form", async () => {
    window.history.replaceState(null, "", "/post/new");
    renderApp();

    expect(
      await screen.findByText(/Admins only\. Sign in with an admin account/),
    ).toBeInTheDocument();
    expect(ocid("post.form")).toBeNull();
    expect(backend.contentCalls.createPost).not.toHaveBeenCalled();
  });
});

async function waitForOcid(id: string): Promise<HTMLElement> {
  await waitFor(() => expect(ocid(id)).not.toBeNull());
  return ocid(id) as HTMLElement;
}

/** Challenges and posts live on the MISSION timeline; open it and return the layer. */
async function openMission(): Promise<HTMLElement> {
  act(() => useSpatialNavStore.getState().setSection("erection"));
  return screen.findByTestId("layer-timeline");
}

/** Accessible names of every timeline marker button (title, kind and market cap). */
function markerNames(): string {
  return Array.from(
    document.querySelectorAll<HTMLElement>(
      '[data-testid^="challenge-marker-"]',
    ),
  )
    .map((el) => el.getAttribute("aria-label") ?? "")
    .join("\n");
}

/** Opens MISSION and returns the timeline marker button whose name contains `title`. */
async function openMissionItem(title: string): Promise<HTMLElement> {
  await openMission();
  return waitFor(() => {
    const el = Array.from(
      document.querySelectorAll<HTMLElement>(
        '[data-testid^="challenge-marker-"]',
      ),
    ).find((b) => (b.getAttribute("aria-label") ?? "").includes(title));
    expect(el).toBeDefined();
    return el as HTMLElement;
  });
}

describe("publishing a post", () => {
  it("validates a missing title and missing media before calling the backend", async () => {
    signInAdmin();
    const user = userEvent.setup();
    window.history.replaceState(null, "", "/post/new");
    renderApp();

    await user.click(await waitForOcid("post.submit.button"));
    expect(await waitForOcid("post.error_state")).toHaveTextContent(
      "Add a title.",
    );
    await user.type(screen.getByLabelText("Title"), "No media");
    await user.click(ocid("post.submit.button") as HTMLElement);
    expect(ocid("post.error_state")).toHaveTextContent(
      "Upload a file or paste a link.",
    );
    expect(backend.contentCalls.createPost).not.toHaveBeenCalled();
  });

  it("publishes an uploaded image at the live MC snapshot, shows it on the timeline and survives a refresh", async () => {
    signInAdmin();
    const user = userEvent.setup();
    window.history.replaceState(null, "", "/post/new");
    renderApp();

    await user.type(await screen.findByLabelText("Title"), "Meme Drop");
    await user.type(
      screen.getByLabelText(/Description/),
      "Fresh from the lab.",
    );
    const file = new File([new Uint8Array([1, 2, 3])], "meme.png", {
      type: "image/png",
    });
    await user.upload(
      document.querySelector<HTMLInputElement>("#post-file") as HTMLElement,
      file,
    );
    expect(await screen.findByAltText("Upload preview")).toBeInTheDocument();
    await waitFor(() =>
      expect(ocid("post.placement.panel")).toHaveTextContent(
        "Will be placed at $400,000 MC",
      ),
    );

    await user.click(ocid("post.submit.button") as HTMLElement);
    await waitFor(() =>
      expect(backend.contentCalls.createPost).toHaveBeenCalledTimes(1),
    );
    const input = backend.contentCalls.createPost.mock.calls[0][0];
    expect(input).toMatchObject({
      title: "Meme Drop",
      description: "Fresh from the lab.",
      mediaKind: PostMediaKind.image,
      mcSnapshot: 400_000n,
    });
    expect(input.media).toBeDefined();
    expect(input.mcOverride).toBeUndefined();

    // Back on the home route; challenges and posts now live in MISSION.
    await waitFor(() => expect(window.location.pathname).toBe("/"));
    expect(screen.queryByTestId("challenge-marker-post-0")).toBeNull();
    await openMission();
    await waitFor(() => expect(markerNames()).toMatch(/Meme Drop.*\$400K/));
    expect(backend.posts.get(0n)?.mc).toBe(400_000n);

    // Refresh: still there, read back from the backend.
    refresh();
    await openMission();
    await waitFor(() => expect(markerNames()).toContain("Meme Drop"));
  });

  it("publishes a pasted YouTube link as an embedded video in the details view", async () => {
    signInAdmin();
    const user = userEvent.setup();
    window.history.replaceState(null, "", "/post/new");
    renderApp();

    await user.type(await screen.findByLabelText("Title"), "Rick");
    await user.type(
      screen.getByLabelText("Or paste a link"),
      "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    );
    await waitFor(() =>
      expect(ocid("post.placement.panel")).toHaveTextContent("$400,000"),
    );
    await user.click(ocid("post.submit.button") as HTMLElement);

    await waitFor(() =>
      expect(backend.contentCalls.createPost).toHaveBeenCalledTimes(1),
    );
    expect(backend.contentCalls.createPost.mock.calls[0][0]).toMatchObject({
      title: "Rick",
      mediaKind: PostMediaKind.embedLink,
      link: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
      mcSnapshot: 400_000n,
    });

    refresh();
    await user.click(await openMissionItem("Rick"));
    const panel = await screen.findByTestId("challenge-details-panel");
    await waitFor(() =>
      expect(
        panel.querySelector('[data-ocid="challenge.media.embed"]'),
      ).not.toBeNull(),
    );
    const frame = panel.querySelector(
      '[data-ocid="challenge.media.embed"]',
    ) as HTMLIFrameElement;
    expect(frame.tagName).toBe("IFRAME");
    expect(frame).toHaveAttribute(
      "src",
      "https://www.youtube.com/embed/dQw4w9WgXcQ",
    );
    expect(panel).toHaveTextContent("$400,000 MC");
  });

  it("places the post at the admin override instead of the snapshot", async () => {
    signInAdmin();
    const user = userEvent.setup();
    window.history.replaceState(null, "", "/post/new");
    renderApp();

    await user.type(await screen.findByLabelText("Title"), "Higher Up");
    await user.type(
      screen.getByLabelText("Or paste a link"),
      "https://example.com/pic.png",
    );
    await user.type(ocid("post.mc_override.input") as HTMLElement, "250000");
    await waitFor(() =>
      expect(ocid("post.placement.panel")).toHaveTextContent(
        "Will be placed at $250,000 MC (override)",
      ),
    );
    await user.click(ocid("post.submit.button") as HTMLElement);

    await waitFor(() =>
      expect(backend.contentCalls.createPost).toHaveBeenCalledTimes(1),
    );
    expect(backend.contentCalls.createPost.mock.calls[0][0]).toMatchObject({
      mediaKind: PostMediaKind.image,
      mcSnapshot: 400_000n,
      mcOverride: 250_000n,
    });
    expect(backend.posts.get(0n)?.mc).toBe(250_000n);

    refresh();
    await user.click(await openMissionItem("Higher Up"));
    const panel = await screen.findByTestId("challenge-details-panel");
    expect(panel).toHaveTextContent("$250,000 MC");
    expect(panel).not.toHaveTextContent("$400,000 MC");
  });

  it("lets the backend refuse a non-admin write and surfaces the error in the form", async () => {
    signInAdmin();
    const user = userEvent.setup();
    window.history.replaceState(null, "", "/post/new");
    renderApp();
    await user.type(await screen.findByLabelText("Title"), "Sneaky");
    await user.type(
      screen.getByLabelText("Or paste a link"),
      "https://example.com/pic.png",
    );
    // Admin rights are revoked server-side after the form was shown.
    backend.admins.delete(ADMIN.toText());
    await user.click(ocid("post.submit.button") as HTMLElement);

    expect(await waitForOcid("post.error_state")).toBeInTheDocument();
    expect(backend.posts.size).toBe(0);
    expect(window.location.pathname).toBe("/post/new");
  });
});

describe("timeline with existing posts", () => {
  it("shows posts beside challenges and milestones", async () => {
    backend.seedProfile(ALICE, "alice_climbs");
    backend.seedPledge(ALICE, "A Challenge", {
      mcTarget: 500_000n,
    });
    backend.seedPost(ALICE, "A Post", { mcSnapshot: 300_000n });
    renderApp();

    await openMission();
    await waitFor(() => {
      expect(markerNames()).toContain("A Post");
      expect(markerNames()).toContain("A Challenge");
    });
    expect(markerNames()).toContain(
      CHALLENGES.find((c) => c.id === "first-light")?.title ?? "First Light",
    );
  });
});
