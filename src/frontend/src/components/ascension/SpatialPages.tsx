import { MissionBody, missionEyebrowClass } from "@/components/MissionDialog";
import { JbbjInfoSection } from "@/components/jbbj/JbbjInfoSection";
import MissionIntroPanel from "@/components/mission/MissionIntroPanel";
import {
  CAMERA_ANCHORS,
  goToCameraTarget,
  interruptCamera,
  isCameraAt,
  isCameraTravelling,
  useCameraOffset,
} from "@/lib/ascension/cameraController";
import { CAMERA_PARALLAX } from "@/lib/ascension/config";
import { SCENE_DEPTH, useSceneOffset } from "@/lib/ascension/sceneOffset";
import { useAscensionStore } from "@/lib/ascension/store";
import { isRaceActive, useRaceStore } from "@/lib/race";
import {
  type MainSection,
  type Section,
  useSpatialNavStore,
} from "@/lib/ui/spatialNavStore";
import { cn } from "@/lib/utils";
import { ProfileContent } from "@/pages/Profile";
import { ChevronDown, ChevronUp } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { TAB_FADE_MS, TabFade } from "./TabFade";

interface SceneShiftProps {
  depth: number;
  className?: string;
  children: ReactNode;
}

interface CameraPlaneProps {
  /** Parallax factor (CAMERA_PARALLAX) applied to the camera's vertical travel. */
  factor: number;
  /** World anchor (screens) where the plane's content is centred on screen. */
  anchor: number;
  className?: string;
  children: ReactNode;
}

/**
 * Wraps a plane of content so it rides the shared vertical camera: it is drawn
 * (anchor - cameraY) * viewportHeight * factor px from home using the CSS
 * `translate` property, leaving `transform` to the horizontal scene offset.
 */
export function CameraPlane({
  factor,
  anchor,
  className,
  children,
}: CameraPlaneProps) {
  const ref = useRef<HTMLDivElement>(null);
  useCameraOffset(ref, factor, anchor);
  return (
    <div
      ref={ref}
      className={cn("pointer-events-none will-change-[translate]", className)}
    >
      {children}
    </div>
  );
}

/**
 * Full-viewport fixed wrapper that carries the scene's horizontal offset
 * (drawer + section) for whatever HUD it wraps, so those parts slide away
 * together with the layer at the same depth.
 */
export function SceneShift({ depth, className, children }: SceneShiftProps) {
  const ref = useRef<HTMLDivElement>(null);
  useSceneOffset(ref, depth);
  return (
    <div
      ref={ref}
      className={cn(
        "pointer-events-none fixed inset-0 will-change-transform",
        className,
      )}
    >
      {children}
    </div>
  );
}

const SCROLL_KEYS = new Set([
  "ArrowUp",
  "ArrowDown",
  "PageUp",
  "PageDown",
  "Home",
  "End",
  "d",
  "D",
]);

/** Keys that steer or boost the racer (mirrors the race input map). */
const RACE_KEYS = new Set([
  "w",
  "W",
  "a",
  "A",
  "s",
  "S",
  "d",
  "D",
  "ArrowUp",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
  "Shift",
]);

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === "INPUT" ||
    tag === "TEXTAREA" ||
    tag === "SELECT" ||
    target.isContentEditable
  );
}

/**
 * Wheel, touch and scroll keys reach the controller only where they mean
 * something: on JBBJ they drive the shared vertical camera between the title
 * and the information section, and on ERECTION they drive the MC scroll
 * progress once the camera has ARRIVED in the upper slot. MISSION (the race
 * loop owns its camera, and nothing scrolls into the course before the race
 * starts) and the PROFILE overlay (native scrolling) cut them off. Middle-click
 * autoscroll only ever drives the ERECTION progress. Race keys only steer
 * while MISSION is the active section. It registers its window listeners before
 * the controller and race input do (call it first in the page), so
 * stopImmediatePropagation cuts them off while native scrolling of the areas
 * below keeps working.
 */
