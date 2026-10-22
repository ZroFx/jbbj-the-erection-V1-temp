import "@testing-library/jest-dom/vitest";
import { PledgeStatus } from "@/backend";
import { cleanup, screen, waitFor } from "@testing-library/react";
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
import ProfilePage from "../pages/Profile";
import ProfileEditPage from "../pages/ProfileEdit";
import PublicProfilePage from "../pages/PublicProfile";
import { ALICE, BOB, type FakeBackend } from "./fakeBackend";
import {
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

beforeAll(() => {
  installMatchMedia(true);
  installDomShims();
});
beforeEach(() => {
  backend = resetInfra();
});
afterEach(() => cleanup());

const routes = [
  { path: "/", component: () => <p>home</p> },
  { path: "/profile/edit", component: ProfileEditPage },
  { path: "/u/$username", component: PublicProfilePage },
  { path: "/challenge/$id", component: () => <p>challenge</p> },
];

describe("profiles", () => {
  it("public /u/$username lists created, completed, contributions and demo rewards", async () => {
    backend.seedProfile(ALICE, "alice_climbs", "Pain is temporary.");
    backend.seedProfile(BOB, "bob_backs");
    const open = backend.seedPledge(ALICE, "Open Climb", {
      mcTarget: 500_000n,
    });
    backend.seedPledge(ALICE, "Finished Climb", {
      mcTarget: 100_000n,
      status: PledgeStatus.completed,
      pool: 4_000n,
    });
    backend.caller = BOB;
    await backend.contributeToPledge(open, 1_000n);
    backend.caller = null;

    renderWithRouter(PublicProfilePage, {
      path: "/u/$username",
      url: "/u/alice_climbs",
      routes: routes.filter((r) => r.path !== "/u/$username"),
    });
    expect(
      await screen.findByRole("heading", { name: "@alice_climbs" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Pain is temporary.")).toBeInTheDocument();
    expect(screen.getAllByText("Open Climb").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Finished Climb").length).toBeGreaterThan(0);
    // The Bounties section was removed along with the Bounty Board.
    expect(screen.queryByRole("heading", { name: "Bounties" })).toBeNull();
    // Alice herself has not contributed; rewards come from the completed LOAD.
    expect(screen.getByText("THE LOAD awaits.")).toBeInTheDocument();
    const rewards = document.querySelector(
      '[data-ocid="public_profile.rewards.total"]',
    );
    expect(rewards).toHaveTextContent("4,000");
    // Visitors get no edit control on someone else's profile.
    expect(
      document.querySelector('[data-ocid="public_profile.edit_button"]'),
    ).toBeNull();
  });

  it("shows a not-found state for an unclaimed username", async () => {
    renderWithRouter(PublicProfilePage, {
      path: "/u/$username",
      url: "/u/nobody_here",
      routes: routes.filter((r) => r.path !== "/u/$username"),
    });
    expect(
      await screen.findByRole("heading", { name: "@nobody_here" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/No one has claimed this name/),
    ).toBeInTheDocument();
  });

  it("/profile shows the signed-in user's own record with an edit link and contributions", async () => {
    backend.seedProfile(ALICE, "alice_climbs");
    backend.seedProfile(BOB, "bob_backs");
    const id = backend.seedPledge(ALICE, "Open Climb", { mcTarget: 500_000n });
    backend.caller = BOB;
    await backend.contributeToPledge(id, 1_000n);
    signIn(BOB);

    renderWithRouter(ProfilePage, { path: "/profile", routes });
    expect(
      await screen.findByRole("heading", { name: "@bob_backs" }),
    ).toBeInTheDocument();
    expect(screen.getByText("No pledges yet.")).toBeInTheDocument();
    expect(screen.getByText("+1,000 JBBJ")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /edit profile/i })).toHaveAttribute(
      "href",
      "/profile/edit",
    );
  });

  it("rejects a username already claimed by someone else (case-insensitive) and keeps your own", async () => {
    backend.seedProfile(ALICE, "alice_climbs");
    backend.seedProfile(BOB, "bob_backs", "old bio");
    signIn(BOB);
    const user = userEvent.setup();
    const { router } = renderWithRouter(ProfileEditPage, {
      path: "/profile/edit",
      routes: routes.filter((r) => r.path !== "/profile/edit"),
    });

    const username = await screen.findByLabelText(/username/i);
    expect(username).toHaveValue("bob_backs");
    expect(
      screen.getByText("This is your current username."),
    ).toBeInTheDocument();

    await user.clear(username);
    await user.type(username, "ALICE_climbs");
    expect(
      await screen.findByText("Already claimed. Try another."),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save profile" })).toBeDisabled();

    await user.clear(username);
    await user.type(username, "a!");
    expect(
      screen.getByText("Use 3–20 letters, digits or underscores only."),
    ).toBeInTheDocument();

    await user.clear(username);
    await user.type(username, "bob_backs");
    const bio = screen.getByLabelText("Bio");
    await user.clear(bio);
    await user.type(bio, "new bio");
    await user.click(screen.getByRole("button", { name: "Save profile" }));
    await waitFor(() =>
      expect(router.state.location.pathname).toBe("/u/bob_backs"),
    );
    expect(backend.profiles.get(BOB.toText())?.bio).toBe("new bio");
  });

  it("uploads an avatar image with the profile", async () => {
    signIn(ALICE);
    const user = userEvent.setup();
    renderWithRouter(ProfileEditPage, {
      path: "/profile/edit",
      routes: routes.filter((r) => r.path !== "/profile/edit"),
    });
    await user.type(await screen.findByLabelText(/username/i), "alice_climbs");
    const fileInput =
      document.querySelector<HTMLInputElement>('input[type="file"]');
    expect(fileInput).not.toBeNull();
    await user.upload(
      fileInput as HTMLInputElement,
      new File([new Uint8Array([9, 9])], "me.png", { type: "image/png" }),
    );
    await screen.findByText("Available. It's yours to claim.");
    await user.click(screen.getByRole("button", { name: "Claim profile" }));
    await waitFor(() =>
      expect(backend.calls.saveCallerProfile).toHaveBeenCalled(),
    );
    const input = backend.calls.saveCallerProfile.mock.calls[0][0];
    expect(input.username).toBe("alice_climbs");
    expect(input.avatar).toBeDefined();
  });
});
