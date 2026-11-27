import { formatRaceTime, useRaceStore } from "@/lib/race";

/** Finish summary: time, personal best status and the two next steps. */
export function FinishPanel() {
  const finishTime = useRaceStore((s) => s.finishTime);
  const personalBest = useRaceStore((s) => s.personalBest);
  const isNew = useRaceStore((s) => s.isNewPersonalBest);
  const hits = useRaceStore((s) => s.hits);
  const restartRace = useRaceStore((s) => s.restartRace);
  const exitRace = useRaceStore((s) => s.exitRace);

  return (
    <div
      className="pointer-events-none absolute inset-0 flex items-center justify-center px-4"
      style={{ paddingTop: "calc(4rem + env(safe-area-inset-top,0px))" }}
    >
      <section
        className="race-finish-panel pointer-events-auto flex flex-col items-center gap-4 text-center"
        aria-label="Race finished"
        data-testid="race.finish_panel"
        data-ocid="race.finish_panel"
      >
        <h2 className="race-finish-title">$10M REACHED</h2>
        <p
          className="race-finish-time"
          data-testid="race.finish_time"
          aria-label={`Finish time ${formatRaceTime(finishTime ?? 0)}`}
        >
          {formatRaceTime(finishTime ?? 0)}
        </p>
        {isNew ? (
          <span
            className="race-finish-best"
            data-testid="race.new_best_badge"
            data-ocid="race.new_best_badge"
          >
            New personal best
          </span>
        ) : null}
        <div className="w-full">
          {!isNew && personalBest !== null ? (
            <div className="race-finish-stat">
              <span>Personal best</span>
              <span data-testid="race.personal_best">
                {formatRaceTime(personalBest)}
              </span>
            </div>
          ) : null}
          <div className="race-finish-stat">
            <span>Collisions</span>
            <span>{hits}</span>
          </div>
        </div>
        <div className="mt-1 flex w-full flex-col items-stretch gap-3 sm:flex-row sm:justify-center">
          <button
            type="button"
            className="race-btn"
            onClick={restartRace}
            data-testid="race.race_again_button"
            data-ocid="race.race_again_button"
            aria-label="Race again"
          >
            Race again
          </button>
          <button
            type="button"
            className="race-btn race-btn-ghost"
            onClick={exitRace}
            data-testid="race.exit_button"
            data-ocid="race.exit_button"
            aria-label="Exit race"
          >
            Exit
          </button>
        </div>
      </section>
    </div>
  );
}

export default FinishPanel;