export function useSpatialScrollGate() {
  useEffect(() => {
    const progressBlocked = () =>
      useSpatialNavStore.getState().section !== "erection" ||
      !isCameraAt(CAMERA_ANCHORS.upper);
    const blocked = () =>
      useSpatialNavStore.getState().section !== "jbbj" && progressBlocked();
    // User input takes over from automatic travel on ERECTION. MISSION keeps
    // its pre-race scroll lock (the glide into it is never cut short), and
    // JBBJ re-targets the glide itself. An interrupted glide resumes toward
    // the upper slot on the next input so the camera is never left mid-way.
    const takeOverTravel = () => {
      if (useSpatialNavStore.getState().section !== "erection") return;
      if (isCameraAt(CAMERA_ANCHORS.upper)) return;
      if (isCameraTravelling()) interruptCamera();
      else goToCameraTarget(CAMERA_ANCHORS.upper);
    };
    const stop = (e: Event) => {
      if (!blocked()) return;
      takeOverTravel();
      e.stopImmediatePropagation();
    };
    const stopKey = (e: KeyboardEvent) => {
      if (!blocked() || !SCROLL_KEYS.has(e.key)) return;
      takeOverTravel();
      e.stopImmediatePropagation();
    };
    // Capture phase, ahead of the race input: keys only steer on MISSION.
    const stopRaceKey = (e: KeyboardEvent) => {
      if (
        useSpatialNavStore.getState().section !== "mission" &&
        isRaceActive(useRaceStore.getState().status) &&
        RACE_KEYS.has(e.key) &&
        !isEditableTarget(e.target)
      ) {
        e.stopImmediatePropagation();
      }
    };
    // Only middle-button pointerdown (autoscroll) is cut off; primary and touch
    // presses must reach React and Radix (dropdown triggers open on pointerdown).
    const stopMiddle = (e: PointerEvent) => {
      if (e.button === 1 && progressBlocked()) e.stopImmediatePropagation();
    };
    window.addEventListener("keydown", stopRaceKey, { capture: true });
    window.addEventListener("pointerdown", stopMiddle, { capture: true });
    window.addEventListener("wheel", stop);
    window.addEventListener("touchstart", stop);
    window.addEventListener("touchmove", stop);
    window.addEventListener("keydown", stopKey);
    return () => {
      window.removeEventListener("keydown", stopRaceKey, { capture: true });
      window.removeEventListener("pointerdown", stopMiddle, { capture: true });
      window.removeEventListener("wheel", stop);
      window.removeEventListener("touchstart", stop);
      window.removeEventListener("touchmove", stop);
      window.removeEventListener("keydown", stopKey);
    };
  }, []);
}

/** Scroll position (camera target) last left on each main tab. */
const savedScroll: Record<MainSection, number> = {
  mission: 0,
  jbbj: 0,
  erection: 0,
};

/**
 * Per-tab scroll memory on the single scroll controller. Leaving a tab stores
 * the camera target; midway through the crossfade the incoming tab's position
 * is written (progress and target together, no new scroll state). While a race
 * runs it owns the camera, so nothing is saved or restored, and held race keys
 * are released when MISSION is left.
 */
function useTabScrollMemory() {
  useEffect(() => {
    let prev = useSpatialNavStore.getState().mainSection;
    let timer = 0;
    const unsubscribe = useSpatialNavStore.subscribe((state) => {
      const next = state.mainSection;
      if (next === prev) return;
      const from = prev;
      prev = next;
      if (from === "mission") useRaceStore.getState().resetInput();
      // A race owns the camera only on MISSION; elsewhere (paused) tabs save
      // and restore normally.
      const ownsMission = (tab: MainSection) =>
        tab === "mission" && useRaceStore.getState().status !== "idle";
      // A restore still pending means the camera is not at `from`'s position.
      if (!ownsMission(from) && timer === 0) {
        savedScroll[from] = useAscensionStore.getState().target;
      }
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        timer = 0;
        if (ownsMission(next)) return;
        const value = savedScroll[next];
        useAscensionStore.getState().advance(value, value, 0, 0, 0);
      }, TAB_FADE_MS / 2);
    });
    return () => {
      unsubscribe();
      window.clearTimeout(timer);
    };
  }, []);
}

interface AreaProps {
  id: Section;
  /** Left edge as a percent of the viewport: -100 sits one viewport to the left. */
  left: number;
  active: boolean;
  label: string;
  children: ReactNode;
}

/** One viewport-wide area that scrolls internally and isolates its own input. */
function Area({ id, left, active, label, children }: AreaProps) {
  return (
    <section
      aria-label={label}
      inert={!active}
      data-testid={`spatial-${id}`}
      data-ocid={`${id}.page`}
      data-active={active}
      onWheel={(e) => e.stopPropagation()}
      onTouchMove={(e) => e.stopPropagation()}
      className="absolute inset-y-0 w-full touch-pan-y overflow-y-auto overscroll-contain bg-background/70"
      style={{
        left: `${left}%`,
        pointerEvents: active ? "auto" : "none",
      }}
    >
      {children}
    </section>
  );
}

/**
 * MISSION tab interface: the compact intro control (top-right, clear of the
 * HUD). The racing game is disabled, so no RACE NOW entry or racing control is
 * rendered here. Transparent and pointer-transparent except its controls.
 */
