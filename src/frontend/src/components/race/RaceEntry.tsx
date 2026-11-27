import { formatRaceTime, useRaceStore } from "../../lib/race";
import { goToSection } from "../../lib/ui/spatialNavStore";

/**
 * RACE NOW call to action with the personal best.
 * Sits at the bottom of the MISSION tab so the button stays within thumb reach.
 */
export function RaceEntry({ interactive }: { interactive: boolean }) {
  const startRace = useRaceStore((s) => s.startRace);
  const personalBest = useRaceStore((s) => s.personalBest);
  const onRace = () => {
    goToSection("mission");
    startRace();
  };

  return (
    <div
      data-testid="race-entry"
      className="flex shrink-0 animate-fade-in flex-col items-center gap-3 [animation-delay:500ms]"
    >
      <button
        type="button"
        data-ocid="race_entry.primary_button"
        data-testid="race-now-button"
        onClick={onRace}
        tabIndex={interactive ? 0 : -1}
        className={`race-btn min-h-14 ${interactive ? "pointer-events-auto" : "pointer-events-none"}`}
      >
        Race now
      </button>
      {personalBest !== null && (
        <p
          data-testid="race-personal-best"
          className="m-0 font-body text-[11px] font-semibold uppercase tracking-[0.2em] text-primary"
        >
          Personal best{" "}
          <span className="tabular-nums text-foreground">
            {formatRaceTime(personalBest)}
          </span>
        </p>
      )}
    </div>
  );
}

export default RaceEntry;
