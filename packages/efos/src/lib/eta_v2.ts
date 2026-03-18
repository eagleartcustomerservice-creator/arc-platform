/**
 * ETA v2 — Two-phase ETA estimation (RIP + Transport).
 *
 * Uses historical completed-job data to estimate remaining time
 * for in-progress jobs. Employs trimmed mean of per-strip durations
 * (RIP) and median historical transport durations (Transport).
 *
 * Phase model:
 *   Total ETA = RIP ETA + Transport ETA
 *
 *   RIP ETA = (strips_remaining / strips_total) × trimmedMean(strip_durations)
 *             × strips_total
 *             (fallback: per-pixel rate from historical completed jobs)
 *
 *   Transport ETA = median(historical transport durations for same profile)
 */

import type { Database } from 'better-sqlite3';

// ── Statistical Helpers ──────────────────────────────────────────

/**
 * Trimmed mean — discard the lowest and highest `trimPct` fraction of values.
 * Returns 0 for empty arrays.
 */
export function trimmedMean(values: number[], trimPct = 0.1): number {
  if (values.length === 0) return 0;
  if (values.length === 1) return values[0];

  const sorted = [...values].sort((a, b) => a - b);
  const trimCount = Math.floor(sorted.length * trimPct);

  // Need at least 1 value after trim
  if (sorted.length - 2 * trimCount < 1) {
    // Not enough to trim — use regular mean
    return sorted.reduce((s, v) => s + v, 0) / sorted.length;
  }

  const trimmed = sorted.slice(trimCount, sorted.length - trimCount);
  return trimmed.reduce((s, v) => s + v, 0) / trimmed.length;
}

/**
 * Median of a numeric array. Returns 0 for empty arrays.
 */
export function median(values: number[]): number {
  if (values.length === 0) return 0;

  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);

  if (sorted.length % 2 === 0) {
    return (sorted[mid - 1] + sorted[mid]) / 2;
  }
  return sorted[mid];
}

// ── Types ────────────────────────────────────────────────────────

export interface RipEtaResult {
  eta_ms: number;
  confidence: 'high' | 'medium' | 'low' | 'none';
  method: 'strip_rate' | 'pixel_rate' | 'none';
  strips_total: number;
  strips_completed: number;
  strips_remaining: number;
  ms_per_strip: number;
  sample_size: number;
}

export interface TransportEtaResult {
  eta_ms: number;
  confidence: 'high' | 'medium' | 'low' | 'none';
  method: 'profile_median' | 'global_median' | 'none';
  sample_size: number;
}

export interface EtaV2Payload {
  rip: RipEtaResult;
  transport: TransportEtaResult;
  total_eta_ms: number;
  computed_at: string;
}

// ── RIP ETA ──────────────────────────────────────────────────────

/**
 * Estimate RIP ETA for a job currently in progress.
 *
 * Strategy 1 (strip_rate): If the job has in-progress strip events,
 *   compute per-strip duration from completed strips, extrapolate.
 *
 * Strategy 2 (pixel_rate): Use historical completed jobs with similar
 *   geometry to estimate ms-per-pixel, then multiply by remaining pixels.
 *
 * Strategy 3 (none): No data available.
 */
export function estimateRipEta(
  db: Database,
  jobId: string,
): RipEtaResult {
  const noResult: RipEtaResult = {
    eta_ms: 0,
    confidence: 'none',
    method: 'none',
    strips_total: 0,
    strips_completed: 0,
    strips_remaining: 0,
    ms_per_strip: 0,
    sample_size: 0,
  };

  // Load current job geometry
  const job = db.prepare(`
    SELECT job_id, raster_width_px, raster_height_px,
           tile_w, tile_h, tiles_x, tiles_y,
           rip_started_at, status, transport_profile_id
    FROM efos_print_jobs
    WHERE job_id = ?
  `).get(jobId) as {
    job_id: string;
    raster_width_px: number | null;
    raster_height_px: number | null;
    tile_w: number | null;
    tile_h: number | null;
    tiles_x: number | null;
    tiles_y: number | null;
    rip_started_at: string | null;
    status: string;
    transport_profile_id: string | null;
  } | undefined;

  if (!job) return noResult;

  const stripsTotal = (job.tiles_x ?? 0) * (job.tiles_y ?? 0);
  if (stripsTotal === 0) {
    // Try pixel-rate fallback from historical data
    return estimateRipEtaFromHistory(db, job.raster_width_px, job.raster_height_px);
  }

  // ── Strategy 1: strip_rate from in-progress strip events ──

  // Count completed strip events for this job
  const stripEvents = db.prepare(`
    SELECT COUNT(*) AS completed
    FROM efos_strip_events
    WHERE job_id = ? AND event_type = 'tile_complete'
  `).get(jobId) as { completed: number } | undefined;

  const stripsCompleted = stripEvents?.completed ?? 0;
  const stripsRemaining = Math.max(0, stripsTotal - stripsCompleted);

  if (stripsCompleted > 0 && job.rip_started_at) {
    // Compute elapsed time since RIP started
    const elapsedMs = Date.now() - new Date(job.rip_started_at).getTime();
    const msPerStrip = elapsedMs / stripsCompleted;
    const etaMs = Math.round(msPerStrip * stripsRemaining);

    return {
      eta_ms: etaMs,
      confidence: stripsCompleted >= 10 ? 'high' : stripsCompleted >= 3 ? 'medium' : 'low',
      method: 'strip_rate',
      strips_total: stripsTotal,
      strips_completed: stripsCompleted,
      strips_remaining: stripsRemaining,
      ms_per_strip: Math.round(msPerStrip),
      sample_size: stripsCompleted,
    };
  }

  // ── Strategy 2: pixel_rate from historical completed jobs ──
  return estimateRipEtaFromHistory(db, job.raster_width_px, job.raster_height_px);
}

