import { type Obstacle, TRACK_LENGTH_UNITS, obstacleX } from "@/lib/race";
import { type CSSProperties, memo } from "react";
import { type RaceScale, laneX } from "./raceScale";

interface ObstacleSpriteProps {
  o: Obstacle;
  scale: RaceScale;
  register: (o: Obstacle, el: HTMLDivElement | null) => void;
}

/** Visual diameter / bar height in px: the engine hit shapes are hitScale x this. */
export function obstacleSizePx(o: Obstacle, s: RaceScale): number {
  return o.type === "barrier"
    ? 2 * o.halfH * TRACK_LENGTH_UNITS * s.unit
    : 2 * o.halfW * s.unit;
}

/**
 * Positions an obstacle wrapper for the current camera. Round obstacles are
 * centred on their (possibly drifting) x; barriers span the whole viewport
 * width and only move vertically.
 */
export function placeObstacle(
  el: HTMLElement,
  o: Obstacle,
  s: RaceScale,
  screenY: number,
  t: number,
): void {
  const size = obstacleSizePx(o, s);
  if (o.type === "barrier") {
    el.style.transform = `translate3d(0,${(screenY - size / 2).toFixed(1)}px,0)`;
    return;
  }
  const x = laneX(s, obstacleX(o, t)) - size / 2;
  el.style.transform = `translate3d(${x.toFixed(1)}px,${(screenY - size / 2).toFixed(1)}px,0)`;
}

const JELLY_BUBBLES = [
  { l: 4, t: 22, s: 56 },
  { l: 40, t: 6, s: 46 },
  { l: 44, t: 46, s: 44 },
  { l: 14, t: 52, s: 28 },
];

/** Memoised: sprites only re-render when the scale changes. */
export const ObstacleSprite = memo(function ObstacleSprite({
  o,
  scale,
  register,
}: ObstacleSpriteProps) {
  const size = obstacleSizePx(o, scale);
  const common = {
    "data-testid": `race.obstacle.${o.type}`,
    "aria-hidden": true,
  } as const;

  if (o.type === "barrier") {
    // Walls run screen edge -> gap edge on each side (hit box = hitScale x this).
    const gapL = laneX(scale, o.x - o.gapHalfW);
    const gapR = laneX(scale, o.x + o.gapHalfW);
    const left = Math.max(0, Math.min(scale.vw, gapL));
    const right = Math.max(0, Math.min(scale.vw, gapR));
    const barStyle = { "--race-bar-h": `${size}px` } as CSSProperties;
    return (
      <div
        ref={(el) => register(o, el)}
        className="race-obstacle"
        style={{ left: 0, top: 0, width: scale.vw, height: size }}
        {...common}
      >
        {left > size * 0.6 && (
          <div
            className="race-obstacle-bone"
            style={{
              ...barStyle,
              position: "absolute",
              left: 0,
              top: 0,
              width: left,
            }}
          />
        )}
        {scale.vw - right > size * 0.6 && (
          <div
            className="race-obstacle-bone"
            style={{
              ...barStyle,
              position: "absolute",
              left: right,
              top: 0,
              width: scale.vw - right,
            }}
          />
        )}
      </div>
    );
  }

  const sizeStyle = { "--race-size": `${size}px` } as CSSProperties;
  return (
    <div
      ref={(el) => register(o, el)}
      className="race-obstacle"
      style={{ left: 0, top: 0, width: size, height: size }}
      {...common}
    >
      {o.type === "blocker" ? (
        <div className="race-obstacle-wbc" style={sizeStyle} />
      ) : (
        <div className="race-obstacle-jelly" style={sizeStyle}>
          {JELLY_BUBBLES.map((b) => (
            <span
              key={`${b.l}-${b.t}`}
              className="race-jelly-bubble"
              style={{
                left: `${b.l}%`,
                top: `${b.t}%`,
                width: `${b.s}%`,
                height: `${b.s}%`,
              }}
            />
          ))}
        </div>
      )}
    </div>
  );
});

export default ObstacleSprite;
