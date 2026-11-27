import { Bug } from "lucide-react";
import { useEffect, useState } from "react";
import { ASCENSION_CONFIG as C } from "../../lib/ascension/config";
import type { AscensionSnapshot } from "../../lib/ascension/scale";
import {
  formatFrame,
  formatMcFull,
  progressVelocityToPxPerSec,
} from "../../lib/ascension/scale";
import { useAscensionStore } from "../../lib/ascension/store";
import {
  type NumericVisualSettingKey,
  VISUAL_SETTING_LIMITS,
  resetVisualSettings,
  setVisualSetting,
  useVisualSettings,
} from "../../lib/debug/visualSettings";
import {
  RACE_DEFAULTS,
  RACE_SETTING_LIMITS,
  type RaceSettingKey,
  resetRaceSettings,
  setRaceSetting,
  useRaceSettings,
} from "../../lib/race";
import {
  SPERM_SETTING_LIMITS,
  useSpermSettings,
} from "../../lib/sperm/spermSettings";
import { cn } from "../../lib/utils";
import { spermAttractDebug, spermPointer } from "./sperm/spermPointer";

/** Keep wheel/touch/pointer/key input inside the panel so the scroll engine ignores it. */
const stop = (e: { stopPropagation: () => void }) => e.stopPropagation();

const LIMITS = SPERM_SETTING_LIMITS;
const LAYERS = ["far", "mid"] as const;

interface SliderRowProps {
  id: string;
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
  /** Readout formatter; defaults to two decimals. */
  format?: (value: number) => string;
  /** Explicit data-ocid; defaults to one derived from the id. */
  ocid?: string;
}

function SliderRow({
  id,
  label,
  value,
  min,
  max,
  step,
  onChange,
  format,
  ocid,
}: SliderRowProps) {
  return (
    <div>
      <label htmlFor={id} className="mb-1 flex justify-between gap-4">
        <span className="text-muted-foreground">{label}</span>
        <output
          data-testid={`${id}-value`}
          className="text-foreground tabular-nums"
        >
          {format ? format(value) : value.toFixed(2)}
        </output>
      </label>
      <input
        id={id}
        type="range"
        data-testid={id}
        data-ocid={
          ocid ?? `${id.replace(/^debug-/, "debug.").replace(/-/g, "_")}.input`
        }
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="h-5 w-full cursor-pointer accent-accent"
      />
    </div>
  );
}

function SwimmerControls() {
  const density = useSpermSettings((s) => s.densityMultiplier);
  const setDensity = useSpermSettings((s) => s.setDensityMultiplier);
  const far = useSpermSettings((s) => s.populations.far);
  const mid = useSpermSettings((s) => s.populations.mid);
  const setPopulation = useSpermSettings((s) => s.setPopulation);
  const speed = useSpermSettings((s) => s.swimSpeed);
  const setSpeed = useSpermSettings((s) => s.setSwimSpeed);
  const size = useSpermSettings((s) => s.sizeScale);
  const setSize = useSpermSettings((s) => s.setSizeScale);
  const parallax = useSpermSettings((s) => s.parallaxStrength);
  const setParallax = useSpermSettings((s) => s.setParallaxStrength);
  const paused = useSpermSettings((s) => s.paused);
  const togglePaused = useSpermSettings((s) => s.togglePaused);
  const reset = useSpermSettings((s) => s.reset);
  const populations = { far, mid };
  const [popMin, popMax] = LIMITS.population;
  return (
    <div className="space-y-2">
      <SliderRow
        id="debug-sperm-density"
        label="total density"
        value={density}
        min={LIMITS.densityMultiplier[0]}
        max={LIMITS.densityMultiplier[1]}
        step={0.05}
        onChange={setDensity}
      />
      {LAYERS.map((layer) => (
        <SliderRow
          key={layer}
          id={`debug-sperm-pop-${layer}`}
          label={`${layer} population`}
          value={populations[layer]}
          min={popMin}
          max={popMax}
          step={0.05}
          onChange={(v) => setPopulation(layer, v)}
        />
      ))}
      <SliderRow
        id="debug-sperm-speed"
        label="swim speed"
        value={speed}
        min={LIMITS.swimSpeed[0]}
        max={LIMITS.swimSpeed[1]}
        step={0.05}
        onChange={setSpeed}
      />
      <SliderRow
        id="debug-sperm-size"
        label="swimmer size"
        value={size}
        min={LIMITS.sizeScale[0]}
        max={LIMITS.sizeScale[1]}
        step={0.05}
        onChange={setSize}
      />
      <SliderRow
        id="debug-sperm-parallax"
        label="parallax strength"
        value={parallax}
        min={LIMITS.parallaxStrength[0]}
        max={LIMITS.parallaxStrength[1]}
        step={0.05}
        onChange={setParallax}
      />
      <div className="flex gap-2 pt-1">
        <button
          type="button"
          onClick={togglePaused}
          aria-pressed={paused}
          data-testid="debug-sperm-pause"
          data-ocid="debug.sperm_pause.toggle"
          className={cn(
            "h-7 flex-1 rounded-sm border px-2 uppercase tracking-[0.15em] outline-none transition-smooth focus-visible:ring-1 focus-visible:ring-ring",
            paused
              ? "border-accent/60 text-accent"
              : "border-foreground/15 text-muted-foreground hover:border-foreground/40 hover:text-foreground",
          )}
        >
          {paused ? "Resume" : "Pause"}
        </button>
        <button
          type="button"
          onClick={reset}
          data-testid="debug-sperm-reset"
          data-ocid="debug.sperm_reset.button"
          className="h-7 flex-1 rounded-sm border border-foreground/15 px-2 uppercase tracking-[0.15em] text-muted-foreground outline-none transition-smooth hover:border-foreground/40 hover:text-foreground focus-visible:ring-1 focus-visible:ring-ring"
        >
          Reset
        </button>
      </div>
    </div>
  );
}

