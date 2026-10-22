import {
  Suspense,
  lazy,
  memo,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { useScrollFrame } from "../../hooks/useAscensionController";
import { ASCENSION_CONFIG as C } from "../../lib/ascension/config";
import { progressToParallaxOffset } from "../../lib/ascension/scale";
import {
  SCENE_DEPTH,
  useSceneOffset,
  useSceneOverscan,
} from "../../lib/ascension/sceneOffset";
import { markSceneReady } from "../../lib/ascension/sceneReady";
import { useAscensionStore } from "../../lib/ascension/store";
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
 * background (z-0) and the timeline (z-10) so the small swimmers pass behind
 * the timeline. Same field, props and clocks as before; it never blocks input.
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
 * Layer 3 — foreground. The mid swimmer canvas sits above the hero; neither
 * blocks input. The far swimmer canvas lives in FarSwimmerLayer, behind the timeline. Its props only change with the
 * viewport: the depth wrappers are moved imperatively from the shared scroll
 * snapshot, never through a per-frame React render.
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
      for (const spec of DEPTHS) {
        const el = depthRefs.current[spec.id];
        if (el) {
          const ratio = speeds[spec.speedIndex] / maxSpeed;
          el.style.transform = `translate3d(0, ${offset * ratio + over}px, 0)`;
        }
      }
    },
    [viewportHeight, speeds, maxSpeed],
  );
  useScrollFrame(applyScroll);
  // Full travel (px) of the deepest-reference (fastest) sub-layer.
  const fullTravel = progressToParallaxOffset(1, viewportHeight, multiplier);
  const [webgl, setWebgl] = useState(hasWebGL);
  const heroShiftRef = useRef<HTMLDivElement>(null);
  const midShiftRef = useRef<HTMLDivElement>(null);
  const midOverscan = useSceneOverscan(SCENE_DEPTH.mid);
  // The hero group (logo, hover zones, chart) shifts as one element, so every
  // part of it stays aligned each frame; the near wrapper keeps the vertical
  // scroll transform.
  useSceneOffset(heroShiftRef, SCENE_DEPTH.hero);
  useSceneOffset(midShiftRef, SCENE_DEPTH.mid);

  // Without WebGL no swimmers will ever render; don't make the gate wait.
  useEffect(() => {
    if (webgl) return;
    markSceneReady("swimmers-mid");
  }, [webgl]);

  return (
    <div
      aria-hidden="true"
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
      {/* The mid canvas is portalled out so it can paint above the chat drawer
          (z-[38]) yet below the radio dock and header; it never takes input. */}
      {createPortal(
        <div
          aria-hidden="true"
          data-testid="layer-foreground-mid"
          className="pointer-events-none fixed inset-0 z-[39] select-none overflow-clip"
        >
          <div
            ref={midShiftRef}
            data-testid="sperm-field-mid"
            data-ocid="layer.swimmers_mid.canvas_target"
            data-sperm-layers={webgl ? "mid" : undefined}
            className="pointer-events-none absolute inset-y-0 will-change-transform"
            style={{ left: -midOverscan, right: -midOverscan }}
          >
            {webgl && (
              <SpermBoundary onError={() => setWebgl(false)}>
                <Suspense fallback={null}>
                  <SpermField
                    layers={MID_LAYERS}
                    viewportHeight={viewportHeight}
                    overscanPx={midOverscan * 2}
                  />
                </Suspense>
              </SpermBoundary>
            )}
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
});
