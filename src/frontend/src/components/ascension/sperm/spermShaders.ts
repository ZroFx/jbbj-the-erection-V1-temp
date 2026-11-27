import { SWIM_GLSL } from "../../../lib/sperm/worldgen";
import {
  BODY_CENTER_X,
  HEAD_CENTER_X,
  HEAD_RX,
  HEAD_RY,
  TAIL_LEN,
  TAIL_PAD,
  TAIL_START,
} from "./spermGeometry";
import { ATTRACT_RADIUS_PX } from "./spermPointer";

const f = (n: number) => n.toFixed(5);

/**
 * Vertex shader: swimPose/tailLateral come from the engine (SWIM_GLSL). Output is
 * written straight to clip space from CSS-pixel coordinates (top-left origin,
 * y down), so the camera/projection matrices are not involved.
 */
export const swimmerVertexShader = /* glsl */ `
${SWIM_GLSL}

attribute vec4 aA;
attribute vec4 aB;
attribute vec4 aC;
attribute vec4 aD;
attribute vec4 aE;
// Steering state (see spermSteer.ts): (dx, dy, heading offset, active flag).
attribute vec4 aF;

uniform float uScrollY;
uniform float uSwimTime;
uniform float uTailTime;
// Extra smoothed turn rate (rad/s) fed on the CPU for the race player; 0 (unset)
// for ambient swimmers, whose turn comes from their own path (gPathTurn).
uniform float uTurnRate;
uniform float uPixelRatio;
uniform vec2 uViewport;
uniform float uSoftness;
// Cursor in this layer's world space (screen minus layer scroll) in xy, eased
// attraction strength (0 = off) in z. Consumed on the CPU by the per-swimmer
// heading steering; kept declared as part of the cursor wiring contract.
uniform vec3 uCursor;

varying vec3 vShape;
varying vec2 vWorldUv;
varying vec3 vInfo;
// Tail edge feather: (core half-width in shape units, px per shape unit,
// natural half-width px, head radius px).
varying vec4 vTail;

const float HEAD_CX = ${f(HEAD_CENTER_X)};
const float HEAD_RX = ${f(HEAD_RX)};
const float HEAD_RY = ${f(HEAD_RY)};
const float TAIL_START = ${f(TAIL_START)};
const float TAIL_LEN = ${f(TAIL_LEN)};
const float BODY_CX = ${f(BODY_CENTER_X)};
const float HEAD_R_AVG = ${f((HEAD_RX + HEAD_RY) / 2)};
const float TAIL_PAD_USE = ${f(TAIL_PAD - 0.05)};
// Radius (px) within which swimmers react to the cursor (steering runs on the CPU).
const float ATTRACT_RADIUS = ${f(ATTRACT_RADIUS_PX)};

vec2 rot2(vec2 p, float a) {
  float c = cos(a);
  float s = sin(a);
  return vec2(c * p.x - s * p.y, s * p.x + c * p.y);
}

// Tail half width in units of size: leaf shaped, tapering to the tip.
float tailHalfWidth(float s) {
  return 0.075 * pow(max(1.0 - s, 0.0), 0.9) + 0.004;
}

float hash11(float x) {
  return fract(sin(x * 127.1) * 43758.5453);
}

void main() {
  vec3 pose = swimPose(aA, aB, aC, aE, uSwimTime);
  float size = aA.z;
  // Turn follow-through: path curvature plus the optional racer turn rate.
  float turn = gPathTurn + uTurnRate;
  float part = position.z;
  vec2 local;
  vec2 cenL;
  vec2 offL;
  float offExt;
  vec2 wuv = vec2(0.0);
  float hwEff = 1.0;
  vTail = vec4(1.0, 1.0, 1.0, 1.0);

  // Cursor steering is per-swimmer CPU state (spermSteer.ts): aF = (dx, dy,
  // heading offset, active). The displacement is the integral of the rotated
  // path velocity, so position never depends on the cursor directly. Swimmers
  // without steering state (aF.w == 0) take the plain swimPose result.
  if (aF.w > 0.5) {
    pose.xy += aF.xy;
    pose.z += aF.z;
  }

  if (part > 0.5) {
    cenL = vec2(HEAD_CX * size, 0.0);
    offL = vec2(position.x * HEAD_RX, position.y * HEAD_RY) * size;
    offExt = HEAD_R_AVG * size;
    local = cenL + offL;
    wuv = rot2(position.xy, pose.z);
  } else {
    float s = position.x;
    float side = position.y;
    float s2 = s + 0.02;
    // Tail wag plus the turn lag (head leads, tail trails outside the turn).
    vec2 c1 = vec2(
      (TAIL_START - s * TAIL_LEN) * size,
      tailLateral(s, uTailTime, aA, aB, aC) + turnLag(s, size, turn)
    );
    vec2 c2 = vec2(
      (TAIL_START - s2 * TAIL_LEN) * size,
      tailLateral(s2, uTailTime, aA, aB, aC) + turnLag(s2, size, turn)
    );
    vec2 tg = normalize(c2 - c1);
    vec2 nrm = vec2(-tg.y, tg.x);
    float hw = max(tailHalfWidth(s) * size, 0.8 / uPixelRatio * (1.0 - s));
    // Feather reference width: the tail's own width on the crisp far layer, the
    // head radius on soft layers so tail and head share one feather in pixels.
    float headR = HEAD_R_AVG * size;
    float refPx = mix(hw, headR, smoothstep(0.06, 0.3, uSoftness));
    // Widen the ribbon (never narrow it) so the widest feather fits in the pad.
    hwEff = max(hw, (hw + 0.7 * refPx) / TAIL_PAD_USE);
    vTail = vec4(hw / hwEff, hwEff, hw, headR);
    cenL = c1;
    offL = nrm * side * hwEff;
    offExt = hwEff;
    local = c1 + nrm * side * hwEff;
  }

  local.x -= BODY_CX * size;
  vec2 rel = rot2(local, pose.z);
  vec2 screen = vec2(aA.x + pose.x, aA.y + pose.y + uScrollY) + rel;

  vShape = position;
  vWorldUv = wuv;
  vInfo = vec3(aD.y, aD.z, aD.x);
  gl_Position = vec4(
    screen.x / uViewport.x * 2.0 - 1.0,
    1.0 - screen.y / uViewport.y * 2.0,
    0.0,
    1.0
  );
}
`;