function CountReadout({
  label,
  testId,
  layer,
}: {
  label: string;
  testId: string;
  layer: "total" | (typeof LAYERS)[number];
}) {
  const count = useSpermSettings((s) => s.visibleCount[layer]);
  return (
    <div className="flex justify-between gap-4">
      <dt className="text-muted-foreground">{label}</dt>
      <dd data-testid={testId} className="text-foreground tabular-nums">
        {count}
      </dd>
    </div>
  );
}

function FpsReadout() {
  const fps = useSpermSettings((s) => s.fps);
  return (
    <div className="flex justify-between gap-4">
      <dt className="text-muted-foreground">fps</dt>
      <dd
        data-testid="debug-sperm-fps"
        className="text-foreground tabular-nums"
      >
        {Math.round(fps)}
      </dd>
    </div>
  );
}

function SwimmerSection() {
  return (
    <section
      aria-labelledby="debug-swimmers-heading"
      data-testid="debug-swimmers"
      data-ocid="debug.swimmers.section"
      className="mt-4 border-t border-border pt-3"
    >
      <p
        id="debug-swimmers-heading"
        className="mb-2 uppercase tracking-[0.2em] text-accent"
      >
        Swimmers
      </p>
      <SwimmerControls />
      <dl className="mt-3 space-y-1 border-t border-border pt-3">
        <CountReadout
          label="visible"
          testId="debug-sperm-count"
          layer="total"
        />
        <CountReadout
          label="· far"
          testId="debug-sperm-count-far"
          layer="far"
        />
        <CountReadout
          label="· mid"
          testId="debug-sperm-count-mid"
          layer="mid"
        />
        <FpsReadout />
      </dl>
    </section>
  );
}

const fmtPx = (v: number) => `${v.toFixed(2)} px`;
const fmtX = (v: number) => `${v.toFixed(2)}x`;
const fmtInt = (v: number) => `${Math.round(v)} px`;
const fmtMs = (v: number) => `${Math.round(v)} ms`;
const fmtPercent = (v: number) => `${Math.round(v * 100)}%`;

/** Restores visual, aquarium and race settings and the Parallax X multiplier. */
function resetAllDebugSettings() {
  resetVisualSettings();
  resetRaceSettings();
  useSpermSettings.getState().reset();
  useAscensionStore.getState().setParallaxMultiplier(C.parallaxMultiplier);
}

interface VisualSliderProps {
  id: string;
  label: string;
  settingKey: NumericVisualSettingKey;
  format: (value: number) => string;
}

function VisualSlider({ id, label, settingKey, format }: VisualSliderProps) {
  const value = useVisualSettings((s) => s[settingKey]);
  const { min, max, step } = VISUAL_SETTING_LIMITS[settingKey];
  return (
    <SliderRow
      id={id}
      label={label}
      value={value}
      min={min}
      max={max}
      step={step}
      format={format}
      onChange={(v) => setVisualSetting(settingKey, v)}
    />
  );
}

