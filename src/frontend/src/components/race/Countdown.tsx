import { GO_DISPLAY_SEC, useRaceStore } from "@/lib/race";

interface CountdownProps {
  touch: boolean;
}

/**
 * Countdown overlay: 3, 2, 1 then GO! (while racing and elapsed <
 * GO_DISPLAY_SEC). The live region is always mounted so announcements fire.
 */
export function Countdown({ touch }: CountdownProps) {
  const status = useRaceStore((s) => s.status);
  const countdown = useRaceStore((s) => s.countdown);
  const elapsed = useRaceStore((s) => s.elapsed);

  const counting = status === "countdown" && countdown > 0;
  const going =
    status === "racing" || (status === "countdown" && countdown === 0)
      ? elapsed < GO_DISPLAY_SEC
      : false;
  const text = counting ? String(countdown) : going ? "GO!" : "";

  return (
    <div
      className="race-countdown"
      data-testid="race.countdown"
      data-ocid="race.countdown"
      aria-live="assertive"
      aria-atomic="true"
    >
      <span className="sr-only">{text}</span>
      {text && (
        <div className="flex flex-col items-center gap-6">
          <span
            key={text}
            aria-hidden="true"
            className={`race-countdown-numeral ${going ? "race-countdown-go" : ""}`}
          >
            {text}
          </span>
        </div>
      )}
      {status === "countdown" && (
        <p
          className="race-hint absolute left-0 right-0 text-center"
          style={{ bottom: "calc(env(safe-area-inset-bottom,0px) + 11rem)" }}
          data-testid="race.controls_hint"
        >
          {touch
            ? "Drag left to steer · hold BOOST to surge"
            : "WASD / Arrows to steer · Shift to boost"}
        </p>
      )}
    </div>
  );
}

export default Countdown;
