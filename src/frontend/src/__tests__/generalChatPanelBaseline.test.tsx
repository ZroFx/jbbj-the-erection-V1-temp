import "@testing-library/jest-dom/vitest";
import { ChatPanel } from "@/components/chat/ChatPanel";
import { cleanup, screen, waitFor, within } from "@testing-library/react";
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
import { ALICE, BOB, CAROL, type FakeBackend } from "./fakeBackend";
import {
  installDomShims,
  renderWithRouter,
  resetInfra,
  signIn,
} from "./mockInfra";
import { installMatchMedia } from "./testUtils";

/**
 * Host-independent baseline for the general chat. It is rendered through the
 * reusable ChatPanel (channel "general"), not through the /chat page or any
 * widget, so it keeps protecting reading, posting and channel isolation after
 * general chat moves from a tab to a homepage widget.
 */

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
afterEach(() => cleanup());

const routes = [
  { path: "/profile/edit", component: () => <p>edit</p> },
  { path: "/u/$username", component: () => <p>profile</p> },
];

function renderGeneral(compact: boolean) {
  const Host = () => (
    <div data-testid="host">
      <ChatPanel channelId="general" compact={compact} />
    </div>
  );
  renderWithRouter(Host, { path: "/host", routes });
}

describe.each([true, false])("general ChatPanel (compact=%s)", (compact) => {
  it("lets a signed-out visitor read the general channel but not post", async () => {
    backend.seedChatMessage("general", BOB, "gm swimmers");
    backend.seedChatMessage("challenge-1", BOB, "not for general");
    renderGeneral(compact);

    expect(await screen.findByText("gm swimmers")).toBeInTheDocument();
    expect(screen.queryByText("not for general")).toBeNull();
    expect(screen.queryByRole("textbox")).toBeNull();
    // Guests get a LOGIN TO CHAT prompt in place of the composer.
    expect(
      screen.getByRole("button", { name: "LOGIN TO CHAT" }),
    ).toBeInTheDocument();
    expect(backend.chatCalls.listChatMessages).toHaveBeenCalledWith(
      "general",
      null,
      30n,
    );
  });

  it("lets a signed-in user with a profile post to the general channel", async () => {
    signIn(ALICE);
    const user = userEvent.setup();
    renderGeneral(compact);

    const host = await screen.findByTestId("host");
    const box = await within(host).findByRole("textbox");
    await user.type(box, "hello school");
    await user.click(within(host).getByRole("button", { name: /send/i }));

    expect(await within(host).findByText("hello school")).toBeInTheDocument();
    expect(backend.chatCalls.postChatMessage).toHaveBeenCalledWith(
      "general",
      "hello school",
    );
    expect(box).toHaveValue("");
  });

  it("asks a signed-in user without a profile to create one instead of showing the composer", async () => {
    signIn(CAROL);
    renderGeneral(compact);
    expect(
      await screen.findByText(/create your profile to start chatting/i),
    ).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("keeps the send button disabled for blank drafts and posts nothing", async () => {
    signIn(ALICE);
    const user = userEvent.setup();
    renderGeneral(compact);

    const box = await screen.findByRole("textbox");
    const send = screen.getByRole("button", { name: /send/i });
    expect(send).toBeDisabled();
    await user.type(box, "   ");
    expect(send).toBeDisabled();
    await waitFor(() =>
      expect(backend.chatCalls.postChatMessage).not.toHaveBeenCalled(),
    );
  });
});
