import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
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
import { useAscensionStore } from "../lib/ascension/store";
import { resetMarketStore } from "../lib/market/marketStore";
import { useDialogStore } from "../lib/ui/dialogStore";
import { useSpatialNavStore } from "../lib/ui/spatialNavStore";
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

const noDialogs = () =>
  expect(useDialogStore.getState()).toMatchObject({
    tokenOpen: false,
    missionOpen: false,
  });

describe("logo zones are buttons", () => {
  it("exposes JBBJ, MISSION and ERECTION as labelled, focusable buttons", () => {
    render(<InflatedLogoHover scale={1} />);
    for (const id of ["jbbj", "mission", "erection"] as const) {
      expect(zone(id)).toHaveAttribute("role", "button");
      expect(zone(id)).toHaveAttribute("tabindex", "0");
      expect(zone(id)).toHaveAccessibleName();
    }
    expect(zone("jbbj")).toHaveAccessibleName("JBBJ");
    expect(zone("mission")).toHaveAccessibleName(/mission/i);
    expect(zone("erection")).toHaveAccessibleName(/erection/i);
  });
});

describe("zone navigation", () => {
  it("click on JBBJ stays on the JBBJ tab and opens no popup", () => {
    render(<InflatedLogoHover scale={1} />);
    fireEvent.click(zone("jbbj"));
    noDialogs();
    expect(useSpatialNavStore.getState().section).toBe("jbbj");
  });

  it("click on MISSION goes to the Mission tab and opens no popup", () => {
    render(<InflatedLogoHover scale={1} />);
    expect(useSpatialNavStore.getState().section).toBe("jbbj");
    fireEvent.click(zone("mission"));
    noDialogs();
    expect(useSpatialNavStore.getState().section).toBe("mission");
  });

  it("click on ERECTION goes to the Erection tab without moving the scroll target", () => {
    render(<InflatedLogoHover scale={1} />);
    fireEvent.click(zone("erection"));
    noDialogs();
    expect(useSpatialNavStore.getState().section).toBe("erection");
    expect(useAscensionStore.getState().target).toBe(0);
  });

  it("MISSION asks the registered router navigator for the mission section", () => {
    const navigator = vi.fn();
    useSpatialNavStore.setState({ navigator });
    render(<InflatedLogoHover scale={1} />);
    fireEvent.click(zone("mission"));
    expect(navigator).toHaveBeenCalledWith("mission");
    fireEvent.click(zone("erection"));
    expect(navigator).toHaveBeenCalledWith("erection");
    expect(useDialogStore.getState().missionOpen).toBe(false);
  });

  it("Enter and Space activate zones; other keys do not", () => {
    render(<InflatedLogoHover scale={1} />);
    fireEvent.keyDown(zone("erection"), { key: "a" });
    fireEvent.keyDown(zone("mission"), { key: "Tab" });
    expect(useSpatialNavStore.getState().section).toBe("jbbj");

    fireEvent.keyDown(zone("mission"), { key: " " });
    expect(useSpatialNavStore.getState().section).toBe("mission");
    fireEvent.keyDown(zone("erection"), { key: "Enter" });
    expect(useSpatialNavStore.getState().section).toBe("erection");
    noDialogs();
  });

  it("does nothing once the JBBJ tab is no longer interactive", () => {
    render(<InflatedLogoHover scale={1} interactive={false} />);
    expect(zone("jbbj")).toHaveAttribute("aria-disabled", "true");
    expect(zone("jbbj")).toHaveAttribute("tabindex", "-1");
    fireEvent.click(zone("mission"));
    fireEvent.click(zone("erection"));
    fireEvent.keyDown(zone("mission"), { key: "Enter" });
    noDialogs();
    expect(useSpatialNavStore.getState().section).toBe("jbbj");
  });
});
