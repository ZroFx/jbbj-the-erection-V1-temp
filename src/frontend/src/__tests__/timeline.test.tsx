import "@testing-library/jest-dom/vitest";
import { PledgeStatus, type PledgeView } from "@/backend";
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
import { pledgeEntries } from "../lib/ascension/challenges";
import { CLUSTER_THRESHOLD_PX, clusterByY } from "../lib/ascension/cluster";
import { previewMetrics } from "../lib/ascension/previewLayout";
import { layoutTrackY, mcToProgress } from "../lib/ascension/scale";
import { useAscensionStore } from "../lib/ascension/store";
import { resetMarketStore } from "../lib/market/marketStore";
import TimelineHarness from "./TimelineHarness";
import { ALICE, type FakeBackend } from "./fakeBackend";
import {
  installFakeClient,
  makeFakeClient,
  tokenJson,
} from "./marketTestUtils";
import {
  installDomShims,
  renderWithRouter,
  resetInfra,
  signIn,
} from "./mockInfra";
import { installMatchMedia, resetAscensionStore } from "./testUtils";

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
  resetAscensionStore();
  backend = resetInfra();
  backend.seedProfile(ALICE, "alice_climbs");
});
afterEach(() => {
  cleanup();
  resetMarketStore();
});

// Shared expanded-spacing mapping: position = layoutTrackY(mcToProgress(mc)).
const yFor = (mc: number) => layoutTrackY(mcToProgress(mc), window.innerHeight);

async function renderTimeline() {
  renderWithRouter(TimelineHarness, {
    routes: [{ path: "/challenge/$id", component: () => <p>challenge</p> }],
  });
  await screen.findByTestId("layer-timeline");
  // The timeline is hidden at progress 0 (hero view); reveal it so role-based
  // queries can see the markers.
  act(() => {
    useAscensionStore.setState({ target: 0.06, progress: 0.06 });
  });
}

describe("clusterByY (pure)", () => {
  const key = (n: number) => `k${n}`;
  const id = (n: number) => n;

  it("keeps markers ≥ 44px apart separate and merges closer ones", () => {
    expect(CLUSTER_THRESHOLD_PX).toBe(44);
    const clusters = clusterByY([0, 44, 100, 120, 130, 300], id, key);
    expect(clusters.map((c) => c.items)).toEqual([
      [0],
      [44],
      [100, 120, 130],
      [300],
    ]);
    expect(clusters[2].key).toBe("k100");
    expect(clusters[2].y).toBeCloseTo(350 / 3, 6);
  });

  it("chains transitively and sorts unsorted input", () => {
    const clusters = clusterByY([80, 0, 40], id, key);
    expect(clusters).toHaveLength(1);
    expect(clusters[0].items).toEqual([0, 40, 80]);
    expect(clusterByY([], id, key)).toEqual([]);
  });
});

function view(partial: Partial<PledgeView> & { id: bigint }): PledgeView {
  return {
    title: "P",
    description: "",
    creator: ALICE,
    initialPool: 0n,
    poolTotal: 0n,
    proofRequirements: "",
    createdAt: 0n,
    deadline: 0n,
    isDemo: false,
    contributorCount: 0n,
    status: PledgeStatus.open,
    ...partial,
  };
}

describe("pledgeEntries", () => {
  it("places open pledges at target and completed Immediate pledges at MC at completion", () => {
    const entries = pledgeEntries([
      view({ id: 1n, mcTarget: 500_000n }),
      view({
        id: 2n,
        status: PledgeStatus.completed,
        completion: {
          completedAt: 0n,
          note: "",
          jbbjEarned: 0n,
          mcAtCompletion: 420_000n,
        },
      }),
      view({ id: 3n }), // open Immediate: no place on the ascent
      view({ id: 4n, mcTarget: 2_000_000n, status: PledgeStatus.expired }),
    ]);
    expect(entries.map((e) => [e.id, e.mc, e.completed])).toEqual([
      ["pledge-1", 500_000, false],
      ["pledge-2", 420_000, true],
      // Accepted change: expired pledges with a target now stay on the timeline.
      ["pledge-4", 2_000_000, false],
    ]);
  });
});

