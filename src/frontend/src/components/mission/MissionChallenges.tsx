import { ChallengeDetailsModal } from "@/components/ascension/ChallengeDetailsModal";
import { TAB_FADE_MS, TabFade } from "@/components/ascension/TabFade";
import { TimelineLayer } from "@/components/ascension/TimelineLayer";
import { ChallengesIndex } from "@/components/mission/ChallengesIndex";
import { useViewportHeight } from "@/hooks/useAscensionController";
import { useMarketData } from "@/hooks/useMarketData";
import {
  useCallerProfile,
  useHiddenMilestones,
  useListPledges,
  useListPosts,
  useMilestoneOverrides,
  usePledgeMedia,
} from "@/hooks/useQueries";
import {
  buildMilestoneEntries,
  pledgeEntries,
  postEntries,
} from "@/lib/ascension/challenges";
import { mcToProgress } from "@/lib/ascension/scale";
import { useAscensionStore } from "@/lib/ascension/store";
import { useSpatialNavStore } from "@/lib/ui/spatialNavStore";
import { memo, useCallback, useEffect, useMemo, useState } from "react";

/** The ERECTION timeline sits at the viewport origin: no plane offset. */
const ERECTION_PLANE_LEFT = 0;

/**
 * True while the ERECTION tab is shown or still fading out, so the timeline
 * never pops away mid-crossfade and its DOM is released once the fade is done.
 */
function useTimelineShown(visible: boolean): boolean {
  const [lingering, setLingering] = useState(visible);
  useEffect(() => {
    if (visible) {
      setLingering(true);
      return;
    }
    const id = window.setTimeout(() => setLingering(false), TAB_FADE_MS + 50);
    return () => window.clearTimeout(id);
  }, [visible]);
  return visible || lingering;
}

/**
 * The original $0 to $10M vertical market-cap timeline, mounted for the
 * ERECTION tab at the viewport origin. It reuses TimelineLayer and the stored
 * pledge, post and milestone entries, and is driven by the one shared scroll
 * progress (wheel, touch and keyboard reach the scroll controller only while
 * ERECTION is active). Mount it once so it keeps the layer order (below the
 * foreground and HUD). A fixed wrapper carries the tab crossfade, because the
 * timeline layer writes its own opacity every frame. Its timeline DOM exists
 * only while the tab is visible or fading; the shared market-cap to track
 * mapping the HUD readouts depend on is published either way.
 */
export const MissionChallenges = memo(function MissionChallenges() {
  const vh = useViewportHeight();
  const market = useMarketData();
  const { data: pledges } = useListPledges();
  const { data: posts } = useListPosts();
  const { data: hidden } = useHiddenMilestones();
  const { data: overrides } = useMilestoneOverrides();
  const { data: pledgeMedia } = usePledgeMedia();
  const { data: callerProfile } = useCallerProfile();
  const active = useSpatialNavStore((s) => s.section === "erection");
  const visible = useSpatialNavStore((s) => s.mainSection === "erection");
  const shown = useTimelineShown(visible);
  const [selectedId, setSelectedId] = useState<string | null>(null);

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
    ].sort((a, b) => a.mc - b.mc);
  }, [pledges, pledgeMedia, posts, hidden, overrides, callerProfile]);
  const selected = entries.find((e) => e.id === selectedId) ?? null;

  const onKeyboardFocus = useCallback((mc: number) => {
    useAscensionStore.getState().setTarget(mcToProgress(mc));
  }, []);
  const onClose = useCallback(() => setSelectedId(null), []);

  return (
    <>
      <TabFade
        active={visible}
        interactive={active}
        data-testid="erection-tab"
        data-ocid="erection.page"
        className="pointer-events-none fixed inset-0 z-10"
      >
        <TimelineLayer
          viewportHeight={vh}
          entries={entries}
          selectedId={selectedId}
          onSelect={setSelectedId}
          onKeyboardFocus={onKeyboardFocus}
          currentMc={market.marketCapUsd}
          planeLeft={ERECTION_PLANE_LEFT}
          inert={!active}
          hidden={!shown}
        />
      </TabFade>
      {visible && <ChallengesIndex entries={entries} />}
      <ChallengeDetailsModal
        entry={selected}
        liveMc={market.marketCapUsd}
        onClose={onClose}
      />
    </>
  );
});