function VisualGroup({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section
      aria-labelledby={`${id}-heading`}
      data-testid={id}
      data-ocid={`${id.replace(/^debug-/, "debug.").replace(/-/g, "_")}.section`}
      className="mt-4 border-t border-border pt-3"
    >
      <p
        id={`${id}-heading`}
        className="mb-2 uppercase tracking-[0.2em] text-accent"
      >
        {title}
      </p>
      <div className="space-y-2">{children}</div>
    </section>
  );
}

interface RaceSliderProps {
  id: string;
  ocid: string;
  label: string;
  settingKey: RaceSettingKey;
  format: (value: number) => string;
}

function RaceSlider({ id, ocid, label, settingKey, format }: RaceSliderProps) {
  const value = useRaceSettings((s) => s[settingKey]);
  const { min, max, step } = RACE_SETTING_LIMITS[settingKey];
  return (
    <SliderRow
      id={id}
      ocid={ocid}
      label={`${label} (def ${format(RACE_DEFAULTS[settingKey])})`}
      value={value}
      min={min}
      max={max}
      step={step}
      format={format}
      onChange={(v) => setRaceSetting(settingKey, v)}
    />
  );
}

const fmtSec = (v: number) => `${Math.round(v)} s`;
const fmtRaceX = (v: number) => `${v.toFixed(2)}x`;
const fmtPerSec = (v: number) => `${v.toFixed(2)}/s`;

function RaceSection() {
  return (
    <VisualGroup id="debug-race" title="Race">
      <p
        data-testid="debug-race-note"
        data-ocid="debug.race.note"
        className="text-muted-foreground/80"
      >
        Applies on next race
      </p>
      <RaceSlider
        id="debug-race-duration"
        ocid="debug.race.duration"
        label="Race duration"
        settingKey="raceDurationSec"
        format={fmtSec}
      />
      <RaceSlider
        id="debug-race-acceleration"
        ocid="debug.race.acceleration"
        label="Acceleration"
        settingKey="acceleration"
        format={fmtRaceX}
      />
      <RaceSlider
        id="debug-race-steering"
        ocid="debug.race.steering"
        label="Steering sensitivity"
        settingKey="steeringSensitivity"
        format={fmtRaceX}
      />
      <RaceSlider
        id="debug-race-drag"
        ocid="debug.race.drag"
        label="Drag"
        settingKey="drag"
        format={fmtRaceX}
      />
      <RaceSlider
        id="debug-race-boost-strength"
        ocid="debug.race.boost_strength"
        label="Boost strength"
        settingKey="boostStrength"
        format={fmtRaceX}
      />
      <RaceSlider
        id="debug-race-boost-regen"
        ocid="debug.race.boost_regen"
        label="Boost regeneration"
        settingKey="boostRegen"
        format={fmtPerSec}
      />
      <RaceSlider
        id="debug-race-boost-drain"
        ocid="debug.race.boost_drain"
        label="Boost drain"
        settingKey="boostDrain"
        format={fmtPerSec}
      />
      <RaceSlider
        id="debug-race-obstacle-density"
        ocid="debug.race.obstacle_density"
        label="Obstacle density"
        settingKey="obstacleDensity"
        format={fmtRaceX}
      />
      <button
        type="button"
        onClick={resetRaceSettings}
        data-testid="debug-race-reset"
        data-ocid="debug.race.reset"
        className="h-7 w-full rounded-sm border border-foreground/15 px-2 uppercase tracking-[0.15em] text-muted-foreground outline-none transition-smooth hover:border-foreground/40 hover:text-foreground focus-visible:ring-1 focus-visible:ring-ring"
      >
        Reset race settings
      </button>
    </VisualGroup>
  );
}

function LogoHoverToggle() {
  const enabled = useVisualSettings((s) => s.logoHoverEnabled);
  return (
    <button
      type="button"
      onClick={() => setVisualSetting("logoHoverEnabled", !enabled)}
      aria-pressed={enabled}
      data-testid="debug-logo-hover"
      data-ocid="debug.logo_hover.toggle"
      className={cn(
        "flex h-7 w-full items-center justify-between gap-2 rounded-sm border px-2 uppercase tracking-[0.15em] outline-none transition-smooth focus-visible:ring-1 focus-visible:ring-ring",
        enabled
          ? "border-accent/60 text-accent"
          : "border-foreground/15 text-muted-foreground hover:border-foreground/40 hover:text-foreground",
      )}
    >
      <span className="truncate">Enable Inflated Logo Hover</span>
      <span data-testid="debug-logo-hover-state">{enabled ? "ON" : "OFF"}</span>
    </button>
  );
}

