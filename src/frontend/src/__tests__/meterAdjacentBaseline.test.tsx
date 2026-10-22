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
import { useAscensionStore } from "../lib/ascension/store";
import type * as VisualSettingsModule from "../lib/debug/visualSettings";
import { resetMarketStore } from "../lib/market/marketStore";
import AscensionPage from "../pages/Ascension";
import {
  installFakeClient,
  makeFakeClient,
  tokenJson,
} from "./marketTestUtils";
import { installDomShims, renderWithRouter, resetInfra } from "./mockInfra";
import { installMatchMedia, resetAscensionStore } from "./testUtils";

vi.mock(
  "@caffeineai/core-infrastructure",
  async () => (await import("./mockInfra")).infraModule,
);

/**
 * Characterization of behavior ADJACENT to the chat-drawer / erection-meter /
 * optional-overscroll change. It deliberately says nothing about the floating
 * ChatWidget placement, the HUD having no meter, or the exact set of visual
 * setting keys (three meter keys are being added). It pins what must survive:
 *   - every pre-existing visual setting keeps its default, limits, persistence
 *     and reset behaviour, and a settings blob saved before this change still
 *     loads (so existing users keep their debug values);
 *   - the two HUD readouts (live market cap and the ERECTION LEVEL status) stay
 *     visible, click-through and correct across scroll.
 * Component/store coverage in jsdom; nothing here is a browser paint.
 */

const KEY = "jbbj.visualSettings.v2";

/** Every visual setting that existed before the meter keys, at the approved defaults. */
const LEGACY_DEFAULTS = {
  chartLineWidth: 4,
  chartGlowIntensity: 1,
  timelineLineWidth: 4,
  timelineTickThickness: 2,
  timelineMarkerScale: 1,
  timelineLabelScale: 1,
  timelineCurrentMarkerScale: 1,
  logoHoverEnabled: true,
  logoCrossfadeMs: 0,
  challengeCardScale: 1,
  challengeCardSpacing: 60,
  challengeConnectorLength: 100,
  challengeCardParallax: 0.12,
  livingLogoEnabled: true,
  livingLogoIntensity: 1,
} as const;

const LEGACY_LIMITS = {
  chartLineWidth: { min: 0.5, max: 8, step: 0.25 },
  chartGlowIntensity: { min: 0, max: 3, step: 0.05 },
  timelineLineWidth: { min: 1, max: 8, step: 0.5 },
  timelineTickThickness: { min: 1, max: 6, step: 0.5 },
  timelineMarkerScale: { min: 0.5, max: 3, step: 0.05 },
  timelineLabelScale: { min: 0.6, max: 2.5, step: 0.05 },
  timelineCurrentMarkerScale: { min: 0.5, max: 3, step: 0.05 },
  logoCrossfadeMs: { min: 0, max: 1000, step: 25 },
  challengeCardScale: { min: 0.6, max: 1.6, step: 0.05 },
  challengeCardSpacing: { min: 0, max: 200, step: 4 },
  challengeConnectorLength: { min: 8, max: 240, step: 4 },
  challengeCardParallax: { min: 0, max: 0.4, step: 0.01 },
  livingLogoIntensity: { min: 0, max: 2, step: 0.05 },
} as const;

async function freshStore(): Promise<typeof VisualSettingsModule> {
  vi.resetModules();
  return await import("../lib/debug/visualSettings");
}

