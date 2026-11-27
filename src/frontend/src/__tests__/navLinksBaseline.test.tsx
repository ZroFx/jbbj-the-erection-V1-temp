import "@testing-library/jest-dom/vitest";
import { QueryClientProvider } from "@tanstack/react-query";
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
import App from "../App";
import { HeroBranding } from "../components/ascension/HeroBranding";
import { useSpatialNavStore } from "../lib/ui/spatialNavStore";
import { installDomShims, makeQueryClient, resetInfra } from "./mockInfra";
import {
  installMatchMedia,
  resetAscensionStore,
  resetSpatialNav,
} from "./testUtils";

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
  // The URL is the source of truth for the section, so reset it too: without
  // this, a previous case's /erection URL leaks in and Layout re-syncs
  // mainSection to erection, making the profile toggle return there.
  window.history.replaceState(null, "", "/");
});
afterEach(() => {
  cleanup();
  resetSpatialNav();
});

describe("primary navigation (routes, labels and current-page state)", () => {
  it("keeps the same links, labels, hrefs, test ids and aria-current while navigating", async () => {
    const user = userEvent.setup();
    render(
      <QueryClientProvider client={makeQueryClient()}>
        <App />
      </QueryClientProvider>,
    );

    const nav = await screen.findByRole("navigation", { name: "Primary" });
    const links = Array.from(nav.querySelectorAll("a"));
    // Exactly two main tabs; the profile is an icon button, not a tab.
    expect(links.map((a) => a.textContent)).toEqual(["MISSION", "ERECTION"]);
    expect(links.map((a) => a.getAttribute("href"))).toEqual([
      "/mission",
      "/erection",
    ]);
    expect(links.map((a) => a.getAttribute("data-testid"))).toEqual([
      "nav-mission",
      "nav-erection",
    ]);
    expect(links.map((a) => a.getAttribute("data-ocid"))).toEqual([
      "nav.mission.link",
      "nav.erection.link",
    ]);
    expect(screen.queryByTestId("nav-chat")).toBeNull();
    // The JBBJ tab was removed from the primary navigation.
    expect(screen.queryByTestId("nav-jbbj")).toBeNull();

    // Signed out: no My Claims entry.
    expect(screen.queryByText("My Claims")).toBeNull();

    // The landing route is JBBJ, which is no longer a nav tab, so no tab is current.
    expect(screen.getByTestId("nav-mission")).not.toHaveAttribute(
      "aria-current",
    );
    expect(screen.getByTestId("nav-erection")).not.toHaveAttribute(
      "aria-current",
    );

    await user.click(screen.getByTestId("nav-mission"));
    await waitFor(() => expect(window.location.pathname).toBe("/mission"));
    expect(screen.getByTestId("nav-mission")).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(screen.getByTestId("nav-erection")).not.toHaveAttribute(
      "aria-current",
    );

    await user.click(screen.getByTestId("nav-erection"));
    await waitFor(() => expect(window.location.pathname).toBe("/erection"));
    expect(screen.getByTestId("nav-erection")).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(screen.getByTestId("nav-mission")).not.toHaveAttribute(
      "aria-current",
    );
  });

  it("shows exactly MISSION and ERECTION with the avatar present and no JBBJ tab", async () => {
    render(
      <QueryClientProvider client={makeQueryClient()}>
        <App />
      </QueryClientProvider>,
    );
    const nav = await screen.findByRole("navigation", { name: "Primary" });
    expect(
      Array.from(nav.querySelectorAll("a")).map((a) => a.textContent),
    ).toEqual(["MISSION", "ERECTION"]);
    // The top-right profile/avatar icon is present and outside the nav.
    const profile = screen.getByTestId("nav-profile");
    expect(profile).toBeInTheDocument();
    expect(nav).not.toContainElement(profile);
    // No JBBJ tab anywhere in the header.
    expect(screen.queryByTestId("nav-jbbj")).toBeNull();
    expect(nav.textContent ?? "").not.toMatch(/jbbj/i);
  });

  it("opens the PROFILE panel from the top-right avatar and returns to the landing", async () => {
    const user = userEvent.setup();
    render(
      <QueryClientProvider client={makeQueryClient()}>
        <App />
      </QueryClientProvider>,
    );
    await screen.findByTestId("current-mc");
    const avatar = screen.getByTestId("nav-profile");
    expect(avatar).toHaveAccessibleName("Open profile");

    await user.click(avatar);
    await waitFor(() => expect(window.location.pathname).toBe("/profile"));
    expect(screen.getByTestId("spatial-pages")).toHaveAttribute(
      "data-section",
      "profile",
    );
    expect(screen.getByTestId("spatial-profile")).toHaveAttribute(
      "data-active",
      "true",
    );
    expect(screen.getByTestId("nav-profile")).toHaveAccessibleName(
      "Close profile",
    );

    await user.click(screen.getByTestId("nav-profile"));
    await waitFor(() => expect(window.location.pathname).toBe("/"));
    expect(screen.getByTestId("spatial-pages")).toHaveAttribute(
      "data-section",
      "jbbj",
    );
  });
});

describe("HeroBranding group contract", () => {
  it("keeps the hero texts, test ids and opacity curve for several progress values on non-JBBJ tabs", () => {
    // On the JBBJ tab the scroll fade is ignored (the logo stays visible), so
    // the opacity curve is checked while another tab is current.
    act(() => useSpatialNavStore.getState().setSection("mission"));
    const { container, rerender } = render(<HeroBranding progress={0} />);
    const root = container.firstElementChild as HTMLElement;

    // Hidden tab content is out of the accessibility tree, so check the label.
    expect(screen.getByTestId("hero-title")).toHaveAttribute(
      "aria-label",
      "JBBJ: THE ERECTION",
    );
    expect(screen.queryByTestId("hero-slogan")).toBeNull();
    expect(screen.queryByText("HOW HARD R U?")).toBeNull();
    expect(screen.queryByTestId("hero-subtitle")).toBeNull();
    expect(screen.getByTestId("jbbj-tab")).toBeInTheDocument();
    expect(Number(root.style.opacity)).toBe(1);

    for (const [progress, expected] of [
      [0.01, 0.8],
      [0.0125, 0.75],
      [0.04, 0.2],
      [0.2, 0],
    ] as const) {
      rerender(<HeroBranding progress={progress} />);
      expect(Number(root.style.opacity)).toBeCloseTo(expected, 6);
      // Same elements stay mounted throughout the fade.
      expect(screen.getByTestId("hero-title")).toBeInTheDocument();
      expect(screen.queryByTestId("hero-slogan")).toBeNull();
      expect(screen.queryByTestId("hero-subtitle")).toBeNull();
    }
  });
});
