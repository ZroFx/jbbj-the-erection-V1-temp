import { BufferAttribute, BufferGeometry } from "three";

/**
 * Shared tadpole mesh. Local frame: +x toward the head, units = fractions of the
 * swimmer's head-to-tail length (`size`). `position` carries (u, v, part):
 *  - head  (part 1): u,v = unit-ellipse coordinates, ring at HEAD_PAD
 *  - tail  (part 0): u = arc-length s (neck 0 .. tip 1), v = signed side, +-TAIL_PAD
 * The vertex shader turns these into pixels; the fragment shader uses them for
 * shading and edge softness. The geometry extends past the visible edge
 * (HEAD_PAD / TAIL_PAD) so soft, blurry edges have room to fade out: the widest
 * feather (near layer, 0.7 max) reaches 1.7 shape units, inside the 28-gon head
 * (inscribed radius ~0.994 * HEAD_PAD). Shading depends only on interpolated
 * shape coordinates, so the larger quads do not change far/mid appearance.
 */
export const HEAD_CENTER_X = 0.1;
export const HEAD_RX = 0.15;
export const HEAD_RY = 0.13;
export const HEAD_PAD = 1.75;
export const TAIL_START = 0.05;
export const TAIL_LEN = 0.745;
export const TAIL_PAD = 1.75;
export const TAIL_SEGMENTS = 22;
export const HEAD_SEGMENTS = 28;

/** Local-x midpoint of the whole body, subtracted so `home` is the body centre. */
export const BODY_CENTER_X =
  (HEAD_CENTER_X + HEAD_RX + (TAIL_START - TAIL_LEN)) / 2;

/** Distance (fractions of size) from the body centre to the head centre. */
export const HEAD_FROM_BODY_CENTER = HEAD_CENTER_X - BODY_CENTER_X;

/** Distance (fractions of size) from the head centre back to the tail tip. */
export const TAIL_REACH_FROM_HEAD = HEAD_CENTER_X - (TAIL_START - TAIL_LEN);

export function createSwimmerGeometry(): BufferGeometry {
  const positions: number[] = [];
  const indices: number[] = [];

  // Head: triangle fan around a centre vertex.
  positions.push(0, 0, 1);
  for (let i = 0; i < HEAD_SEGMENTS; i++) {
    const a = (i / HEAD_SEGMENTS) * Math.PI * 2;
    positions.push(Math.cos(a) * HEAD_PAD, Math.sin(a) * HEAD_PAD, 1);
  }
  for (let i = 0; i < HEAD_SEGMENTS; i++) {
    indices.push(0, 1 + i, 1 + ((i + 1) % HEAD_SEGMENTS));
  }

  // Tail: ribbon, two vertices (left/right) per arc-length step.
  const tailBase = 1 + HEAD_SEGMENTS;
  for (let i = 0; i <= TAIL_SEGMENTS; i++) {
    const s = i / TAIL_SEGMENTS;
    positions.push(s, -TAIL_PAD, 0, s, TAIL_PAD, 0);
  }
  for (let i = 0; i < TAIL_SEGMENTS; i++) {
    const a = tailBase + i * 2;
    indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute(
    "position",
    new BufferAttribute(new Float32Array(positions), 3),
  );
  geometry.setIndex(indices);
  return geometry;
}
