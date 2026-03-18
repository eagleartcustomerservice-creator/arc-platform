/**
 * EFOS ETA Estimator
 *
 * Trimmed-mean estimation for remaining processing time.
 * Drops top/bottom outliers before computing mean duration per strip,
 * then multiplies by remaining strips.
 */

/**
 * Estimate remaining milliseconds for a job based on recent strip durations.
 *
 * @param stripDurationsMs - Array of strip processing durations (ms)
 * @param stripsRemaining  - Number of strips still to process
 * @param trimPct          - Fraction to trim from each tail (default 0.10 = 10%)
 * @returns Estimated remaining ms, or null if insufficient data
 */
export function estimateEta(
  stripDurationsMs: number[],
  stripsRemaining: number,
  trimPct: number = 0.10,
): number | null {
  if (stripDurationsMs.length < 1 || stripsRemaining <= 0) return null;

  const sorted = [...stripDurationsMs].sort((a, b) => a - b);
  const n = sorted.length;

  // Trim top/bottom
  const trimCount = Math.floor(n * trimPct);
  const trimmed = n > 2 * trimCount + 1
    ? sorted.slice(trimCount, n - trimCount)
    : sorted; // Not enough samples to trim — use all

  const sum = trimmed.reduce((acc, v) => acc + v, 0);
  const mean = sum / trimmed.length;

  return Math.round(mean * stripsRemaining);
}

/**
 * Compute strip progress from job dimensions.
 *
 * @param heightPx  - Total raster height in pixels
 * @param tileSize  - Tile height in pixels (512 or 1024)
 * @param stripsDone - Number of strips completed so far
 * @returns Progress object with strips_done, strips_total, pct (0-100)
 */
export function computeStripProgress(
  heightPx: number,
  tileSize: number,
  stripsDone: number,
): { strips_done: number; strips_total: number; pct: number } {
  const stripsTotal = Math.ceil(heightPx / tileSize);
  const pct = stripsTotal > 0
    ? Math.min(100, Math.round((stripsDone / stripsTotal) * 100))
    : 0;

  return {
    strips_done: stripsDone,
    strips_total: stripsTotal,
    pct,
  };
}