function LivingLogoToggle() {
  const enabled = useVisualSettings((s) => s.livingLogoEnabled);
  return (
    <button
      type="button"
      onClick={() => setVisualSetting("livingLogoEnabled", !enabled)}
      aria-pressed={enabled}
      data-testid="debug-living-logo"
      data-ocid="debug.living_logo.toggle"
      className={cn(
        "flex h-7 w-full items-center justify-between gap-2 rounded-sm border px-2 uppercase tracking-[0.15em] outline-none transition-smooth focus-visible:ring-1 focus-visible:ring-ring",
        enabled
          ? "border-accent/60 text-accent"
          : "border-foreground/15 text-muted-foreground hover:border-foreground/40 hover:text-foreground",
      )}
    >
      <span className="truncate">Living Logo Animation</span>
      <span data-testid="debug-living-logo-state">
        {enabled ? "ON" : "OFF"}
      </span>
    </button>
  );
}

function VisualSettingsSections() {
  return (
    <>
      <VisualGroup id="debug-visual-chart" title="30-DAY CHART">
        <VisualSlider
          id="debug-chart-line-width"
          label="Chart line width"
          settingKey="chartLineWidth"
          format={fmtPx}
        />
        <VisualSlider
          id="debug-chart-glow"
          label="Chart glow intensity"
          settingKey="chartGlowIntensity"
          format={fmtX}
        />
      </VisualGroup>
      <VisualGroup id="debug-visual-timeline" title="MAIN ERECTION TIMELINE">
        <VisualSlider
          id="debug-timeline-line-width"
          label="Timeline line width"
          settingKey="timelineLineWidth"
          format={fmtPx}
        />
        <VisualSlider
          id="debug-timeline-tick"
          label="Tick thickness"
          settingKey="timelineTickThickness"
          format={fmtPx}
        />
        <VisualSlider
          id="debug-timeline-marker-scale"
          label="Milestone dot/star size"
          settingKey="timelineMarkerScale"
          format={fmtX}
        />
        <VisualSlider
          id="debug-timeline-label-scale"
          label="Timeline label font size"
          settingKey="timelineLabelScale"
          format={fmtX}
        />
        <VisualSlider
          id="debug-timeline-current-scale"
          label="Current-level marker size"
          settingKey="timelineCurrentMarkerScale"
          format={fmtX}
        />
      </VisualGroup>
      <VisualGroup id="debug-visual-challenge-cards" title="Challenge cards">
        <VisualSlider
          id="debug-challenge-card-scale"
          label="Card scale"
          settingKey="challengeCardScale"
          format={fmtX}
        />
        <VisualSlider
          id="debug-challenge-card-spacing"
          label="Card spacing"
          settingKey="challengeCardSpacing"
          format={fmtInt}
        />
        <VisualSlider
          id="debug-challenge-connector-length"
          label="Connector length"
          settingKey="challengeConnectorLength"
          format={fmtInt}
        />
        <VisualSlider
          id="debug-challenge-card-parallax"
          label="Card parallax"
          settingKey="challengeCardParallax"
          format={fmtX}
        />
      </VisualGroup>
      <VisualGroup id="debug-visual-logo" title="INFLATED LOGO">
        <LogoHoverToggle />
        <VisualSlider
          id="debug-logo-crossfade"
          label="Logo Crossfade Duration"
          settingKey="logoCrossfadeMs"
          format={fmtMs}
        />
        <LivingLogoToggle />
        <VisualSlider
          id="debug-living-logo-intensity"
          label="Living Logo Motion Intensity"
          settingKey="livingLogoIntensity"
          format={fmtX}
        />
      </VisualGroup>
      <VisualGroup id="debug-visual-erection-meter" title="Erection meter">
        <VisualSlider
          id="debug-meter-thickness"
          label="Track thickness"
          settingKey="meterThickness"
          format={fmtInt}
        />
        <VisualSlider
          id="debug-meter-handle-size"
          label="Handle size"
          settingKey="meterHandleSize"
          format={fmtInt}
        />
        <VisualSlider
          id="debug-meter-opacity"
          label="Meter opacity"
          settingKey="meterOpacity"
          format={fmtX}
        />
        <VisualSlider
          id="debug-meter-unfilled-opacity"
          label="Unfilled Track Opacity"
          settingKey="meterUnfilledOpacity"
          format={fmtPercent}
        />
      </VisualGroup>
      <RaceSection />
      <button
        type="button"
        onClick={resetAllDebugSettings}
        data-testid="debug-reset-visual"
        data-ocid="debug.reset_visual.button"
        className="mt-4 h-7 w-full rounded-sm border border-foreground/15 px-2 uppercase tracking-[0.15em] text-muted-foreground outline-none transition-smooth hover:border-foreground/40 hover:text-foreground focus-visible:ring-1 focus-visible:ring-ring"
      >
        Reset to Defaults
      </button>
    </>
  );
}

