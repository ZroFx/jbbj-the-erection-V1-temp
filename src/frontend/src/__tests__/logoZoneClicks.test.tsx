import "@testing-library/jest-dom/vitest";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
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
import { InflatedLogoHover } from "../components/ascension/InflatedLogoHover";
import { mcToProgress } from "../lib/ascension/scale";
import { useAscensionStore } from "../lib/ascension/store";
import { resetMarketStore } from "../lib/market/marketStore";
import { useDialogStore } from "../lib/ui/dialogStore";
import { useSpatialNavStore } from "../lib/ui/spatialNavStore";
import {
  installFakeClient,
  makeFakeClient,
  tokenJson,
} from "./marketTestUtils";
import { installDomShims } from "./mockInfra";
import {
  installMatchMedia,
  resetAscensionStore,
  resetSpatialNav,
} from "./testUtils";

vi.mock(
  "@caffeineai/core-infrastructure",
  async () => (await import("./mockInfra")).infraModule,
);

/** Click and keyboard activation of the three inflated-logo zones. */

beforeAll(() => {
  installMatchMedia(true);
  installDomShims();
});
beforeEach(() => {
  resetAscensionStore();
  resetSpatialNav();
  useDialogStore.setState({ missionOpen: false, tokenOpen: false });
});
afterEach(() => {
  cleanup();
  resetSpatialNav();
  resetMarketStore();
});

const zone = (id: "jbbj" | "mission" | "erection") =>
  screen.getByTestId(`hover-zone-${id}`);

async function renderWithLiveMc() {
  installFakeClient(
    makeFakeClient({
      token: tokenJson("0.05"),
      ledger: { totalSupply: 800_000_000_000_000n, decimals: 8 }, // $400K
    }),
  );
  render(<InflatedLogoHover scale={1} />);
  // Wait for the live market cap to land in the market store.
  await act(async () => {
    const { refreshMarket } = await import("../lib/market/marketStore");
    await refreshMarket({ force: true });
  });
}

describe("logo zones are buttons", () => {
  it("exposes JBBJ, MISSION and ERECTION as labelled, focusable buttons", () => {
    render(<InflatedLogoHover scale={1} />);
    for (const id of ["jbbj", "mission", "erection"] as const) {
      expect(zone(id)).toHaveAttribute("role", "button");
      expect(zone(id)).toHaveAttribute("tabindex", "0");
      expect(zone(id)).toHaveAccessibleName();
    }
    expect(zone("jbbj")).toHaveAccessibleName(/token/i);
    expect(zone("mission")).toHaveAccessibleName(/mission/i);
  });
});

describe("JBBJ and MISSION zones", () => {
  it("click on JBBJ opens only the token info dialog", () => {
    render(<InflatedLogoHover scale={1} />);
    fireEvent.click(zone("jbbj"));
    expect(useDialogStore.getState()).toMatchObject({
      tokenOpen: true,
      missionOpen: false,
    });
  });

  it("click on MISSION goes to the Mission section and opens no popup", () => {
    render(<InflatedLogoHover scale={1} />);
    expect(useSpatialNavStore.getState().section).toBe("erection");
    fireEvent.click(zone("mission"));
    expect(useDialogStore.getState()).toMatchObject({
      tokenOpen: false,
      missionOpen: false,
    });
    expect(useSpatialNavStore.getState().section).toBe("mission");
  });

  it("MISSION asks the registered router navigator for the mission section", () => {
    const navigator = vi.fn();
    useSpatialNavStore.setState({ navigator });
    render(<InflatedLogoHover scale={1} />);
    fireEvent.click(zone("mission"));
    expect(navigator).toHaveBeenCalledWith("mission");
    expect(useDialogStore.getState().missionOpen).toBe(false);
  });

  it("Enter and Space activate JBBJ and MISSION; other keys do not", () => {
    render(<InflatedLogoHover scale={1} />);
    fireEvent.keyDown(zone("jbbj"), { key: "a" });
    fireEvent.keyDown(zone("mission"), { key: "Tab" });
    expect(useDialogStore.getState()).toMatchObject({
      tokenOpen: false,
      missionOpen: false,
    });
    expect(useSpatialNavStore.getState().section).toBe("erection");

    fireEvent.keyDown(zone("jbbj"), { key: "Enter" });
    expect(useDialogStore.getState().tokenOpen).toBe(true);
    fireEvent.keyDown(zone("mission"), { key: " " });
    expect(useSpatialNavStore.getState().section).toBe("mission");
    expect(useDialogStore.getState().missionOpen).toBe(false);
  });

  it("does nothing once the hero is no longer interactive", () => {
    render(<InflatedLogoHover scale={1} interactive={false} />);
    expect(zone("jbbj")).toHaveAttribute("aria-disabled", "true");
    expect(zone("jbbj")).toHaveAttribute("tabindex", "-1");
    fireEvent.click(zone("jbbj"));
    fireEvent.click(zone("mission"));
    fireEvent.keyDown(zone("jbbj"), { key: "Enter" });
    expect(useDialogStore.getState()).toMatchObject({
      tokenOpen: false,
      missionOpen: false,
    });
    expect(useSpatialNavStore.getState().section).toBe("erection");
  });
});

describe("ERECTION zone", () => {
  it("sets the scroll target to mcToProgress(liveMc) on click and keyboard", async () => {
    await renderWithLiveMc();
    const expected = mcToProgress(400_000);
    expect(expected).toBeGreaterThan(0);
    expect(expected).toBeLessThan(1);

    expect(useAscensionStore.getState().target).toBe(0);
    fireEvent.click(zone("erection"));
    expect(useAscensionStore.getState().target).toBeCloseTo(expected, 8);

    act(() => useAscensionStore.getState().setTarget(0.9));
    fireEvent.keyDown(zone("erection"), { key: "Enter" });
    expect(useAscensionStore.getState().target).toBeCloseTo(expected, 8);
    // It moves the scroll target only; no dialog opens.
    expect(useDialogStore.getState()).toMatchObject({
      tokenOpen: false,
      missionOpen: false,
    });
  });

  it("leaves the scroll target alone while the live market cap is unavailable", () => {
    installFakeClient(makeFakeClient()); // all sources offline
    render(<InflatedLogoHover scale={1} />);
    act(() => useAscensionStore.getState().setTarget(0.42));
    fireEvent.click(zone("erection"));
    expect(useAscensionStore.getState().target).toBe(0.42);
  });
});
