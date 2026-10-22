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
import { HeroBranding } from "../components/ascension/HeroBranding";
import { installDomShims, makeQueryClient, resetInfra } from "./mockInfra";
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
    // Chat left the nav (it is a homepage widget now); MISSION is a route link.
    expect(links.map((a) => a.textContent)).toEqual([
      "MISSION",
      "THE ERECTION",
      "PROFILE",
    ]);
    expect(links.map((a) => a.getAttribute("href"))).toEqual([
      "/mission",
      "/",
      "/profile",
    ]);
    expect(links.map((a) => a.getAttribute("data-testid"))).toEqual([
      "nav-mission",
      "nav-home",
      "nav-profile",
    ]);
    expect(links.map((a) => a.getAttribute("data-ocid"))).toEqual([
      "nav.mission.link",
      "nav.home.link",
      "nav.profile.link",
    ]);
    expect(screen.queryByTestId("nav-chat")).toBeNull();

    // Signed out: no My Claims entry.
    expect(screen.queryByText("My Claims")).toBeNull();

    // Home is current on the default route; Profile is not.
    expect(screen.getByTestId("nav-home")).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(screen.getByTestId("nav-profile")).not.toHaveAttribute(
      "aria-current",
    );

    await user.click(screen.getByTestId("nav-profile"));
    await waitFor(() => expect(window.location.pathname).toBe("/profile"));
    expect(screen.getByTestId("nav-profile")).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(screen.getByTestId("nav-home")).not.toHaveAttribute("aria-current");

    await user.click(screen.getByTestId("nav-mission"));
    await waitFor(() => expect(window.location.pathname).toBe("/mission"));
    expect(screen.getByTestId("nav-mission")).toHaveAttribute(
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
    expect(screen.getByTestId("nav-profile")).not.toHaveAttribute(
      "aria-current",
    );
  });
});

describe("HeroBranding group contract", () => {
  it("keeps the hero texts, test ids and opacity curve for several progress values", () => {
    const { container, rerender } = render(<HeroBranding progress={0} />);
    const root = container.firstElementChild as HTMLElement;

    expect(screen.getByTestId("hero-title")).toHaveAccessibleName(
      "JBBJ: THE ERECTION",
    );
    expect(screen.queryByTestId("hero-slogan")).toBeNull();
    expect(screen.queryByText("HOW HARD R U?")).toBeNull();
    expect(screen.queryByTestId("hero-subtitle")).toBeNull();
    expect(screen.getByTestId("ascend-cue")).toBeInTheDocument();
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