const DIAG_INTERVAL_MS = 100;
const EXAGGERATED_BLUR = 4;

const f = (n: number, digits = 3) => n.toFixed(digits);

/** Reads every live source outside React's render path; only this section re-renders at ~10Hz. */
function readDiagnostics(): [string, string, string][] {
  const s = useAscensionStore.getState();
  const vh = window.innerHeight;
  const pxPerSec = progressVelocityToPxPerSec(s.velocity, vh);
  const effectiveBlur = s.blur * C.timelineBlurPx * s.blurBoost;
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const coarse = window.matchMedia("(pointer: coarse)").matches;
  return [
    ["wheel deltaY", "diag-wheel-delta-y", f(s.lastWheel.deltaY, 2)],
    ["wheel deltaMode", "diag-wheel-delta-mode", String(s.lastWheel.deltaMode)],
    ["wheel px", "diag-wheel-px", f(s.lastWheel.px, 2)],
    ["target", "diag-target", f(s.target, 5)],
    ["animated progress", "diag-progress", f(s.progress, 5)],
    ["target - progress", "diag-lead", f(s.target - s.progress, 5)],
    ["velocity (progress/s)", "diag-velocity", f(s.velocity, 4)],
    ["velocity (px/s)", "diag-velocity-px", f(pxPerSec, 1)],
    [
      "cursor x, y",
      "diag-cursor",
      `${f(spermPointer.x, 0)}, ${f(spermPointer.y, 0)}`,
    ],
    ["cursor active", "diag-cursor-active", String(spermPointer.active)],
    [
      "uCursor x, y",
      "diag-ucursor",
      `${f(spermAttractDebug.uCursorX, 1)}, ${f(spermAttractDebug.uCursorY, 1)}`,
    ],
    [
      "attract strength",
      "diag-attract-strength",
      f(spermAttractDebug.strength),
    ],
    ["attracted swimmers", "diag-attracted", String(s.attractedCount)],
    ["blur strength (0..1)", "diag-blur", f(s.blur)],
    ["blur boost", "diag-blur-boost", `${f(s.blurBoost, 1)}x`],
    ["effective blur px", "diag-blur-px", f(effectiveBlur, 2)],
    ["autoscroll active", "diag-autoscroll", String(s.autoscroll.active)],
    [
      "autoscroll offsetY",
      "diag-autoscroll-offset",
      f(s.autoscroll.offsetY, 1),
    ],
    ["prefers-reduced-motion", "diag-reduced-motion", String(reduced)],
    ["(pointer: coarse)", "diag-pointer-coarse", String(coarse)],
    [
      "attract enabled",
      "diag-attract-enabled",
      String(spermAttractDebug.enabled),
    ],
  ];
}

function DiagnosticsSection() {
  const [rows, setRows] = useState(readDiagnostics);
  const boost = useAscensionStore((s) => s.blurBoost);
  const exaggerated = boost > 1;
  useEffect(() => {
    const id = window.setInterval(
      () => setRows(readDiagnostics()),
      DIAG_INTERVAL_MS,
    );
    return () => window.clearInterval(id);
  }, []);
  return (
    <section
      aria-labelledby="debug-diagnostics-heading"
      data-testid="debug-diagnostics"
      data-ocid="debug.diagnostics.section"
      className="mb-4 border-b border-border pb-3"
    >
      <p
        id="debug-diagnostics-heading"
        className="mb-2 uppercase tracking-[0.2em] text-accent"
      >
        TEMPORARY DIAGNOSTICS
      </p>
      <dl className="space-y-1">
        {rows.map(([label, id, value]) => (
          <div key={id} className="flex justify-between gap-3">
            <dt className="text-muted-foreground">{label}</dt>
            <dd data-testid={id} className="text-foreground tabular-nums">
              {value}
            </dd>
          </div>
        ))}
      </dl>
      <button
        type="button"
        onClick={() =>
          useAscensionStore
            .getState()
            .setBlurBoost(exaggerated ? 1 : EXAGGERATED_BLUR)
        }
        aria-pressed={exaggerated}
        data-testid="debug-exaggerate-blur"
        data-ocid="debug.exaggerate_blur.toggle"
        className={cn(
          "mt-3 h-7 w-full rounded-sm border px-2 uppercase tracking-[0.15em] outline-none transition-smooth focus-visible:ring-1 focus-visible:ring-ring",
          exaggerated
            ? "border-accent/60 text-accent"
            : "border-foreground/15 text-muted-foreground hover:border-foreground/40 hover:text-foreground",
        )}
      >
        Exaggerate blur · TEMPORARY
      </button>
    </section>
  );
}

