import { memo, useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { AutoscrollIndicator } from "../components/ascension/AutoscrollIndicator";
import { BackgroundLayer } from "../components/ascension/BackgroundLayer";
import { ChallengeDetailsModal } from "../components/ascension/ChallengeDetailsModal";
import { DebugOverlay } from "../components/ascension/DebugOverlay";
import { ErectionMeter } from "../components/ascension/ErectionMeter";
import {
  FarSwimmerLayer,
  ForegroundLayer,
} from "../components/ascension/ForegroundLayer";
import { LiveMarketCap } from "../components/ascension/LiveMarketCap";
import { ReadingHud } from "../components/ascension/ReadingHud";
import {
  SceneShift,
  SpatialPages,
  useSpatialScrollGate,
} from "../components/ascension/SpatialPages";
import { TimelineLayer } from "../components/ascension/TimelineLayer";
import {
  useAscensionController,
  useViewportHeight,
} from "../hooks/useAscensionController";
import { useMarketData } from "../hooks/useMarketData";
import {
  useCallerProfile,
  useHiddenMilestones,
  useListPledges,
  useListPosts,
  useMilestoneOverrides,
  usePledgeMedia,
} from "../hooks/useQueries";
import {
  buildMilestoneEntries,
  pledgeEntries,
  postEntries,
} from "../lib/ascension/challenges";
import { deriveAscension, mcToProgress } from "../lib/ascension/scale";
import { SCENE_DEPTH } from "../lib/ascension/sceneOffset";
import {
  finishSceneReveal,
  forceSceneReveal,
  useSceneReveal,
} from "../lib/ascension/sceneReady";
import { useAscensionStore } from "../lib/ascension/store";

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

// Its props are stable across spring frames, so it skips per-frame renders.
const StableDetailsModal = memo(ChallengeDetailsModal);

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
  const setTarget = useAscensionStore((s) => s.setTarget);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const market = useMarketData();

  const snapshot = useMemo(
    () => deriveAscension(progress, vh, parallaxMultiplier),
    [progress, vh, parallaxMultiplier],
  );
  const { data: pledges } = useListPledges();
  const { data: posts } = useListPosts();
  const { data: hidden } = useHiddenMilestones();
  const { data: overrides } = useMilestoneOverrides();
  const { data: pledgeMedia } = usePledgeMedia();
  const { data: callerProfile } = useCallerProfile();
  // Backend pledges and posts are the primary data; demo milestones frame the ascent.
  const entries = useMemo(() => {
    const names = new Map<string, string>();
    for (const p of pledges ?? []) {
      if (p.creatorProfile)
        names.set(p.creator.toText(), p.creatorProfile.username);
    }
    if (callerProfile)
      names.set(callerProfile.owner.toText(), callerProfile.username);
    return [
      ...pledgeEntries(pledges ?? [], pledgeMedia ?? []),
      ...postEntries(posts ?? [], names),
      ...buildMilestoneEntries(hidden ?? [], overrides ?? []),
    ];
  }, [pledges, pledgeMedia, posts, hidden, overrides, callerProfile]);
  const selected = entries.find((e) => e.id === selectedId) ?? null;

  const onSelect = useCallback((id: string) => setSelectedId(id), []);
  const onClose = useCallback(() => setSelectedId(null), []);
  const onKeyboardFocus = useCallback(
    (mc: number) => setTarget(mcToProgress(mc)),
    [setTarget],
  );

  return (
    <div
      data-ocid="ascension.page"
      className="fixed inset-0 touch-none overscroll-none"
    >
      <h1 className="sr-only">JBBJ: THE ERECTION — market-cap ascension</h1>
      <BackgroundLayer progress={snapshot.progress} frame={snapshot.frame} />
      <FarSwimmerLayer viewportHeight={vh} />
      <TimelineLayer
        viewportHeight={vh}
        entries={entries}
        selectedId={selectedId}
        onSelect={onSelect}
        onKeyboardFocus={onKeyboardFocus}
        currentMc={market.marketCapUsd}
      />
      <ForegroundLayer viewportHeight={vh} />
      {/* Nav protection: keeps the ruler of light from ever crossing the top navigation */}
      <div
        aria-hidden="true"
        data-testid="nav-protection"
        className="pointer-events-none absolute inset-x-0 top-0 z-[25] h-24 bg-gradient-to-b from-background via-background/90 to-transparent md:h-28"
      />
      <SceneShift depth={SCENE_DEPTH.hero} className="z-30">
        <LiveMarketCap market={market} />
        <ReadingHud mc={snapshot.mc} progress={snapshot.progress} />
        <ErectionMeter liveMc={market.marketCapUsd} />
      </SceneShift>
      <SpatialPages />
      <StableDetailsModal
        entry={selected}
        liveMc={market.marketCapUsd}
        onClose={onClose}
      />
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
