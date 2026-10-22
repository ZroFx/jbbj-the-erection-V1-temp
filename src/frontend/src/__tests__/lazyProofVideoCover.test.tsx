import "@testing-library/jest-dom/vitest";
import { ExternalBlob, PledgeStatus, type PledgeView } from "@/backend";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ChallengePreviewCard } from "../components/ascension/ChallengePreviewCard";
import {
  type PreviewStatus,
  type TimelineEntry,
  milestoneEntries,
  pledgeEntries,
} from "../lib/ascension/challenges";
import { previewMetrics } from "../lib/ascension/previewLayout";
import { ALICE } from "./fakeBackend";
import { QueryWrapper } from "./mockInfra";

// The card now carries admin Edit/Delete controls (useIsAdmin -> useActor), so
// it needs the infra mock and a QueryClient even though no admin is signed in.
vi.mock(
  "@caffeineai/core-infrastructure",
  async () => (await import("./mockInfra")).infraModule,
);

/**
 * Proof video on a timeline card is lazy click-to-play: a poster/placeholder
 * with a "Play video" button, no <video> mounted (so nothing loads) until the
 * button is pressed, and pressing it never opens the challenge popup.
 * Component-level coverage in jsdom: it cannot decode or play real video, so
 * HTMLMediaElement.play is stubbed and only mounting / interaction are checked.
 */

const metrics = previewMetrics(1280);
const VIDEO_URL = "https://proof.test/clip.mp4";

let playSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  playSpy = vi
    .spyOn(HTMLMediaElement.prototype, "play")
    .mockImplementation(() => Promise.resolve());
});
afterEach(() => {
  cleanup();
  playSpy.mockRestore();
});

function pledgeWithVideoProof(): TimelineEntry {
  const view: PledgeView = {
    id: 11n,
    title: "Proof Video Pledge",
    description: "Done on camera",
    creator: ALICE,
    initialPool: 0n,
    poolTotal: 0n,
    proofRequirements: "",
    createdAt: 0n,
    deadline: 0n,
    isDemo: false,
    contributorCount: 0n,
    status: PledgeStatus.completed,
    mcTarget: 500_000n,
    completion: {
      completedAt: 0n,
      note: "",
      jbbjEarned: 0n,
      mcAtCompletion: 500_000n,
      proofMedia: ExternalBlob.fromURL(VIDEO_URL),
      proofMediaKind: "video/mp4",
    },
  };
  const [entry] = pledgeEntries([view]);
  return entry;
}

function renderCard(entry: TimelineEntry, status: PreviewStatus = "completed") {
  const onSelect = vi.fn<(id: string) => void>();
  const onKeyboardFocus = vi.fn<(mc: number) => void>();
  const { container } = render(
    <ChallengePreviewCard
      entry={entry}
      status={status}
      metrics={metrics}
      top={0}
      left={0}
      selected={false}
      onSelect={onSelect}
      onKeyboardFocus={onKeyboardFocus}
    />,
    { wrapper: QueryWrapper },
  );
  return { onSelect, container };
}

describe("ChallengePreviewCard lazy proof video", () => {
  it("shows a poster with a Play video button and mounts no <video> until clicked", () => {
    const { container } = renderCard(pledgeWithVideoProof());
    expect(screen.getByTestId("preview-media")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Play video" })).toBeVisible();
    expect(screen.queryByTestId("preview-video")).toBeNull();
    expect(container.querySelector("video")).toBeNull();
    // Nothing references the video URL yet, so nothing can be fetched.
    expect(container.innerHTML).not.toContain(VIDEO_URL);
    expect(playSpy).not.toHaveBeenCalled();
  });

  it("mounts the video with controls on Play, replaces the button, and starts playback", async () => {
    const user = userEvent.setup();
    const { container } = renderCard(pledgeWithVideoProof());
    await user.click(screen.getByRole("button", { name: "Play video" }));

    const video = screen.getByTestId("preview-video");
    expect(container.querySelectorAll("video")).toHaveLength(1);
    expect(video).toHaveAttribute("src", VIDEO_URL);
    expect(video).toHaveAttribute("controls");
    expect(video).toHaveAccessibleName(/Proof video: Proof Video Pledge/);
    expect(screen.queryByRole("button", { name: "Play video" })).toBeNull();
    expect(playSpy).toHaveBeenCalledTimes(1);
  });

  it("does not open the challenge popup when Play is pressed", async () => {
    const user = userEvent.setup();
    const { onSelect } = renderCard(pledgeWithVideoProof());
    await user.click(screen.getByRole("button", { name: "Play video" }));
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("does not open the popup via a bare pointer-down on Play either", () => {
    const { onSelect } = renderCard(pledgeWithVideoProof());
    const play = screen.getByRole("button", { name: "Play video" });
    fireEvent.pointerDown(play, { clientX: 5, clientY: 5 });
    fireEvent.click(play, { detail: 1, clientX: 5, clientY: 5 });
    expect(onSelect).not.toHaveBeenCalled();
    expect(screen.getByTestId("preview-video")).toBeInTheDocument();
  });

  it("still opens the popup from the card's select button, before and after Play", async () => {
    const user = userEvent.setup();
    const entry = pledgeWithVideoProof();
    const { onSelect } = renderCard(entry);
    const select = screen.getByTestId(`challenge-marker-${entry.id}`);
    await user.click(select);
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect).toHaveBeenCalledWith(entry.id);

    await user.click(screen.getByRole("button", { name: "Play video" }));
    expect(onSelect).toHaveBeenCalledTimes(1);
    await user.click(select);
    expect(onSelect).toHaveBeenCalledTimes(2);
  });

  it("does not render a play button for entries without video proof", () => {
    const milestone = milestoneEntries.find((e) => e.id === "billboard");
    if (!milestone) throw new Error("billboard milestone missing");
    renderCard(milestone, "unlocked");
    expect(screen.queryByTestId("preview-media-placeholder")).toBeNull();
    expect(screen.queryByTestId("preview-media")).toBeNull();
    expect(screen.queryByRole("button", { name: "Play video" })).toBeNull();
    expect(screen.queryByTestId("preview-video")).toBeNull();
  });
});
