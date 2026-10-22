import { setSectionTarget, snapSection } from "@/lib/ascension/sceneOffset";
import { create } from "zustand";

export type Section = "mission" | "erection" | "profile";

/** Position on the horizontal axis: MISSION <- THE ERECTION -> PROFILE. */
export const SECTION_POSITION: Record<Section, number> = {
  mission: -1,
  erection: 0,
  profile: 1,
};

export const SECTION_PATH: Record<Section, "/mission" | "/" | "/profile"> = {
  mission: "/mission",
  erection: "/",
  profile: "/profile",
};

/** The spatial section a pathname shows, or null for ordinary routes. */
export function sectionForPath(pathname: string): Section | null {
  const clean =
    pathname.length > 1 ? pathname.replace(/\/+$/, "") || "/" : pathname;
  if (clean === "/") return "erection";
  if (clean === "/mission") return "mission";
  if (clean === "/profile") return "profile";
  return null;
}

interface SpatialNavState {
  section: Section;
  /** Registered by Layout: pushes the section's URL through the router. */
  navigator: ((section: Section) => void) | null;
  /** Moves the spring toward `section` (no URL change). */
  setSection: (section: Section) => void;
  setNavigator: (fn: ((section: Section) => void) | null) => void;
}

const initialSection: Section =
  (typeof window !== "undefined"
    ? sectionForPath(window.location.pathname)
    : null) ?? "erection";
// Direct links land on their section without animating.
snapSection(SECTION_POSITION[initialSection]);

/** Spatial section state; the URL is the source of truth, this mirrors it. */
export const useSpatialNavStore = create<SpatialNavState>((set, get) => ({
  section: initialSection,
  navigator: null,
  setSection: (section) => {
    if (get().section === section) return;
    set({ section });
    setSectionTarget(SECTION_POSITION[section]);
  },
  setNavigator: (navigator) => set({ navigator }),
}));

/** Goes to a section: through the router when Layout is mounted, else directly. */
export function goToSection(section: Section): void {
  const { navigator, setSection } = useSpatialNavStore.getState();
  if (navigator) navigator(section);
  else setSection(section);
}
