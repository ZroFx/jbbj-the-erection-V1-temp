import { useEffect, useMemo } from "react";
import { createPortal } from "react-dom";
import { AutoscrollIndicator } from "../components/ascension/AutoscrollIndicator";
import { BackgroundLayer } from "../components/ascension/BackgroundLayer";
import { DebugOverlay } from "../components/ascension/DebugOverlay";
import { ErectionMeter } from "../components/ascension/ErectionMeter";
import {
  FarSwimmerLayer,
  ForegroundLayer,
  MidSwimmerLayer,
} from "../components/ascension/ForegroundLayer";
import { LiveMarketCap } from "../components/ascension/LiveMarketCap";
import { ReadingHud } from "../components/ascension/ReadingHud";
import {
  CameraPlane,
  SpatialPages,
  useSpatialScrollGate,
} from "../components/ascension/SpatialPages";
import { MissionChallenges } from "../components/mission/MissionChallenges";
import {
  useAscensionController,
  useViewportHeight,
} from "../hooks/useAscensionController";
import { useMarketData } from "../hooks/useMarketData";
import { CAMERA_ANCHORS } from "../lib/ascension/cameraController";
import { CAMERA_PARALLAX } from "../lib/ascension/config";
import { deriveAscension } from "../lib/ascension/scale";
import {
  finishSceneReveal,
  forceSceneReveal,
  useSceneReveal,
} from "../lib/ascension/sceneReady";
import { useAscensionStore } from "../lib/ascension/store";
import { useSpatialNavStore } from "../lib/ui/spatialNavStore";

const GATE_TIMEOUT_MS = 6000;
const GATE_FADE_MS = 1500;

/**
 * Opaque black gate above everything. The scene stays mounted underneath and
 * fades in together once every part has loaded (or after a timeout). Runs once
 * per page load.
 */
function SceneGate() {
  const phase = useSceneReveal();

  useEffect(() => {
    if (phase !== "waiting") return;
    const id = window.setTimeout(forceSceneReveal, GATE_TIMEOUT_MS);
    return () => window.clearTimeout(id);
  }, [phase]);

  useEffect(() => {
    if (phase !== "revealing") return;
    // Safety net in case the transitionend event never fires.
    const id = window.setTimeout(finishSceneReveal, GATE_FADE_MS + 150);
    return () => window.clearTimeout(id);
  }, [phase]);

  if (phase === "done") return null;
  const revealing = phase === "revealing";
  return createPortal(
    <div
      aria-hidden="true"
      data-testid="scene-gate"
      data-ocid="ascension.loading_state"
      data-phase={phase}
      className={`scene-gate fixed inset-0 z-[1000] ${revealing ? "pointer-events-none" : ""}`}
      style={{ backgroundColor: "#000", opacity: revealing ? 0 : 1 }}
      onTransitionEnd={(e) => {
        if (e.target === e.currentTarget && revealing) finishSceneReveal();
      }}
    />,
    document.body,
  );
}

/**
 * Stacking follows camera parallax (slower = further back); every layer rides
 * the one shared vertical camera (lib/ascension/cameraController.ts):
 *   static background z-0 (no parallax)
 *   < FAR swimmers z-5 (CAMERA_PARALLAX.far, slowest)
 *   < content plane z-10: ERECTION timeline (CAMERA_PARALLAX.plane)
 *   < NEAR swimmers z-[15] (CAMERA_PARALLAX.near, fastest, in front of the plane)
 *   < hero title z-20 (centre plane) < nav-protection z-25
 *   < planes z-30 (MISSION controls, JBBJ information section)
 *   < persistent HUD z-[35] (no parallax).
 * The page root is its own stacking context (z 0):
 *   < chat drawer z-[38] < nav z-50 < scene gate z-[1000].
 * The racing game is disabled: its world and HUD are no longer mounted, so no
 * racing component renders and no racing loop can start.
 */
export default function AscensionPage() {
  // Must run before the controller so its window listeners register first.
  useSpatialScrollGate();
  useAscensionController();
  const vh = useViewportHeight();
  const progress = useAscensionStore((s) => s.progress);
  // Only the debug overlay reads the target; skip it otherwise.
  const target = useAscensionStore((s) => (s.debug ? s.target : 0));
  const parallaxMultiplier = useAscensionStore((s) => s.parallaxMultiplier);
  const debug = useAscensionStore((s) => s.debug);
  const toggleDebug = useAscensionStore((s) => s.toggleDebug);
  const market = useMarketData();
  const section = useSpatialNavStore((s) => s.section);

  const snapshot = useMemo(
    () => deriveAscension(progress, vh, parallaxMultiplier),
    [progress, vh, parallaxMultiplier],
  );

  return (
    <div
      data-ocid="ascension.page"
      className="fixed inset-0 touch-none overscroll-none"
    >
      <h1 className="sr-only">JBBJ: THE ERECTION — market-cap ascension</h1>
      <BackgroundLayer progress={snapshot.progress} frame={snapshot.frame} />
      <FarSwimmerLayer viewportHeight={vh} />
      {/* The $0 to $10M timeline belongs to the ERECTION tab and fades with it.
          It sits in the upper world slot shared with MISSION (content plane). */}
      <CameraPlane
        anchor={CAMERA_ANCHORS.upper}
        factor={CAMERA_PARALLAX.plane}
        className="fixed inset-0 z-10"
      >
        <MissionChallenges />
      </CameraPlane>
      {/* NEAR swimmers: fastest camera parallax, drawn in front of the content plane. */}
      <MidSwimmerLayer viewportHeight={vh} />
      <ForegroundLayer viewportHeight={vh} />
      {/* Nav protection: keeps the ruler of light from ever crossing the top navigation */}
      <div
        aria-hidden="true"
        data-testid="nav-protection"
        className="pointer-events-none absolute inset-x-0 top-0 z-[25] h-24 bg-gradient-to-b from-background via-background/90 to-transparent md:h-28"
      />
      <SpatialPages />
      {/* Persistent screen-space HUD: never translated by section, drawer,
          camera, parallax or overscan, so it holds one screen position on
          MISSION, JBBJ, ERECTION and the PROFILE overlay. Above plane content (z-30), below
          the chat drawer (z-[38]), dialogs and the scene gate. Click-through:
          only the meter rail and its button take pointer input. */}
      <div
        data-testid="persistent-hud"
        data-ocid="ascension.hud.panel"
        data-section={section}
        className="pointer-events-none fixed inset-0 z-[35]"
      >
        <LiveMarketCap market={market} />
        {/* The reading reticle belongs to the ERECTION timeline only. */}
        <div
          className={
            section !== "erection" ? "[&_[aria-hidden=true]]:hidden" : undefined
          }
        >
          <ReadingHud mc={snapshot.mc} progress={snapshot.progress} />
        </div>
        <ErectionMeter liveMc={market.marketCapUsd} />
      </div>
      <AutoscrollIndicator />
      <DebugOverlay
        open={debug}
        snapshot={snapshot}
        target={target}
        onToggle={toggleDebug}
      />
      <SceneGate />
    </div>
  );
}
