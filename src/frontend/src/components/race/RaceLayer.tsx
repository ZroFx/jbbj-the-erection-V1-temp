import {
  type Obstacle,
  type Track,
  obstacleRange,
  raceFrame,
  setRaceHalfWidth,
  useRaceStore,
} from "@/lib/race";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import FinishLine from "./FinishLine";
import ObstacleSprite, { placeObstacle } from "./ObstacleSprite";
import RaceStyles from "./RaceStyles";
import RacerSprite, { type RacerHandle } from "./RacerSprite";
import TrackMarkings, { type TrackMarkingsHandle } from "./TrackMarkings";
import {
  type RaceScale,
  computeScale,
  laneX,
  progressToScreenY,
} from "./raceScale";

interface ObstacleView {
  track: Track | null;
  start: number;
  end: number;
}

interface Entry {
  o: Obstacle;
  el: HTMLElement;
  shown: boolean;
}

const EMPTY_VIEW: ObstacleView = { track: null, start: 0, end: 0 };

function readScale(): RaceScale {
  return computeScale(window.innerWidth, window.innerHeight);
}

/**
 * Race world: full-viewport markings, obstacles, finish line and the player's racer
 * in track coordinates (see raceScale.ts for the px mapping); the whole
 * viewport is the play field and the aquarium shows through. A single rAF
 * loop reads raceFrame and writes transforms; React state only changes on
 * resize, new tracks and when the mounted obstacle window shifts.
 *
 * The racer is the real MID swimmer (MidRacer, one small WebGL canvas, original
 * white colours, soft white glow behind it): this loop only sets its CSS transform and asks it to render a frame
 * (frameloop "never" - no second animation loop).
 *
 * Z stack: chat drawer z-[38] < MID swimmers z-[39] < this layer z-[41]
 * (so the racer draws over ambient swimmers) < RaceHud z-[45].
 */
function RaceWorld() {
  const [scale, setScale] = useState<RaceScale>(readScale);
  const [view, setView] = useState<ObstacleView>(EMPTY_VIEW);
  const scaleRef = useRef(scale);
  const viewRef = useRef(view);
  const entries = useRef(new Map<number, Entry>());
  const racerRef = useRef<RacerHandle>(null);
  const markingsRef = useRef<TrackMarkingsHandle>(null);
  const finishRef = useRef<HTMLDivElement>(null);
  const finishShown = useRef(true);

  scaleRef.current = scale;
  viewRef.current = view;

  // Publish the play field half-width to the engine before the loop reads it.
  useLayoutEffect(() => {
    setRaceHalfWidth(scale.halfWidthUnits);
  }, [scale.halfWidthUnits]);

  useEffect(() => {
    const onResize = () => setScale(readScale());
    window.addEventListener("resize", onResize);
    window.addEventListener("orientationchange", onResize);
    return () => {
      window.removeEventListener("resize", onResize);
      window.removeEventListener("orientationchange", onResize);
    };
  }, []);

  const register = useCallback((o: Obstacle, el: HTMLDivElement | null) => {
    if (el) {
      // Hidden until the next frame positions it (avoids a flash at 0,0).
      el.style.visibility = "hidden";
      entries.current.set(o.id, { o, el, shown: false });
    } else {
      entries.current.delete(o.id);
    }
  }, []);

  useEffect(() => {
    let raf = 0;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const s = scaleRef.current;
      const camera = raceFrame.camera;
      const track = raceFrame.track;

      // Mount only obstacles within ~1.5 viewports of the camera.
      if (track) {
        const reach = (s.vh * 1.5) / s.pxPerProgress;
        const [a, b] = obstacleRange(track, camera - reach, camera + reach);
        const v = viewRef.current;
        if (v.track !== track || v.start !== a || v.end !== b) {
          viewRef.current = { track, start: a, end: b };
          setView(viewRef.current);
        }
      }

      const t = raceFrame.time;
      for (const e of entries.current.values()) {
        const y = progressToScreenY(s, e.o.y, camera);
        const show = y > -160 && y < s.vh + 160;
        if (show !== e.shown) {
          e.shown = show;
          e.el.style.visibility = show ? "visible" : "hidden";
        }
        if (show) placeObstacle(e.el, e.o, s, y, t);
      }

      const finish = finishRef.current;
      if (finish) {
        const fy = progressToScreenY(s, 1, camera);
        const show = fy > -220 && fy < s.vh + 80;
        if (show !== finishShown.current) {
          finishShown.current = show;
          finish.style.visibility = show ? "visible" : "hidden";
        }
        if (show)
          finish.style.transform = `translate3d(0,${fy.toFixed(1)}px,0)`;
      }

      markingsRef.current?.update(camera, s);
      racerRef.current?.update(
        laneX(s, raceFrame.x),
        progressToScreenY(s, raceFrame.y, camera),
      );
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  const spriteK = Math.max(0.7, Math.min(1.2, scale.unit / 175));
  const obstacles = view.track
    ? view.track.obstacles.slice(view.start, view.end)
    : [];

  return (
    <div
      className="pointer-events-none fixed inset-0 z-[41] overflow-hidden"
      data-testid="race.layer"
      data-ocid="race.layer"
      aria-hidden="true"
    >
      <RaceStyles />
      <TrackMarkings ref={markingsRef} />
      <FinishLine elRef={finishRef} />
      {obstacles.map((o) => (
        <ObstacleSprite
          key={`${view.track?.seed}-${view.track?.halfWidth}-${o.id}`}
          o={o}
          scale={scale}
          register={register}
        />
      ))}
      <RacerSprite ref={racerRef} k={spriteK} />
    </div>
  );
}

export function RaceLayer() {
  const status = useRaceStore((s) => s.status);
  if (status === "idle") return null;
  return <RaceWorld />;
}

export default RaceLayer;
