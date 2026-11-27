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
import { useChatDrawerStore } from "../lib/chat/chatDrawerStore";
import { useDialogStore } from "../lib/ui/dialogStore";
import { ALICE, BOB, type FakeBackend } from "./fakeBackend";
import {
  infraModule,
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
 * Component/integration coverage of the app shell against the in-memory
 * FakeBackend: the three-item nav, the Mission and Token dialogs (from the nav
 * and from the clickable logo zones), the homepage-only ChatDrawer with its
 * guest login prompt, and the removed /chat route.
 */

let backend: FakeBackend;

beforeAll(() => {
  installMatchMedia(true);
  installDomShims();
});
beforeEach(() => {
  localStorage.clear();
  resetAscensionStore();
  backend = resetInfra();
  backend.seedProfile(ALICE, "alice_climbs");
  backend.seedProfile(BOB, "bob_bounces");
  useDialogStore.setState({ missionOpen: false, tokenOpen: false });
  useChatDrawerStore.getState().setOpen(false);
  window.history.replaceState(null, "", "/");
});
afterEach(() => cleanup());

function renderApp() {
  return render(
    <QueryClientProvider client={makeQueryClient()}>
      <App />
    </QueryClientProvider>,
  );
}

function goTo(path: string) {
  act(() => {
    window.history.pushState({}, "", path);
    window.dispatchEvent(new PopStateEvent("popstate"));
  });
}

describe("primary navigation", () => {
  it("is exactly MISSION (/mission) | ERECTION (/erection), in that order, all real links", async () => {
    renderApp();
    const nav = await screen.findByRole("navigation", { name: "Primary" });
    const items = Array.from(nav.querySelectorAll("a, button"));
    expect(items.map((el) => el.textContent)).toEqual(["MISSION", "ERECTION"]);
    expect(items.map((el) => el.tagName)).toEqual(["A", "A"]);
    expect(items[0]).toHaveAttribute("href", "/mission");
    expect(items[1]).toHaveAttribute("href", "/erection");
    expect(within(nav).queryByText(/chat/i)).toBeNull();
    // The JBBJ tab was removed; the avatar stays outside the nav.
    expect(within(nav).queryByTestId("nav-jbbj")).toBeNull();
    expect(screen.getByTestId("nav-profile")).toBeInTheDocument();
  });

  it("switches to the MISSION explainer panel from JBBJ with no popup, and back to JBBJ", async () => {
    const user = userEvent.setup();
    renderApp();
    await screen.findByTestId("current-mc");
    expect(screen.queryByTestId("mission-dialog")).toBeNull();
    expect(screen.getByTestId("spatial-pages")).toHaveAttribute(
      "data-section",
      "jbbj",
    );

    await user.click(screen.getByTestId("nav-mission"));
    await waitFor(() => expect(window.location.pathname).toBe("/mission"));
    expect(screen.getByTestId("spatial-pages")).toHaveAttribute(
      "data-section",
      "mission",
    );
    const mission = screen.getByTestId("spatial-mission");
    expect(mission).toHaveAttribute("data-active", "true");
    // The MISSION panel is the explainer copy, not the race section.
    expect(
      within(mission).getByText("WELCOME TO THE ERECTION."),
    ).toBeInTheDocument();
    expect(within(mission).getByText("HOW HARD R U?")).toBeInTheDocument();
    expect(screen.getByTestId("nav-mission")).toHaveAttribute(
      "aria-current",
      "page",
    );
    // No popup: the dialog never opens, its store flag stays false.
    expect(screen.queryByTestId("mission-dialog")).toBeNull();
    expect(useDialogStore.getState().missionOpen).toBe(false);

    await user.click(screen.getByTestId("nav-erection"));
    await waitFor(() => expect(window.location.pathname).toBe("/erection"));
    expect(screen.getByTestId("spatial-pages")).toHaveAttribute(
      "data-section",
      "erection",
    );
    expect(screen.getByTestId("spatial-mission")).toHaveAttribute(
      "data-active",
      "false",
    );
  });

  it("keeps the profile overlay as a real route and returns to JBBJ from it", async () => {
    const user = userEvent.setup();
    renderApp();
    await screen.findByTestId("current-mc");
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

describe("clickable logo zones in the running app", () => {
  it("JBBJ keeps the user on the JBBJ tab and opens no token dialog", async () => {
    const user = userEvent.setup();
    renderApp();
    await user.click(await screen.findByTestId("hover-zone-jbbj"));
    expect(screen.queryByTestId("token-info-dialog")).toBeNull();
    expect(window.location.pathname).toBe("/");
    expect(screen.getByTestId("spatial-pages")).toHaveAttribute(
      "data-section",
      "jbbj",
    );
  });

  it("ERECTION navigates to the Erection tab", async () => {
    const user = userEvent.setup();
    renderApp();
    await user.click(await screen.findByTestId("hover-zone-erection"));
    await waitFor(() => expect(window.location.pathname).toBe("/erection"));
    expect(screen.getByTestId("spatial-pages")).toHaveAttribute(
      "data-section",
      "erection",
    );
  });

  it("MISSION navigates to the Mission section instead of opening a popup", async () => {
    const user = userEvent.setup();
    renderApp();
    await user.click(await screen.findByTestId("hover-zone-mission"));
    await waitFor(() => expect(window.location.pathname).toBe("/mission"));
    expect(screen.getByTestId("spatial-pages")).toHaveAttribute(
      "data-section",
      "mission",
    );
    expect(screen.queryByTestId("mission-dialog")).toBeNull();
    expect(screen.queryByTestId("token-info-dialog")).toBeNull();
    expect(useDialogStore.getState().missionOpen).toBe(false);
  });

  it("is reachable from the keyboard (Enter on ERECTION goes to the Erection tab)", async () => {
    const user = userEvent.setup();
    renderApp();
    const zone = await screen.findByTestId("hover-zone-erection");
    zone.focus();
    await user.keyboard("{Enter}");
    await waitFor(() => expect(window.location.pathname).toBe("/erection"));
  });
});

describe("homepage chat drawer", () => {
  const drawer = () => screen.queryByTestId("chat-drawer");
  const store = () => useChatDrawerStore.getState();

  /** The panel is always mounted; it is only revealed once the drawer spring moves. */
  async function openDrawer(user: ReturnType<typeof userEvent.setup>) {
    await user.click(await screen.findByTestId("chat-drawer-tab"));
    const panel = await screen.findByTestId("chat-drawer-panel");
    await waitFor(() => expect(panel.style.visibility).toBe("visible"));
    return panel;
  }

  it("is closed by default on the home route and opens and closes from the CHAT tab", async () => {
    const user = userEvent.setup();
    renderApp();
    await screen.findByTestId("current-mc");
    expect(drawer()).not.toBeNull();
    expect(drawer()).toHaveAttribute("data-open", "false");
    const tab = screen.getByTestId("chat-drawer-tab");
    expect(tab).toHaveTextContent("CHAT");
    expect(tab).toHaveAttribute("aria-expanded", "false");
    expect(tab).toHaveAccessibleName("Open chat");

    const panel = await openDrawer(user);
    expect(store().open).toBe(true);
    expect(drawer()).toHaveAttribute("data-open", "true");
    expect(panel).toHaveAttribute("aria-label", "General chat");
    expect(screen.getByTestId("chat-drawer-tab")).toHaveAttribute(
      "aria-expanded",
      "true",
    );

    await user.click(screen.getByTestId("chat-drawer-close"));
    expect(store().open).toBe(false);
    expect(drawer()).toHaveAttribute("data-open", "false");
    expect(screen.getByTestId("chat-drawer-tab")).toHaveAttribute(
      "aria-expanded",
      "false",
    );
  });

  it("closes on Escape from inside the drawer", async () => {
    const user = userEvent.setup();
    renderApp();
    await openDrawer(user);
    // Escape is handled by the drawer, so focus has to be inside it.
    screen.getByTestId("chat-drawer-close").focus();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(store().open).toBe(false));
    expect(drawer()).toHaveAttribute("data-open", "false");
  });

  it("shows guests the general messages and a LOGIN TO CHAT button instead of a composer", async () => {
    const user = userEvent.setup();
    backend.seedChatMessage("general", BOB, "gm from the drawer");
    renderApp();
    const panel = await openDrawer(user);

    expect(
      await within(panel).findByText("gm from the drawer"),
    ).toBeInTheDocument();
    expect(within(panel).queryByRole("textbox")).toBeNull();
    const login = within(panel).getByRole("button", { name: "LOGIN TO CHAT" });
    expect(login).toBeEnabled();
    await user.click(login);
    expect(infraModule.login).toHaveBeenCalledTimes(1);
  });

  it("lets a signed-in user with a profile post to the general channel from the drawer", async () => {
    const user = userEvent.setup();
    signIn(ALICE);
    renderApp();
    const panel = await openDrawer(user);
    const box = await within(panel).findByRole("textbox");
    await user.type(box, "hello from the drawer");
    await user.click(within(panel).getByRole("button", { name: /send/i }));
    await waitFor(() =>
      expect(backend.chatCalls.postChatMessage).toHaveBeenCalledWith(
        "general",
        "hello from the drawer",
      ),
    );
    expect(
      within(panel).queryByRole("button", { name: "LOGIN TO CHAT" }),
    ).toBeNull();
  });

  it("no longer mounts the floating chat widget", async () => {
    renderApp();
    await screen.findByTestId("current-mc");
    expect(screen.queryByTestId("chat-widget")).toBeNull();
    expect(screen.queryByTestId("chat-widget-toggle")).toBeNull();
    expect(localStorage.getItem("jbbj.chatWidget.v1")).toBeNull();
  });

  it("stays mounted, open and un-duplicated across MISSION, ERECTION and the profile overlay, but not on other routes", async () => {
    const user = userEvent.setup();
    renderApp();
    await openDrawer(user);
    for (const id of ["nav-mission", "nav-profile", "nav-erection"]) {
      await user.click(screen.getByTestId(id));
      await waitFor(() =>
        expect(screen.getAllByTestId("chat-drawer")).toHaveLength(1),
      );
      expect(store().open).toBe(true);
    }
    goTo("/profile/edit");
    await waitFor(() => expect(drawer()).toBeNull());
    goTo("/");
    expect(await screen.findByTestId("chat-drawer")).toBeInTheDocument();
  });

  it("no longer has a /chat page or route", async () => {
    renderApp();
    await screen.findByTestId("current-mc");
    goTo("/chat");
    await waitFor(() => expect(screen.queryByTestId("current-mc")).toBeNull());
    expect(drawer()).toBeNull();
    expect(document.querySelector('[data-ocid="chat.panel"]')).toBeNull();
    expect(
      screen.queryByRole("heading", { name: /community chat/i }),
    ).toBeNull();
    expect(screen.queryByRole("link", { name: /^chat$/i })).toBeNull();
    // The shared header remains.
    expect(screen.getByTestId("nav-mission")).toBeInTheDocument();
  });
});
