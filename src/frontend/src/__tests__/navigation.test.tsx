import "@testing-library/jest-dom/vitest";
import { QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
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
import { ALICE } from "./fakeBackend";
import {
  infraModule,
  installDomShims,
  makeQueryClient,
  resetInfra,
  setNextLogin,
} from "./mockInfra";
import { installMatchMedia, resetAscensionStore } from "./testUtils";

vi.mock(
  "@caffeineai/core-infrastructure",
  async () => (await import("./mockInfra")).infraModule,
);

beforeAll(() => {
  installMatchMedia(true);
  installDomShims();
});
beforeEach(() => {
  resetAscensionStore();
  resetInfra();
});
afterEach(() => cleanup());

const ocid = (id: string) =>
  document.querySelector<HTMLElement>(`[data-ocid="${id}"]`);

describe("navigation journey", () => {
  it("reaches JBBJ and the profile icon (no BOUNTY BOARD), then signs in and claims a public profile", async () => {
    const user = userEvent.setup();
    render(
      <QueryClientProvider client={makeQueryClient()}>
        <App />
      </QueryClientProvider>,
    );

    // Default route renders the ascension experience, not a blank screen.
    expect(await screen.findByTestId("current-mc")).toHaveTextContent("$0");
    // The primary nav is exactly MISSION and ERECTION; the JBBJ tab is gone.
    expect(screen.getByTestId("nav-mission")).toHaveTextContent(/mission/i);
    expect(screen.getByTestId("nav-erection")).toHaveTextContent(/erection/i);
    expect(screen.queryByTestId("nav-jbbj")).toBeNull();
    // Header offers Internet Identity sign-in while signed out.
    expect(ocid("nav.signin.button")).toBeInTheDocument();

    // The Bounty Board is gone from the navigation.
    expect(screen.queryByTestId("nav-bounty-board")).toBeNull();
    expect(screen.getByTestId("nav-profile")).toBeInTheDocument();

    // Profile is no longer a "coming soon" page: signed-out visitors are asked to sign in.
    await user.click(screen.getByTestId("nav-profile"));
    expect(
      await screen.findByRole("heading", { name: "Your altitude awaits." }),
    ).toBeInTheDocument();
    expect(window.location.pathname).toBe("/profile");

    // Sign in with (simulated) Internet Identity.
    setNextLogin(ALICE);
    const signIn = ocid("profile.signin.primary_button");
    expect(signIn).not.toBeNull();
    await user.click(signIn as HTMLElement);
    expect(infraModule.login).toHaveBeenCalledTimes(1);
    // A signed-in user without a profile is sent to profile setup.
    await waitFor(() => expect(window.location.pathname).toBe("/profile/edit"));
    expect(ocid("nav.signin.button")).toBeNull();
    expect(ocid("nav.account.dropdown_menu")).toBeInTheDocument();

    const username = await screen.findByLabelText(/username/i);
    await user.type(username, "alice_climbs");
    await user.type(screen.getByLabelText("Bio"), "Pain is temporary.");
    await user.type(screen.getByLabelText("X"), "@alice");
    expect(
      await screen.findByText("Available. It's yours to claim."),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Claim profile" }));

    // The saved profile is shown at its public URL.
    await waitFor(() =>
      expect(window.location.pathname).toBe("/u/alice_climbs"),
    );
    expect(
      await screen.findByRole("heading", { name: "@alice_climbs" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Pain is temporary.")).toBeInTheDocument();
    expect(screen.getByText("No pledges yet.")).toBeInTheDocument();
    expect(screen.getByText("THE LOAD awaits.")).toBeInTheDocument();
    expect(screen.getByText("No rewards claimed.")).toBeInTheDocument();

    await user.click(screen.getByTestId("nav-mission"));
    await waitFor(() => expect(window.location.pathname).toBe("/mission"));
    expect(screen.getByTestId("spatial-pages")).toHaveAttribute(
      "data-section",
      "mission",
    );
  });
});
