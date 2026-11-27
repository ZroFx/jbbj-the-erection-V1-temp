/**
 * Race-only CSS that complements the shared .race-* classes in index.css:
 * racer parts, tail wiggle, boost states and touch controls.
 */
const CSS = `
.race-racer{position:absolute;left:0;top:0;width:0;height:0;will-change:transform}
.race-racer-wobble{position:absolute;left:0;top:0;width:0;height:0}
.race-mid-rot{position:absolute;transform:rotate(-90deg);will-change:transform;pointer-events:none}
.race-mid-rot canvas{display:block}
.race-mid-glow{position:absolute;border-radius:9999px;pointer-events:none;background:radial-gradient(circle at 50% 50%,oklch(var(--race-hot)/.42) 0,oklch(var(--race-hot)/.16) 14%,transparent 30%);transition:opacity 160ms linear}
.race-boosting .race-mid-glow{background:radial-gradient(circle at 50% 50%,oklch(var(--race-boost)/.5) 0,oklch(var(--race-hot)/.26) 16%,transparent 34%)}
.race-racer-head{position:absolute;display:block}
.race-racer-tail{position:absolute;display:block;transform-origin:50% 0;animation:race-tail-wiggle var(--wiggle,.5s) ease-in-out infinite alternate}
.race-racer-trail{position:absolute;opacity:0;transition:opacity 160ms linear;transform-origin:50% 0}
.race-fill-hot{fill:oklch(var(--race-hot))}.race-fill-soft{fill:oklch(var(--race-hot-soft))}.race-fill-cream{fill:oklch(var(--race-cream)/.85)}
.race-stroke-ink{stroke:oklch(var(--race-burgundy));fill:none}.race-stroke-hot{stroke:oklch(var(--race-hot));fill:none}.race-stroke-soft{stroke:oklch(var(--race-hot-soft)/.8);fill:none}
.race-stroke-ink-fill{stroke:oklch(var(--race-burgundy))}
.race-marker-line{position:absolute;left:0;right:0;top:0;height:1px;background:oklch(var(--race-flesh)/.16)}
.race-marker-wrap{position:absolute;left:0;top:0;width:100%;height:0;will-change:transform}
.race-ticks-scroll{position:absolute;top:-48px;width:14px;will-change:transform}
.race-ticks-r{right:0}
.race-finish-wrap{position:absolute;left:0;top:0;width:100%;will-change:transform}
.race-finish-label{position:absolute;left:50%;top:-34px;transform:translateX(-50%);padding:.1rem .8rem;border-radius:9999px;background:oklch(var(--race-hot));border:2px solid oklch(var(--race-cream)/.85);font-family:var(--font-display);font-weight:800;font-size:1.05rem;letter-spacing:.06em;color:oklch(var(--race-cream));box-shadow:0 0 18px oklch(var(--race-hot)/.7)}
.race-boost-active{border-color:oklch(var(--race-boost));box-shadow:0 0 12px oklch(var(--race-boost)/.75),0 0 4px oklch(var(--race-hot)/.8)}
.race-boost-empty{border-color:oklch(var(--race-danger)/.6)}
.race-boost-tag{font-family:var(--font-body);font-size:.5rem;font-weight:700;letter-spacing:.22em;text-transform:uppercase;line-height:1;color:oklch(var(--race-flesh)/.7)}
.race-boost-tag-on{color:oklch(var(--race-boost))}.race-boost-tag-off{color:oklch(var(--race-danger))}
.race-hud-wrap{padding-top:calc(4rem + env(safe-area-inset-top,0px) + .5rem);padding-left:calc(3.25rem + env(safe-area-inset-left,0px));padding-right:calc(3.25rem + env(safe-area-inset-right,0px))}
.race-hud-action{display:inline-flex;align-items:center;gap:.4rem;min-height:2.25rem;padding:0 .8rem;border-radius:9999px;background:oklch(var(--race-hud-bg));border:1px solid oklch(var(--race-hud-border));backdrop-filter:blur(8px);font-family:var(--font-body);font-size:.625rem;font-weight:600;letter-spacing:.18em;text-transform:uppercase;color:oklch(var(--race-cream)/.85);cursor:pointer;transition:transform 200ms ease-out,color 200ms ease-out,border-color 200ms ease-out}
.race-hud-action:hover{color:oklch(var(--race-hot-soft));border-color:oklch(var(--race-hot-soft)/.7);transform:translateY(-1px)}
.race-hud-action:focus-visible{outline:2px solid oklch(var(--race-cream));outline-offset:2px}
.race-hud-action kbd{font-family:var(--font-body);font-size:.55rem;padding:.05rem .3rem;border-radius:.25rem;border:1px solid oklch(var(--race-flesh)/.4);color:oklch(var(--race-flesh))}
.race-hint{font-family:var(--font-body);font-size:.75rem;font-weight:600;letter-spacing:.2em;text-transform:uppercase;color:oklch(var(--race-cream)/.9);text-shadow:0 2px 10px oklch(var(--race-ink))}
.race-touch-zone{touch-action:none;-webkit-user-select:none;user-select:none}
.race-touch-ring{position:absolute;left:0;top:0;width:112px;height:112px;margin:-56px 0 0 -56px;border-radius:9999px;border:2px solid oklch(var(--race-flesh)/.55);background:oklch(var(--race-ink)/.25);will-change:transform}
.race-touch-thumb{position:absolute;left:50%;top:50%;width:48px;height:48px;margin:-24px 0 0 -24px;border-radius:9999px;background:oklch(var(--race-hot)/.8);border:2px solid oklch(var(--race-cream)/.8);box-shadow:0 0 14px oklch(var(--race-hot)/.6);will-change:transform}
.race-touch-boost{touch-action:none;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none;display:flex;align-items:center;justify-content:center;width:5.5rem;height:5.5rem;border-radius:9999px;border:2px solid oklch(var(--race-cream)/.7);background:oklch(var(--race-hot)/.78);font-family:var(--font-display);font-weight:800;font-size:1rem;letter-spacing:.1em;color:oklch(var(--race-cream));box-shadow:0 4px 0 oklch(var(--race-burgundy)),0 8px 24px oklch(var(--race-hot)/.5);transition:transform 120ms ease-out}
.race-touch-boost[data-held="true"]{transform:scale(.94);background:oklch(var(--race-boost)/.9);color:oklch(var(--race-burgundy))}
@keyframes race-tail-wiggle{from{transform:skewX(-14deg) scaleY(1)}to{transform:skewX(14deg) scaleY(.97)}}
@media (max-width:639px){
.race-hud{gap:.6rem;padding:.4rem .75rem}.race-hud-stat{min-width:0}.race-hud-value{font-size:1rem}.race-progress{width:3.25rem}.race-boost{width:3.5rem}
.race-hud-wrap{padding-left:calc(3rem + env(safe-area-inset-left,0px));padding-right:calc(.5rem + env(safe-area-inset-right,0px))}
}
@media (prefers-reduced-motion:reduce){.race-racer-tail,.race-obstacle-wbc,.race-obstacle-jelly,.race-finish-line,.race-player::after{animation:none!important}}
`;

export function RaceStyles() {
  return <style>{CSS}</style>;
}

export default RaceStyles;