interface Props {
  open: boolean;
  snapshot: AscensionSnapshot;
  target: number;
  onToggle: () => void;
}

export function DebugOverlay({ open, snapshot, target, onToggle }: Props) {
  const multiplier = useAscensionStore((s) => s.parallaxMultiplier);
  const setMultiplier = useAscensionStore((s) => s.setParallaxMultiplier);
  const rows: [string, string, string][] = [
    ["progress", "debug-progress", snapshot.progress.toFixed(4)],
    ["target", "debug-target", target.toFixed(4)],
    ["frame", "debug-frame", formatFrame(snapshot.frame)],
    ["market cap", "debug-mc", formatMcFull(snapshot.mc)],
    [
      "timeline offset",
      "debug-timeline-offset",
      `${snapshot.timelineOffset.toFixed(1)}px`,
    ],
    [
      "parallax offset",
      "debug-parallax-offset",
      `${snapshot.parallaxOffset.toFixed(1)}px`,
    ],
  ];
  return (
    <>
      <button
        type="button"
        onClick={onToggle}
        aria-pressed={open}
        aria-label="Toggle debug overlay (D)"
        data-testid="debug-toggle"
        data-ocid="debug.toggle"
        className={cn(
          "fixed bottom-9 left-4 z-50 flex h-8 items-center gap-2 rounded-sm border px-2.5 font-mono text-[10px] uppercase tracking-[0.2em] outline-none transition-smooth focus-visible:ring-1 focus-visible:ring-ring md:left-6",
          open
            ? "border-accent/60 text-accent"
            : "border-foreground/15 text-muted-foreground hover:border-foreground/40 hover:text-foreground",
        )}
      >
        <Bug className="h-3 w-3" strokeWidth={1.25} />
        Debug <span className="text-muted-foreground/60">[D]</span>
      </button>
      {open && (
        <div
          data-testid="debug-overlay"
          data-ocid="debug.panel"
          onWheel={stop}
          onTouchStart={stop}
          onTouchMove={stop}
          onTouchEnd={stop}
          onPointerDown={stop}
          onPointerMove={stop}
          onKeyDown={stop}
          className="pointer-events-auto fixed left-4 top-16 z-50 max-h-[calc(100dvh-7rem)] w-72 animate-fade-in overflow-y-auto rounded-sm border border-border bg-background/85 p-4 font-mono text-[11px] backdrop-blur md:left-6"
        >
          <DiagnosticsSection />
          <p className="mb-3 uppercase tracking-[0.2em] text-accent">
            Ascension debug
          </p>
          <dl className="space-y-1.5">
            {rows.map(([label, id, value]) => (
              <div key={id} className="flex justify-between gap-4">
                <dt className="text-muted-foreground">{label}</dt>
                <dd data-testid={id} className="text-foreground tabular-nums">
                  {value}
                </dd>
              </div>
            ))}
          </dl>
          <div className="mt-4 border-t border-border pt-3">
            <label
              htmlFor="debug-parallax-multiplier"
              className="mb-2 flex justify-between gap-4"
            >
              <span className="text-muted-foreground">parallax ×</span>
              <output
                data-testid="debug-parallax-multiplier-value"
                className="text-foreground tabular-nums"
              >
                {multiplier.toFixed(2)}
              </output>
            </label>
            <input
              id="debug-parallax-multiplier"
              type="range"
              data-testid="debug-parallax-multiplier"
              data-ocid="debug.parallax_multiplier.input"
              min={C.parallaxMultiplierMin}
              max={C.parallaxMultiplierMax}
              step={0.25}
              value={multiplier}
              onChange={(e) => setMultiplier(Number(e.target.value))}
              className="h-6 w-full cursor-pointer accent-accent"
            />
          </div>
          <SwimmerSection />
          <VisualSettingsSections />
        </div>
      )}
    </>
  );
}