/**
 * Fragment shader: glossy cream -> pale-pink head with a specular blob, a
 * leaf-shaped translucent tail, layer-dependent edge softness (uSoftness).
 */
export const swimmerFragmentShader = /* glsl */ `
uniform float uSoftness;
uniform float uOpacity;
// 1 = opaque shape core (no alpha build-up where parts of one swimmer overlap).
uniform float uSolid;
// Optional recolour (the race player's red). uTintMix = 0 is the default for
// every other material (an unset uniform reads 0), which leaves the output
// untouched; 1 re-colours the shaded swimmer with uTint, keeping its shading.
uniform vec3 uTint;
uniform float uTintMix;

varying vec3 vShape;
varying vec2 vWorldUv;
varying vec3 vInfo;
varying vec4 vTail;

const vec3 CREAM = vec3(1.0, 0.9569, 0.9412);
const vec3 FLESH = vec3(1.0, 0.7020, 0.7804);
const vec3 PINK = vec3(1.0, 0.4510, 0.6275);

// Feather half-width in shape units: identical to the old curve for
// uSoftness <= 1 (0.035..0.42); softness > 1 extrapolates up to 0.7 (near layer).
// Geometry pads (spermGeometry) must stay >= 1 + 0.7 + tessellation slack.
// Head: core = 1, unitPx = refPx = 1 (the original shape-unit curve). Tail:
// widths are converted through pixels (unitPx = px per shape unit, refPx = the
// shared blur reference) so the tail feathers by the same pixel width as the head.
float edgeAlpha(float d, float aa, float core, float unitPx, float refPx) {
  float soft = mix(0.035, 0.42, uSoftness);
  // The anti-alias term never pushes the feather past the old 0.42 cap; only
  // the softness-derived width may exceed it (blurry near layer).
  float aaRef = aa * unitPx / refPx;
  float w = clamp(max(soft, min(aaRef * 0.75, 0.42)), 0.03, 0.7) * refPx / unitPx;
  return 1.0 - smoothstep(core - w, core + w, d);
}

void main() {
  float tint = vInfo.x;
  float gloss = vInfo.y;
  vec3 base = mix(CREAM, FLESH, tint * 0.55);
  vec3 col;
  float alpha;

  if (vShape.z > 0.5) {
    float d = length(vShape.xy);
    float dd = min(d, 1.0);
    float edge = edgeAlpha(d, fwidth(d), 1.0, 1.0, 1.0);

    vec2 wu = vWorldUv;
    float wl = length(wu);
    if (wl > 1.0) wu /= wl;
    vec3 n = vec3(wu, sqrt(max(1.0 - dot(wu, wu), 0.0)));
    float diff = clamp(dot(n, normalize(vec3(-0.45, -0.6, 0.65))), 0.0, 1.0);

    col = mix(base, mix(FLESH, PINK, 0.3), (1.0 - diff) * 0.6);
    col = mix(col, FLESH, pow(dd, 3.0) * 0.35);

    float hlR = 0.34 + uSoftness * 0.3;
    float hl = smoothstep(hlR, 0.0, length(vWorldUv - vec2(-0.36, -0.42)));
    col = mix(col, vec3(1.0), hl * gloss * clamp(1.0 - uSoftness * 0.5, 0.12, 1.0));
    float bounceR = 0.35 + 0.35 * max(uSoftness - 1.0, 0.0);
    float bounce = smoothstep(bounceR, 0.0, length(vWorldUv - vec2(0.38, 0.45)));
    col = mix(col, CREAM, bounce * 0.25);

    alpha = edge * uOpacity * mix(0.82 + 0.18 * smoothstep(0.2, 1.0, dd), 1.0, uSolid);
  } else {
    float s = vShape.x;
    float side = abs(vShape.y);
    float refPx = mix(vTail.z, vTail.w, smoothstep(0.06, 0.3, uSoftness));
    float edge = edgeAlpha(side, fwidth(side), vTail.x, vTail.y, refPx);
    vec3 tailCol = mix(FLESH, PINK, 0.55);
    col = mix(base, tailCol, smoothstep(0.0, 0.9, s));
    col = mix(col, mix(CREAM, FLESH, 0.4), (1.0 - min(side / vTail.x, 1.0)) * 0.4);
    float body = mix(0.92 * (1.0 - smoothstep(0.35, 1.0, s) * 0.8), 1.0, uSolid);
    alpha = edge * uOpacity * body * smoothstep(0.0, 0.1, s);
  }

  if (uTintMix > 0.0) {
    float l = dot(col, vec3(0.299, 0.587, 0.114));
    float lit = clamp((l - 0.5) / 0.45, 0.0, 1.0);
    vec3 tinted = uTint * mix(0.45, 1.1, lit);
    tinted = mix(tinted, vec3(1.0), smoothstep(0.93, 1.0, l) * 0.45);
    col = mix(col, tinted, uTintMix);
  }

  gl_FragColor = vec4(col, alpha);
}
`;
