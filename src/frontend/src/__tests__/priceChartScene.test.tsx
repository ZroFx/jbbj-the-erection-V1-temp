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
import { resetSceneReady } from "../lib/ascension/sceneReady";
import { useAscensionStore } from "../lib/ascension/store";
import { resetMarketStore } from "../lib/market/marketStore";
import { goToSection } from "../lib/ui/spatialNavStore";
import AscensionPage from "../pages/Ascension";
import {
  dailyRows,
  installFakeClient,
  makeFakeClient,
  ohlcvJson,
  tokenJson,
} from "./marketTestUtils";
import { installDomShims, renderWithRouter, resetInfra } from "./mockInfra";
import {
  installMatchMedia,
  resetAscensionStore,
  resetSpatialNav,
  translateY,
} from "./testUtils";

/**
 * Ascension page integration for the JBBJ hero. The JBBJ tab is now only the
 * animated logo (the price chart no longer mounts in the hero), and the logo
 * still travels and fades with the scroll. Market data comes from an injected
 * client (no network).
 */

vi.mock(
  "@caffeineai/core-infrastructure",
  async () => (await import("./mockInfra")).infraModule,
);

const TODAY_SEC = Math.floor(Date.now() / 86_400_000) * 86_400;
const LEDGER_8M = { totalSupply: 800_000_000_000_000n, decimals: 8 };

beforeAll(() => {
  installMatchMedia(true);
  installDomShims();
});
beforeEach(() => {
  resetAscensionStore();
  resetSpatialNav();
  resetInfra();
  resetSceneReady();
});
afterEach(() => {
  cleanup();
  resetSpatialNav();
  resetMarketStore();
  resetSceneReady();
});

const depth = (id: string) =>
  screen
    .getByTestId("layer-foreground")
    .querySelector<HTMLElement>(`[data-depth="${id}"]`) as HTMLElement;

function setProgress(p: number) {
  act(() => {
    useAscensionStore.setState({ target: p, progress: p });
  });
}

async function renderAscension() {
  installFakeClient(
    makeFakeClient({
      token: tokenJson("0.05"),
      ledger: LEDGER_8M,
      ohlcv: ohlcvJson(dailyRows(31, TODAY_SEC, (i) => 0.001 * (1 + i))),
    }),
  );
  renderWithRouter(AscensionPage);
  await screen.findByTestId("layer-foreground");
}

describe("JBBJ hero on the Ascension page", () => {
  it("shows the animated logo with the original market-cap line in the hero group", async () => {
    await renderAscension();
    const group = screen.getByTestId("hero-group");
    expect(group).toContainElement(screen.getByTestId("living-logo"));
    expect(group).toContainElement(screen.getByTestId("hero-logo"));
    expect(group).toContainElement(screen.getByTestId("price-chart"));
  });

  it("lives in the near parallax wrapper, pinned at the origin on JBBJ and travelling with it on other tabs", async () => {
    await renderAscension();
    const near = depth("near");
    expect(near).toContainElement(screen.getByTestId("hero-logo"));
    for (const other of ["far", "mid"]) {
      expect(depth(other)).not.toContainElement(
        screen.getByTestId("hero-logo"),
      );
    }
    // JBBJ: the wrapper stays at the origin whatever the camera does.
    setProgress(0.03);
    expect(translateY(near)).toBe(0);

    act(() => goToSection("mission"));
    const before = translateY(near);
    setProgress(0.04);
    expect(translateY(near)).toBeGreaterThan(before);
    expect(near).toContainElement(screen.getByTestId("hero-logo"));
  });

  it("keeps the JBBJ logo visible at any scroll progress and fades it on other tabs", async () => {
    await renderAscension();
    const logo = screen.getByTestId("hero-logo");
    const fader = screen.getByTestId("jbbj-tab").parentElement as HTMLElement;
    expect(fader).toContainElement(logo);
    expect(Number(fader.style.opacity)).toBe(1);

    setProgress(0.05);
    expect(Number(fader.style.opacity)).toBe(1);

    act(() => goToSection("mission"));
    setProgress(0.025);
    expect(Number(fader.style.opacity)).toBeCloseTo(0.5, 6);
    setProgress(0.05);
    expect(Number(fader.style.opacity)).toBe(0);

    setProgress(0);
    expect(Number(fader.style.opacity)).toBe(1);
  });
});
