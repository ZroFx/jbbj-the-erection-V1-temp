import "@testing-library/jest-dom/vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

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

import {
  SpatialPages,
  useSpatialScrollGate,
} from "../components/ascension/SpatialPages";
import { useAscensionStore } from "../lib/ascension/store";
import {
  MAIN_SECTIONS,
  SECTION_CAMERA_ANCHOR,
  SECTION_PATH,
  SECTION_POSITION,
  type Section,
  goToSection,
  sectionForPath,
  useSpatialNavStore,
} from "../lib/ui/spatialNavStore";
import { enterErectionNav, resetSpatialNav } from "./testUtils";

function Gate() {
  useSpatialScrollGate();
  return null;
}

function resetSpatial(): void {
  resetSpatialNav();
}

beforeEach(() => {
  resetSpatial();
});

afterEach(() => {
  cleanup();
  resetSpatial();
});

describe("sectionForPath", () => {
  it("maps /mission, / (JBBJ), /erection and /profile to their sections", () => {
    expect(sectionForPath("/mission")).toBe("mission");
    expect(sectionForPath("/")).toBe("jbbj");
    expect(sectionForPath("/erection")).toBe("erection");
    expect(sectionForPath("/profile")).toBe("profile");
  });

  it("ignores trailing slashes", () => {
    expect(sectionForPath("/mission/")).toBe("mission");
    expect(sectionForPath("/profile//")).toBe("profile");
  });

  it("returns null for ordinary routes", () => {
    expect(sectionForPath("/post/new")).toBeNull();
    expect(sectionForPath("/pledge/new")).toBeNull();
    expect(sectionForPath("/missions")).toBeNull();
  });

  it("keeps the section/path/position tables consistent", () => {
    for (const s of ["mission", "jbbj", "erection", "profile"] as Section[]) {
      expect(sectionForPath(SECTION_PATH[s])).toBe(s);
    }
  });

  it("pans MISSION one viewport left, keeps JBBJ/ERECTION centred and PROFILE right", () => {
    expect(SECTION_POSITION.mission).toBe(-1);
    expect(SECTION_POSITION.jbbj).toBe(0);
    expect(SECTION_POSITION.erection).toBe(0);
    expect(SECTION_POSITION.profile).toBe(1);
    expect(MAIN_SECTIONS).toEqual(["mission", "jbbj", "erection"]);
  });
});

describe("useSpatialScrollGate", () => {
  function setup() {
    render(<Gate />);
    const reached: string[] = [];
    const record = (e: Event) => {
      reached.push(
        e.type === "pointerdown"
          ? `${e.type}:${(e as MouseEvent).button}`
          : e.type,
      );
    };
    // Registered after the gate, like the scroll controller.
    for (const type of ["pointerdown", "wheel", "keydown"]) {
      window.addEventListener(type, record);
    }
    const cleanupListeners = () => {
      for (const type of ["pointerdown", "wheel", "keydown"]) {
        window.removeEventListener(type, record);
      }
    };
    return { reached, cleanupListeners };
  }

  function pointerDown(button: number) {
    document.body.dispatchEvent(
      new MouseEvent("pointerdown", { bubbles: true, button }),
    );
  }

  it("lets everything through on the erection section once the camera has arrived", () => {
    const { reached, cleanupListeners } = setup();
    act(() => enterErectionNav());
    pointerDown(1);
    document.body.dispatchEvent(new WheelEvent("wheel", { bubbles: true }));
    document.body.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }),
    );
    cleanupListeners();
    expect(reached).toEqual(["pointerdown:1", "wheel", "keydown"]);
  });

  it("holds the erection scroll back while the camera is not in the upper slot", () => {
    const { reached, cleanupListeners } = setup();
    act(() => useSpatialNavStore.getState().setSection("erection"));
    pointerDown(1);
    document.body.dispatchEvent(new WheelEvent("wheel", { bubbles: true }));
    cleanupListeners();
    expect(reached).toEqual([]);
  });

  it("lets wheel through on the JBBJ landing tab to drive the shared camera", () => {
    const { reached, cleanupListeners } = setup();
    document.body.dispatchEvent(new WheelEvent("wheel", { bubbles: true }));
    pointerDown(1);
    cleanupListeners();
    // Wheel reaches the camera controller; middle-click autoscroll does not.
    expect(reached).toEqual(["wheel"]);
  });

  it("cuts wheel off on the MISSION tab", () => {
    const { reached, cleanupListeners } = setup();
    act(() => useSpatialNavStore.getState().setSection("mission"));
    document.body.dispatchEvent(new WheelEvent("wheel", { bubbles: true }));
    cleanupListeners();
    expect(reached).toEqual([]);
  });

  it("lets a primary-button pointerdown through off the erection section", () => {
    const { reached, cleanupListeners } = setup();
    act(() => useSpatialNavStore.getState().setSection("mission"));
    pointerDown(0);
    cleanupListeners();
    expect(reached).toEqual(["pointerdown:0"]);
  });

  it("stops middle-button pointerdown, wheel and scroll keys off the erection section", () => {
    const { reached, cleanupListeners } = setup();
    act(() => useSpatialNavStore.getState().setSection("profile"));
    pointerDown(1);
    document.body.dispatchEvent(new WheelEvent("wheel", { bubbles: true }));
    document.body.dispatchEvent(
      new KeyboardEvent("keydown", { key: "PageDown", bubbles: true }),
    );
    // Non-scroll keys still reach other handlers.
    document.body.dispatchEvent(
      new KeyboardEvent("keydown", { key: "a", bubbles: true }),
    );
    cleanupListeners();
    expect(reached).toEqual(["keydown"]);
  });

  it("stops middle-button pointerdown again once back on the mission section", () => {
    const { reached, cleanupListeners } = setup();
    act(() => useSpatialNavStore.getState().setSection("mission"));
    pointerDown(1);
    act(() => enterErectionNav());
    pointerDown(1);
    cleanupListeners();
    expect(reached).toEqual(["pointerdown:1"]);
  });
});

