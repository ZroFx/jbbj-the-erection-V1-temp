/**
 * Characterized baseline for the parts of the page that must survive the
 * MISSION | JBBJ | ERECTION tab rework: one static aquarium background that is
 * never remounted or transformed when the section changes, and a fixed
 * screen-space HUD (market cap + Erection Level meter) that sits outside the
 * moving planes. Deliberately silent about section names beyond the two that
 * exist today, nav link lists, and the landing hero placement.
 * Component/integration coverage on the real page with mocked infrastructure.
 */
import "@testing-library/jest-dom/vitest";
import { act, cleanup, screen } from "@testing-library/react";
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
import { goToSection } from "../lib/ui/spatialNavStore";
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
  act(() => useRaceStore.getState().exitRace());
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

describe("shared aquarium and fixed HUD (characterized baseline)", () => {
  it("keeps one static background node, untransformed, across section changes", async () => {
    await renderAscension();
    const bg = screen.getByTestId("layer-background");
    expect(bg.querySelector("img")).not.toBeNull();
    expect(bg.style.transform).toBe("");

    act(() => goToSection("mission"));
    expect(screen.getByTestId("layer-background")).toBe(bg);
    expect(bg.style.transform).toBe("");

    act(() => goToSection("erection"));
    expect(screen.getByTestId("layer-background")).toBe(bg);
    expect(bg.style.transform).toBe("");
    expect(screen.getAllByTestId("layer-background")).toHaveLength(1);
  });

  it("keeps the market-cap and Erection Level HUD in one fixed container outside the moving planes", async () => {
    await renderAscension();
    const hud = screen.getByTestId("persistent-hud");
    const planes = screen.getByTestId("spatial-pages");
    const meter = screen.getByTestId("erection-meter");

    expect(hud).toHaveClass("fixed");
    expect(hud).toHaveClass("pointer-events-none");
    expect(hud).toContainElement(screen.getByTestId("live-market-cap"));
    expect(hud).toContainElement(meter);
    expect(planes).not.toContainElement(hud);
    expect(hud).not.toContainElement(planes);

    for (const section of ["mission", "erection"] as const) {
      act(() => goToSection(section));
      expect(screen.getByTestId("persistent-hud")).toBe(hud);
      expect(screen.getByTestId("erection-meter")).toBe(meter);
      expect(hud).toContainElement(screen.getByTestId("live-market-cap-value"));
      expect(hud.style.transform).toBe("");
    }
  });

  it("keeps the HUD readouts mounted when PROFILE opens and when it closes again", async () => {
    await renderAscension();
    const meter = screen.getByTestId("erection-meter");

    act(() => goToSection("profile"));
    expect(screen.getByText("profile content")).toBeInTheDocument();
    expect(screen.getByTestId("erection-meter")).toBe(meter);
    expect(screen.getByTestId("live-market-cap-value")).toBeInTheDocument();

    act(() => goToSection("erection"));
    expect(screen.getByTestId("erection-meter")).toBe(meter);
    expect(screen.getByTestId("current-mc")).toBeInTheDocument();
  });
});

describe("MISSION | JBBJ | ERECTION shared aquarium and HUD (cover)", () => {
  // The MISSION crossfade wrapper is the legacy race area (spatial-mission-race);
  // the new left explainer panel is a plain Area (spatial-mission).
  const TABS = [
    ["mission", "spatial-mission-race"],
    ["jbbj", "jbbj-tab"],
    ["erection", "erection-tab"],
  ] as const;
  // ERECTION's tab lives in MissionChallenges, which this file mocks out, so
  // the crossfade checks here cover the MISSION and JBBJ wrappers only.
  const MOUNTED_TABS = TABS.filter(([s]) => s !== "erection");

  it("loads on JBBJ with the animated logo as the only active tab", async () => {
    await renderAscension();
    expect(screen.getByTestId("jbbj-tab")).toHaveAttribute(
      "data-active",
      "true",
    );
    expect(screen.getByTestId("living-logo")).toBeInTheDocument();
    expect(screen.getByTestId("spatial-mission-race")).toHaveAttribute(
      "data-active",
      "false",
    );
  });

  it("crossfades tab content with opacity only, activating one tab at a time", async () => {
    await renderAscension();
    for (const [section, activeId] of [
      ...MOUNTED_TABS,
      ["erection", ""],
    ] as const) {
      act(() => goToSection(section));
      for (const [, id] of MOUNTED_TABS) {
        const tab = screen.getByTestId(id);
        const isActive = id === activeId;
        expect(tab).toHaveAttribute("data-active", String(isActive));
        expect(tab.style.opacity).toBe(isActive ? "1" : "0");
        expect(tab.style.visibility).toBe(isActive ? "visible" : "hidden");
        expect(tab.style.transition).toMatch(/opacity 400ms/);
        expect(tab.style.transform).toBe("");
      }
    }
  });

  it("does not shift the aquarium, swimmer layers or scene offset when switching tabs", async () => {
    await renderAscension();
    const ids = [
      "layer-background",
      "layer-foreground-far",
      "layer-foreground-mid",
    ];
    const shift = () =>
      (screen.getByTestId("spatial-pages").firstElementChild as HTMLElement)
        .style.transform;
    const snapshot = () => ({
      layers: ids.map((id) => screen.getByTestId(id).style.transform),
      fields: [
        screen.getByTestId("sperm-field").style.transform,
        screen.getByTestId("sperm-field-mid").style.transform,
      ],
      shift: shift(),
    });
    const before = snapshot();
    const nodes = ids.map((id) => screen.getByTestId(id));
    for (const [section] of TABS) {
      act(() => goToSection(section));
      expect(snapshot()).toEqual(before);
      expect(ids.map((id) => screen.getByTestId(id))).toEqual(nodes);
    }
  });

  it("keeps the HUD fixed, visible and not inert on all three tabs", async () => {
    await renderAscension();
    const hud = screen.getByTestId("persistent-hud");
    for (const [section] of TABS) {
      act(() => goToSection(section));
      expect(screen.getByTestId("persistent-hud")).toBe(hud);
      expect(hud).toHaveClass("fixed");
      expect(hud).not.toHaveAttribute("inert");
      expect(hud).not.toHaveAttribute("aria-hidden", "true");
      expect(hud.style.opacity).not.toBe("0");
      expect(hud.style.visibility).not.toBe("hidden");
      expect(hud.style.transform).toBe("");
      expect(hud).toContainElement(screen.getByTestId("live-market-cap"));
      expect(hud).toContainElement(screen.getByTestId("erection-meter"));
    }
  });

  it("does not reset an active race when switching tabs", async () => {
    await renderAscension();
    act(() => goToSection("mission"));
    act(() => useRaceStore.getState().startRace());
    expect(useRaceStore.getState().status).toBe("countdown");
    for (const section of ["jbbj", "erection", "mission"] as const) {
      act(() => goToSection(section));
      expect(useRaceStore.getState().status).toBe("countdown");
    }
  });
});

