import { ChallengeDetailsModal } from "@/components/ascension/ChallengeDetailsModal";
import { LiveMarketCap } from "@/components/ascension/LiveMarketCap";
import { TimelineLayer } from "@/components/ascension/TimelineLayer";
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
import { useMemo, useState } from "react";

/**
 * Test-only harness: the product no longer mounts populated timeline cards on
 * the centre plane (challenges moved to MISSION), but TimelineLayer,
 * ChallengePreviewCard and ChallengeDetailsModal still ship and are reused.
 * This mounts them the way the old page did so their existing behaviour keeps
 * regression coverage. It is NOT the product composition.
 */
export default function TimelineHarness() {
  const vh = useViewportHeight();
  const market = useMarketData();
  const { data: pledges } = useListPledges();
  const { data: posts } = useListPosts();
  const { data: hidden } = useHiddenMilestones();
  const { data: overrides } = useMilestoneOverrides();
  const { data: pledgeMedia } = usePledgeMedia();
  const { data: callerProfile } = useCallerProfile();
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

  return (
    <div data-testid="timeline-harness">
      <LiveMarketCap market={market} />
      <TimelineLayer
        viewportHeight={vh}
        entries={entries}
        selectedId={selectedId}
        onSelect={setSelectedId}
        onKeyboardFocus={(mc) =>
          useAscensionStore.getState().setTarget(mcToProgress(mc))
        }
        currentMc={market.marketCapUsd}
      />
      <ChallengeDetailsModal
        entry={selected}
        liveMc={market.marketCapUsd}
        onClose={() => setSelectedId(null)}
      />
    </div>
  );
}