describe("SpatialPages and section switching", () => {
  it("marks only the active area and mounts the profile on first visit", () => {
    render(<SpatialPages />);
    expect(screen.getByTestId("spatial-pages")).toHaveAttribute(
      "data-section",
      "jbbj",
    );
    expect(screen.queryByText("profile content")).not.toBeInTheDocument();

    act(() => useSpatialNavStore.getState().setSection("profile"));
    // The tab beneath the profile overlay is remembered.
    expect(useSpatialNavStore.getState().mainSection).toBe("jbbj");
    expect(screen.getByTestId("spatial-profile")).toHaveAttribute(
      "data-active",
      "true",
    );
    expect(screen.getByTestId("spatial-mission")).toHaveAttribute(
      "data-active",
      "false",
    );
    expect(screen.getByText("profile content")).toBeInTheDocument();
    // The MISSION explainer panel sits one viewport to the LEFT of the landing.
    expect(screen.getByTestId("spatial-mission")).toHaveStyle({
      left: "-100%",
    });
  });

  it("switches goToSection directly to the section when no router navigator is set", () => {
    goToSection("mission");
    expect(useSpatialNavStore.getState().section).toBe("mission");
  });

  it("routes goToSection through the registered navigator when present", () => {
    const navigator = vi.fn();
    useSpatialNavStore.getState().setNavigator(navigator);
    goToSection("profile");
    expect(navigator).toHaveBeenCalledWith("profile");
    expect(useSpatialNavStore.getState().section).toBe("jbbj");
  });

  it("leaves MC progress and target untouched across MISSION/PROFILE round trips", () => {
    useAscensionStore.setState({ progress: 0.37, target: 0.37 });
    render(<SpatialPages />);
    for (const s of ["mission", "profile", "erection", "jbbj"] as Section[]) {
      act(() => useSpatialNavStore.getState().setSection(s));
      expect(useAscensionStore.getState().progress).toBe(0.37);
      expect(useAscensionStore.getState().target).toBe(0.37);
    }
    expect(useSpatialNavStore.getState().section).toBe("jbbj");
  });

  it("places MISSION one viewport left, PROFILE one right and keeps the camera anchor", () => {
    render(<SpatialPages />);
    // MISSION is a horizontal destination: left:-100%, centre camera anchor.
    expect(screen.getByTestId("spatial-mission")).toHaveStyle({
      left: "-100%",
    });
    expect(SECTION_CAMERA_ANCHOR.mission).toBe("jbbj");
    // ERECTION rides the upper world slot (the timeline).
    expect(SECTION_CAMERA_ANCHOR.erection).toBe("upper");
    // PROFILE is one viewport to the right.
    expect(screen.getByTestId("spatial-profile")).toHaveStyle({ left: "100%" });
  });
});
