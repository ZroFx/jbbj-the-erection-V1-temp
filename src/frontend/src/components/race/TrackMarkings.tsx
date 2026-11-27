import { type Ref, useImperativeHandle } from "react";
import type { RaceScale } from "./raceScale";

export interface TrackMarkingsHandle {
  update: (camera: number, scale: RaceScale) => void;
}

interface TrackMarkingsProps {
  ref?: Ref<TrackMarkingsHandle>;
}

/**
 * The racing plane draws no market-cap lines, labels or edge ticks. This
 * component keeps its handle so RaceLayer's per-frame update stays a no-op.
 */
export function TrackMarkings({ ref }: TrackMarkingsProps) {
  useImperativeHandle(ref, () => ({ update: () => {} }), []);

  return <div aria-hidden="true" data-testid="race.markings" />;
}

export default TrackMarkings;