describe("timeline with backend pledges", () => {
  it("places a $500K pledge glyph at the $500K point and opens its details modal with a challenge link", async () => {
    const user = userEvent.setup();
    const id = backend.seedPledge(ALICE, "Half a Million", {
      mcTarget: 500_000n,
    });
    await renderTimeline();

    const card = await screen.findByTestId(`challenge-marker-pledge-${id}`);
    expect(card).toHaveAttribute("data-status", "locked");
    const article = card.closest("article") as HTMLElement;
    expect(within(article).getByTestId("preview-status")).toHaveTextContent(
      "Locked",
    );
    // The rail glyph keeps the market-cap position of the shared mapping.
    expect(
      Number.parseFloat(
        screen.getByTestId(`marker-glyph-pledge-${id}`).style.top,
      ),
    ).toBeCloseTo(yFor(500_000), 3);
    // Demo milestones are still drawn alongside pledges.
    expect(
      screen.getByTestId("challenge-marker-first-light"),
    ).toBeInTheDocument();

    await user.click(card);
    const panel = await screen.findByTestId("challenge-details-panel");
    expect(panel).toHaveTextContent("Half a Million");
    expect(within(panel).getByTestId("details-target")).toHaveTextContent(
      "$500,000",
    );
    expect(
      within(panel).getByTestId("details-target").parentElement,
    ).toHaveTextContent(/demo/i);
    expect(within(panel).getByTestId("details-status")).toHaveTextContent(
      "Locked",
    );
    expect(panel).toHaveTextContent("@alice_climbs");
    expect(
      within(panel).getByRole("link", { name: /view full challenge/i }),
    ).toHaveAttribute("href", `/challenge/${id}`);
    // Proof gallery and Submission history were removed from the popup.
    expect(within(panel).queryByText("Proof gallery")).toBeNull();
    expect(within(panel).queryByText("Submission history")).toBeNull();
    expect(
      within(panel).getByTestId("details-close-button"),
    ).toBeInTheDocument();
    expect(
      within(panel).getByRole("region", { name: "Challenge discussion" }),
    ).toBeInTheDocument();
  });

  it("orders the popup media first, then details, then discussion", async () => {
    const user = userEvent.setup();
    const id = backend.seedPledge(ALICE, "Ordered", { mcTarget: 500_000n });
    await renderTimeline();
    await user.click(
      await screen.findByTestId(`challenge-marker-pledge-${id}`),
    );
    const panel = await screen.findByTestId("challenge-details-panel");

    const media = panel.querySelector('[data-ocid="challenge.media.section"]');
    const target = within(panel).getByTestId("details-target");
    const discussion = within(panel).getByRole("region", {
      name: "Challenge discussion",
    });
    // Without teaser or proof there is no media slot and no placeholder.
    expect(media).toBeNull();
    expect(
      panel.querySelector('[data-ocid="challenge.media.empty_state"]'),
    ).toBeNull();
    const follows = (a: Node, b: Node) =>
      Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    const heading = within(panel).getByRole("heading", { name: "Ordered" });
    expect(follows(heading, target)).toBe(true);
    expect(follows(target, discussion)).toBe(true);
  });

  it("shows 'Unlocks at $X MC' and no deadline or countdown before the target is reached", async () => {
    const user = userEvent.setup();
    installFakeClient(
      makeFakeClient({
        token: tokenJson("0.05"),
        ledger: { totalSupply: 800_000_000_000_000n, decimals: 8 }, // $400K
      }),
    );
    const high = backend.seedPledge(ALICE, "Far Away", {
      mcTarget: 900_000n,
    });
    await renderTimeline();
    await screen.findByText("$400.0K", {
      selector: '[data-testid="live-market-cap-value"]',
    });

    await user.click(
      await screen.findByTestId(`challenge-marker-pledge-${high}`),
    );
    const panel = await screen.findByTestId("challenge-details-panel");
    expect(within(panel).getByTestId("details-unlocks-at")).toHaveTextContent(
      "Unlocks at $900,000 MC",
    );
    expect(within(panel).queryByTestId("details-deadline")).toBeNull();
    expect(within(panel).queryByTestId("details-countdown")).toBeNull();
    expect(within(panel).getByTestId("details-status")).toHaveTextContent(
      "Locked",
    );
  });

  it("shows the deadline and countdown once the live market cap reaches the target", async () => {
    const user = userEvent.setup();
    installFakeClient(
      makeFakeClient({
        token: tokenJson("0.05"),
        ledger: { totalSupply: 800_000_000_000_000n, decimals: 8 }, // $400K
      }),
    );
    const reached = backend.seedPledge(ALICE, "Reached", {
      mcTarget: 300_000n,
    });
    await renderTimeline();
    await screen.findByText("$400.0K", {
      selector: '[data-testid="live-market-cap-value"]',
    });

    await user.click(
      await screen.findByTestId(`challenge-marker-pledge-${reached}`),
    );
    const panel = await screen.findByTestId("challenge-details-panel");
    expect(
      await within(panel).findByTestId("details-deadline"),
    ).toBeInTheDocument();
    expect(within(panel).queryByTestId("details-unlocks-at")).toBeNull();
    expect(within(panel).getByTestId("details-status")).toHaveTextContent(
      "Unlocked",
    );
  });

  it("draws a completed pledge with a glowing star glyph and a Completed card", async () => {
    const id = backend.seedPledge(ALICE, "Done Deal", {
      mcTarget: 2_000_000n,
      status: PledgeStatus.completed,
      pool: 1_000n,
    });
    await renderTimeline();
    const card = await screen.findByTestId(`challenge-marker-pledge-${id}`);
    expect(card).toHaveAttribute("data-status", "completed");
    expect(
      within(card.closest("article") as HTMLElement).getByTestId(
        "preview-status",
      ),
    ).toHaveTextContent("Completed");
    expect(
      screen
        .getByTestId(`marker-glyph-pledge-${id}`)
        .querySelector("svg.star-glow"),
    ).not.toBeNull();
  });

  it("shows an expired pledge with a target as an Expired card", async () => {
    const id = backend.seedPledge(ALICE, "Too Late", {
      mcTarget: 3_000_000n,
      status: PledgeStatus.expired,
    });
    await renderTimeline();
    const card = await screen.findByTestId(`challenge-marker-pledge-${id}`);
    expect(card).toHaveAttribute("data-status", "expired");
    expect(
      within(card.closest("article") as HTMLElement).getByTestId(
        "preview-status",
      ),
    ).toHaveTextContent("Expired");
  });

  it("renders a compact card with no proof placeholder when a pledge has no proof media", async () => {
    const id = backend.seedPledge(ALICE, "No Proof Yet", {
      mcTarget: 700_000n,
    });
    await renderTimeline();
    const article = (
      await screen.findByTestId(`challenge-marker-pledge-${id}`)
    ).closest("article") as HTMLElement;
    expect(within(article).queryByTestId("preview-media")).toBeNull();
    expect(
      within(article).queryByTestId("preview-media-placeholder"),
    ).toBeNull();
    expect(within(article).queryByText(/proof pending/i)).toBeNull();
    expect(Number.parseFloat(article.style.width)).toBeGreaterThanOrEqual(200);
    // Compact: header + body only, shorter than a card carrying a 16:9 media box.
    const full = previewMetrics(window.innerWidth || 1024);
    expect(Number.parseFloat(article.style.height)).toBeLessThan(full.height);
    expect(Number.parseFloat(article.style.height)).toBe(full.heightNoMedia);
  });

  it("shows every nearby card at once, without hover or a cluster badge, and never overlaps them", async () => {
    const ids = [
      backend.seedPledge(ALICE, "Near One", { mcTarget: 600_000n }),
      backend.seedPledge(ALICE, "Near Two", { mcTarget: 610_000n }),
      backend.seedPledge(ALICE, "Near Three", { mcTarget: 620_000n }),
    ];
    await renderTimeline();

    expect(
      screen.queryByRole("button", { name: /challenges near/i }),
    ).toBeNull();
    const cards = await Promise.all(
      ids.map((id) => screen.findByTestId(`challenge-marker-pledge-${id}`)),
    );
    for (const title of ["Near One", "Near Two", "Near Three"]) {
      expect(screen.getByText(title)).toBeInTheDocument();
    }

    // Every card on the page (demo milestones included) is pairwise disjoint.
    const all = Array.from(
      document.querySelectorAll<HTMLElement>("[data-timeline-card]"),
    );
    expect(all.length).toBeGreaterThanOrEqual(cards.length + 6);
    const rect = (el: HTMLElement) => {
      const left = Number.parseFloat(el.style.left);
      const top = Number.parseFloat(el.style.top);
      return {
        left,
        top,
        right: left + Number.parseFloat(el.style.width),
        bottom: top + Number.parseFloat(el.style.height),
      };
    };
    for (let i = 0; i < all.length; i++) {
      for (let j = i + 1; j < all.length; j++) {
        const a = rect(all[i]);
        const b = rect(all[j]);
        const overlaps =
          a.left < b.right &&
          b.left < a.right &&
          a.top < b.bottom &&
          b.top < a.bottom;
        expect(
          overlaps,
          `${all[i].dataset.testid} overlaps ${all[j].dataset.testid}`,
        ).toBe(false);
      }
    }
  });

  it("opens the modal for the clicked card and closes it again", async () => {
    const user = userEvent.setup();
    const ids = [
      backend.seedPledge(ALICE, "Near One", { mcTarget: 600_000n }),
      backend.seedPledge(ALICE, "Near Two", { mcTarget: 610_000n }),
    ];
    await renderTimeline();

    await user.click(
      await screen.findByTestId(`challenge-marker-pledge-${ids[1]}`),
    );
    const panel = await screen.findByTestId("challenge-details-panel");
    expect(panel).toHaveTextContent("Near Two");
    expect(
      screen.getByTestId(`challenge-marker-pledge-${ids[1]}`),
    ).toHaveAttribute("aria-pressed", "true");

    await user.click(screen.getByTestId("details-close-button"));
    await waitFor(() =>
      expect(screen.queryByTestId("challenge-details-panel")).toBeNull(),
    );
  });

  it("shows each challenge's own discussion in its modal and posts to that channel only", async () => {
    const user = userEvent.setup();
    const a = backend.seedPledge(ALICE, "Chat A", { mcTarget: 600_000n });
    const b = backend.seedPledge(ALICE, "Chat B", { mcTarget: 900_000n });
    backend.seedChatMessage(`challenge-${a}`, ALICE, "only on A");
    backend.seedChatMessage(`challenge-${b}`, ALICE, "only on B");
    signIn(ALICE);
    await renderTimeline();

    await user.click(await screen.findByTestId(`challenge-marker-pledge-${a}`));
    const panel = await screen.findByTestId("challenge-details-panel");
    const discussion = within(panel).getByRole("region", {
      name: "Challenge discussion",
    });
    expect(
      await within(discussion).findByText("only on A"),
    ).toBeInTheDocument();
    expect(within(discussion).queryByText("only on B")).toBeNull();
    expect(backend.chatCalls.listChatMessages).toHaveBeenCalledWith(
      `challenge-${a}`,
      null,
      expect.anything(),
    );

    await user.type(within(discussion).getByRole("textbox"), "hello A");
    await user.click(within(discussion).getByRole("button", { name: /send/i }));
    await waitFor(() =>
      expect(backend.chatCalls.postChatMessage).toHaveBeenCalledWith(
        `challenge-${a}`,
        "hello A",
      ),
    );
    expect(backend.chatCalls.postChatMessage).not.toHaveBeenCalledWith(
      `challenge-${b}`,
      expect.anything(),
    );
  });

  it("shows a demo milestone's discussion on its own milestone channel", async () => {
    const user = userEvent.setup();
    backend.seedChatMessage("milestone-1", ALICE, "milestone one talk");
    backend.seedChatMessage("general", ALICE, "general talk");
    await renderTimeline();

    await user.click(screen.getByTestId("challenge-marker-first-light"));
    const panel = await screen.findByTestId("challenge-details-panel");
    const discussion = within(panel).getByRole("region", {
      name: "Challenge discussion",
    });
    expect(
      await within(discussion).findByText("milestone one talk"),
    ).toBeInTheDocument();
    expect(within(discussion).queryByText("general talk")).toBeNull();
    // Signed-out visitors can read but not post.
    expect(within(discussion).queryByRole("textbox")).toBeNull();
  });
});
