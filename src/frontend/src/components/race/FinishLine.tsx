import type { Ref } from "react";

interface FinishLineProps {
  /** Receives the wrapper element; the layer translates it each frame. */
  elRef: Ref<HTMLDivElement>;
}

/** Full-width checkered FINISH line at progress 1, labelled with the $10M target. */
export function FinishLine({ elRef }: FinishLineProps) {
  return (
    <div
      ref={elRef}
      className="race-finish-wrap"
      data-testid="race.finish_line"
      data-ocid="race.finish_line"
      aria-hidden="true"
    >
      <div
        className="race-finish-glow"
        style={{ position: "absolute", left: 0, right: 0, top: -140 }}
      />
      <div style={{ position: "absolute", left: 0, right: 0, top: -20 }}>
        <div className="race-finish-line" />
      </div>
      <span className="race-finish-label" style={{ top: -58 }}>
        $10M
      </span>
    </div>
  );
}

export default FinishLine;
