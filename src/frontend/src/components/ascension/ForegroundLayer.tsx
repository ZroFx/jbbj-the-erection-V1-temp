import {
  Suspense,
  lazy,
  memo,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { useScrollFrame } from "../../hooks/useAscensionController";
import { useCameraOffset } from "../../lib/ascension/cameraController";
import {
  ASCENSION_CONFIG as C,
  CAMERA_PARALLAX,
} from "../../lib/ascension/config";
import { progressToParallaxOffset } from "../../lib/ascension/scale";
import {
  SCENE_DEPTH,
  useSceneOffset,
  useSceneOverscan,
} from "../../lib/ascension/sceneOffset";
import { markSceneReady } from "../../lib/ascension/sceneReady";
import { useAscensionStore } from "../../lib/ascension/store";
import { useSpatialNavStore } from "../../lib/ui/spatialNavStore";
import { HeroBranding } from "./HeroBranding";
import { SpermBoundary } from "./sperm/SpermBoundary";
import { hasWebGL } from "./sperm/webglSupport";

const SpermField = lazy(() => import("./sperm/SpermField"));

const FAR_LAYERS = ["far"] as const;
const MID_LAYERS = ["mid"] as const;

interface Props {
  viewportHeight: number;
}

interface DepthSpec {
  id: string;
  /** index into ASCENSION_CONFIG.parallaxDepthSpeeds */
  speedIndex: number;
  withHero: boolean;
  z: string;
}

/** near (fastest, first child) → far; paint order is set by `z` classes. */
const DEPTHS: DepthSpec[] = [
  { id: "near", z: "z-20", speedIndex: 2, withHero: true },
  { id: "far", z: "z-0", speedIndex: 0, withHero: false },
  { id: "mid", z: "z-10", speedIndex: 1, withHero: false },
];

/** The hero only reacts to the first 5% of progress; clamping stops re-renders after that. */
function HeroFromStore() {
  const progress = useAscensionStore((s) => Math.min(s.progress, 0.05));
  return <HeroBranding progress={progress} />;
}

/**
 * Far swimmer canvas, rendered as its own fixed layer between the stationary
 * background (z-0) and the content plane (z-10) so the small swimmers pass
 * behind it. Its vertical camera parallax is the slowest (CAMERA_PARALLAX.far,
 * applied as a scroll offset inside the canvas). It is mounted once and never
 * keyed on the active tab; it never blocks input.
 */
export const FarSwimmerLayer = memo(function FarSwimmerLayer({
  viewportHeight,
}: Props) {
  const [webgl, setWebgl] = useState(hasWebGL);
  // Drawer and section offsets are a canvas-level screen shift: the canvas
  // extends past both edges by the maximum shift (so the strip it uncovers is
  // already populated) and is translated as a whole. World-space swimmer positions and
  // the sim are untouched.
  const shiftRef = useRef<HTMLDivElement>(null);
  const overscan = useSceneOverscan(SCENE_DEPTH.far);
  useSceneOffset(shiftRef, SCENE_DEPTH.far);

  // Without WebGL no swimmers will ever render; don't make the gate wait.
  useEffect(() => {
    if (webgl) return;
    markSceneReady("swimmers-far");
  }, [webgl]);

  return (
    <div
      aria-hidden="true"
      data-testid="layer-foreground-far"
      data-ocid="layer.foreground_far.section"
      className="pointer-events-none fixed inset-0 z-[5] select-none overflow-clip"
    >
      <div
        ref={shiftRef}
        aria-hidden="true"
        data-testid="sperm-field"
        data-ocid="layer.swimmers.canvas_target"
        data-sperm-layers={webgl ? "far" : undefined}
        className="pointer-events-none absolute inset-y-0 will-change-transform"
        style={{ left: -overscan, right: -overscan }}
      >
        {webgl && (
          <SpermBoundary onError={() => setWebgl(false)}>
            <Suspense fallback={null}>
              <SpermField
                layers={FAR_LAYERS}
                viewportHeight={viewportHeight}
                overscanPx={overscan * 2}
              />
            </Suspense>
          </SpermBoundary>
        )}
      </div>
    </div>
  );
});

/**
 * Mid swimmer canvas = the NEAR large swimmers: its own fixed layer in front of
 * the content plane (z-10, ERECTION timeline and MISSION race plane) and behind
 * the hero (z-20). Its vertical camera parallax is the fastest
 * (CAMERA_PARALLAX.near, applied as a scroll offset inside the canvas), so far
 * < plane < near in response to camera Y, matching the z-order. It never
 * blocks input. The racer, race world and race HUD are portalled to
 * document.body above the whole page, so they stay above it. Horizontally it
 * shifts at the timeline depth. Mounted once, never keyed on the active tab.
 */
export const MidSwimmerLayer = memo(function MidSwimmerLayer({
  viewportHeight,
}: Props) {
  const [webgl, setWebgl] = useState(hasWebGL);
  const shiftRef = useRef<HTMLDivElement>(null);
  const overscan = useSceneOverscan(SCENE_DEPTH.timeline);
  useSceneOffset(shiftRef, SCENE_DEPTH.timeline);

  // Without WebGL no swimmers will ever render; don't make the gate wait.
  useEffect(() => {
    if (webgl) return;
    markSceneReady("swimmers-mid");
  }, [webgl]);

  return (
    <div
      aria-hidden="true"
      data-testid="layer-foreground-mid"
      className="pointer-events-none fixed inset-0 z-[15] select-none overflow-clip"
    >
      <div
        ref={shiftRef}
        data-testid="sperm-field-mid"
        data-ocid="layer.swimmers_mid.canvas_target"
        data-sperm-layers={webgl ? "mid" : undefined}
        className="pointer-events-none absolute inset-y-0 will-change-transform"
        style={{ left: -overscan, right: -overscan }}
      >
        {webgl && (
          <SpermBoundary onError={() => setWebgl(false)}>
            <Suspense fallback={null}>
              <SpermField
                layers={MID_LAYERS}
                viewportHeight={viewportHeight}
                overscanPx={overscan * 2}
              />
            </Suspense>
          </SpermBoundary>
        )}
      </div>
    </div>
  );
});

/**
 * Layer 3 — foreground: the hero logo only, painted IN FRONT of the timeline,
 * so its depth wrappers move faster than the rail (near wrapper 6x; the empty
 * mid/far wrappers 4x/2.4x keep far < mid < near like their z order). Both
 * swimmer canvases live behind the timeline (FarSwimmerLayer,
 * MidSwimmerLayer). Its props only change with the viewport: the depth
 * wrappers are moved imperatively from the shared scroll snapshot, never
 * through a per-frame React render.
 */
export const ForegroundLayer = memo(function ForegroundLayer({
  viewportHeight,
}: Props) {
  const multiplier = useAscensionStore((s) => s.parallaxMultiplier);
  const speeds = C.parallaxDepthSpeeds;
  const maxSpeed = Math.max(...speeds);
  const depthRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const applyScroll = useCallback(
    (s: {
      progress: number;
      parallaxMultiplier: number;
      overscroll?: number;
    }) => {
      const offset = progressToParallaxOffset(
        s.progress,
        viewportHeight,
        s.parallaxMultiplier,
      );
      // Elastic overscroll (px) is added unscaled so every layer moves together.
      const over = s.overscroll ?? 0;
      // The JBBJ tab pins the hero wrapper to the page origin so the logo stays
      // in view whatever the camera does (e.g. after a race); the camera itself
      // is left untouched.
      const pinHero = useSpatialNavStore.getState().mainSection === "jbbj";
      for (const spec of DEPTHS) {
        const el = depthRefs.current[spec.id];
        if (el) {
          if (spec.withHero && pinHero) {
            el.style.transform = "translate3d(0, 0px, 0)";
            continue;
          }
          const ratio = speeds[spec.speedIndex] / maxSpeed;
          el.style.transform = `translate3d(0, ${offset * ratio + over}px, 0)`;
        }
      }
    },
    [viewportHeight, speeds, maxSpeed],
  );
  useScrollFrame(applyScroll);
  // Re-apply on tab change: the scroll snapshot may not publish a new frame.
  useEffect(() => {
    let prev = useSpatialNavStore.getState().mainSection;
    return useSpatialNavStore.subscribe((state) => {
      if (state.mainSection === prev) return;
      prev = state.mainSection;
      applyScroll(useAscensionStore.getState());
    });
  }, [applyScroll]);
  // Full travel (px) of the deepest-reference (fastest) sub-layer.
  const fullTravel = progressToParallaxOffset(1, viewportHeight, multiplier);
  const heroShiftRef = useRef<HTMLDivElement>(null);
  // The hero group (logo, hover zones, chart) shifts as one element, so every
  // part of it stays aligned each frame; the near wrapper keeps the vertical
  // scroll transform.
  useSceneOffset(heroShiftRef, SCENE_DEPTH.hero);
  // The hero title lives at the JBBJ centre anchor of the vertical world: it
  // rides the shared camera (glides up as the camera reaches the information
  // section) on the world-locked centre plane.
  useCameraOffset(heroShiftRef, CAMERA_PARALLAX.center, 0);

  return (
    <div
      data-testid="layer-foreground"
      data-ocid="layer.foreground.section"
      className="pointer-events-none fixed inset-0 z-20 select-none overflow-clip"
    >
      {DEPTHS.map((spec) => {
        const ratio = speeds[spec.speedIndex] / maxSpeed;
        const travel = fullTravel * ratio;
        return (
          <div
            key={spec.id}
            ref={(el) => {
              depthRefs.current[spec.id] = el;
            }}
            data-depth={spec.id}
            aria-hidden={spec.withHero ? undefined : true}
            className={`absolute inset-x-0 will-change-transform ${spec.z}`}
            style={{
              top: -travel,
              height: travel + viewportHeight,
            }}
          >
            {spec.withHero && (
              <div
                ref={heroShiftRef}
                data-testid="hero-viewport"
                className="absolute inset-x-0 bottom-0 will-change-transform"
                style={{ height: viewportHeight }}
              >
                <HeroFromStore />
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
});
