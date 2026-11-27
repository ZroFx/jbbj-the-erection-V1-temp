import { formatMcShort, progressToMc } from "@/lib/ascension/scale";
import { formatRaceTime, useRaceStore } from "@/lib/race";
import { useSpatialNavStore } from "@/lib/ui/spatialNavStore";
import { RotateCcw, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import BoostMeter from "./BoostMeter";
import Countdown from "./Countdown";
import FinishPanel from "./FinishPanel";
import RaceStyles from "./RaceStyles";
import TouchControls, { useTouchDevice } from "./TouchControls";

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === "INPUT" ||
    tag === "TEXTAREA" ||
    tag === "SELECT" ||
    target.isContentEditable
  );
}

/** R restarts, Escape exits; ignored while typing or with modifier keys. */
function useRaceShortcuts(): void {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      if (isEditableTarget(e.target)) return;
      const { status, restartRace, exitRace } = useRaceStore.getState();
      if (status === "idle") return;
      if (useSpatialNavStore.getState().mainSection !== "mission") return;
      if (e.key === "r" || e.key === "R") {
        e.preventDefault();
        restartRace();
      } else if (e.key === "Escape") {
        e.preventDefault();
        exitRace();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}

function HitFlash() {
  const lastHitAt = useRaceStore((s) => s.lastHitAt);
  if (!lastHitAt) return null;
  return (
    <div
      key={lastHitAt}
      className="race-hit-flash"
      aria-hidden="true"
      data-testid="race.hit_flash"
    />
  );
}

/** Clear paused / resumed state: shown when MISSION is left, flashed on return. */
function PauseStatus() {
  const paused = useRaceStore((s) => s.paused);
  const [resumed, setResumed] = useState(false);
  const wasPaused = useRef(false);

  useEffect(() => {
    if (wasPaused.current && !paused) {
      setResumed(true);
      const id = window.setTimeout(() => setResumed(false), 1400);
      wasPaused.current = paused;
      return () => window.clearTimeout(id);
    }
    wasPaused.current = paused;
  }, [paused]);

  if (!paused && !resumed) return null;
  return (
    <output
      className="race-hud-action"
      data-testid="race.pause_status"
      data-ocid="race.pause_status"
      aria-live="polite"
    >
      {paused ? "Race paused - return to MISSION to resume" : "Race resumed"}
    </output>
  );
}

function HudPill() {
  const elapsed = useRaceStore((s) => s.elapsed);
  const progress = useRaceStore((s) => s.progress);
  const boost = useRaceStore((s) => s.boost);
  const boostActive = useRaceStore((s) => s.boostActive);
  const mc = formatMcShort(progressToMc(progress));

  return (
    <section
      className="race-hud"
      data-testid="race.hud"
      data-ocid="race.hud"
      aria-label="Race status"
    >
      <div className="race-hud-stat">
        <span className="race-hud-label">Time</span>
        <span className="race-hud-value" data-testid="race.time">
          {formatRaceTime(elapsed)}
        </span>
      </div>
      <span className="race-hud-divider" aria-hidden="true" />
      <div className="race-hud-stat">
        <span className="race-hud-label">Progress</span>
        <span className="race-hud-value" data-testid="race.progress_value">
          {mc}
        </span>
        <div
          className="race-progress"
          role="img"
          aria-label={`Progress toward $10M: ${Math.round(progress * 100)} percent`}
        >
          <div
            className="race-progress-fill"
            style={{ width: `${progress * 100}%` }}
          />
        </div>
      </div>
      <span className="race-hud-divider" aria-hidden="true" />
      <BoostMeter boost={boost} active={boostActive} />
    </section>
  );
}

/**
 * Minimal race HUD: glass status pill, countdown, restart / exit, touch
 * controls and the finish panel. Updates come from the throttled store.
 */
export function RaceHud() {
  const status = useRaceStore((s) => s.status);
  const restartRace = useRaceStore((s) => s.restartRace);
  const exitRace = useRaceStore((s) => s.exitRace);
  const touch = useTouchDevice();
  useRaceShortcuts();

  if (status === "idle") return null;
  const active = status === "countdown" || status === "racing";

  return (
    <div
      className="pointer-events-none fixed inset-0 z-[45] overflow-hidden"
      data-testid="race.hud_root"
    >
      <RaceStyles />
      <HitFlash />
      <Countdown touch={touch} />
      {active && touch ? <TouchControls /> : null}
      <div className="race-hud-wrap absolute inset-x-0 top-0 flex flex-col items-center gap-2">
        <HudPill />
        {active ? <PauseStatus /> : null}
        {active ? (
          <div className="pointer-events-auto flex items-center gap-2">
            <button
              type="button"
              className="race-hud-action"
              onClick={restartRace}
              aria-label="Restart race (R)"
              data-testid="race.restart_button"
              data-ocid="race.restart_button"
            >
              <RotateCcw size={12} aria-hidden="true" />
              Restart
              <kbd>R</kbd>
            </button>
            <button
              type="button"
              className="race-hud-action"
              onClick={exitRace}
              aria-label="Exit race (Escape)"
              data-testid="race.exit_button"
              data-ocid="race.exit_button"
            >
              <X size={12} aria-hidden="true" />
              Exit
              <kbd>Esc</kbd>
            </button>
          </div>
        ) : null}
      </div>
      {status === "finished" ? <FinishPanel /> : null}
    </div>
  );
}

export default RaceHud;
