import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useScrollFrame } from "../../hooks/useAscensionController";
import { formatMarketCap } from "../../hooks/useMarketData";
import { type TimelineEntry, entryThumb } from "../../lib/ascension/challenges";
import {
  ASCENSION_CONFIG as C,
  MAJOR_TICKS,
  MINOR_TICKS,
  TIMELINE_COLORS as TC,
} from "../../lib/ascension/config";
import {
  type LayoutWarp,
  clearLayoutWarp,
  computeWarp,
  publishLayoutWarp,
  warpTrackY,
} from "../../lib/ascension/layoutMap";
import {
  type PlacedPreview,
  type PreviewMetrics,
  cardHeight,
  layoutPreviews,
  liveClearance,
  previewMetrics,
} from "../../lib/ascension/previewLayout";
import { clamp01, formatMcShort } from "../../lib/ascension/scale";
import { SCENE_DEPTH, useSceneOffset } from "../../lib/ascension/sceneOffset";
import { useVisualSettings } from "../../lib/debug/visualSettings";
import {
  ChallengeCard,
  ChallengeConnector,
  ChallengeGlyph,
} from "./ChallengeMarker";

interface MarkerProps {
  viewportHeight: number;
  entries: TimelineEntry[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onKeyboardFocus: (mc: number) => void;
}

interface MarkersProps {
  entries: TimelineEntry[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onKeyboardFocus: (mc: number) => void;
  placed: readonly PlacedPreview[];
  metrics: PreviewMetrics;
  /** Cards-layer depth factor (challengeCardParallax). */
  parallax: number;
  warp: LayoutWarp;
  /** Effective current market cap (null = unavailable); drives card status. */
  currentMc: number | null;
}

function useViewportWidth(): number {
  const [w, setW] = useState(() => window.innerWidth);
  useEffect(() => {
    const onResize = () => setW(window.innerWidth);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  return w;
}

/** Half-height (px) of the band around the live "JBBJ is here" marker kept clear. */
const HERE_CLEAR_HALF = 14;

/** Static, non-interactive track content (rail, ticks, labels). */
const TimelineDecor = memo(function TimelineDecor({
  warp,
  currentMc,
}: { warp: LayoutWarp; currentMc: number | null }) {
  const lineWidth = useVisualSettings((s) => s.timelineLineWidth);
  const tickThickness = useVisualSettings((s) => s.timelineTickThickness);
  const labelScale = useVisualSettings((s) => s.timelineLabelScale);
  const currentScale = useVisualSettings((s) => s.timelineCurrentMarkerScale);
  const yOf = (mc: number) => warpTrackY(warp, mc);
  const trackHeight = yOf(C.minMc);
  const hasCurrent = currentMc !== null;
  const hereY = hasCurrent ? yOf(currentMc) : trackHeight;
  const tickColor = (mc: number) =>
    hasCurrent && mc <= currentMc ? TC.hotPink : TC.creamWhite;
  const hereLabel = hasCurrent
    ? (formatMarketCap(currentMc) ?? formatMcShort(currentMc))
    : null;

  return (
    <>
      {/* The 1px ruler, extended past the $10M end and faded */}
      <div
        className="absolute -top-[40vh] left-0 h-[40vh] -translate-x-1/2"
        style={{
          width: lineWidth,
          backgroundImage: `linear-gradient(to top, ${TC.creamWhite}, transparent)`,
        }}
      />
      {/* Rail segments: $0→current (hot pink), current→$10M (cream) */}
      {hasCurrent && (
        <div
          data-testid="rail-segment-current"
          className="absolute left-0 -translate-x-1/2"
          style={{
            top: hereY,
            width: lineWidth,
            height: Math.max(trackHeight - hereY, 0),
            backgroundColor: TC.hotPink,
          }}
        />
      )}
      <div
        data-testid="rail-segment-top"
        className="absolute left-0 -translate-x-1/2"
        style={{
          top: 0,
          width: lineWidth,
          height: Math.max(hereY, 0),
          backgroundColor: TC.creamWhite,
        }}
      />

      {MINOR_TICKS.map((mc) => (
        <div
          key={`minor-${mc}`}
          className="absolute left-0 w-2 -translate-x-1/2 bg-foreground/35"
          style={{
            top: yOf(mc),
            height: tickThickness,
            marginTop: -(tickThickness - 1) / 2,
          }}
        />
      ))}

      {MAJOR_TICKS.map((mc) => (
        <div
          key={`major-${mc}`}
          data-testid={`tick-${mc}`}
          className="absolute left-0 flex -translate-y-1/2 items-center"
          style={{ top: yOf(mc) }}
        >
          <span
            className="w-4 -translate-x-1/2"
            style={{ height: tickThickness, backgroundColor: tickColor(mc) }}
          />
          <span
            className="ml-3 font-mono tracking-wider tabular-nums"
            style={{ color: tickColor(mc), fontSize: 11 * labelScale }}
          >
            {formatMcShort(mc)}
          </span>
        </div>
      ))}

      {hasCurrent ? (
        <>
          {/* JBBJ IS HERE — live market cap */}
          <div
            data-testid="jbbj-here-marker"
            data-ocid="timeline.current.panel"
            className="pointer-events-none absolute right-0 flex -translate-y-1/2 items-center"
            style={{ top: hereY }}
          >
            <div className="mr-3 flex flex-col items-end gap-1.5 text-right md:flex-row md:items-center md:gap-2">
              <span
                className="label-cine whitespace-nowrap text-foreground"
                style={{ fontSize: 10 * labelScale }}
              >
                JBBJ is here
              </span>
            </div>
            <span
              className="h-px w-10 md:w-24"
              style={{
                backgroundImage: `linear-gradient(to right, transparent, ${TC.hotPink})`,
              }}
            />
            <span
              className="relative flex translate-x-1/2 items-center justify-center"
              style={{ width: 12 * currentScale, height: 12 * currentScale }}
            >
              <span
                className="absolute inset-0 rounded-full motion-safe:animate-marker-ping"
                style={{ backgroundColor: TC.hotPinkPing }}
              />
              <span
                className="rounded-full"
                style={{
                  width: 8 * currentScale,
                  height: 8 * currentScale,
                  backgroundColor: TC.hotPink,
                  boxShadow: `0 0 ${10 * currentScale}px ${2 * currentScale}px ${TC.hotPinkGlow}`,
                }}
              />
            </span>
          </div>
          <span
            data-testid="jbbj-here-label"
            className="absolute left-0 ml-16 -translate-y-1/2 font-mono tracking-wider tabular-nums md:ml-20"
            style={{
              top: hereY,
              color: TC.hotPink,
              fontSize: 10 * labelScale,
            }}
          >
            {hereLabel}
          </span>
        </>
      ) : null}
    </>
  );
});

/** Rail glyphs at the exact milestone positions (rail layer, no parallax). */
const RailGlyphs = memo(function RailGlyphs({
  entries,
  placed,
  selectedId,
  onSelect,
}: Pick<MarkersProps, "entries" | "placed" | "selectedId" | "onSelect">) {
  const byId = useMemo(() => new Map(entries.map((e) => [e.id, e])), [entries]);
  return (
    <>
      {placed.map((p) => {
        const entry = byId.get(p.id);
        return entry ? (
          <ChallengeGlyph
            key={p.id}
            entry={entry}
            y={p.y}
            selected={selectedId === p.id}
            onSelect={onSelect}
          />
        ) : null;
      })}
    </>
  );
});

/** Connectors and preview cards: the nearer, parallax layer. */
const CardsContent = memo(function CardsContent({
  entries,
  placed,
  metrics,
  parallax,
  warp,
  currentMc,
  selectedId,
  onSelect,
  onKeyboardFocus,
}: MarkersProps) {
  const byId = useMemo(() => new Map(entries.map((e) => [e.id, e])), [entries]);
  return (
    <>
      {placed.map((p) => {
        const entry = byId.get(p.id);
        return entry ? (
          <ChallengeConnector
            key={`connector-${p.id}`}
            placed={p}
            parallax={parallax}
            totalLength={warp.totalLength}
            completed={entry.completed}
            selected={selectedId === p.id}
          />
        ) : null;
      })}
      {placed.map((p) => {
        const entry = byId.get(p.id);
        return entry ? (
          <ChallengeCard
            key={p.id}
            entry={entry}
            placed={p}
            metrics={metrics}
            parallax={parallax}
            currentMc={currentMc}
            selected={selectedId === p.id}
            onSelect={onSelect}
            onKeyboardFocus={onKeyboardFocus}
          />
        ) : null;
      })}
    </>
  );
});

interface LayerProps extends MarkerProps {
  /**
   * Live market cap in USD. Omit for the standalone fallback position, pass
   * null when the live value is unavailable (no marker or colour split).
   */
  currentMc?: number | null;
  /**
   * Places the whole timeline on a spatial plane instead of the centre: the
   * plane's left edge as a percent of the viewport (MISSION is -100). The
   * layer then rides the hero-depth section offset rigidly with that plane and
   * stays revealed regardless of scroll progress.
   */
  planeLeft?: number;
  /** Takes the layer out of focus order and pointer reach (inactive plane). */
  inert?: boolean;
  /**
   * Mounts no timeline DOM (rail, ticks, marker, cards) while still computing
   * and publishing the shared layout mapping.
   */
  hidden?: boolean;
}

/** 0 at the hero (progress 0) → 1 by progress 0.05: the ruler appears as the ascent begins. */
export function timelineReveal(progress: number): number {
  return clamp01(progress / 0.05);
}

interface FrameState {
  progress: number;
  /** Visual-only elastic overscroll (px), added to every vertical translate. */
  overscroll?: number;
}

interface SceneProps {
  viewportHeight: number;
  entries: TimelineEntry[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onKeyboardFocus: (mc: number) => void;
  placed: readonly PlacedPreview[];
  metrics: PreviewMetrics;
  parallax: number;
  warp: LayoutWarp;
  decorMc: number | null;
  planeLeft?: number;
  inert?: boolean;
}

/** The mounted timeline: DOM, horizontal plane offset and imperative scroll transforms. */
function TimelineScene({
  viewportHeight,
  entries,
  selectedId,
  onSelect,
  onKeyboardFocus,
  placed,
  metrics,
  parallax,
  warp,
  decorMc,
  planeLeft,
  inert,
}: SceneProps) {
  const layerRef = useRef<HTMLDivElement>(null);
  const decorRef = useRef<HTMLDivElement>(null);
  const glyphsRef = useRef<HTMLDivElement>(null);
  const cardsRef = useRef<HTMLDivElement>(null);
  // Horizontal drawer offset lives on this wrapper; the vertical scroll
  // transforms stay on the three child groups below.
  const shiftRef = useRef<HTMLDivElement>(null);
  const onPlane = planeLeft !== undefined;
  useSceneOffset(shiftRef, onPlane ? SCENE_DEPTH.hero : SCENE_DEPTH.timeline);

  const apply = useCallback(
    (s: FrameState) => {
      // The track point at the current progress sits at the reading point.
      const reading = viewportHeight * C.readingPoint;
      const railY = (1 - clamp01(s.progress)) * warp.totalLength;
      const over = s.overscroll ?? 0;
      const rail = `translate3d(0, ${reading - railY + over}px, 0)`;
      // Cards sit on a nearer layer: the track scaled by (1 + parallax) about the reading point.
      const cards = `translate3d(0, ${reading - (1 + parallax) * railY + over}px, 0)`;
      if (decorRef.current) decorRef.current.style.transform = rail;
      if (glyphsRef.current) glyphsRef.current.style.transform = rail;
      if (cardsRef.current) cardsRef.current.style.transform = cards;
      const layer = layerRef.current;
      if (layer) {
        const reveal = onPlane ? 1 : timelineReveal(s.progress);
        layer.style.opacity = String(reveal);
        layer.style.visibility = reveal === 0 ? "hidden" : "visible";
      }
    },
    [viewportHeight, warp, parallax, onPlane],
  );
  useScrollFrame(apply);

  const trackStyle = { height: warp.totalLength };
  return (
    <div
      ref={layerRef}
      data-testid="layer-timeline"
      data-ocid="layer.timeline.section"
      inert={inert}
      className="pointer-events-none fixed inset-0 z-10 overflow-clip"
    >
      <div
        ref={shiftRef}
        data-testid="timeline-shift"
        className="absolute inset-y-0 will-change-transform"
        style={{
          left: `${planeLeft ?? 0}%`,
          right: `${-(planeLeft ?? 0)}%`,
        }}
      >
        <div className="absolute inset-y-0 left-1/2 w-[min(100vw,1100px)] -translate-x-1/2">
          {decorMc === null && (
            <span
              data-testid="jbbj-here-unavailable"
              data-ocid="timeline.current.empty_state"
              className="label-cine pointer-events-none absolute right-5 top-[8.75rem] whitespace-nowrap text-[10px] text-muted-foreground md:top-[9.75rem]"
            >
              MC unavailable
            </span>
          )}
          <div
            ref={decorRef}
            data-testid="timeline-track"
            className="absolute left-1/2 top-0 will-change-transform"
            style={trackStyle}
          >
            <TimelineDecor warp={warp} currentMc={decorMc} />
          </div>
        </div>
        <div
          ref={cardsRef}
          data-testid="timeline-cards"
          className="absolute left-1/2 top-0 will-change-transform"
          style={{ height: warp.totalLength * (1 + parallax) }}
        >
          <CardsContent
            entries={entries}
            placed={placed}
            metrics={metrics}
            parallax={parallax}
            warp={warp}
            currentMc={decorMc}
            selectedId={selectedId}
            onSelect={onSelect}
            onKeyboardFocus={onKeyboardFocus}
          />
        </div>
        <div
          ref={glyphsRef}
          className="absolute left-1/2 top-0 will-change-transform"
          style={trackStyle}
        >
          <RailGlyphs
            entries={entries}
            placed={placed}
            selectedId={selectedId}
            onSelect={onSelect}
          />
        </div>
      </div>
    </div>
  );
}

/**
 * Layer 2 — the market-cap timeline. Its constant props never change per frame:
 * position and reveal are written imperatively from the shared scroll snapshot
 * (store subscription), so no React render sits between the spring and the
 * screen. The whole timeline (rail, ticks, labels, markers) is always sharp:
 * no blur filter, trail or streak is applied at any scroll speed.
 */
export const TimelineLayer = memo(function TimelineLayer(props: LayerProps) {
  const { currentMc, planeLeft, inert, hidden, ...markerProps } = props;
  const { viewportHeight, entries, selectedId, onSelect, onKeyboardFocus } =
    markerProps;
  const decorMc = currentMc === undefined ? C.demoCurrentMc : currentMc;
  const viewportWidth = useViewportWidth();
  const cardScale = useVisualSettings((s) => s.challengeCardScale);
  const cardSpacing = useVisualSettings((s) => s.challengeCardSpacing);
  const connectorLength = useVisualSettings((s) => s.challengeConnectorLength);
  const parallax = useVisualSettings((s) => s.challengeCardParallax);

  const metrics = useMemo(
    () =>
      previewMetrics(viewportWidth, {
        scale: cardScale,
        spacing: cardSpacing,
        connector: connectorLength,
      }),
    [viewportWidth, cardScale, cardSpacing, connectorLength],
  );
  // The one shared mapping: baseline curve plus the spacing crowded ranges need.
  const mcs = useMemo(() => entries.map((e) => e.mc), [entries]);
  // Cards without media are shorter: heights follow each entry's media.
  const heights = useMemo(
    () => entries.map((e) => cardHeight(metrics, entryThumb(e) !== null)),
    [entries, metrics],
  );
  const warp = useMemo(
    () =>
      computeWarp({
        viewportHeight,
        mcs,
        cardHeight: metrics.height,
        heights,
        gap: metrics.gap,
        liveMc: decorMc,
        liveClear: liveClearance(metrics, HERE_CLEAR_HALF),
      }),
    [viewportHeight, mcs, heights, metrics, decorMc],
  );
  useLayoutEffect(() => {
    publishLayoutWarp(warp);
    return () => clearLayoutWarp(warp);
  }, [warp]);

  const placed = useMemo(
    () =>
      layoutPreviews(
        entries.map((e, i) => ({
          id: e.id,
          y: warpTrackY(warp, e.mc),
          height: heights[i],
        })),
        metrics,
        decorMc === null
          ? []
          : [{ y: warpTrackY(warp, decorMc), half: HERE_CLEAR_HALF }],
      ),
    [entries, heights, metrics, decorMc, warp],
  );

  // The warp is published even while hidden, so the HUD keeps one shared
  // market-cap to progress mapping on every plane.
  return hidden ? null : (
    <TimelineScene
      viewportHeight={viewportHeight}
      entries={entries}
      selectedId={selectedId}
      onSelect={onSelect}
      onKeyboardFocus={onKeyboardFocus}
      placed={placed}
      metrics={metrics}
      parallax={parallax}
      warp={warp}
      decorMc={decorMc}
      planeLeft={planeLeft}
      inert={inert}
    />
  );
});
