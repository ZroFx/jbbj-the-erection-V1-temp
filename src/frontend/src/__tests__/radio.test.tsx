import "@testing-library/jest-dom/vitest";
import { TrackStatus } from "@/backend";
import { RadioPlayer } from "@/components/radio/RadioPlayer";
import { UploadTrackDialog } from "@/components/radio/UploadTrackDialog";
import { useRadioStore } from "@/lib/radio/radioStore";
import { RadioAdminPage } from "@/pages/admin/RadioAdminPage";
import {
  cleanup,
  fireEvent,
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
import { ADMIN, ALICE, BOB, CAROL, type FakeBackend } from "./fakeBackend";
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

/**
 * Heavenly Radio UI (RadioPlayer, UploadTrackDialog, RadioAdminPage) with the
 * in-memory FakeBackend. Audio playback is a stub on HTMLMediaElement; nothing
 * is really played, uploaded or fetched.
 */

let backend: FakeBackend;
const playSpy = vi.fn<(el: HTMLMediaElement) => Promise<void>>();

const ocid = (id: string) =>
  document.querySelector<HTMLElement>(`[data-ocid="${id}"]`);

beforeAll(() => {
  installMatchMedia(true);
  installDomShims();
  if (!("arrayBuffer" in File.prototype)) {
    Object.defineProperty(File.prototype, "arrayBuffer", {
      configurable: true,
      value() {
        return Promise.resolve(new ArrayBuffer(4));
      },
    });
  }
});

beforeEach(() => {
  backend = resetInfra();
  backend.seedProfile(ALICE, "alice_climbs");
  backend.seedProfile(BOB, "bob_bounces");
  window.localStorage.clear();
  playSpy.mockReset();
  playSpy.mockImplementation(async (el) => {
    el.dispatchEvent(new Event("play"));
  });
  vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(function (
    this: HTMLMediaElement,
  ) {
    return playSpy(this);
  });
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(function (
    this: HTMLMediaElement,
  ) {
    this.dispatchEvent(new Event("pause"));
  });
  vi.spyOn(HTMLMediaElement.prototype, "load").mockImplementation(() => {});
  // The audio element and its loaded-track id are module singletons; forget
  // any track a previous test loaded (ids restart at 0 with every backend).
  // Done after the media stubs are installed so jsdom's stubs never run.
  useRadioStore.setState({ currentTrackId: "__reset__" });
  useRadioStore.getState().setTracks([]);
  useRadioStore.setState({
    tracks: [],
    loaded: false,
    currentTrackId: null,
    playing: false,
    blocked: false,
    error: null,
    muted: false,
    volume: 0.6,
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

/** Mirrors Layout: the dock wrapper exempts radio gestures from autoplay. */
function Dock() {
  return (
    <div data-ocid="radio.dock">
      <RadioPlayer />
    </div>
  );
}

const routes = [{ path: "/profile/edit", component: () => <p>edit</p> }];

async function openPanel(user: ReturnType<typeof userEvent.setup>) {
  await user.click(
    await screen.findByRole("button", { name: /open heavenly radio/i }),
  );
  return screen.findByRole("region", { name: "HEAVENLY RADIO" });
}

describe("RadioPlayer", () => {
  it("lists only approved tracks to the public and starts silent (no autoplay on load)", async () => {
    backend.seedTrack(BOB, "Live Song", TrackStatus.approved);
    backend.seedTrack(BOB, "Waiting Song", TrackStatus.pending);
    backend.seedTrack(BOB, "Refused Song", TrackStatus.rejected);
    const user = userEvent.setup();
    renderWithRouter(Dock, { routes });

    const panel = await openPanel(user);
    const list = await within(panel).findByRole("list", {
      name: "Approved songs",
    });
    await within(list).findByText("Live Song");
    expect(within(list).queryByText("Waiting Song")).toBeNull();
    expect(within(list).queryByText("Refused Song")).toBeNull();
    expect(within(list).getAllByRole("button")).toHaveLength(1);
    expect(playSpy).not.toHaveBeenCalled();
    expect(backend.radioCalls.submitTrack).not.toHaveBeenCalled();
  });

  it("shows an empty state when nothing is approved and disables play", async () => {
    backend.seedTrack(BOB, "Waiting Song", TrackStatus.pending);
    const user = userEvent.setup();
    renderWithRouter(Dock, { routes });
    const panel = await openPanel(user);
    expect(
      await within(panel).findByText("The airwaves are quiet"),
    ).toBeInTheDocument();
    expect(ocid("radio.play.toggle")).toBeDisabled();
  });

  it("falls back to a manual Play control when the browser blocks playback, never muting", async () => {
    backend.seedTrack(BOB, "Live Song");
    playSpy.mockRejectedValueOnce(
      new DOMException("blocked", "NotAllowedError"),
    );
    const user = userEvent.setup();
    renderWithRouter(Dock, { routes });
    const panel = await openPanel(user);
    await within(panel).findByText("Live Song");

    await user.click(ocid("radio.play.toggle") as HTMLElement);
    const notice = await screen.findByText(/your browser paused autoplay/i);
    expect(notice).toBeInTheDocument();
    expect(ocid("radio.blocked_state")).not.toBeNull();
    // Still offering Play, not Pause, and the listener was not muted to get around the block.
    expect(ocid("radio.play.toggle")).toHaveAccessibleName("Play radio");
    expect(useRadioStore.getState().muted).toBe(false);
    expect(ocid("radio.mute.toggle")).toHaveAccessibleName("Mute radio");

    await user.click(ocid("radio.play.toggle") as HTMLElement);
    await waitFor(() =>
      expect(ocid("radio.play.toggle")).toHaveAccessibleName("Pause radio"),
    );
    expect(ocid("radio.blocked_state")).toBeNull();
    expect(playSpy).toHaveBeenCalledTimes(2);
  });

  it("plays a chosen track and persists selection, volume and mute under jbbj.radio.v1", async () => {
    const first = backend.seedTrack(BOB, "First Song");
    backend.seedTrack(BOB, "Second Song");
    const user = userEvent.setup();
    renderWithRouter(Dock, { routes });
    const panel = await openPanel(user);
    await within(panel).findByText("First Song");

    // Newest first: the second seeded song is item 1.
    await user.click(ocid("radio.track.item.2") as HTMLElement);
    await waitFor(() => expect(playSpy).toHaveBeenCalledTimes(1));
    const el = playSpy.mock.calls[0][0] as HTMLAudioElement;
    expect(el.src).toContain(`${first.title}`.replace(/ /g, "%20"));

    await user.click(ocid("radio.mute.toggle") as HTMLElement);
    expect(ocid("radio.mute.toggle")).toHaveAccessibleName("Unmute radio");

    const stored = JSON.parse(
      window.localStorage.getItem("jbbj.radio.v1") ?? "null",
    );
    expect(stored).toMatchObject({
      trackId: first.id.toString(),
      volume: 0.6,
      muted: true,
    });
    expect(el.muted).toBe(true);
  });

  it("restores the remembered volume and mute on a fresh visit without playing", async () => {
    const t = backend.seedTrack(BOB, "Live Song");
    window.localStorage.setItem(
      "jbbj.radio.v1",
      JSON.stringify({ trackId: t.id.toString(), volume: 0.2, muted: true }),
    );
    useRadioStore.setState({
      currentTrackId: t.id.toString(),
      volume: 0.2,
      muted: true,
    });
    const user = userEvent.setup();
    renderWithRouter(Dock, { routes });
    await openPanel(user);
    await waitFor(() =>
      expect(ocid("radio.now_playing.title")).toHaveTextContent("Live Song"),
    );
    expect(ocid("radio.track.item.1")).toHaveAttribute("aria-current", "true");
    expect(ocid("radio.mute.toggle")).toHaveAccessibleName("Unmute radio");
    expect(playSpy).not.toHaveBeenCalled();
  });

  it("collapses with Escape", async () => {
    backend.seedTrack(BOB, "Live Song");
    const user = userEvent.setup();
    renderWithRouter(Dock, { routes });
    await openPanel(user);
    (ocid("radio.play.toggle") as HTMLElement).focus();
    await user.keyboard("{Escape}");
    expect(
      await screen.findByRole("button", { name: /open heavenly radio/i }),
    ).toBeInTheDocument();
  });
});

describe("UploadTrackDialog", () => {
  const audioFile = (name = "tune.mp3", type = "audio/mpeg", bytes = 2048) =>
    new File([new Uint8Array(bytes)], name, { type });

  function renderDialog() {
    return renderWithRouter(
      () => <UploadTrackDialog open onOpenChange={() => {}} />,
      { routes },
    );
  }

  const pickFile = (file: File) =>
    fireEvent.change(ocid("radio.upload.input") as HTMLInputElement, {
      target: { files: [file] },
    });

  it("asks signed-out visitors to sign in instead of showing the form", async () => {
    renderDialog();
    expect(
      await screen.findByText(/sign in to share a song with the radio/i),
    ).toBeInTheDocument();
    expect(ocid("radio.upload.form")).toBeNull();
  });

  it("reports every missing field and sends nothing", async () => {
    signIn(ALICE);
    const user = userEvent.setup();
    renderDialog();
    await screen.findByRole("button", { name: /submit for approval/i });
    await user.click(
      screen.getByRole("button", { name: /submit for approval/i }),
    );

    expect(
      await screen.findByText("Choose an audio file to share."),
    ).toBeInTheDocument();
    expect(screen.getByText("Enter a title.")).toBeInTheDocument();
    expect(screen.getByText(/^Enter an? artist\.$/)).toBeInTheDocument();
    expect(
      screen.getByText("Confirm you have permission to share this audio."),
    ).toBeInTheDocument();
    expect(backend.radioCalls.submitTrack).not.toHaveBeenCalled();
  });

  it("rejects unsupported file types and files over 15 MB", async () => {
    signIn(ALICE);
    renderDialog();
    await waitFor(() => expect(ocid("radio.upload.input")).not.toBeNull());

    pickFile(new File(["x"], "notes.txt", { type: "text/plain" }));
    expect(
      await screen.findByText(/that file type isn't supported/i),
    ).toBeInTheDocument();

    const big = new File([new Uint8Array(8)], "huge.mp3", {
      type: "audio/mpeg",
    });
    Object.defineProperty(big, "size", { value: 15 * 1024 * 1024 + 1 });
    pickFile(big);
    expect(
      await screen.findByText("That file is over 15 MB."),
    ).toBeInTheDocument();
    expect(backend.radioCalls.submitTrack).not.toHaveBeenCalled();
  });

  it("accepts a type-less file whose extension is a known audio format", async () => {
    signIn(ALICE);
    renderDialog();
    await waitFor(() => expect(ocid("radio.upload.input")).not.toBeNull());
    pickFile(audioFile("demo.flac", ""));
    expect(await screen.findByText("demo.flac")).toBeInTheDocument();
    expect(screen.queryByText(/that file type isn't supported/i)).toBeNull();
  });

  it("rejects a title that is too long", async () => {
    signIn(ALICE);
    const user = userEvent.setup();
    renderDialog();
    await waitFor(() => expect(ocid("radio.upload.input")).not.toBeNull());
    pickFile(audioFile());
    fireEvent.change(ocid("radio.upload.title.input") as HTMLInputElement, {
      target: { value: "x".repeat(101) },
    });
    fireEvent.change(ocid("radio.upload.artist.input") as HTMLInputElement, {
      target: { value: "Someone" },
    });
    await user.click(screen.getByRole("checkbox"));
    await user.click(
      screen.getByRole("button", { name: /submit for approval/i }),
    );
    expect(
      await screen.findByText("The title must be 100 characters or fewer."),
    ).toBeInTheDocument();
    expect(backend.radioCalls.submitTrack).not.toHaveBeenCalled();
  });

  it("submits a valid song as pending, tells the user, lists it under My submissions and keeps it off the public radio", async () => {
    signIn(ALICE);
    const user = userEvent.setup();
    renderDialog();
    await waitFor(() => expect(ocid("radio.upload.input")).not.toBeNull());
    pickFile(audioFile("tune.mp3"));
    fireEvent.change(ocid("radio.upload.title.input") as HTMLInputElement, {
      target: { value: "  My Tune  " },
    });
    fireEvent.change(ocid("radio.upload.artist.input") as HTMLInputElement, {
      target: { value: "Alice" },
    });
    await user.click(screen.getByRole("checkbox"));
    await user.click(
      screen.getByRole("button", { name: /submit for approval/i }),
    );

    await waitFor(() =>
      expect(ocid("radio.upload.success_state")).not.toBeNull(),
    );
    expect(ocid("radio.upload.success_state")).toHaveTextContent(
      /My Tune.*pending admin approval/s,
    );
    expect(backend.radioCalls.submitTrack).toHaveBeenCalledTimes(1);
    const sent = backend.radioCalls.submitTrack.mock.calls[0][0];
    expect(sent).toMatchObject({
      title: "My Tune",
      artist: "Alice",
      mimeType: "audio/mpeg",
      permissionConfirmed: true,
    });
    expect(backend.tracks.map((t) => t.status)).toEqual([TrackStatus.pending]);
    expect(await backend.listApprovedTracks()).toHaveLength(0);

    await waitFor(() =>
      expect(ocid("radio.submissions.item.1")).toHaveTextContent("My Tune"),
    );
    expect(ocid("radio.submissions.status.1")).toHaveTextContent("Pending");
  });

  it("shows only the caller's own submissions", async () => {
    backend.seedTrack(ALICE, "Alice Pending", TrackStatus.pending);
    backend.seedTrack(BOB, "Bob Pending", TrackStatus.pending);
    signIn(ALICE);
    renderDialog();
    expect(await screen.findByText("Alice Pending")).toBeInTheDocument();
    expect(screen.queryByText("Bob Pending")).toBeNull();
  });

  it("surfaces a backend rejection (profile required) as a friendly message", async () => {
    signIn(CAROL);
    const user = userEvent.setup();
    renderDialog();
    await waitFor(() => expect(ocid("radio.upload.input")).not.toBeNull());
    pickFile(audioFile());
    fireEvent.change(ocid("radio.upload.title.input") as HTMLInputElement, {
      target: { value: "Tune" },
    });
    fireEvent.change(ocid("radio.upload.artist.input") as HTMLInputElement, {
      target: { value: "Carol" },
    });
    await user.click(screen.getByRole("checkbox"));
    await user.click(
      screen.getByRole("button", { name: /submit for approval/i }),
    );
    expect(
      await screen.findByText("Set up your profile before sharing a song."),
    ).toBeInTheDocument();
    expect(backend.tracks).toHaveLength(0);
  });
});

describe("RadioAdminPage (/admin/radio)", () => {
  function renderAdmin() {
    return renderWithRouter(RadioAdminPage, { path: "/admin/radio", routes });
  }

  it("shows the sign-in gate to signed-out visitors and fetches nothing", async () => {
    backend.seedTrack(BOB, "Waiting Song", TrackStatus.pending);
    renderAdmin();
    expect(await screen.findByText(/admins only/i)).toBeInTheDocument();
    expect(screen.queryByText("Waiting Song")).toBeNull();
  });

  it("does not show the review queue to a signed-in non-admin", async () => {
    backend.seedTrack(BOB, "Waiting Song", TrackStatus.pending);
    signIn(ALICE);
    renderAdmin();
    await waitFor(() => expect(ocid("admin.radio.pending.section")).toBeNull());
    expect(screen.queryByText("Waiting Song")).toBeNull();
  });

  it("lets an admin approve a pending song, which then becomes publicly listed", async () => {
    const waiting = backend.seedTrack(BOB, "Waiting Song", TrackStatus.pending);
    backend.admins.add(ADMIN.toText());
    signIn(ADMIN);
    const user = userEvent.setup();
    renderAdmin();

    const row = await screen.findByRole("heading", { name: "Waiting Song" });
    expect(row).toBeInTheDocument();
    expect(ocid("admin.radio.pending.permission.1")).toHaveTextContent(
      "Confirmed",
    );
    expect(await backend.listApprovedTracks()).toHaveLength(0);

    await user.click(
      screen.getByRole("button", { name: "Approve Waiting Song" }),
    );
    await waitFor(() =>
      expect(ocid("admin.radio.pending.empty_state")).not.toBeNull(),
    );
    expect(backend.radioCalls.approveTrack).toHaveBeenCalledWith(waiting.id);
    expect((await backend.listApprovedTracks()).map((t) => t.title)).toEqual([
      "Waiting Song",
    ]);
  });

  it("asks for confirmation before rejecting, and rejected songs stay private", async () => {
    const waiting = backend.seedTrack(BOB, "Waiting Song", TrackStatus.pending);
    backend.admins.add(ADMIN.toText());
    signIn(ADMIN);
    const user = userEvent.setup();
    renderAdmin();
    await screen.findByRole("heading", { name: "Waiting Song" });

    await user.click(
      screen.getByRole("button", { name: "Reject Waiting Song" }),
    );
    expect(await screen.findByText("Reject this song?")).toBeInTheDocument();
    expect(backend.radioCalls.rejectTrack).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Reject song" }));
    await waitFor(() =>
      expect(backend.radioCalls.rejectTrack).toHaveBeenCalledWith(waiting.id),
    );
    await waitFor(() =>
      expect(ocid("admin.radio.pending.empty_state")).not.toBeNull(),
    );
    expect(backend.tracks[0].status).toBe(TrackStatus.rejected);
    expect(await backend.listApprovedTracks()).toHaveLength(0);
  });

  it("cancelling the confirmation leaves the song untouched", async () => {
    backend.seedTrack(BOB, "Waiting Song", TrackStatus.pending);
    backend.admins.add(ADMIN.toText());
    signIn(ADMIN);
    const user = userEvent.setup();
    renderAdmin();
    await screen.findByRole("heading", { name: "Waiting Song" });
    await user.click(
      screen.getByRole("button", { name: "Reject Waiting Song" }),
    );
    await user.click(await screen.findByRole("button", { name: "Cancel" }));
    expect(backend.radioCalls.rejectTrack).not.toHaveBeenCalled();
    expect(backend.tracks[0].status).toBe(TrackStatus.pending);
  });

  it("lets an admin remove any track from the library after confirming", async () => {
    const live = backend.seedTrack(BOB, "Live Song", TrackStatus.approved);
    backend.seedTrack(BOB, "Other Song", TrackStatus.approved);
    backend.admins.add(ADMIN.toText());
    signIn(ADMIN);
    const user = userEvent.setup();
    renderAdmin();

    const removeBtn = await screen.findByRole("button", {
      name: "Remove Live Song",
    });
    await user.click(removeBtn);
    expect(await screen.findByText("Remove this song?")).toBeInTheDocument();
    expect(backend.radioCalls.removeTrack).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Remove song" }));

    await waitFor(() =>
      expect(backend.radioCalls.removeTrack).toHaveBeenCalledWith(live.id),
    );
    await waitFor(() =>
      expect(
        screen.queryByRole("button", { name: "Remove Live Song" }),
      ).toBeNull(),
    );
    expect(backend.tracks.map((t) => t.title)).toEqual(["Other Song"]);
  });
});
