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
  it("keeps The Erection and Profile with their hrefs, test ids and current-page state, and no Bounty entry", async () => {
    const user = userEvent.setup();
    render(
      <QueryClientProvider client={makeQueryClient()}>
        <App />
      </QueryClientProvider>,
    );

    const nav = await screen.findByRole("navigation", { name: "Primary" });
    const home = screen.getByTestId("nav-home");
    const profile = screen.getByTestId("nav-profile");
    expect(nav).toContainElement(home);
    expect(nav).toContainElement(profile);
    expect(home).toHaveTextContent("THE ERECTION");
    expect(home).toHaveAttribute("href", "/");
    expect(home).toHaveAttribute("data-ocid", "nav.home.link");
    expect(profile).toHaveTextContent("PROFILE");
    expect(profile).toHaveAttribute("href", "/profile");
    expect(profile).toHaveAttribute("data-ocid", "nav.profile.link");

    expect(nav.textContent ?? "").not.toMatch(/bounty/i);
    expect(screen.queryByText("My Claims")).toBeNull();

    expect(home).toHaveAttribute("aria-current", "page");
    expect(profile).not.toHaveAttribute("aria-current");

    await user.click(profile);
    await waitFor(() => expect(window.location.pathname).toBe("/profile"));
    expect(screen.getByTestId("nav-profile")).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(screen.getByTestId("nav-home")).not.toHaveAttribute("aria-current");

    await user.click(screen.getByTestId("nav-home"));
    await waitFor(() => expect(window.location.pathname).toBe("/"));
    expect(screen.getByTestId("nav-home")).toHaveAttribute(
      "aria-current",
      "page",
    );
  });
});
