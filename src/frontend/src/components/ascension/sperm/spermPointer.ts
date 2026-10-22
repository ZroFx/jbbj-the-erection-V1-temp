/**
 * Module-level cursor state for swimmer attraction. No React state: the swim
 * scenes read it every frame inside their existing useFrame loop. Listeners are
 * passive, never call preventDefault and never capture the pointer, so
 * scrolling, clicks and hover are untouched.
 *
 * The OS prefers-reduced-motion setting is intentionally ignored here by
 * explicit product request (the user reported zero cursor response). Touch and
 * pen input is ignored so touch-only devices never attract.
 */
export const spermPointer = {
  /** Last known cursor position in viewport (client) CSS px. */
  x: 0,
  y: 0,
  /** True while a fine (mouse) pointer is inside the window. */
  active: false,
};

/**
 * Live attraction state mirrored for the debug overlay. SpermField writes it
 * every frame: `enabled` is whether the pointer listeners are attached,
 * `strength` the eased 0..1 value and uCursorX/Y the layer-space cursor that
 * is fed to the shader.
 */
export const spermAttractDebug = {
  enabled: false,
  strength: 0,
  uCursorX: 0,
  uCursorY: 0,
};

/** Cursor influence radius in CSS px (interpolated into the vertex shader). */
export const ATTRACT_RADIUS_PX = 300;

/** Time constant (s) of the cursor smoothing that makes swimmers trail it. */
export const CURSOR_FOLLOW_SECONDS = 0.09;

const EASE_IN_SECONDS = 0.25;
const EASE_OUT_SECONDS = 0.8;

let users = 0;
let detach: (() => void) | null = null;

function onMove(e: PointerEvent) {
  // Touch and pen never attract; mouse (and unknown) pointers do.
  if (e.pointerType === "touch" || e.pointerType === "pen") return;
  spermPointer.x = e.clientX;
  spermPointer.y = e.clientY;
  spermPointer.active = true;
}

function onLeave() {
  spermPointer.active = false;
}

function onOut(e: PointerEvent) {
  // relatedTarget is also null for hops between elements (iframes, removed
  // nodes, hit-test changes while scrolling), so only a pointer that actually
  // sits on or past the window edge counts as leaving.
  if (e.relatedTarget !== null) return;
  const edge = 1;
  if (
    e.clientX <= edge ||
    e.clientY <= edge ||
    e.clientX >= window.innerWidth - edge ||
    e.clientY >= window.innerHeight - edge
  ) {
    spermPointer.active = false;
  }
}

function install(): () => void {
  window.addEventListener("pointermove", onMove, { passive: true });
  window.addEventListener("pointerout", onOut, { passive: true });
  window.addEventListener("pointerleave", onLeave, { passive: true });
  window.addEventListener("blur", onLeave, { passive: true });
  document.documentElement.addEventListener("pointerleave", onLeave, {
    passive: true,
  });
  return () => {
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("pointerout", onOut);
    window.removeEventListener("pointerleave", onLeave);
    window.removeEventListener("blur", onLeave);
    document.documentElement.removeEventListener("pointerleave", onLeave);
    spermPointer.active = false;
  };
}

/**
 * Registers one shared listener set (ref-counted across canvases). Returns the
 * teardown function; the listeners are removed when the last user detaches.
 */
export function attachSpermPointer(): () => void {
  if (users === 0) detach = install();
  users++;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    users--;
    if (users === 0 && detach) {
      detach();
      detach = null;
    }
  };
}

/** True while at least one canvas keeps the pointer listeners attached. */
export function isSpermPointerAttached(): boolean {
  return users > 0;
}

/** Eases a per-scene attraction strength toward 1 (cursor present) or 0. */
export function easePointerStrength(
  current: number,
  enabled: boolean,
  dt: number,
): number {
  const target = enabled && spermPointer.active ? 1 : 0;
  const tau = target > current ? EASE_IN_SECONDS : EASE_OUT_SECONDS;
  const next = current + (target - current) * (1 - Math.exp(-dt / tau));
  return target === 0 && next < 0.001 ? 0 : next;
}
