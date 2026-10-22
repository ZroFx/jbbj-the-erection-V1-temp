export type PreviewSide = "left" | "right";

export interface PreviewMetrics {
  compact: boolean;
  width: number;
  /** Total height of a card WITH media: header + 16:9 media + body. */
  height: number;
  /** Total height of a card without media: header + body. */
  heightNoMedia: number;
  /** Author/status header row height. */
  headerHeight: number;
  /** 16:9 media box height. */
  mediaHeight: number;
  /** Title, description and target block height. */
  bodyHeight: number;
  /** Minimum vertical gap between cards in one lane. */
  gap: number;
  /** Horizontal gap between lane columns. */
  colGap: number;
  /** Rail → card distance (the connector length), per side. */
  connector: number;
  /** Distance from the rail to the nearest card edge, per side. */
  leftBase: number;
  rightBase: number;
  leftColumns: number;
  rightColumns: number;
}

/** Debug-adjustable inputs of the card metrics. */
export interface PreviewOptions {
  /** Card width multiplier. */
  scale?: number;
  /** Extra px between stacked cards. */
  spacing?: number;
  /** Rail → card distance (px). */
  connector?: number;
}

export interface PreviewItem {
  id: string;
  /** Exact milestone y on the track. */
  y: number;
  /** Card height (px); defaults to the with-media height. */
  height?: number;
}

/** A vertical band (px) kept free in the first lane column of both sides. */
export interface PreviewObstacle {
  y: number;
  half: number;
}

export interface PlacedPreview {
  id: string;
  /** Milestone y: unchanged by the layout. */
  y: number;
  side: PreviewSide;
  column: number;
  /** Top of the card on the track. */
  top: number;
  /** Height of this card. */
  height: number;
  /** Rail → near card edge distance. */
  offset: number;
  /** Vertical offset of the card centre from the milestone. */
  dy: number;
}

const COMPACT_BELOW = 640;
const COLUMN_PENALTY = 24;
const SAME_SIDE_PENALTY = 6;
const DESKTOP_WIDTH = 380;
const MIN_WIDTH = 200;
const MIN_COMPACT_WIDTH = 120;
const COMPACT_CONNECTOR_MAX = 32;

/**
 * Card size for a viewport width (px). Width follows the available room beside
 * the rail; height is derived from it (fixed header + 16:9 media + fixed
 * body), so it is known before any media loads.
 */
export function previewMetrics(
  viewportWidth: number,
  options: PreviewOptions = {},
): PreviewMetrics {
  const scale = options.scale ?? 1;
  const spacing = options.spacing ?? 24;
  const half = viewportWidth / 2;
  const compact = viewportWidth < COMPACT_BELOW;
  const connector = compact
    ? Math.min(options.connector ?? 56, COMPACT_CONNECTOR_MAX)
    : (options.connector ?? 56);
  const room = Math.max(half - connector - (compact ? 8 : 12), 0);
  const width = compact
    ? Math.round(Math.max(room * Math.min(scale, 1), MIN_COMPACT_WIDTH))
    : Math.round(Math.max(Math.min(DESKTOP_WIDTH * scale, room), MIN_WIDTH));
  const headerHeight = compact ? 36 : 44;
  const bodyHeight = compact ? 120 : 154;
  const mediaHeight = Math.round((width * 9) / 16);
  return {
    compact,
    width,
    height: headerHeight + mediaHeight + bodyHeight,
    heightNoMedia: headerHeight + bodyHeight,
    headerHeight,
    mediaHeight,
    bodyHeight,
    gap: spacing,
    colGap: 20,
    connector,
    leftBase: connector,
    rightBase: connector,
    leftColumns: 1,
    rightColumns: 1,
  };
}

/** Card height for an entry that does or does not carry a media item. */
export function cardHeight(metrics: PreviewMetrics, hasMedia: boolean): number {
  return hasMedia ? metrics.height : metrics.heightNoMedia;
}

/** Centre-to-centre clearance a live-marker band of `half` px needs from a card. */
export function liveClearance(metrics: PreviewMetrics, half: number): number {
  return metrics.height / 2 + half + metrics.gap;
}

interface Lane {
  side: PreviewSide;
  column: number;
  offset: number;
  /** Occupied [top, bottom] bands, sorted by top. */
  busy: [number, number][];
}

function buildLanes(m: PreviewMetrics, obstacles: PreviewObstacle[]): Lane[] {
  const lanes: Lane[] = [];
  const columns = Math.max(m.leftColumns, m.rightColumns);
  for (let column = 0; column < columns; column++) {
    const step = column * (m.width + m.colGap);
    if (column < m.leftColumns)
      lanes.push({ side: "left", column, offset: m.leftBase + step, busy: [] });
    if (column < m.rightColumns)
      lanes.push({
        side: "right",
        column,
        offset: m.rightBase + step,
        busy: [],
      });
  }
  for (const lane of lanes) {
    if (lane.column !== 0) continue;
    for (const o of obstacles) lane.busy.push([o.y - o.half, o.y + o.half]);
    lane.busy.sort((a, b) => a[0] - b[0]);
  }
  return lanes;
}

/** Smallest top >= desired where a card of height h clears every band by gap. */
function firstFit(
  busy: [number, number][],
  desired: number,
  h: number,
  gap: number,
): number {
  let top = desired;
  for (const [a, b] of busy) {
    if (top + h + gap <= a) break;
    if (top < b + gap) top = b + gap;
  }
  return top;
}

/**
 * Deterministic lane layout. Items are placed in order of their y; each card
 * wants to be centred on its milestone and takes the lane with the lowest
 * cost (downward displacement, plus a penalty per column further from the
 * rail and for repeating the previous side). Cards in one lane never overlap.
 * Milestone y values are never changed.
 */
export function layoutPreviews(
  items: readonly PreviewItem[],
  metrics: PreviewMetrics,
  obstacles: readonly PreviewObstacle[] = [],
): PlacedPreview[] {
  const lanes = buildLanes(metrics, [...obstacles]);
  const sorted = [...items].sort(
    (a, b) => a.y - b.y || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
  );
  const placed: PlacedPreview[] = [];
  let lastSide: PreviewSide = "right";

  for (const item of sorted) {
    const h = item.height ?? metrics.height;
    const desired = item.y - h / 2;
    let best: { lane: Lane; top: number; cost: number } | null = null;
    for (const lane of lanes) {
      const top = firstFit(lane.busy, desired, h, metrics.gap);
      const cost =
        top -
        desired +
        lane.column * COLUMN_PENALTY +
        (lane.side === lastSide ? SAME_SIDE_PENALTY : 0);
      if (best === null || cost < best.cost) best = { lane, top, cost };
    }
    if (best === null) continue;
    best.lane.busy.push([best.top, best.top + h]);
    best.lane.busy.sort((a, b) => a[0] - b[0]);
    lastSide = best.lane.side;
    placed.push({
      id: item.id,
      y: item.y,
      side: best.lane.side,
      column: best.lane.column,
      top: best.top,
      height: h,
      offset: best.lane.offset,
      dy: best.top + h / 2 - item.y,
    });
  }
  return placed;
}
