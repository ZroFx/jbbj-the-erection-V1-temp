import { MissionBody, missionEyebrowClass } from "@/components/MissionDialog";
import { SCENE_DEPTH, useSceneOffset } from "@/lib/ascension/sceneOffset";
import { type Section, useSpatialNavStore } from "@/lib/ui/spatialNavStore";
import { cn } from "@/lib/utils";
import { ProfileContent } from "@/pages/Profile";
import { type ReactNode, useEffect, useRef } from "react";

interface SceneShiftProps {
  depth: number;
  className?: string;
  children: ReactNode;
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

/**
 * While MISSION or PROFILE is the active section, keeps wheel, touch, scroll
 * keys and middle-click autoscroll from reaching the MC scroll controller.
 * It registers its window listeners before the controller does (call it first
 * in the page), so stopImmediatePropagation cuts the controller off while the
 * native scrolling of the areas below keeps working.
 */
export function useSpatialScrollGate() {
  useEffect(() => {
    const blocked = () => useSpatialNavStore.getState().section !== "erection";
    const stop = (e: Event) => {
      if (blocked()) e.stopImmediatePropagation();
    };
    const stopKey = (e: KeyboardEvent) => {
      if (blocked() && SCROLL_KEYS.has(e.key)) e.stopImmediatePropagation();
    };
    // Only middle-button pointerdown (autoscroll) is cut off; primary and touch
    // presses must reach React and Radix (dropdown triggers open on pointerdown).
    const stopMiddle = (e: PointerEvent) => {
      if (e.button === 1 && blocked()) e.stopImmediatePropagation();
    };
    window.addEventListener("pointerdown", stopMiddle, { capture: true });
    window.addEventListener("wheel", stop);
    window.addEventListener("touchstart", stop);
    window.addEventListener("touchmove", stop);
    window.addEventListener("keydown", stopKey);
    return () => {
      window.removeEventListener("pointerdown", stopMiddle, { capture: true });
      window.removeEventListener("wheel", stop);
      window.removeEventListener("touchstart", stop);
      window.removeEventListener("touchmove", stop);
      window.removeEventListener("keydown", stopKey);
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
 * MISSION (one viewport left of the timeline) and PROFILE (one viewport
 * right). They ride one wrapper at the hero depth, so a section shift of one
 * viewport brings the active area exactly into view.
 */
export function SpatialPages() {
  const section = useSpatialNavStore((s) => s.section);
  const shiftRef = useRef<HTMLDivElement>(null);
  useSceneOffset(shiftRef, SCENE_DEPTH.hero);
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
        <Area
          id="mission"
          left={-100}
          active={section === "mission"}
          label="Mission"
        >
          <div className="mx-auto w-full max-w-xl px-4 pb-24 pt-24 md:pt-28">
            <div className="rounded-3xl border border-primary/40 bg-card/80 px-6 pb-8 pt-5 text-foreground shadow-2xl backdrop-blur-xl">
              <span className={missionEyebrowClass}>JBBJ: The Erection</span>
              <div className="pt-2">
                <MissionBody />
              </div>
            </div>
          </div>
        </Area>
        <Area
          id="profile"
          left={100}
          active={section === "profile"}
          label="Profile"
        >
          <div className="relative mx-auto w-full max-w-6xl px-5 pb-24 pt-28 md:px-8 md:pt-32">
            {profileSeen.current && <ProfileContent />}
          </div>
        </Area>
      </div>
    </div>
  );
}
