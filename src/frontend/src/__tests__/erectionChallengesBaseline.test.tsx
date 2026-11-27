import "@testing-library/jest-dom/vitest";
import {
  act,
  cleanup,
  fireEvent,
  screen,
  within,
} from "@testing-library/react";
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { MissionChallenges } from "../components/mission/MissionChallenges";
import { useAscensionStore } from "../lib/ascension/store";
import { resetMarketStore } from "../lib/market/marketStore";
import { goToSection } from "../lib/ui/spatialNavStore";
import { ALICE, type FakeBackend } from "./fakeBackend";
import { installDomShims, renderWithRouter, resetInfra } from "./mockInfra";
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
 * Characterized baseline: the real (unmocked) ERECTION challenges component
 * renders stored pledges from the backend on the timeline and opens their
 * details. Component/integration coverage against FakeBackend; the real
 * canister is not exercised. Silent about tab transitions, camera travel and
 * the upcoming challenges index.
 */

let backend: FakeBackend;

beforeAll(() => {
  installMatchMedia(true);
  installDomShims();
});
beforeEach(() => {
  resetAscensionStore();
  resetSpatialNav();
  backend = resetInfra();
  backend.seedProfile(ALICE, "alice_climbs");
});
afterEach(() => {
  cleanup();
  resetSpatialNav();
  resetMarketStore();
});

async function renderErection(): Promise<void> {
  renderWithRouter(() => <MissionChallenges />, {
    routes: [{ path: "/challenge/$id", component: () => <p>challenge</p> }],
  });
  act(() => goToSection("erection"));
  act(() => {
    useAscensionStore.setState({ target: 0.06, progress: 0.06 });
  });
}

async function cardOf(markerId: string): Promise<HTMLElement> {
  const marker = await screen.findByTestId(`challenge-marker-${markerId}`);
  return marker.closest("article") as HTMLElement;
}

describe("ERECTION stored challenges (characterized baseline)", () => {
  it("shows a stored pledge as a titled marker on the timeline", async () => {
    const id = backend.seedPledge(ALICE, "Stored Climb", {
      mcTarget: 500_000n,
    });
    await renderErection();

    expect(await cardOf(`pledge-${id}`)).toHaveTextContent("Stored Climb");
  });

  it("shows several stored pledges together", async () => {
    const a = backend.seedPledge(ALICE, "First Climb", { mcTarget: 400_000n });
    const b = backend.seedPledge(ALICE, "Second Climb", {
      mcTarget: 600_000n,
    });
    await renderErection();

    expect(await cardOf(`pledge-${a}`)).toHaveTextContent("First Climb");
    expect(await cardOf(`pledge-${b}`)).toHaveTextContent("Second Climb");
  });
});

describe("ERECTION challenges index", () => {
  async function openIndex(): Promise<HTMLElement> {
    fireEvent.click(
      await screen.findByRole("button", { name: "Open challenges index" }),
    );
    return screen.findByRole("complementary", { name: "Challenges index" });
  }

  it("lists challenges by market-cap target and filters them by search", async () => {
    backend.seedPledge(ALICE, "Zebra Climb", { mcTarget: 600_000n });
    backend.seedPledge(ALICE, "Alpha Climb", { mcTarget: 400_000n });
    await renderErection();
    const panel = await openIndex();

    await within(panel).findByText("Alpha Climb");
    const titles = within(panel)
      .getAllByRole("button")
      .map((b) => b.textContent ?? "");
    expect(titles.findIndex((t) => t.includes("Alpha Climb"))).toBeLessThan(
      titles.findIndex((t) => t.includes("Zebra Climb")),
    );

    fireEvent.change(within(panel).getByRole("searchbox"), {
      target: { value: "zebra" },
    });
    expect(within(panel).getByText("Zebra Climb")).toBeInTheDocument();
    expect(within(panel).queryByText("Alpha Climb")).toBeNull();

    fireEvent.change(within(panel).getByRole("searchbox"), {
      target: { value: "no-such-challenge" },
    });
    expect(
      within(panel).getByText("No challenges match your search."),
    ).toBeInTheDocument();
  });

  it("selecting an entry moves the shared target toward its market cap", async () => {
    backend.seedPledge(ALICE, "Target Climb", { mcTarget: 900_000n });
    await renderErection();
    const panel = await openIndex();
    const before = useAscensionStore.getState().target;
    fireEvent.click(await within(panel).findByText("Target Climb"));
    expect(useAscensionStore.getState().target).toBeGreaterThan(before);
  });

  it("is not offered outside the ERECTION tab", async () => {
    renderWithRouter(() => <MissionChallenges />, {
      routes: [{ path: "/challenge/$id", component: () => <p>challenge</p> }],
    });
    expect(
      screen.queryByRole("button", { name: "Open challenges index" }),
    ).toBeNull();
  });
});
