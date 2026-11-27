import "@testing-library/jest-dom/vitest";
import { QueryClientProvider } from "@tanstack/react-query";
import {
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
import { ALICE } from "./fakeBackend";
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
 * Characterization of the app shell (Layout) that must survive the new CHAT nav
 * item, the /chat route and the fixed bottom-right radio player: the header
 * action cluster (CREATE chooser button, notification bell), the footer credit,
 * the routes that already exist, and the home page staying mounted beside the
 * shell. Deliberately silent about the primary nav's link list and about
 * anything radio- or chat-related. Component/integration coverage with the
 * in-memory FakeBackend; no real auth, audio or network.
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

describe("header action cluster", () => {
  it("shows CREATE (not 'Create Pledge') at every size; its chooser sends CHALLENGE to /pledge/new", async () => {
    const user = userEvent.setup();
    renderApp();
    await screen.findByRole("navigation", { name: "Primary" });

    // CREATE is visible only on the ERECTION tab: absent on the JBBJ landing.
    expect(ocid("nav.create.link")).toBeNull();
    await user.click(screen.getByTestId("nav-erection"));
    await waitFor(() => expect(ocid("nav.create.link")).not.toBeNull());

    // Reconciled: the old "Create Pledge" link is now a CREATE button that
    // opens a chooser. No "hidden below lg" class, so it is reachable on mobile.
    expect(ocid("nav.create_pledge.link")).toBeNull();
    expect(screen.queryByText(/create pledge/i)).toBeNull();
    const create = ocid("nav.create.link");
    expect(create).not.toBeNull();
    expect(create).toHaveTextContent("CREATE");
    expect(create?.tagName).toBe("BUTTON");
    expect(create).toHaveAttribute("aria-haspopup", "dialog");
    for (let el: HTMLElement | null = create; el; el = el.parentElement)
      expect(el.className).not.toMatch(
        /(^|\s)(hidden|lg:hidden|md:hidden)(\s|$)/,
      );

    await user.click(create as HTMLElement);
    const chooser = await screen.findByRole("dialog");
    expect(
      within(chooser).getByText("What are you making?"),
    ).toBeInTheDocument();
    await user.click(
      within(chooser).getByRole("button", { name: "CHALLENGE" }),
    );
    // CHALLENGE opens the mode step: I'M IN, LOAD ME UP, WHO'S HARD ENOUGH?
    expect(
      await within(chooser).findByText("How hard are you?"),
    ).toBeInTheDocument();
    await user.click(within(chooser).getByRole("button", { name: /I'M IN/ }));
    await waitFor(() => expect(window.location.pathname).toBe("/pledge/new"));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    // Primary nav links are not current on the pledge route.
    expect(screen.getByTestId("nav-mission")).not.toHaveAttribute(
      "aria-current",
    );
    expect(screen.getByTestId("nav-erection")).not.toHaveAttribute(
      "aria-current",
    );
  });

  it("shows the notification bell only when signed in, and it opens /notifications", async () => {
    const user = userEvent.setup();
    renderApp();
    await screen.findByRole("navigation", { name: "Primary" });
    expect(screen.queryByTestId("nav-notifications")).toBeNull();

    signIn(ALICE);
    const bell = await screen.findByTestId("nav-notifications");
    expect(bell).toHaveAccessibleName("Notifications, none unread");
    expect(bell.getAttribute("href")).toBe("/notifications");

    await user.click(bell);
    await waitFor(() =>
      expect(window.location.pathname).toBe("/notifications"),
    );
    expect(
      await screen.findByRole("heading", { name: "Notifications" }),
    ).toBeInTheDocument();
    expect(screen.getByTestId("nav-notifications")).toHaveAttribute(
      "aria-current",
      "page",
    );
  });
});

describe("footer credit", () => {
  it("keeps the caffeine.ai credit link with the current year and host attribution", async () => {
    renderApp();
    await screen.findByRole("navigation", { name: "Primary" });

    const credit = screen.getByRole("link", {
      name: new RegExp(`© ${new Date().getFullYear()}\\. Built with love`),
    });
    const href = credit.getAttribute("href") ?? "";
    expect(
      href.startsWith("https://caffeine.ai?utm_source=caffeine-footer"),
    ).toBe(true);
    expect(href).toContain("utm_medium=referral");
    expect(href).toContain(
      `utm_content=${encodeURIComponent(window.location.hostname)}`,
    );
    expect(credit).toHaveAttribute("target", "_blank");
    expect(credit).toHaveAttribute("rel", "noreferrer");
  });
});

describe("existing routes keep rendering inside the shell", () => {
  it("renders the home page at / with the shell header beside it", async () => {
    renderApp();
    expect(await screen.findByTestId("current-mc")).toBeInTheDocument();
    expect(screen.queryByTestId("layer-timeline")).toBeNull();
    expect(screen.getByTestId("nav-mission")).toBeInTheDocument();
    expect(ocid("nav.signin.button")).not.toBeNull();
  });

  it("renders /pledge/new and /profile from direct URLs, and an unknown path falls to not-found while the header stays", async () => {
    window.history.replaceState(null, "", "/pledge/new");
    const first = renderApp();
    await screen.findByRole("navigation", { name: "Primary" });
    expect(screen.queryByTestId("current-mc")).toBeNull();
    expect(screen.getByTestId("nav-mission")).toBeInTheDocument();
    first.unmount();

    window.history.replaceState(null, "", "/profile");
    const second = renderApp();
    expect(
      await screen.findByRole("heading", { name: "Your altitude awaits." }),
    ).toBeInTheDocument();
    second.unmount();

    window.history.replaceState(null, "", "/definitely-not-a-route");
    renderApp();
    await screen.findByTestId("nav-mission");
    expect(screen.queryByTestId("current-mc")).toBeNull();
    expect(screen.getByTestId("nav-mission")).not.toHaveAttribute(
      "aria-current",
    );
  });
});
