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
import { installDomShims, makeQueryClient, resetInfra } from "./mockInfra";
import { installMatchMedia, resetAscensionStore } from "./testUtils";

/**
 * The nav links that must survive the nav rework (MISSION | THE ERECTION |
 * PROFILE). Order, the total number of links, the Chat tab and the new Mission
 * entry are intentionally NOT asserted here.
 */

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

describe("surviving primary navigation links", () => {
  it("keeps MISSION and ERECTION with their routes, test ids and current state, and no Bounty entry", async () => {
    const user = userEvent.setup();
    render(
      <QueryClientProvider client={makeQueryClient()}>
        <App />
      </QueryClientProvider>,
    );

    const nav = await screen.findByRole("navigation", { name: "Primary" });
    const mission = screen.getByTestId("nav-mission");
    const erection = screen.getByTestId("nav-erection");
    const profile = screen.getByTestId("nav-profile");
    expect(nav).toContainElement(mission);
    expect(nav).toContainElement(erection);
    // The profile is an icon button outside the primary tabs.
    expect(nav).not.toContainElement(profile);
    expect(profile.tagName).toBe("BUTTON");
    expect(mission).toHaveTextContent("MISSION");
    expect(mission).toHaveAttribute("href", "/mission");
    expect(erection).toHaveTextContent("ERECTION");
    expect(erection).toHaveAttribute("href", "/erection");
    expect(profile).toHaveAttribute("data-ocid", "nav.profile.button");
    expect(profile).toHaveAccessibleName("Open profile");

    expect(nav.textContent ?? "").not.toMatch(/bounty/i);
    expect(screen.queryByText("My Claims")).toBeNull();

    // The landing route is JBBJ, which is no longer a nav tab.
    expect(screen.queryByTestId("nav-jbbj")).toBeNull();
    expect(mission).not.toHaveAttribute("aria-current");

    await user.click(profile);
    await waitFor(() => expect(window.location.pathname).toBe("/profile"));
    expect(screen.getByTestId("nav-profile")).toHaveAccessibleName(
      "Close profile",
    );

    await user.click(screen.getByTestId("nav-profile"));
    await waitFor(() => expect(window.location.pathname).toBe("/"));

    await user.click(screen.getByTestId("nav-erection"));
    await waitFor(() => expect(window.location.pathname).toBe("/erection"));
    expect(screen.getByTestId("nav-erection")).toHaveAttribute(
      "aria-current",
      "page",
    );
  });
});
