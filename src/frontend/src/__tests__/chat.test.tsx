import "@testing-library/jest-dom/vitest";
import { ChatError } from "@/backend";
import { ChatPanel } from "@/components/chat/ChatPanel";
import { act, cleanup, screen, waitFor, within } from "@testing-library/react";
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
import { ADMIN, ALICE, BOB, type FakeBackend } from "./fakeBackend";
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
  backend.seedProfile(ALICE, "alice_climbs");
  backend.seedProfile(BOB, "bob_bounces");
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const routes = [
  { path: "/profile/edit", component: () => <p>edit</p> },
  { path: "/u/$username", component: () => <p>profile</p> },
];

function renderChatPage() {
  // The /chat page is gone; general chat is the same ChatPanel inside a host.
  const Host = () => (
    <div data-testid="host">
      <ChatPanel channelId="general" />
    </div>
  );
  return renderWithRouter(Host, { path: "/host", routes });
}

/** Two independent channels side by side. */
function TwoChannels() {
  return (
    <>
      <div data-testid="left">
        <ChatPanel channelId="alpha" compact />
      </div>
      <div data-testid="right">
        <ChatPanel channelId="beta" compact />
      </div>
    </>
  );
}

describe("ChatPanel (component coverage against a fake backend)", () => {
  it("lets signed-out visitors read the general channel but not post", async () => {
    backend.seedChatMessage("general", BOB, "gm swimmers");
    renderChatPage();

    expect(await screen.findByText("gm swimmers")).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(
      screen.getByRole("button", { name: "LOGIN TO CHAT" }),
    ).toBeInTheDocument();
    expect(backend.chatCalls.listChatMessages).toHaveBeenCalledWith(
      "general",
      null,
      30n,
    );
  });

  it("asks a signed-in user without a profile to set one up instead of showing the composer", async () => {
    const CAROL_NO_PROFILE = (await import("./fakeBackend")).CAROL;
    signIn(CAROL_NO_PROFILE);
    renderChatPage();
    expect(
      await screen.findByText(/create your profile to start chatting/i),
    ).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("lets a signed-in user with a profile post, and the message appears", async () => {
    signIn(ALICE);
    const user = userEvent.setup();
    renderChatPage();

    const box = await screen.findByRole("textbox");
    await user.type(box, "hello school");
    await user.click(screen.getByRole("button", { name: /send/i }));

    expect(await screen.findByText("hello school")).toBeInTheDocument();
    expect(backend.chatCalls.postChatMessage).toHaveBeenCalledWith(
      "general",
      "hello school",
    );
    expect(box).toHaveValue("");
  });

  it("blocks empty and over-length drafts before they reach the backend", async () => {
    signIn(ALICE);
    const user = userEvent.setup();
    renderChatPage();
    const box = await screen.findByRole("textbox");

    const send = screen.getByRole("button", { name: /send/i });
    expect(send).toBeDisabled();
    await user.type(box, "   ");
    expect(send).toBeDisabled();

    await user.clear(box);
    await user.click(box);
    await user.paste("x".repeat(501));
    expect(send).toBeDisabled();
    expect(screen.getByText("501/500")).toBeInTheDocument();
    expect(backend.chatCalls.postChatMessage).not.toHaveBeenCalled();
  });

  it("shows a friendly error when the backend rejects a message as too fast", async () => {
    signIn(ALICE);
    const user = userEvent.setup();
    renderChatPage();
    const box = await screen.findByRole("textbox");

    await user.type(box, "first");
    await user.click(screen.getByRole("button", { name: /send/i }));
    await screen.findByText("first");

    await user.type(box, "second");
    await user.click(screen.getByRole("button", { name: /send/i }));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(/too fast/i);
    // The draft is kept so nothing is lost.
    await waitFor(() => expect(box).toHaveValue("second"));
    // Only the first message is in the list; the rejected one is not.
    expect(document.querySelectorAll('[data-ocid^="chat.item."]')).toHaveLength(
      1,
    );
  });

  it("maps a not-yet-profiled backend rejection to a profile call to action", async () => {
    signIn(ALICE);
    const user = userEvent.setup();
    vi.spyOn(backend, "postChatMessage").mockResolvedValueOnce({
      __kind__: "err",
      err: ChatError.profileRequired,
    });
    renderChatPage();
    await user.type(await screen.findByRole("textbox"), "hi");
    await user.click(screen.getByRole("button", { name: /send/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      /create your profile before chatting/i,
    );
    expect(
      screen.getByRole("link", { name: /set up your profile/i }),
    ).toBeInTheDocument();
  });

  it("keeps channels isolated: a message in one channel never shows in another", async () => {
    backend.seedChatMessage("alpha", BOB, "only in alpha");
    backend.seedChatMessage("beta", BOB, "only in beta");
    signIn(ALICE);
    const user = userEvent.setup();
    renderWithRouter(TwoChannels, { path: "/two", routes });

    const left = await screen.findByTestId("left");
    const right = await screen.findByTestId("right");
    expect(await within(left).findByText("only in alpha")).toBeInTheDocument();
    expect(await within(right).findByText("only in beta")).toBeInTheDocument();
    expect(within(left).queryByText("only in beta")).toBeNull();
    expect(within(right).queryByText("only in alpha")).toBeNull();

    await user.type(within(left).getByRole("textbox"), "posted to alpha");
    await user.click(within(left).getByRole("button", { name: /send/i }));
    expect(
      await within(left).findByText("posted to alpha"),
    ).toBeInTheDocument();
    expect(backend.chatCalls.postChatMessage).toHaveBeenCalledWith(
      "alpha",
      "posted to alpha",
    );
    expect(within(right).queryByText("posted to alpha")).toBeNull();
  });

  it("offers delete only to admins, confirms first, and removes the message", async () => {
    const m = backend.seedChatMessage("general", BOB, "delete me please");

    // Non-admin: no delete control.
    signIn(ALICE);
    renderChatPage();
    expect(await screen.findByText("delete me please")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /delete message/i }),
    ).toBeNull();
    cleanup();

    // Admin: delete → confirm.
    backend.admins.add(ADMIN.toText());
    backend.seedProfile(ADMIN, "the_admin");
    signIn(ADMIN);
    const user = userEvent.setup();
    renderChatPage();
    await screen.findByText("delete me please");
    await user.click(
      await screen.findByRole("button", {
        name: /delete message from bob_bounces/i,
      }),
    );
    // Nothing is removed until confirmed.
    expect(backend.chatCalls.deleteChatMessage).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Confirm" }));

    await waitFor(() =>
      expect(screen.queryByText("delete me please")).toBeNull(),
    );
    expect(backend.chatCalls.deleteChatMessage).toHaveBeenCalledWith(
      "general",
      m.id,
    );
    expect(backend.chatMessages.find((x) => x.id === m.id)?.deleted).toBe(true);
  });

  it("loads older messages on demand and hides the control when history is exhausted", async () => {
    for (let i = 1; i <= 35; i++) {
      backend.seedChatMessage("general", BOB, `msg number ${i}`);
    }
    const user = userEvent.setup();
    renderChatPage();

    expect(await screen.findByText("msg number 35")).toBeInTheDocument();
    expect(screen.getByText("msg number 6")).toBeInTheDocument();
    expect(screen.queryByText("msg number 5")).toBeNull();

    await user.click(
      screen.getByRole("button", { name: /load older messages/i }),
    );
    expect(await screen.findByText("msg number 1")).toBeInTheDocument();
    expect(screen.getByText("msg number 35")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /load older messages/i }),
    ).toBeNull();
    // "msg number 6" is id 5: the cursor is the oldest cached id.
    expect(backend.chatCalls.listChatMessages).toHaveBeenLastCalledWith(
      "general",
      5n,
      30n,
    );
  });

  it("polls for new messages every 5 seconds without refetching the whole page", async () => {
    backend.seedChatMessage("general", BOB, "already here");
    renderChatPage();
    await screen.findByText("already here");

    vi.useFakeTimers({
      toFake: ["setInterval", "clearInterval"],
      shouldAdvanceTime: true,
    });
    // Re-render so the polling effect re-registers under the fake timer.
    cleanup();
    renderChatPage();
    await screen.findByText("already here");

    backend.seedChatMessage("general", BOB, "arrived later");
    expect(screen.queryByText("arrived later")).toBeNull();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5100);
    });
    expect(await screen.findByText("arrived later")).toBeInTheDocument();
    expect(backend.chatCalls.getChatLatest).toHaveBeenCalledWith(
      "general",
      expect.any(BigInt),
    );
  });
});
