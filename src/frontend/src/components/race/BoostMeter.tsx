interface BoostMeterProps {
  boost: number;
  active: boolean;
}

/** Compact boost gauge: fill = meter, glows while boosting, flags empty. */
export function BoostMeter({ boost, active }: BoostMeterProps) {
  const level = Math.max(0, Math.min(1, boost));
  const empty = level < 0.03;
  const full = level > 0.98 && !active;
  const state = active ? "BOOST" : empty ? "EMPTY" : "READY";
  const classes = [
    "race-boost",
    active ? "race-boost-active" : "",
    full ? "race-boost-ready" : "",
    empty && !active ? "race-boost-empty" : "",
  ]
    .filter(Boolean)
    .join(" ");
  const tag = [
    "race-boost-tag",
    active ? "race-boost-tag-on" : "",
    empty && !active ? "race-boost-tag-off" : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div
      className="race-hud-stat"
      data-testid="race.boost_meter"
      data-ocid="race.boost_meter"
    >
      <span className="race-hud-label">Boost</span>
      <div
        className={classes}
        role="img"
        aria-label={`Boost meter: ${Math.round(level * 100)} percent, ${state.toLowerCase()}`}
      >
        <div className="race-boost-fill" style={{ width: `${level * 100}%` }} />
      </div>
      <span className={tag}>{state}</span>
    </div>
  );
}

export default BoostMeter;
