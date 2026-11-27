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

/**
 * Characterization of behavior that must survive the Bounty Board removal and
 * the sign-in error-message change: the Home and Profile entries of the primary
 * navigation, the signed-out profile prompt, and the successful sign-in/out
 * path through the header control. Deliberately silent about the Bounty Board
 * link/route and about any login-failure message. Component/integration
 * coverage with a simulated Internet Identity; no real auth or backend.
 */

beforeAll(() => {
  installMatchMedia(true);
  installDomShims();
});
beforeEach(() => {
  resetAscensionStore();
  resetInfra();
  window.history.replaceState(null, "", "/");
});
afterEach(() => cleanup());

const ocid = (id: string) =>
  document.querySelector<HTMLElement>(`[data-ocid="${id}"]`);

function renderApp() {
  return render(
    <QueryClientProvider client={makeQueryClient()}>
      <App />
    </QueryClientProvider>,
  );
}

describe("primary navigation keeps the two tabs and the profile icon", () => {
  it("offers MISSION and ERECTION in the nav and the profile icon (/profile) outside it, and marks the current page", async () => {
    const user = userEvent.setup();
    renderApp();

    const nav = await screen.findByRole("navigation", { name: "Primary" });
    const mission = nav.querySelector<HTMLAnchorElement>(
      '[data-testid="nav-mission"]',
    );
    const erection = nav.querySelector<HTMLAnchorElement>(
      '[data-testid="nav-erection"]',
    );
    const profile = screen.getByTestId("nav-profile");
    expect(mission).not.toBeNull();
    expect(erection).not.toBeNull();
    expect(nav).not.toContainElement(profile);
    expect(mission).toHaveTextContent("MISSION");
    expect(mission?.getAttribute("href")).toBe("/mission");
    expect(mission?.getAttribute("data-ocid")).toBe("nav.mission.link");
    expect(erection).toHaveTextContent("ERECTION");
    expect(erection?.getAttribute("href")).toBe("/erection");
    // The JBBJ tab was removed from the primary navigation.
    expect(nav.querySelector('[data-testid="nav-jbbj"]')).toBeNull();
    expect(profile.getAttribute("data-ocid")).toBe("nav.profile.button");

    // The landing route is JBBJ, but no nav tab is current there.
    expect(mission).not.toHaveAttribute("aria-current");
    expect(erection).not.toHaveAttribute("aria-current");

    await user.click(screen.getByTestId("nav-profile"));
    await waitFor(() => expect(window.location.pathname).toBe("/profile"));
    expect(screen.getByTestId("nav-profile")).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    await user.click(screen.getByTestId("nav-profile"));
    await waitFor(() => expect(window.location.pathname).toBe("/"));
    expect(await screen.findByTestId("current-mc")).toBeInTheDocument();
  });
});

describe("profile icon on every main tab", () => {
  it("stays visible on MISSION and ERECTION and opens /profile from each", async () => {
    const user = userEvent.setup();
    renderApp();
    await screen.findByRole("navigation", { name: "Primary" });

    const tabs = [
      ["nav-mission", "/mission"],
      ["nav-erection", "/erection"],
    ] as const;
    for (const [tab, path] of tabs) {
      await user.click(screen.getByTestId(tab));
      await waitFor(() => expect(window.location.pathname).toBe(path));
      const profile = screen.getByTestId("nav-profile");
      expect(profile).toBeVisible();
      expect(profile).toHaveAccessibleName("Open profile");

      await user.click(profile);
      await waitFor(() => expect(window.location.pathname).toBe("/profile"));
    }
  });
});

describe("sign-in through the header control", () => {
  it("asks signed-out visitors to sign in on /profile", async () => {
    const user = userEvent.setup();
    renderApp();
    await user.click(await screen.findByTestId("nav-profile"));
    expect(
      await screen.findByRole("heading", { name: "Your altitude awaits." }),
    ).toBeInTheDocument();
    expect(ocid("profile.signin.primary_button")).not.toBeNull();
  });

  it("calls login once from the header button, swaps it for the account menu, and signs out again", async () => {
    const user = userEvent.setup();
    setNextLogin(ALICE);
    renderApp();

    const signIn = await waitFor(() => {
      const el = ocid("nav.signin.button");
      expect(el).not.toBeNull();
      return el as HTMLElement;
    });
    expect(signIn).toHaveAccessibleName("Sign in");
    expect(signIn).toBeEnabled();

    await user.click(signIn);
    expect(infraModule.login).toHaveBeenCalledTimes(1);
    await waitFor(() =>
      expect(ocid("nav.account.dropdown_menu")).toBeInTheDocument(),
    );
    expect(ocid("nav.signin.button")).toBeNull();

    await user.click(ocid("nav.account.dropdown_menu") as HTMLElement);
    await user.click(
      await waitFor(() => {
        const el = ocid("nav.account.signout.button");
        expect(el).not.toBeNull();
        return el as HTMLElement;
      }),
    );
    expect(infraModule.clear).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(ocid("nav.signin.button")).toBeInTheDocument());
    expect(ocid("nav.account.dropdown_menu")).toBeNull();
  });
});
