/**
 * Characterization baseline for ChallengePreviewCard behaviour that the
 * click-to-play video rework must NOT change: the stretched select button,
 * drag-vs-click handling, keyboard activation, header/body text, status badge,
 * image and placeholder media. Video media is deliberately not asserted here
 * (it is the intentionally changing part).
 */
import "@testing-library/jest-dom/vitest";
import { ExternalBlob, PledgeStatus, type PledgeView } from "@/backend";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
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

afterEach(() => {
  cleanup();
});

const metrics = previewMetrics(1280);

function milestone(): TimelineEntry {
  const entry = milestoneEntries.find((e) => e.id === "billboard");
  if (!entry) throw new Error("billboard milestone missing");
  return entry;
}

function pledgeWithImageProof(): TimelineEntry {
  const view: PledgeView = {
    id: 7n,
    title: "Proof Image Pledge",
    description: "Done with a picture",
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
      proofMedia: ExternalBlob.fromURL("https://proof.test/pic.png"),
      proofMediaKind: "image/png",
    },
  };
  const [entry] = pledgeEntries([view]);
  return entry;
}

function renderCard(
  entry: TimelineEntry,
  status: PreviewStatus = "locked",
  overrides: { selected?: boolean } = {},
) {
  const onSelect = vi.fn<(id: string) => void>();
  const onKeyboardFocus = vi.fn<(mc: number) => void>();
  render(
    <ChallengePreviewCard
      entry={entry}
      status={status}
      metrics={metrics}
      top={10}
      left={20}
      selected={overrides.selected ?? false}
      onSelect={onSelect}
      onKeyboardFocus={onKeyboardFocus}
    />,
    { wrapper: QueryWrapper },
  );
  return { onSelect, onKeyboardFocus };
}

describe("ChallengePreviewCard (unchanged by the lazy-video rework)", () => {
  it("shows creator, title, description, target and status for a milestone card", () => {
    renderCard(milestone(), "locked");
    const article = screen
      .getByTestId("challenge-marker-billboard")
      .closest("article") as HTMLElement;
    expect(article).toHaveAttribute("data-timeline-card");
    expect(article).toHaveAttribute("data-status", "locked");
    expect(article).toHaveTextContent("JBBJ");
    expect(article).toHaveTextContent("Above the Square");
    expect(article).toHaveTextContent(/Times Square billboard/);
    expect(article).toHaveTextContent("$1,000,000");
    expect(screen.getByTestId("preview-status")).toHaveTextContent("Locked");
    expect(article.style.width).toBe(`${metrics.width}px`);
    expect(article.style.height).toBe(`${metrics.heightNoMedia}px`);
  });

  it("reflects each status in the badge text", () => {
    const labels: Array<[PreviewStatus, string]> = [
      ["unlocked", "Unlocked"],
      ["completed", "Completed"],
      ["expired", "Expired"],
    ];
    for (const [status, label] of labels) {
      renderCard(milestone(), status);
      expect(screen.getByTestId("preview-status")).toHaveTextContent(label);
      cleanup();
    }
  });

  it("exposes one labelled select button with the target in its accessible name", () => {
    renderCard(milestone(), "unlocked");
    const button = screen.getByRole("button", {
      name: /Milestone 04: Above the Square, Unlocked, target/,
    });
    expect(button).toHaveAttribute("data-testid", "challenge-marker-billboard");
    expect(button).toHaveAttribute("aria-pressed", "false");
  });

  it("marks the selected card as pressed", () => {
    renderCard(milestone(), "locked", { selected: true });
    expect(screen.getByTestId("challenge-marker-billboard")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("calls onSelect with the entry id on a plain click", async () => {
    const user = userEvent.setup();
    const { onSelect } = renderCard(milestone());
    await user.click(screen.getByTestId("challenge-marker-billboard"));
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect).toHaveBeenCalledWith("billboard");
  });

  it("selects on keyboard activation (Enter on the focused button)", async () => {
    const user = userEvent.setup();
    const { onSelect } = renderCard(milestone());
    screen.getByTestId("challenge-marker-billboard").focus();
    await user.keyboard("{Enter}");
    expect(onSelect).toHaveBeenCalledWith("billboard");
  });

  it("ignores a pointer drag that travels far before releasing on the card", () => {
    const { onSelect } = renderCard(milestone());
    const button = screen.getByTestId("challenge-marker-billboard");
    fireEvent(
      button,
      new MouseEvent("pointerdown", {
        bubbles: true,
        clientX: 0,
        clientY: 0,
      }),
    );
    fireEvent.click(button, { detail: 1, clientX: 120, clientY: 0 });
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("still selects when the pointer barely moves between down and up", () => {
    const { onSelect } = renderCard(milestone());
    const button = screen.getByTestId("challenge-marker-billboard");
    fireEvent(
      button,
      new MouseEvent("pointerdown", {
        bubbles: true,
        clientX: 50,
        clientY: 50,
      }),
    );
    fireEvent.click(button, { detail: 1, clientX: 52, clientY: 51 });
    expect(onSelect).toHaveBeenCalledWith("billboard");
  });

  it("renders no proof placeholder at all when there is no proof media", () => {
    renderCard(milestone());
    expect(screen.queryByTestId("preview-media")).toBeNull();
    expect(screen.queryByTestId("preview-media-placeholder")).toBeNull();
    expect(screen.queryByText(/proof pending/i)).toBeNull();
    expect(screen.queryByText(/no proof attached/i)).toBeNull();
    expect(screen.queryByTestId("preview-video")).toBeNull();
    expect(screen.queryByTestId("preview-image")).toBeNull();
  });

  it("renders a media-less card compact: shorter than a card with media", () => {
    renderCard(milestone());
    const bare = screen
      .getByTestId("challenge-marker-billboard")
      .closest("article") as HTMLElement;
    expect(bare.style.height).toBe(`${metrics.heightNoMedia}px`);
    expect(metrics.heightNoMedia).toBeLessThan(metrics.height);
    cleanup();

    renderCard(pledgeWithImageProof(), "completed");
    const withMedia = screen
      .getByTestId("challenge-marker-pledge-7")
      .closest("article") as HTMLElement;
    expect(withMedia.style.height).toBe(`${metrics.height}px`);
  });

  it("renders exactly one primary media item for a completed card with proof", () => {
    renderCard(pledgeWithImageProof(), "completed");
    expect(screen.getAllByTestId("preview-media")).toHaveLength(1);
    expect(screen.getAllByTestId("preview-image")).toHaveLength(1);
  });

  it("renders lazy, non-draggable proof images from the completion", () => {
    renderCard(pledgeWithImageProof(), "completed");
    const img = screen.getByTestId("preview-image");
    expect(img).toHaveAttribute("src", "https://proof.test/pic.png");
    expect(img).toHaveAttribute("loading", "lazy");
    expect(img).toHaveAttribute("draggable", "false");
    expect(screen.queryByTestId("preview-video")).toBeNull();
    expect(screen.queryByTestId("preview-media-placeholder")).toBeNull();
  });
});
