/**
 * Baseline for the real page across the MISSION | JBBJ | ERECTION tabs and the
 * profile overlay: the page loads on JBBJ with the logo, the tabs switch while
 * the live HUD stays mounted, the logo zones navigate, and MISSION shows the
 * explainer panel with the racing game disabled.
 */
import "@testing-library/jest-dom/vitest";
import {
  act,
  cleanup,
  fireEvent,
  screen,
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

vi.mock("@/components/MissionDialog", () => ({
  MissionBody: () => <p>mission body</p>,
  missionEyebrowClass: "eyebrow",
}));
vi.mock("@/pages/Profile", () => ({
  ProfileContent: () => <p>profile content</p>,
}));
vi.mock("@/components/mission/MissionChallenges", () => ({
  MissionChallenges: () => <p>mission challenges</p>,
}));
vi.mock(
  "@caffeineai/core-infrastructure",
  async () => (await import("./mockInfra")).infraModule,
);

import { resetMarketStore } from "../lib/market/marketStore";
import { useRaceStore } from "../lib/race";
import { useDialogStore } from "../lib/ui/dialogStore";
import { goToSection, useSpatialNavStore } from "../lib/ui/spatialNavStore";
import AscensionPage from "../pages/Ascension";
import { installDomShims, renderWithRouter, resetInfra } from "./mockInfra";
import {
  installMatchMedia,
  resetAscensionStore,
  resetSpatialNav,
} from "./testUtils";

beforeAll(() => {
  installMatchMedia(true);
  installDomShims();
});
beforeEach(() => {
  resetAscensionStore();
  resetInfra();
  resetSpatialNav();
  useDialogStore.setState({ missionOpen: false, tokenOpen: false });
  act(() => {
    useRaceStore.getState().exitRace();
    useRaceStore.setState({ personalBest: null });
  });
});
afterEach(() => {
  cleanup();
  act(() => useRaceStore.getState().exitRace());
  resetSpatialNav();
  resetMarketStore();
});

async function renderAscension(): Promise<void> {
  renderWithRouter(AscensionPage);
  await screen.findByTestId("layer-foreground");
}

describe("tab navigation on the real page", () => {
  it("loads on JBBJ with the animated logo and the live HUD", async () => {
    await renderAscension();
    expect(screen.getByTestId("spatial-pages")).toHaveAttribute(
      "data-section",
      "jbbj",
    );
    expect(screen.getByTestId("jbbj-tab")).toHaveAttribute(
      "data-active",
      "true",
    );
    expect(screen.getByTestId("hero-logo")).toBeInTheDocument();
    expect(screen.getByTestId("living-logo")).toBeInTheDocument();
    expect(screen.getByTestId("hero-title")).toHaveAccessibleName(
      "JBBJ: THE ERECTION",
    );
    expect(screen.getByTestId("spatial-mission")).toHaveAttribute(
      "data-active",
      "false",
    );
    expect(screen.getByTestId("current-mc")).toHaveTextContent("$0");
    expect(screen.getByTestId("live-market-cap-value")).toBeInTheDocument();
  });

  it("switches between MISSION, ERECTION, PROFILE and JBBJ, crossfading content and keeping the HUD mounted", async () => {
    await renderAscension();
    const pages = screen.getByTestId("spatial-pages");
    const meter = screen.getByTestId("erection-meter");

    act(() => goToSection("mission"));
    expect(pages).toHaveAttribute("data-section", "mission");
    expect(screen.getByTestId("spatial-mission")).toHaveAttribute(
      "data-active",
      "true",
    );
    expect(screen.getByTestId("jbbj-tab")).toHaveAttribute(
      "data-active",
      "false",
    );
    expect(screen.getByTestId("current-mc")).toBeInTheDocument();

    act(() => goToSection("erection"));
    expect(pages).toHaveAttribute("data-section", "erection");
    expect(screen.getByTestId("spatial-mission")).toHaveAttribute(
      "data-active",
      "false",
    );

    act(() => goToSection("profile"));
    expect(pages).toHaveAttribute("data-section", "profile");
    expect(screen.getByTestId("spatial-profile")).toHaveAttribute(
      "data-active",
      "true",
    );
    expect(screen.getByText("profile content")).toBeInTheDocument();
    // The tab beneath the overlay is remembered.
    expect(useSpatialNavStore.getState().mainSection).toBe("erection");

    act(() => goToSection("jbbj"));
    expect(pages).toHaveAttribute("data-section", "jbbj");
    expect(screen.getByTestId("jbbj-tab")).toHaveAttribute(
      "data-active",
      "true",
    );
    expect(screen.getByTestId("erection-meter")).toBe(meter);
  });

  it("MISSION and ERECTION logo zones navigate; the JBBJ zone stays put and opens no dialog", async () => {
    await renderAscension();
    fireEvent.click(screen.getByTestId("hover-zone-jbbj"));
    expect(useSpatialNavStore.getState().section).toBe("jbbj");
    expect(useDialogStore.getState().tokenOpen).toBe(false);

    fireEvent.click(screen.getByTestId("hover-zone-mission"));
    expect(useSpatialNavStore.getState().section).toBe("mission");
    expect(screen.getByTestId("spatial-pages")).toHaveAttribute(
      "data-section",
      "mission",
    );

    act(() => goToSection("jbbj"));
    fireEvent.click(screen.getByTestId("hover-zone-erection"));
    expect(useSpatialNavStore.getState().section).toBe("erection");
  });

  it("returning to the JBBJ title restores the central landing position", async () => {
    await renderAscension();
    act(() => goToSection("mission"));
    expect(useSpatialNavStore.getState().section).toBe("mission");

    // The JBBJ title is the landing: returning to it restores the centre.
    act(() => goToSection("jbbj"));
    expect(useSpatialNavStore.getState().section).toBe("jbbj");
    expect(useSpatialNavStore.getState().mainSection).toBe("jbbj");
    expect(screen.getByTestId("spatial-pages")).toHaveAttribute(
      "data-section",
      "jbbj",
    );
    expect(screen.getByTestId("jbbj-tab")).toHaveAttribute(
      "data-active",
      "true",
    );
    // The JBBJ logo zone is interactive again on the landing.
    expect(screen.getByTestId("hover-zone-jbbj")).toHaveAttribute(
      "tabindex",
      "0",
    );
  });
});

describe("MISSION explainer panel (racing disabled)", () => {
  it("shows the explainer copy and no RACE NOW entry on MISSION", async () => {
    await renderAscension();
    act(() => goToSection("mission"));
    const mission = screen.getByTestId("spatial-mission");
    expect(mission).toHaveAttribute("data-active", "true");
    // The MISSION panel is the explainer copy, not the race section.
    expect(
      within(mission).getByText("WELCOME TO THE ERECTION."),
    ).toBeInTheDocument();
    expect(within(mission).getByText("HOW HARD R U?")).toBeInTheDocument();
    // The racing game is disabled: no RACE NOW entry anywhere.
    expect(screen.queryByTestId("race-now-button")).toBeNull();
    expect(screen.queryByText(/race now/i)).toBeNull();
  });

  it("shows the 16:9 placeholder with a non-playing play icon and the exact copy", async () => {
    await renderAscension();
    act(() => goToSection("mission"));
    const mission = screen.getByTestId("spatial-mission");

    // The 16:9 placeholder reads THE MISSION — COMING SOON and is not a player.
    const placeholder = within(mission).getByRole("img", {
      name: /the mission video/i,
    });
    expect(placeholder).toHaveClass("aspect-video");
    expect(placeholder).toHaveTextContent("THE MISSION — COMING SOON");
    expect(placeholder.querySelector("video")).toBeNull();
    expect(placeholder.querySelector("button")).toBeNull();

    // The exact supplied copy, in order.
    expect(
      within(mission).getByText("WELCOME TO THE ERECTION."),
    ).toBeInTheDocument();
    expect(
      within(mission).getByText(/Some people invest in crypto\./),
    ).toBeInTheDocument();
    expect(
      within(mission).getByText(/Everybody has a price\./),
    ).toBeInTheDocument();
    expect(within(mission).getByText("HOW HARD R U?")).toBeInTheDocument();
    expect(
      within(mission).getByRole("button", { name: "EXPLORE THE ERECTION" }),
    ).toBeInTheDocument();
  });

  it("EXPLORE THE ERECTION navigates up to the ERECTION timeline", async () => {
    const user = userEvent.setup();
    await renderAscension();
    act(() => goToSection("mission"));
    await user.click(
      within(screen.getByTestId("spatial-mission")).getByRole("button", {
        name: "EXPLORE THE ERECTION",
      }),
    );
    expect(useSpatialNavStore.getState().section).toBe("erection");
    expect(screen.getByTestId("spatial-pages")).toHaveAttribute(
      "data-section",
      "erection",
    );
  });

  it("mounts no racing HUD, boost meter, timer, obstacle or gameplay control", async () => {
    await renderAscension();
    act(() => goToSection("mission"));
    for (const id of [
      "race-now-button",
      "race-entry",
      "race.hud",
      "race.hud_root",
      "race.boost_meter",
      "race.time",
      "race.progress_value",
      "race.countdown",
      "race.layer",
      "race.player",
      "race.touch_steer",
      "race.touch_boost",
      "race.finish_panel",
    ]) {
      expect(screen.queryByTestId(id), id).toBeNull();
    }
    expect(document.querySelector('[data-ocid="race.panel"]')).toBeNull();
    expect(
      document.querySelector('[data-ocid="race.canvas_target"]'),
    ).toBeNull();
    expect(
      document.querySelector('[data-testid^="race.obstacle."]'),
    ).toBeNull();
  });

  it("keeps the lower JBBJ information section in the persistent scene", async () => {
    await renderAscension();
    // The lower JBBJ information section is part of the one persistent scene
    // and must survive every panel change.
    const info = screen.getByTestId("jbbj-info-section");
    for (const section of ["mission", "erection", "profile", "jbbj"] as const) {
      act(() => goToSection(section));
      expect(screen.getByTestId("jbbj-info-section")).toBe(info);
    }
  });
});