describe("pre-existing visual settings survive the meter keys being added", () => {
  beforeEach(() => {
    localStorage.clear();
  });
  afterEach(() => {
    localStorage.clear();
  });

  it("keeps every legacy default and slider limit unchanged", async () => {
    const m = await freshStore();
    expect(m.VISUAL_STORAGE_KEY).toBe(KEY);
    expect(m.VISUAL_DEFAULTS).toMatchObject(LEGACY_DEFAULTS);
    expect(m.useVisualSettings.getState()).toMatchObject(LEGACY_DEFAULTS);
    expect(m.VISUAL_SETTING_LIMITS).toMatchObject(LEGACY_LIMITS);
  });

  it("still loads a settings blob saved before this change (no meter keys) and keeps its values", async () => {
    localStorage.setItem(
      KEY,
      JSON.stringify({
        chartLineWidth: 4.5,
        chartGlowIntensity: 2,
        timelineLineWidth: 3,
        timelineTickThickness: 2.5,
        timelineMarkerScale: 1.5,
        timelineLabelScale: 1.2,
        timelineCurrentMarkerScale: 2,
        logoHoverEnabled: false,
        logoCrossfadeMs: 250,
        challengeCardScale: 1.25,
        challengeCardSpacing: 60,
        challengeConnectorLength: 120,
        challengeCardParallax: 0.3,
        livingLogoEnabled: false,
        livingLogoIntensity: 1.5,
      }),
    );
    const m = await freshStore();
    expect(m.useVisualSettings.getState()).toMatchObject({
      chartLineWidth: 4.5,
      chartGlowIntensity: 2,
      timelineLineWidth: 3,
      timelineTickThickness: 2.5,
      timelineMarkerScale: 1.5,
      timelineLabelScale: 1.2,
      timelineCurrentMarkerScale: 2,
      logoHoverEnabled: false,
      logoCrossfadeMs: 250,
      challengeCardScale: 1.25,
      challengeCardSpacing: 60,
      challengeConnectorLength: 120,
      challengeCardParallax: 0.3,
      livingLogoEnabled: false,
      livingLogoIntensity: 1.5,
    });
  });

  it("persists a changed legacy setting alongside the untouched legacy defaults and restores it after a reload", async () => {
    const first = await freshStore();
    first.setVisualSetting("timelineMarkerScale", 2);
    first.setVisualSetting("livingLogoEnabled", false);
    expect(JSON.parse(localStorage.getItem(KEY) ?? "null")).toMatchObject({
      ...LEGACY_DEFAULTS,
      timelineMarkerScale: 2,
      livingLogoEnabled: false,
    });

    const second = await freshStore();
    expect(second.useVisualSettings.getState()).toMatchObject({
      ...LEGACY_DEFAULTS,
      timelineMarkerScale: 2,
      livingLogoEnabled: false,
    });
  });

  it("clamps legacy numbers to their limits at runtime", async () => {
    const m = await freshStore();
    m.setVisualSetting("chartLineWidth", 999);
    m.setVisualSetting("challengeCardSpacing", -50);
    m.setVisualSetting("livingLogoIntensity", 9);
    const s = m.useVisualSettings.getState();
    expect(s.chartLineWidth).toBe(LEGACY_LIMITS.chartLineWidth.max);
    expect(s.challengeCardSpacing).toBe(LEGACY_LIMITS.challengeCardSpacing.min);
    expect(s.livingLogoIntensity).toBe(LEGACY_LIMITS.livingLogoIntensity.max);
  });

  it("Reset restores every legacy default and does not leave edited values for the next load", async () => {
    const m = await freshStore();
    m.setVisualSetting("chartLineWidth", 6);
    m.setVisualSetting("logoCrossfadeMs", 300);
    m.setVisualSetting("challengeConnectorLength", 200);
    m.setVisualSetting("livingLogoEnabled", false);
    m.resetVisualSettings();
    expect(m.useVisualSettings.getState()).toMatchObject(LEGACY_DEFAULTS);

    const reloaded = await freshStore();
    expect(reloaded.useVisualSettings.getState()).toMatchObject(
      LEGACY_DEFAULTS,
    );
  });
});

describe("HUD readouts on the Ascension page", () => {
  beforeAll(() => {
    installMatchMedia(true);
    installDomShims();
  });
  beforeEach(() => {
    resetAscensionStore();
    resetInfra();
    installFakeClient(
      makeFakeClient({
        token: tokenJson("0.05"),
        ledger: { totalSupply: 800_000_000_000_000n, decimals: 8 },
      }),
    );
  });
  afterEach(() => {
    cleanup();
    resetMarketStore();
  });

  it("shows the live market cap and the ERECTION LEVEL status together, each in a click-through fixed root", async () => {
    renderWithRouter(AscensionPage);
    await screen.findByTestId("layer-foreground");
    const cap = await screen.findByText("$400.0K", {
      selector: '[data-testid="live-market-cap-value"]',
    });
    const level = screen.getByRole("status", {
      name: "Current market cap reading",
    });
    expect(cap).toBeVisible();
    expect(level).toBeVisible();
    expect(screen.getByText("JBBJ Market Cap")).toBeVisible();
    expect(screen.getByText("ERECTION LEVEL")).toBeVisible();

    let root: HTMLElement | null = level;
    while (root && !root.classList.contains("fixed")) root = root.parentElement;
    expect(root).not.toBeNull();
    expect(root).toHaveClass("pointer-events-none");
    // The market cap block is likewise a fixed, click-through overlay.
    expect(screen.getByTestId("live-market-cap")).toHaveClass(
      "fixed",
      "pointer-events-none",
    );
  });

  it("keeps both readouts visible and the live value stable while scrolling the whole track", async () => {
    renderWithRouter(AscensionPage);
    await screen.findByTestId("layer-foreground");
    await screen.findByText("$400.0K", {
      selector: '[data-testid="live-market-cap-value"]',
    });
    for (const p of [0, 0.25, 0.6, 1]) {
      act(() => {
        useAscensionStore.setState({ target: p, progress: p });
      });
      expect(screen.getByTestId("live-market-cap-value")).toHaveTextContent(
        "$400.0K",
      );
      expect(screen.getByTestId("live-market-cap-value")).toBeVisible();
      expect(screen.getByTestId("current-mc")).toBeVisible();
    }
  });
});