/**
 * Fallback RIP ETA: use historical completed jobs to compute
 * ms-per-pixel rate, then estimate for the given image dimensions.
 */
function estimateRipEtaFromHistory(
  db: Database,
  rasterWidthPx: number | null,
  rasterHeightPx: number | null,
): RipEtaResult {
  const noResult: RipEtaResult = {
    eta_ms: 0,
    confidence: 'none',
    method: 'none',
    strips_total: 0,
    strips_completed: 0,
    strips_remaining: 0,
    ms_per_strip: 0,
    sample_size: 0,
  };

  if (!rasterWidthPx || !rasterHeightPx) return noResult;

  // Fetch recent completed jobs with both RIP timestamps and geometry
  const historicalRows = db.prepare(`
    SELECT raster_width_px, raster_height_px,
           (julianday(rip_finished_at) - julianday(rip_started_at)) * 86400000.0 AS rip_duration_ms
    FROM efos_print_jobs
    WHERE status = 'completed'
      AND rip_started_at IS NOT NULL
      AND rip_finished_at IS NOT NULL
      AND raster_width_px IS NOT NULL
      AND raster_height_px IS NOT NULL
      AND rip_finished_at >= datetime('now', '-30 days')
    ORDER BY rip_finished_at DESC
    LIMIT 50
  `).all() as Array<{
    raster_width_px: number;
    raster_height_px: number;
    rip_duration_ms: number;
  }>;

  if (historicalRows.length === 0) return noResult;

  // Compute per-pixel rate for each historical job
  const pixelRates = historicalRows
    .filter(r => r.rip_duration_ms > 0)
    .map(r => r.rip_duration_ms / (r.raster_width_px * r.raster_height_px));

  if (pixelRates.length === 0) return noResult;

  const ratePerPixel = trimmedMean(pixelRates);
  const totalPixels = rasterWidthPx * rasterHeightPx;
  const etaMs = Math.round(ratePerPixel * totalPixels);

  return {
    eta_ms: etaMs,
    confidence: pixelRates.length >= 10 ? 'medium' : 'low',
    method: 'pixel_rate',
    strips_total: 0,
    strips_completed: 0,
    strips_remaining: 0,
    ms_per_strip: 0,
    sample_size: pixelRates.length,
  };
}

// ── Transport ETA ────────────────────────────────────────────────

/**
 * Estimate Transport ETA based on historical completed transport durations.
 *
 * Strategy 1 (profile_median): Use historical durations for the same
 *   transport profile (most accurate).
 *
 * Strategy 2 (global_median): Use all historical transport durations
 *   regardless of profile.
 *
 * Strategy 3 (none): No data available.
 */
export function estimateTransportEta(
  db: Database,
  jobId: string,
): TransportEtaResult {
  const noResult: TransportEtaResult = {
    eta_ms: 0,
    confidence: 'none',
    method: 'none',
    sample_size: 0,
  };

  // Load current job's transport profile
  const job = db.prepare(`
    SELECT transport_profile_id
    FROM efos_print_jobs
    WHERE job_id = ?
  `).get(jobId) as { transport_profile_id: string | null } | undefined;

  if (!job) return noResult;

  // ── Strategy 1: profile_median ──
  if (job.transport_profile_id) {
    const profileRows = db.prepare(`
      SELECT (julianday(transport_finished_at) - julianday(transport_started_at)) * 86400000.0 AS transport_duration_ms
      FROM efos_print_jobs
      WHERE status = 'completed'
        AND transport_profile_id = ?
        AND transport_started_at IS NOT NULL
        AND transport_finished_at IS NOT NULL
        AND transport_finished_at >= datetime('now', '-30 days')
      ORDER BY transport_finished_at DESC
      LIMIT 50
    `).all(job.transport_profile_id) as Array<{ transport_duration_ms: number }>;

    const durations = profileRows
      .map(r => r.transport_duration_ms)
      .filter(d => d > 0);

    if (durations.length >= 3) {
      return {
        eta_ms: Math.round(median(durations)),
        confidence: durations.length >= 10 ? 'high' : 'medium',
        method: 'profile_median',
        sample_size: durations.length,
      };
    }
  }

  // ── Strategy 2: global_median ──
  const globalRows = db.prepare(`
    SELECT (julianday(transport_finished_at) - julianday(transport_started_at)) * 86400000.0 AS transport_duration_ms
    FROM efos_print_jobs
    WHERE status = 'completed'
      AND transport_started_at IS NOT NULL
      AND transport_finished_at IS NOT NULL
      AND transport_finished_at >= datetime('now', '-30 days')
    ORDER BY transport_finished_at DESC
    LIMIT 50
  `).all() as Array<{ transport_duration_ms: number }>;

  const globalDurations = globalRows
    .map(r => r.transport_duration_ms)
    .filter(d => d > 0);

  if (globalDurations.length >= 3) {
    return {
      eta_ms: Math.round(median(globalDurations)),
      confidence: globalDurations.length >= 10 ? 'medium' : 'low',
      method: 'global_median',
      sample_size: globalDurations.length,
    };
  }

  return noResult;
}

// ── Combined Payload ─────────────────────────────────────────────

/**
 * Build a complete ETA v2 payload for a job.
 */
export function toEtaPayload(
  db: Database,
  jobId: string,
): EtaV2Payload {
  const rip = estimateRipEta(db, jobId);
  const transport = estimateTransportEta(db, jobId);

  return {
    rip,
    transport,
    total_eta_ms: rip.eta_ms + transport.eta_ms,
    computed_at: new Date().toISOString(),
  };
}
