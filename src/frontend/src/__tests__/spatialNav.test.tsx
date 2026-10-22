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

import {
  SpatialPages,
  useSpatialScrollGate,
} from "../components/ascension/SpatialPages";
import { snapSection } from "../lib/ascension/sceneOffset";
import { useAscensionStore } from "../lib/ascension/store";
import {
  SECTION_PATH,
  SECTION_POSITION,
  type Section,
  goToSection,
  sectionForPath,
  useSpatialNavStore,
} from "../lib/ui/spatialNavStore";

function Gate() {
  useSpatialScrollGate();
  return null;
}

function resetSpatial(): void {
  useSpatialNavStore.setState({ section: "erection", navigator: null });
  snapSection(0);
}

beforeEach(() => {
  resetSpatial();
});

afterEach(() => {
  cleanup();
  resetSpatial();
});

describe("sectionForPath", () => {
  it("maps /mission, /, /profile to their sections", () => {
    expect(sectionForPath("/mission")).toBe("mission");
    expect(sectionForPath("/")).toBe("erection");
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
    for (const s of ["mission", "erection", "profile"] as Section[]) {
      expect(sectionForPath(SECTION_PATH[s])).toBe(s);
    }
    expect(SECTION_POSITION.mission).toBeLessThan(SECTION_POSITION.erection);
    expect(SECTION_POSITION.erection).toBeLessThan(SECTION_POSITION.profile);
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

  it("lets everything through on the erection section", () => {
    const { reached, cleanupListeners } = setup();
    pointerDown(1);
    document.body.dispatchEvent(new WheelEvent("wheel", { bubbles: true }));
    document.body.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }),
    );
    cleanupListeners();
    expect(reached).toEqual(["pointerdown:1", "wheel", "keydown"]);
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
    act(() => useSpatialNavStore.getState().setSection("erection"));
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
      "erection",
    );
    expect(screen.queryByText("profile content")).not.toBeInTheDocument();

    act(() => useSpatialNavStore.getState().setSection("profile"));
    expect(screen.getByTestId("spatial-profile")).toHaveAttribute(
      "data-active",
      "true",
    );
    expect(screen.getByTestId("spatial-mission")).toHaveAttribute(
      "data-active",
      "false",
    );
    expect(screen.getByText("profile content")).toBeInTheDocument();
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
    expect(useSpatialNavStore.getState().section).toBe("erection");
  });

  it("leaves MC progress and target untouched across MISSION/PROFILE round trips", () => {
    useAscensionStore.setState({ progress: 0.37, target: 0.37 });
    render(<SpatialPages />);
    for (const s of ["mission", "profile", "erection"] as Section[]) {
      act(() => useSpatialNavStore.getState().setSection(s));
      expect(useAscensionStore.getState().progress).toBe(0.37);
      expect(useAscensionStore.getState().target).toBe(0.37);
    }
    expect(useSpatialNavStore.getState().section).toBe("erection");
  });
});
