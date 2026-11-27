import "@testing-library/jest-dom/vitest";
import { act, cleanup, screen, waitFor } from "@testing-library/react";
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
import { useSpatialNavStore } from "../lib/ui/spatialNavStore";
import AscensionPage from "../pages/Ascension";
import ChallengePage from "../pages/Challenge";
import CreatePledgePage from "../pages/CreatePledge";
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

let backend: FakeBackend;

beforeAll(() => {
  installMatchMedia(true);
  installDomShims();
});
beforeEach(() => {
  resetAscensionStore();
  backend = resetInfra();
});
afterEach(() => cleanup());

const ocid = (id: string) =>
  document.querySelector<HTMLElement>(`[data-ocid="${id}"]`);

function renderCreate() {
  return renderWithRouter(CreatePledgePage, {
    path: "/pledge/new",
    routes: [
      { path: "/", component: AscensionPage },
      { path: "/challenge/$id", component: ChallengePage },
      { path: "/profile/edit", component: () => <p>edit</p> },
      { path: "/u/$username", component: () => <p>profile</p> },
    ],
  });
}

describe("create pledge", () => {
  it("asks guests to sign in and profile-less users to set up a profile", async () => {
    renderCreate();
    expect(
      await screen.findByText("Sign in to start a challenge."),
    ).toBeInTheDocument();
    cleanup();

    signIn(BOB);
    renderCreate();
    expect(
      await screen.findByText("Who's making the promise?"),
    ).toBeInTheDocument();
    expect(backend.calls.createPledge).not.toHaveBeenCalled();
  });

  it("validates required fields before calling the backend", async () => {
    backend.seedProfile(ALICE, "alice_climbs");
    signIn(ALICE);
    const user = userEvent.setup();
    renderCreate();
    await user.click(
      await screen.findByRole("button", { name: /put it on the line/i }),
    );
    expect(screen.getByText("Give your pledge a title.")).toBeInTheDocument();
    expect(screen.getByText("Describe what you'll do.")).toBeInTheDocument();
    expect(screen.getByText("Say what counts as proof.")).toBeInTheDocument();
    expect(backend.calls.createPledge).not.toHaveBeenCalled();
  });

  it("creates a $500K pledge, opens its challenge page, and lists it in MISSION at $500K", async () => {
    backend.seedProfile(ALICE, "alice_climbs");
    signIn(ALICE);
    const user = userEvent.setup();
    const { router } = renderCreate();

    await user.type(await screen.findByLabelText("Title"), "Half a Million");
    await user.type(
      screen.getByLabelText("Description"),
      "Shave my head live.",
    );
    await user.click(screen.getByRole("button", { name: "$500K" }));
    await user.click(screen.getByRole("button", { name: "7 days" }));
    await user.type(
      screen.getByLabelText("Proof requirements"),
      "Unedited video.",
    );
    await user.type(screen.getByLabelText(/seed the load/i), "2500");
    await user.click(
      screen.getByRole("button", { name: /put it on the line/i }),
    );

    await waitFor(() => expect(backend.calls.createPledge).toHaveBeenCalled());
    const input = backend.calls.createPledge.mock.calls[0][0];
    expect(input).toMatchObject({
      title: "Half a Million",
      description: "Shave my head live.",
      mcTarget: 500_000n,
      proofRequirements: "Unedited video.",
      initialPool: 2_500n,
    });
    const sevenDaysNs = BigInt(7 * 86_400_000) * 1_000_000n;
    const nowNs = BigInt(Date.now()) * 1_000_000n;
    expect(input.deadline > nowNs + sevenDaysNs - 60_000_000_000n).toBe(true);

    await waitFor(() =>
      expect(router.state.location.pathname).toBe("/challenge/1"),
    );
    expect(
      await screen.findByRole("heading", { name: /Half a Million/ }),
    ).toBeInTheDocument();
    expect(ocid("challenge.load.panel")).toHaveTextContent("2,500");

    await act(async () => {
      await router.navigate({ to: "/" });
    });
    // Challenges now live on the ERECTION tab, not on the default JBBJ tab.
    expect(screen.queryByTestId("challenge-marker-pledge-1")).toBeNull();
    act(() => useSpatialNavStore.getState().setSection("erection"));
    try {
      const marker = await screen.findByTestId("challenge-marker-pledge-1");
      expect(marker).toHaveAccessibleName(/Half a Million/);
      expect(marker).toHaveAccessibleName(/\$500K/);
    } finally {
      act(() => useSpatialNavStore.getState().setSection("jbbj"));
    }
  });

  it("submits an Immediate pledge without a market-cap target", async () => {
    backend.seedProfile(ALICE, "alice_climbs");
    signIn(ALICE);
    const user = userEvent.setup();
    renderCreate();
    await user.type(await screen.findByLabelText("Title"), "Right Now");
    await user.type(screen.getByLabelText("Description"), "Today.");
    await user.click(screen.getByRole("button", { name: "Immediate" }));
    await user.type(screen.getByLabelText("Proof requirements"), "Photo.");
    await user.click(
      screen.getByRole("button", { name: /put it on the line/i }),
    );
    await waitFor(() => expect(backend.calls.createPledge).toHaveBeenCalled());
    const input = backend.calls.createPledge.mock.calls[0][0];
    expect(input.mcTarget).toBeUndefined();
    expect(input.initialPool).toBe(0n);
  });
});
