import {
  type CameraAnchorName,
  goToCameraTarget,
  snapCamera,
} from "@/lib/ascension/cameraController";
import { setSectionTarget, snapSection } from "@/lib/ascension/sceneOffset";
import { create } from "zustand";

/** The three main tabs; they share one aquarium and crossfade their content. */
export type MainSection = "mission" | "jbbj" | "erection";

/** A main tab, or the secondary PROFILE overlay that opens over the current tab. */
export type Section = MainSection | "profile";

/** Main tabs in header order. */
export const MAIN_SECTIONS: readonly MainSection[] = [
  "mission",
  "jbbj",
  "erection",
];

/**
 * Horizontal scene position. JBBJ (the landing) and ERECTION sit at the centre
 * (0); MISSION is one viewport to the LEFT (-1) and the PROFILE overlay one
 * viewport to the RIGHT (1). The scene offset spring shifts the one shared
 * aquarium by exactly this distance, so MISSION pans left and PROFILE pans
 * right while ERECTION only moves the vertical camera.
 */
export const SECTION_POSITION: Record<Section, number> = {
  mission: -1,
  jbbj: 0,
  erection: 0,
  profile: 1,
};

export const SECTION_PATH: Record<
  Section,
  "/mission" | "/" | "/erection" | "/profile"
> = {
  mission: "/mission",
  jbbj: "/",
  erection: "/erection",
  profile: "/profile",
};

/**
 * Vertical camera anchor of each main tab. ERECTION rides the upper world slot
 * (the market-cap timeline and challenges); JBBJ is the centre anchor (its
 * information section sits below, reached by scrolling). MISSION is a purely
 * horizontal destination, so it keeps the centre anchor and never travels up to
 * the ERECTION timeline.
 */
export const SECTION_CAMERA_ANCHOR: Record<MainSection, CameraAnchorName> = {
  mission: "jbbj",
  jbbj: "jbbj",
  erection: "upper",
};

export function isMainSection(section: Section): section is MainSection {
  return section !== "profile";
}

/** The spatial section a pathname shows, or null for ordinary routes. */
export function sectionForPath(pathname: string): Section | null {
  const clean =
    pathname.length > 1 ? pathname.replace(/\/+$/, "") || "/" : pathname;
  if (clean === "/") return "jbbj";
  if (clean === "/mission") return "mission";
  if (clean === "/erection") return "erection";
  if (clean === "/profile") return "profile";
  return null;
}

interface SpatialNavState {
  section: Section;
  /** The main tab shown (or shown beneath the PROFILE overlay). */
  mainSection: MainSection;
  /** Registered by Layout: pushes the section's URL through the router. */
  navigator: ((section: Section) => void) | null;
  /** Moves to `section` (no URL change). */
  setSection: (section: Section) => void;
  setNavigator: (fn: ((section: Section) => void) | null) => void;
}

const initialSection: Section =
  (typeof window !== "undefined"
    ? sectionForPath(window.location.pathname)
    : null) ?? "jbbj";
// Direct links land on their section without animating.
snapSection(SECTION_POSITION[initialSection]);
snapCamera(
  SECTION_CAMERA_ANCHOR[
    isMainSection(initialSection) ? initialSection : "jbbj"
  ],
);

/** Spatial section state; the URL is the source of truth, this mirrors it. */
export const useSpatialNavStore = create<SpatialNavState>((set, get) => ({
  section: initialSection,
  mainSection: isMainSection(initialSection) ? initialSection : "jbbj",
  navigator: null,
  setSection: (section) => {
    if (get().section === section) return;
    set(
      isMainSection(section) ? { section, mainSection: section } : { section },
    );
    setSectionTarget(SECTION_POSITION[section]);
    // Main tabs glide the shared vertical camera; the profile overlay only
    // moves the scene horizontally and leaves the camera where it is.
    if (isMainSection(section)) glideToSection(section);
  },
  setNavigator: (navigator) => set({ navigator }),
}));

/**
 * Glides the shared vertical camera to a main tab's anchor (MISSION and
 * ERECTION: the upper slot; JBBJ: the title). Also brings the camera back from
 * the JBBJ information section when JBBJ is already the active tab.
 */
export function glideToSection(section: MainSection): void {
  goToCameraTarget(SECTION_CAMERA_ANCHOR[section]);
}

/**
 * Goes to a section: through the router when Layout is mounted, else directly.
 * Every main-tab move (tab clicks, the animated title, the race entry) is
 * routed through the shared camera controller.
 */
export function goToSection(section: Section): void {
  const { navigator, setSection } = useSpatialNavStore.getState();
  if (navigator) navigator(section);
  else setSection(section);
  if (isMainSection(section)) glideToSection(section);
}