function MissionArea() {
  const [open, setOpen] = useState(false);
  const active = useSpatialNavStore((s) => s.mainSection === "mission");
  const interactive = useSpatialNavStore((s) => s.section === "mission");
  const Icon = open ? ChevronUp : ChevronDown;
  return (
    <TabFade
      active={active}
      interactive={interactive}
      aria-label="Mission race"
      data-testid="spatial-mission-race"
      data-ocid="mission.race.page"
      className="pointer-events-none absolute inset-0"
    >
      {/* Top-right under the header: the fixed market-cap HUD (top-left) never covers it. */}
      <div className="absolute right-3 top-[4.25rem] flex justify-end md:right-6 md:top-[4.75rem]">
        <button
          type="button"
          data-ocid="mission.intro_toggle"
          aria-expanded={open}
          aria-controls="mission-intro-panel"
          onClick={() => setOpen((v) => !v)}
          className="pointer-events-auto inline-flex min-h-11 items-center gap-2 rounded-full border border-primary/40 bg-card/80 px-4 font-display text-xs uppercase tracking-[0.2em] text-primary shadow-2xl backdrop-blur-xl transition-transform hover:scale-[1.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          About the mission
          <Icon className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
      {open && (
        <div
          id="mission-intro-panel"
          data-ocid="mission.intro_panel"
          onWheel={(e) => e.stopPropagation()}
          onTouchMove={(e) => e.stopPropagation()}
          className="pointer-events-auto absolute right-3 top-[10.5rem] max-h-[calc(100dvh-13rem)] w-[max(13.5rem,calc(100%-11rem))] touch-pan-y overflow-y-auto overscroll-contain rounded-3xl border border-primary/40 bg-card/90 px-5 pb-6 pt-4 text-foreground shadow-2xl backdrop-blur-xl md:right-6 md:top-[8.25rem] md:max-h-[calc(100dvh-10.5rem)] md:w-[22rem]"
        >
          <span className={missionEyebrowClass}>JBBJ: The Erection</span>
          <div className="pt-2">
            <MissionBody />
          </div>
        </div>
      )}
    </TabFade>
  );
}

/**
 * The MISSION explainer panel one viewport to the LEFT and the PROFILE overlay
 * one viewport to the RIGHT of the landing. They ride one wrapper at the hero
 * depth, so the shared scene spring pans left for MISSION and right for PROFILE
 * and brings the matching panel exactly into view.
 */
export function SpatialPages() {
  const section = useSpatialNavStore((s) => s.section);
  const shiftRef = useRef<HTMLDivElement>(null);
  useSceneOffset(shiftRef, SCENE_DEPTH.hero);
  useTabScrollMemory();
  // The profile queries only start once PROFILE has been visited.
  const profileSeen = useRef(false);
  if (section === "profile") profileSeen.current = true;

  return (
    <div
      data-testid="spatial-pages"
      data-ocid="spatial.section"
      data-section={section}
      className="pointer-events-none fixed inset-0 z-30 overflow-clip"
    >
      <div
        ref={shiftRef}
        className="pointer-events-none absolute inset-0 will-change-transform"
      >
        {/* MISSION and ERECTION share ONE world slot above JBBJ; the
            information section is the slot below it. Both ride the shared
            vertical camera on the world-locked content plane. */}
        <CameraPlane
          anchor={CAMERA_ANCHORS.upper}
          factor={CAMERA_PARALLAX.plane}
          className="absolute inset-0"
        >
          <MissionArea />
        </CameraPlane>
        <CameraPlane
          anchor={CAMERA_ANCHORS.info}
          factor={CAMERA_PARALLAX.center}
          className="absolute inset-0 overflow-hidden"
        >
          <JbbjInfoSection />
        </CameraPlane>
        {/* MISSION is a horizontal destination one viewport to the LEFT of the
            landing: the shared scene spring pans left and brings this explainer
            panel into view. It rides the centre anchor, so the vertical camera
            never travels up to the ERECTION timeline. */}
        <Area
          id="mission"
          left={-100}
          active={section === "mission"}
          label="Mission"
        >
          <MissionIntroPanel />
        </Area>
        <Area
          id="profile"
          left={100}
          active={section === "profile"}
          label="Player profile"
        >
          <div className="relative mx-auto w-full max-w-6xl px-5 pb-24 pt-28 md:px-8 md:pt-32">
            <h2
              data-ocid="profile.heading"
              className="font-display text-sm uppercase tracking-[0.3em] text-primary"
            >
              PLAYER PROFILE
            </h2>
            {profileSeen.current && <ProfileContent />}
          </div>
        </Area>
      </div>
    </div>
  );
}