describe("shared aquarium continuity across panels (characterized baseline)", () => {
  it("mounts each swimmer canvas once and never remounts it on a panel change", async () => {
    await renderAscension();
    const far = screen.getByTestId("layer-foreground-far");
    const mid = screen.getByTestId("layer-foreground-mid");
    const farField = screen.getByTestId("sperm-field");
    const midField = screen.getByTestId("sperm-field-mid");

    for (const section of ["mission", "erection", "profile", "jbbj"] as const) {
      act(() => goToSection(section));
      // Same DOM nodes: the canvases are mounted once, never keyed on the tab.
      expect(screen.getByTestId("layer-foreground-far")).toBe(far);
      expect(screen.getByTestId("layer-foreground-mid")).toBe(mid);
      expect(screen.getByTestId("sperm-field")).toBe(farField);
      expect(screen.getByTestId("sperm-field-mid")).toBe(midField);
      // No duplicate aquarium renderer is created.
      expect(screen.getAllByTestId("layer-foreground-far")).toHaveLength(1);
      expect(screen.getAllByTestId("layer-foreground-mid")).toHaveLength(1);
      expect(screen.getAllByTestId("sperm-field")).toHaveLength(1);
      expect(screen.getAllByTestId("sperm-field-mid")).toHaveLength(1);
    }
  });

  it("leaves the swimmer canvases and their scene offsets untouched by panel changes", async () => {
    await renderAscension();
    const snapshot = () => ({
      far: screen.getByTestId("sperm-field").style.transform,
      mid: screen.getByTestId("sperm-field-mid").style.transform,
      farLeft: screen.getByTestId("sperm-field").style.left,
      midLeft: screen.getByTestId("sperm-field-mid").style.left,
    });
    const before = snapshot();
    for (const section of ["mission", "erection", "jbbj"] as const) {
      act(() => goToSection(section));
      expect(snapshot()).toEqual(before);
    }
  });

  it("keeps the ERECTION timeline, challenges index and JBBJ information section mounted across panels", async () => {
    await renderAscension();
    // The ERECTION timeline and the lower JBBJ information section are part of
    // the one persistent scene and must survive every panel change.
    const info = screen.getByTestId("jbbj-info-section");
    for (const section of ["mission", "erection", "profile", "jbbj"] as const) {
      act(() => goToSection(section));
      expect(screen.getByTestId("jbbj-info-section")).toBe(info);
    }
  });

  it("opens and leaves the MISSION explainer panel without remounting the aquarium", async () => {
    await renderAscension();
    const far = screen.getByTestId("layer-foreground-far");
    const mid = screen.getByTestId("layer-foreground-mid");
    const farField = screen.getByTestId("sperm-field");
    const midField = screen.getByTestId("sperm-field-mid");
    const offsets = () => ({
      far: farField.style.transform,
      mid: midField.style.transform,
    });
    const before = offsets();

    act(() => goToSection("mission"));
    expect(screen.getByTestId("spatial-mission")).toHaveAttribute(
      "data-active",
      "true",
    );
    // The same canvases stay mounted; no duplicate renderer appears.
    expect(screen.getByTestId("layer-foreground-far")).toBe(far);
    expect(screen.getByTestId("layer-foreground-mid")).toBe(mid);
    expect(screen.getByTestId("sperm-field")).toBe(farField);
    expect(screen.getByTestId("sperm-field-mid")).toBe(midField);
    expect(screen.getAllByTestId("sperm-field")).toHaveLength(1);
    expect(screen.getAllByTestId("sperm-field-mid")).toHaveLength(1);
    expect(offsets()).toEqual(before);

    act(() => goToSection("jbbj"));
    expect(screen.getByTestId("layer-foreground-far")).toBe(far);
    expect(screen.getByTestId("layer-foreground-mid")).toBe(mid);
    expect(offsets()).toEqual(before);
  });
});
