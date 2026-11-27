import { setRaceTouchBoost, setRaceTouchVector } from "@/lib/race";
import {
  type PointerEvent as ReactPointerEvent,
  useEffect,
  useRef,
  useState,
} from "react";

const RADIUS = 56;
const DEADZONE = 0.18;
const IDLE_LEFT = "max(4.5rem, calc(env(safe-area-inset-left, 0px) + 4rem))";
const IDLE_TOP = "calc(100% - env(safe-area-inset-bottom, 0px) - 5.5rem)";

/** True on touch / coarse-pointer devices; flips on after the first touch. */
export function useTouchDevice(): boolean {
  const [touch, setTouch] = useState(
    () =>
      typeof window !== "undefined" &&
      (window.matchMedia?.("(pointer: coarse)").matches ||
        "ontouchstart" in window),
  );
  useEffect(() => {
    const mq = window.matchMedia?.("(pointer: coarse)");
    const onChange = () => {
      if (mq?.matches) setTouch(true);
    };
    const onTouch = () => setTouch(true);
    mq?.addEventListener("change", onChange);
    window.addEventListener("touchstart", onTouch, {
      once: true,
      passive: true,
    });
    return () => {
      mq?.removeEventListener("change", onChange);
      window.removeEventListener("touchstart", onTouch);
    };
  }, []);
  return touch;
}

const stop = (e: { stopPropagation: () => void }) => e.stopPropagation();

/**
 * Bottom-left floating steering zone, bottom-right BOOST button, and a
 * catch-all layer so a drag anywhere else never reaches the scroll controller.
 */
export function TouchControls() {
  const ringRef = useRef<HTMLDivElement>(null);
  const thumbRef = useRef<HTMLDivElement>(null);
  const originRef = useRef<{ x: number; y: number; id: number } | null>(null);
  const [held, setHeld] = useState(false);

  useEffect(
    () => () => {
      setRaceTouchVector(0, 0);
      setRaceTouchBoost(false);
    },
    [],
  );

  const rest = () => {
    originRef.current = null;
    setRaceTouchVector(0, 0);
    if (thumbRef.current)
      thumbRef.current.style.transform = "translate3d(0,0,0)";
    const ring = ringRef.current;
    if (ring) {
      ring.style.left = IDLE_LEFT;
      ring.style.top = IDLE_TOP;
      ring.style.opacity = "0.55";
    }
  };

  const onZoneDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    stop(e);
    if (originRef.current) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const rect = e.currentTarget.getBoundingClientRect();
    originRef.current = { x: e.clientX, y: e.clientY, id: e.pointerId };
    const ring = ringRef.current;
    if (ring) {
      ring.style.left = `${e.clientX - rect.left}px`;
      ring.style.top = `${e.clientY - rect.top}px`;
      ring.style.opacity = "1";
    }
  };

  const onZoneMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    stop(e);
    const o = originRef.current;
    if (!o || o.id !== e.pointerId) return;
    let dx = e.clientX - o.x;
    let dy = e.clientY - o.y;
    const len = Math.hypot(dx, dy);
    if (len > RADIUS) {
      dx = (dx / len) * RADIUS;
      dy = (dy / len) * RADIUS;
    }
    if (thumbRef.current)
      thumbRef.current.style.transform = `translate3d(${dx}px,${dy}px,0)`;
    const mag = Math.min(1, len / RADIUS);
    if (mag < DEADZONE) {
      setRaceTouchVector(0, 0);
      return;
    }
    const scaled = (mag - DEADZONE) / (1 - DEADZONE);
    const clamped = Math.hypot(dx, dy);
    setRaceTouchVector((dx / clamped) * scaled, (-dy / clamped) * scaled);
  };

  const onZoneEnd = (e: ReactPointerEvent<HTMLDivElement>) => {
    stop(e);
    if (originRef.current?.id === e.pointerId) rest();
  };

  const setBoost = (on: boolean) => {
    setHeld(on);
    setRaceTouchBoost(on);
  };

  return (
    <>
      <div
        className="race-touch-zone pointer-events-auto absolute inset-x-0 bottom-0 top-16"
        role="presentation"
        onPointerDown={stop}
        onPointerMove={stop}
        onPointerUp={stop}
        onTouchStart={stop}
        onTouchMove={stop}
        onTouchEnd={stop}
        onWheel={stop}
        data-testid="race.touch_catcher"
      />
      <div
        className="race-touch-zone pointer-events-auto absolute bottom-0 left-0"
        style={{ width: "58%", height: "min(44vh, 18rem)" }}
        role="presentation"
        onPointerDown={onZoneDown}
        onPointerMove={onZoneMove}
        onPointerUp={onZoneEnd}
        onPointerCancel={onZoneEnd}
        onTouchStart={stop}
        onTouchMove={stop}
        onTouchEnd={stop}
        data-testid="race.touch_steer"
        data-ocid="race.touch_steer"
      >
        <div
          className="race-touch-ring"
          ref={ringRef}
          style={{ left: IDLE_LEFT, top: IDLE_TOP, opacity: 0.55 }}
        >
          <div className="race-touch-thumb" ref={thumbRef} />
        </div>
      </div>
      <button
        type="button"
        className="race-touch-boost pointer-events-auto absolute"
        style={{
          right: "calc(env(safe-area-inset-right, 0px) + 1rem)",
          bottom: "calc(env(safe-area-inset-bottom, 0px) + 1.25rem)",
        }}
        data-held={held}
        aria-label="Boost (hold)"
        data-testid="race.touch_boost"
        data-ocid="race.touch_boost"
        onPointerDown={(e) => {
          stop(e);
          e.currentTarget.setPointerCapture(e.pointerId);
          setBoost(true);
        }}
        onPointerUp={(e) => {
          stop(e);
          setBoost(false);
        }}
        onPointerCancel={() => setBoost(false)}
        onLostPointerCapture={() => setBoost(false)}
        onPointerMove={stop}
        onTouchStart={stop}
        onTouchMove={stop}
        onTouchEnd={stop}
        onContextMenu={(e) => e.preventDefault()}
      >
        Boost
      </button>
    </>
  );
}

export default TouchControls;
