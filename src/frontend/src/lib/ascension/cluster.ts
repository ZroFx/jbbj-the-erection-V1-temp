/** Minimum vertical distance (px) between two separately drawn markers. */
export const CLUSTER_THRESHOLD_PX = 44;

export interface Cluster<T> {
  /** Stable key derived from the first member. */
  key: string;
  /** Mean screen y of the members. */
  y: number;
  items: T[];
}

/**
 * Groups items whose y positions chain within `threshold` px of each other.
 * Consecutive groups are always ≥ threshold apart (last of one to first of
 * the next), so their mean positions never overlap either. Pure.
 */
export function clusterByY<T>(
  items: readonly T[],
  getY: (item: T) => number,
  getKey: (item: T) => string,
  threshold = CLUSTER_THRESHOLD_PX,
): Cluster<T>[] {
  const sorted = [...items].sort((a, b) => getY(a) - getY(b));
  const clusters: Cluster<T>[] = [];
  let current: T[] = [];
  let lastY = Number.NEGATIVE_INFINITY;

  const flush = () => {
    if (current.length === 0) return;
    const y = current.reduce((sum, it) => sum + getY(it), 0) / current.length;
    clusters.push({ key: getKey(current[0]), y, items: current });
    current = [];
  };

  for (const item of sorted) {
    const y = getY(item);
    if (y - lastY >= threshold) flush();
    current.push(item);
    lastY = y;
  }
  flush();
  return clusters;
}
