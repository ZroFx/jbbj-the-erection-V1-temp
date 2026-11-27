import "@testing-library/jest-dom/vitest";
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
import { goToSection } from "../lib/ui/spatialNavStore";
import { ADMIN, ALICE } from "./fakeBackend";
import {
  installDomShims,
  makeQueryClient,
  resetInfra,
  signIn,
} from "./mockInfra";
import {
  installMatchMedia,
  resetAscensionStore,
  resetSpatialNav,
} from "./testUtils";

vi.mock(
  "@caffeineai/core-infrastructure",
  async () => (await import("./mockInfra")).infraModule,
);

/**
 * Component/integration coverage that the Bounty Board surface is gone from the
 * frontend: no nav link, no routes (board, detail, claims, moderation, jury), no
 * bounty markers on the home timeline, and the admin menu keeps only token
 * settings. Runs the real App/router against the in-memory FakeBackend.
 */

beforeAll(() => {
  installMatchMedia(true);
  installDomShims();
});
beforeEach(() => {
  resetAscensionStore();
  resetSpatialNav();
  resetInfra();
  window.history.replaceState(null, "", "/");
});
afterEach(() => {
  cleanup();
  resetSpatialNav();
});

const bountyNodes = () =>
  document.querySelectorAll(
    '[data-ocid*="bounty" i], [data-testid*="bounty" i]',
  );

function renderApp() {
  return render(
    <QueryClientProvider client={makeQueryClient()}>
      <App />
    </QueryClientProvider>,
  );
}

describe("Bounty Board removal", () => {
  it("offers only MISSION and ERECTION in the primary navigation, with no bounty entry anywhere in the header", async () => {
    renderApp();
    const nav = await screen.findByRole("navigation", { name: "Primary" });
    expect(
      within(nav)
        .getAllByRole("link")
        .map((a) => a.textContent),
    ).toEqual(["MISSION", "ERECTION"]);
    expect(within(nav).queryAllByRole("button")).toHaveLength(0);
    expect(screen.queryByTestId("nav-bounty-board")).toBeNull();
    expect(screen.queryByRole("link", { name: /bounty/i })).toBeNull();
    expect(screen.queryByRole("link", { name: /claims/i })).toBeNull();
    expect(bountyNodes()).toHaveLength(0);
  });

  it("renders the ERECTION timeline without bounty markers even when the backend holds bounties", async () => {
    const backend = resetInfra();
    backend.seedProfile(ALICE, "alice_climbs");
    backend.seedBounty(ALICE, "Ghost Pepper", { load: 5_000n });
    renderApp();
    expect(await screen.findByTestId("current-mc")).toBeInTheDocument();
    act(() => goToSection("erection"));
    expect(await screen.findByTestId("layer-timeline")).toBeInTheDocument();
    await waitFor(() => expect(bountyNodes()).toHaveLength(0));
    expect(screen.queryByText("Ghost Pepper")).toBeNull();
  });

  it("registers no route for the board, bounty detail/edit/new, claims, moderation or jury pages", async () => {
    renderApp();
    expect(await screen.findByTestId("current-mc")).toBeInTheDocument();

    for (const path of [
      "/bounty-board",
      "/bounty/new",
      "/bounty/1",
      "/bounty/1/edit",
      "/claims",
      "/admin/moderation",
      "/admin/jury",
    ]) {
      act(() => {
        window.history.pushState({}, "", path);
        window.dispatchEvent(new PopStateEvent("popstate"));
      });
      // The home page is replaced by the router's not-found state, never by a bounty page.
      await waitFor(() =>
        expect(screen.queryByTestId("current-mc")).toBeNull(),
      );
      expect(bountyNodes(), path).toHaveLength(0);
      expect(screen.queryByTestId("board-search"), path).toBeNull();
      expect(screen.queryByTestId("filter-biggest"), path).toBeNull();
      expect(document.querySelector('[data-ocid^="claims"]'), path).toBeNull();
      expect(
        document.querySelector('[data-ocid^="admin_moderation"]'),
        path,
      ).toBeNull();
      expect(
        document.querySelector('[data-ocid^="admin_jury"]'),
        path,
      ).toBeNull();
      // The shared header remains.
      expect(screen.getByTestId("nav-mission")).toBeInTheDocument();
    }

    act(() => {
      window.history.pushState({}, "", "/");
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    expect(await screen.findByTestId("current-mc")).toBeInTheDocument();
  });

  it("keeps only Token settings and Radio approvals in the admin menu (no moderation or jury)", async () => {
    const user = userEvent.setup();
    const backend = resetInfra();
    backend.admins.add(ADMIN.toText());
    signIn(ADMIN);
    renderApp();

    const trigger = await screen.findByTestId("nav-admin");
    await user.click(trigger);
    const items = await screen.findAllByRole("menuitem");
    expect(items.map((i) => i.textContent?.trim())).toEqual([
      "Token settings",
      "Radio approvals",
    ]);
    expect(screen.queryByText(/moderation/i)).toBeNull();
    expect(screen.queryByText(/jury/i)).toBeNull();
  });
});
