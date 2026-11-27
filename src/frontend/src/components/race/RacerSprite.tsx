import { raceFrame } from "@/lib/race";
import {
  Component,
  type ReactNode,
  type Ref,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from "react";
import { hasWebGL } from "../ascension/sperm/webglSupport";
import MidRacer, {
  MID_RACER_SIZE,
  type MidRacerHandle,
  midRacerCanvasPx,
} from "./MidRacer";

export interface RacerHandle {
  /** Place the racer (lane-relative px of the head centre) and sync the
   * heading / boost / wiggle / hit feedback from raceFrame. No React state. */
  update: (px: number, py: number) => void;
}

interface RacerSpriteProps {
  /** Scale: the swimmer is MID_RACER_SIZE * k px long (SVG fallback: px per unit). */
  k: number;
  ref?: Ref<RacerHandle>;
}

function restartClass(el: HTMLElement, cls: string): void {
  el.classList.remove(cls);
  void el.offsetWidth;
  el.classList.add(cls);
}

/** Swaps in the SVG fallback if the WebGL racer throws while rendering. */
class RacerBoundary extends Component<
  { children: ReactNode; onError: () => void },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch() {
    this.props.onError();
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}

/**
 * White look for the player: a soft low-opacity white halo behind the racer
 * canvas (slightly stronger while boosting) and a white SVG fallback. The
 * selectors are more specific than the shared pink race styles they override.
 */
const WHITE_CSS = `
div.race-racer .race-mid-glow{background:radial-gradient(circle at 50% 50%,oklch(var(--race-cream)/.3) 0,oklch(var(--race-cream)/.1) 14%,transparent 30%)}
div.race-racer.race-boosting .race-mid-glow{background:radial-gradient(circle at 50% 50%,oklch(var(--race-cream)/.42) 0,oklch(var(--race-cream)/.15) 16%,transparent 34%)}
div.race-racer .race-fill-hot{fill:oklch(var(--race-cream))}
div.race-racer .race-fill-soft{fill:oklch(var(--race-flesh))}
div.race-racer .race-stroke-hot{stroke:oklch(var(--race-cream))}
div.race-racer .race-player::after{border-color:oklch(var(--race-cream)/.8);box-shadow:0 0 0 1px oklch(var(--race-cream)/.35),inset 0 0 14px oklch(var(--race-cream)/.25)}
div.race-racer .race-player-boost{filter:drop-shadow(0 0 6px oklch(var(--race-cream)/.7)) drop-shadow(0 0 16px oklch(var(--race-cream)/.35))}
div.race-racer .race-player-trail{background-image:linear-gradient(to bottom,oklch(var(--race-cream)/.5),oklch(var(--race-cream)/.15) 55%,transparent)}
`;

/**
 * The player's racer: the exact MID-layer swimmer (MidRacer, original white)
 * with a soft white halo, placed and rotated by transform around the head
 * centre. Without WebGL it falls back to the previous cartoon SVG sprite
 * (white, with a head halo ring and a wiggling tail), drawn in "sprite units"
 * around the head centre and scaled once by `k`.
 */
export function RacerSprite({ k, ref }: RacerSpriteProps) {
  const [glFailed, setGlFailed] = useState(false);
  const webgl = useMemo(() => hasWebGL(), []) && !glFailed;
  const midRef = useRef<MidRacerHandle>(null);
  const midSize = Math.round(MID_RACER_SIZE * k);
  const midPx = midRacerCanvasPx(midSize);
  const rootRef = useRef<HTMLDivElement>(null);
  const wobbleRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const headRef = useRef<HTMLDivElement>(null);
  const tailRef = useRef<SVGSVGElement>(null);
  const trailRef = useRef<HTMLDivElement>(null);
  const cache = useRef({ hit: 0, boost: false, wiggle: 0 });

  useImperativeHandle(
    ref,
    () => ({
      update: (px, py) => {
        const root = rootRef.current;
        if (!root) return;
        root.style.transform = `translate3d(${px.toFixed(1)}px,${py.toFixed(1)}px,0) rotate(${raceFrame.heading.toFixed(3)}rad)`;
        const c = cache.current;
        midRef.current?.update();

        if (raceFrame.hitAt !== c.hit) {
          c.hit = raceFrame.hitAt;
          if (c.hit !== 0) {
            if (wobbleRef.current)
              restartClass(wobbleRef.current, "race-hit-wobble");
            if (bodyRef.current)
              restartClass(bodyRef.current, "race-hit-blink");
          }
        }

        const boosting = raceFrame.boosting;
        if (boosting !== c.boost) {
          c.boost = boosting;
          headRef.current?.classList.toggle("race-player-boost", boosting);
          root.classList.toggle("race-boosting", boosting);
        }
        const trail = trailRef.current;
        if (trail) {
          trail.style.opacity = boosting ? "0.85" : "0";
          if (boosting) {
            const s = Math.min(1.3, 0.7 + raceFrame.speed * 0.3);
            trail.style.transform = `scaleY(${s.toFixed(2)})`;
          }
        }

        const base = 0.42 / Math.max(0.5, Math.min(2.2, raceFrame.speed));
        const dur = Math.round((boosting ? base * 0.7 : base) / 0.04) * 0.04;
        if (dur !== c.wiggle) {
          c.wiggle = dur;
          tailRef.current?.style.setProperty("--wiggle", `${dur.toFixed(2)}s`);
        }
      },
    }),
    [],
  );

  const glow = (
    <div
      className="race-mid-glow"
      style={{ width: midPx, height: midPx, left: -midPx / 2, top: -midPx / 2 }}
    />
  );

  return (
    <div
      ref={rootRef}
      className="race-racer"
      style={{ transform: "translate3d(-9999px,-9999px,0)" }}
      data-testid="race.player"
      data-ocid="race.player"
      aria-hidden="true"
    >
      <style>{WHITE_CSS}</style>
      <div ref={wobbleRef} className="race-racer-wobble">
        <div
          ref={bodyRef}
          className="race-racer-wobble"
          style={
            webgl
              ? undefined
              : { transform: `scale(${k})`, transformOrigin: "0 0" }
          }
        >
          {webgl ? (
            <RacerBoundary onError={() => setGlFailed(true)}>
              {glow}
              <div
                className="race-mid-rot"
                style={{
                  width: midPx,
                  height: midPx,
                  left: -midPx / 2,
                  top: -midPx / 2,
                }}
              >
                <MidRacer ref={midRef} size={midSize} />
              </div>
            </RacerBoundary>
          ) : (
            <>
              <div
                ref={trailRef}
                className="race-racer-trail race-player-trail"
                style={{ left: -7, top: 18, width: 14, height: 120 }}
              />
              <svg
                ref={tailRef}
                className="race-racer-tail"
                style={{ left: -9, top: 14 }}
                width="18"
                height="92"
                viewBox="0 0 18 92"
                aria-hidden="true"
              >
                <path
                  className="race-stroke-ink"
                  strokeWidth="7"
                  strokeLinecap="round"
                  d="M9 0 C1 14 17 28 9 44 S1 74 9 90"
                />
                <path
                  className="race-stroke-hot"
                  strokeWidth="3.6"
                  strokeLinecap="round"
                  d="M9 0 C1 14 17 28 9 44 S1 74 9 90"
                />
              </svg>
              <div
                style={{ position: "absolute", left: -23, top: -23, width: 46 }}
              >
                <div
                  ref={headRef}
                  className="race-player"
                  style={{ width: 46, height: 46 }}
                >
                  <svg
                    width="46"
                    height="46"
                    viewBox="-23 -23 46 46"
                    className="block"
                    aria-hidden="true"
                  >
                    <ellipse
                      className="race-fill-hot race-stroke-ink-fill"
                      strokeWidth="2.6"
                      cx="0"
                      cy="0"
                      rx="14"
                      ry="18.5"
                    />
                    <ellipse
                      className="race-fill-soft"
                      cx="2.5"
                      cy="6"
                      rx="8"
                      ry="9"
                      opacity="0.45"
                    />
                    <ellipse
                      className="race-fill-cream"
                      cx="-5"
                      cy="-8"
                      rx="3.4"
                      ry="5.4"
                    />
                  </svg>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

export default RacerSprite;
