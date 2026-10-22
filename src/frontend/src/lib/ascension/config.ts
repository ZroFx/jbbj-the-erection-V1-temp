/**
 * Ascension configuration — the single place to tune the experience.
 *
 * Every layer reads its behaviour from here; all derived values are pure
 * functions of `progress` (0..1) defined in `./scale.ts`.
 */
export const ASCENSION_CONFIG = {
  /** Market-cap range covered by the ascent. */
  minMc: 0,
  maxMc: 10_000_000,

  /**
   * Non-linear MC curve steepness. MC = max * (e^(k·p) − 1) / (e^k − 1).
   * Higher values give more scroll distance to low market caps. 0 = linear.
   * k = 5 keeps $0–$30K to roughly 7% of the track.
   */
  scaleCurve: 5 as number,

  /** Wheel delta (px) needed to travel from $0 to $10M. */
  totalScrollDistance: 9000,
  /** Touch swipe distance is multiplied by this before applying. */
  touchMultiplier: 2.4,
  /** Keyboard steps in progress units. */
  arrowStep: 0.02,
  pageStep: 0.1,

  /**
   * The single spring follower (progress chases target). Natural frequency in
   * rad/s and damping ratio (<1 is underdamped). Wheel notches no longer step
   * the target: they are released into it by an exponential drain (see
   * `wheelDrainTime`), so this spring only ever sees a smoothly moving target.
   * 10 / 0.8 glides, settles in about half a second with a barely visible
   * overshoot, and gives a small elastic turn-around on reversal.
   */
  springFrequency: 10 as number,
  springDamping: 0.8 as number,
  /**
   * Longest frame step (s) the integrator will accept. A stalled frame slows
   * the motion down instead of leaping a large distance in one frame.
   */
  springMaxDt: 1 / 30,
  /** Fixed integration sub-step (s) so the spring is frame-rate independent. */
  springSubStep: 1 / 240,
  /** Settle thresholds: progress distance and velocity (progress/s). */
  springRestDelta: 0.00001,
  springRestVelocity: 0.0002,
  /** Largest wheel delta (px, after deltaMode scaling) applied per event. */
  wheelMaxDelta: 220,
  /**
   * Wheel impulses accumulate in a pending pool (progress units) that drains
   * into the target with this time constant (s). Consecutive clicky notches
   * overlap in the pool, so motion is continuous at any notch rate.
   */
  wheelDrainTime: 0.07,
  /** Largest pending wheel pool (progress units), so a huge burst cannot launch the timeline. */
  wheelMaxPending: 0.12,

  /**
   * Elastic overscroll at $0 / $10M (visual-only). Max display offset (px),
   * rubber-band stiffness scale (px of pull for half-resistance), pull cap (px)
   * and return-spring frequency (rad/s, critically damped).
   */
  overscrollEnabled: true as boolean,
  overscrollMaxPx: 72,
  overscrollPullScale: 160,
  overscrollMaxPull: 700,
  overscrollFrequency: 13,

  /** Middle-click autoscroll: dead zone (px), full-speed offset (px), top speed (progress/s). */
  autoscrollDeadZone: 12,
  autoscrollFullOffset: 220,
  autoscrollMaxSpeed: 0.22,

  /** Time constant (s) of the low-pass on the published scroll velocity. */
  velocitySmoothing: 0.035,
  /**
   * Scroll blur. Speed is the timeline speed in px/s: no blur below the dead
   * zone, a smoothstep ramp up to full blur at `blurFullSpeed`. The amount is
   * low-passed (fast attack, slower release) so it eases out on slowdown.
   */
  blurDeadZone: 20,
  blurFullSpeed: 600,
  blurAttackTime: 0.05,
  blurReleaseTime: 0.14,
  /** Vertical blur at full amount: timeline std-deviation, swimmer smear (px). */
  timelineBlurPx: 10,
  swimmerBlurPx: { far: 16, mid: 48 },

  /** Layer 1: number of frames in the (future) image sequence / video. */
  frameCount: 900,

  /** Layer 2: timeline length expressed in viewport heights. */
  trackViewports: 8,
  /** Fixed reading point, as a fraction of viewport height from the top. */
  readingPoint: 0.55,

  /** Layer 3: foreground speed relative to the timeline (>1 = faster). */
  parallaxMultiplier: 6 as number,
  /** Runtime-adjustable range for the parallax multiplier. */
  parallaxMultiplierMin: 1 as number,
  parallaxMultiplierMax: 8 as number,
  /** Relative depth speeds applied on top of the multiplier (near/mid/far). */
  parallaxDepthSpeeds: [0.6, 1, 1.5] as readonly number[],

  /** Demo current market cap for the "JBBJ IS HERE" marker. DEMO DATA. */
  demoCurrentMc: 420_000,
  /** Demo historical all-time-high market cap for the rail segments. DEMO DATA. */
  demoAthMc: 1_200_000,
} as const;

/** Market-cap rail segment colours: $0→current, current→ATH, ATH→$10M. */
export const TIMELINE_COLORS = {
  hotPink: "#FF4F98",
  mutedRose: "#AF5577",
  creamWhite: "#FFF0F3",
  /** Hot Pink at ~35% / ~60% alpha for the marker glow and ping. */
  hotPinkGlow: "#FF4F9859",
  hotPinkPing: "#FF4F9899",
  /** Cream at 80% alpha for labels sitting on the muted-rose segment. */
  creamSoft: "#FFF0F3CC",
} as const;

export const MAJOR_TICKS = [
  0, 10_000, 25_000, 50_000, 100_000, 250_000, 500_000, 1_000_000, 2_500_000,
  5_000_000, 7_500_000, 10_000_000,
];

export const MINOR_TICKS = [
  5_000, 15_000, 20_000, 35_000, 40_000, 60_000, 70_000, 80_000, 90_000,
  150_000, 200_000, 300_000, 350_000, 400_000, 600_000, 700_000, 800_000,
  900_000, 1_500_000, 2_000_000, 3_000_000, 3_500_000, 4_000_000, 4_500_000,
  6_000_000, 6_500_000, 7_000_000, 8_000_000, 8_500_000, 9_000_000, 9_500_000,
];
