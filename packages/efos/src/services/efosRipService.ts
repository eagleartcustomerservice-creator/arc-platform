/**
 * EFOS RIP Service
 *
 * Manages RIP job lifecycle: creation, state machine transitions, event logging,
 * artifact registration, and claim queue. All hash computations are deterministic
 * to support the FEP determinism contract.
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import type { Database } from 'better-sqlite3';
import type {
  EfosRipJob,
  EfosRipJobEvent,
  EfosRipArtifact,
  EfosRipJobStatus,
  EfosRipStage,
  EfosRipEventStatus,
  EfosJobSpec,
} from '../types/efosRip.js';
import {
  EFOS_RIP_STATUS_TRANSITIONS,
  EFOS_RIP_TERMINAL_STATUSES,
} from '../types/efosRip.js';

interface Logger {
  info(obj: Record<string, unknown>, msg?: string): void;
  warn(obj: Record<string, unknown>, msg?: string): void;
  error(obj: Record<string, unknown>, msg?: string): void;
}

export interface QueueStats {
  queued: number;
  claimed: number;
  processing: number;
  completed: number;
  failed: number;
  canceled: number;
}

export default class EfosRipService {
  private db: Database;
  private log?: Logger;

  constructor(db: Database, logger?: Logger) {
    this.db = db;
    this.log = logger;
  }

  // ── Job CRUD ────────────────────────────────────────────────────

  createJob(spec: EfosJobSpec, createdBy: string): string {
    const jobId = crypto.randomBytes(16).toString('hex');
    const now = new Date().toISOString();

    const inputSha256 = this._computeFileSha256(spec.sourceFilePath);
    const jobSpecHash = this._computeJobSpecHash(spec);

    const stmt = this.db.prepare(`
      INSERT INTO efos_print_jobs (
        job_id, input_sha256, job_spec_hash,
        dpi_x, dpi_y, width_px, height_px, tile_size,
        width_in, height_in, fit_mode,
        screening_version, engine_build_id, policy_hash, preset_hash, bundle_hash,
        status, transport_profile_id, source_file_path, output_dir,
        media_icc_profile_id, normalization_intent, output_intent, title,
        border_size_in, border_color, crop_marks, roll_width_in, cut_mode,
        created_by, created_at, updated_at
      ) VALUES (
        ?, ?, ?,
        ?, ?, ?, ?, ?,
        ?, ?, ?,
        'passthrough_v1', ?, ?, ?, ?,
        'queued', ?, ?, ?,
        ?, ?, ?, ?,
        ?, ?, ?, ?, ?,
        ?, ?, ?
      )
    `);

    // Compute pixel dimensions from source file
    // For FEP: source dimensions are passed through the spec or derived
    // We'll store 0 initially and let the decode stage update them
    const widthPx = 1;  // placeholder — updated during decode stage
    const heightPx = 1; // placeholder — updated during decode stage

    stmt.run(
      jobId, inputSha256, jobSpecHash,
      spec.dpiX, spec.dpiY, widthPx, heightPx, spec.tileSize ?? 512,
      spec.widthIn ?? null, spec.heightIn ?? null, spec.fitMode ?? null,
      spec.engineBuildId, spec.policyHash ?? null, spec.presetHash ?? null, spec.bundleHash ?? null,
      spec.transportProfileId, spec.sourceFilePath, spec.outputDir ?? null,
      spec.mediaIccProfileId ?? null, spec.normalizationIntent ?? null, spec.outputIntent ?? null, spec.title ?? null,
      spec.borderSizeIn ?? null, spec.borderColor ?? null, spec.cropMarks ? 1 : 0, spec.rollWidthIn ?? null, spec.cutMode ?? null,
      createdBy, now, now,
    );

    this.log?.info({ jobId, inputSha256 }, 'EFOS RIP job created');
    return jobId;
  }

  getJob(jobId: string): EfosRipJob | null {
    const row = this.db.prepare('SELECT * FROM efos_print_jobs WHERE job_id = ?').get(jobId);
    return (row as EfosRipJob) ?? null;
  }

  listJobs(opts?: {
    status?: EfosRipJobStatus;
    anchored?: 0 | 1;
    age_bucket?: string;
    ready?: boolean;
    ready_age_bucket?: string;
    limit?: number;
    offset?: number;
  }): {
    jobs: (EfosRipJob & {
      manifest_finalized_at?: string | null;
      ready_age_hours?: number | null;
      sla_tier?: string | null;
      active_incident_id?: string | null;
      active_incident_status?: string | null;
      active_incident_severity?: string | null;
    })[];
    total: number;
    meta?: {
      sla_enabled: boolean;
      warn_hours: number;
      crit_hours: number;
      severe_hours: number;
    };
  } {
    const conditions: string[] = [];
    const params: unknown[] = [];

    // Determine which JOINs are required
    const needsAttestationJoin = opts?.anchored !== undefined;
    // Join manifests for ready filters OR whenever unanchored (for ready_age_hours)
    const needsManifestJoin = !!opts?.ready || !!opts?.ready_age_bucket || opts?.anchored === 0;

    if (opts?.status) {
      conditions.push('j.status = ?');
      params.push(opts.status);
    }

    if (opts?.anchored === 0) {
      conditions.push('a.chain_tx_hash IS NULL');
    } else if (opts?.anchored === 1) {
      conditions.push('a.chain_tx_hash IS NOT NULL');
    }

    // Job-created-at age buckets
    if (opts?.age_bucket === 'lt_1h') {
      conditions.push(`(julianday('now') - julianday(j.created_at)) * 24.0 < 1`);
    } else if (opts?.age_bucket === 'h1_24') {
      conditions.push(
        `(julianday('now') - julianday(j.created_at)) * 24.0 >= 1` +
        ` AND (julianday('now') - julianday(j.created_at)) * 24.0 < 24`,
      );
    } else if (opts?.age_bucket === 'd1_7') {
      conditions.push(
        `(julianday('now') - julianday(j.created_at)) >= 1` +
        ` AND (julianday('now') - julianday(j.created_at)) < 7`,
      );
    } else if (opts?.age_bucket === 'gt_7d') {
      conditions.push(`(julianday('now') - julianday(j.created_at)) >= 7`);
    }

    // Ready filter: manifest finalized
    if (opts?.ready) {
      conditions.push('m.finalized_at IS NOT NULL');
    }

    // Ready-age buckets (based on manifest finalized_at)
    if (opts?.ready_age_bucket === 'lt_1h') {
      conditions.push(`(julianday('now') - julianday(m.finalized_at)) * 24.0 < 1`);
    } else if (opts?.ready_age_bucket === 'h1_24') {
      conditions.push(
        `(julianday('now') - julianday(m.finalized_at)) * 24.0 >= 1` +
        ` AND (julianday('now') - julianday(m.finalized_at)) * 24.0 < 24`,
      );
    } else if (opts?.ready_age_bucket === 'd1_7') {
      conditions.push(
        `(julianday('now') - julianday(m.finalized_at)) >= 1` +
        ` AND (julianday('now') - julianday(m.finalized_at)) < 7`,
      );
    } else if (opts?.ready_age_bucket === 'gt_7d') {
      conditions.push(`(julianday('now') - julianday(m.finalized_at)) >= 7`);
    }

    const attestationJoin = needsAttestationJoin
      ? `LEFT JOIN efos_anchor_attestations a ON a.attestation_id = j.attestation_id`
      : '';
    const manifestJoin = needsManifestJoin
      ? `LEFT JOIN efos_print_manifests m ON m.job_id = j.job_id`
      : '';
    // Always join the latest active incident for each job so the UI can
    // show "View incident" / "Open incident" without a second request.
    const incidentJoin = `LEFT JOIN efos_incidents i
      ON i.incident_id = (
        SELECT ii.incident_id FROM efos_incidents ii
        WHERE ii.job_id = j.job_id
          AND ii.kind = 'sla.ready_unanchored'
          AND ii.status IN ('open','acknowledged')
        ORDER BY ii.last_detected_at DESC
        LIMIT 1
      )`;
    const joins = [attestationJoin, manifestJoin, incidentJoin].filter(Boolean).join(' ');
    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const total = (
      this.db
        .prepare(`SELECT COUNT(*) as cnt FROM efos_print_jobs j ${joins} ${where}`)
        .get(...params) as { cnt: number }
    ).cnt;

    const limit = opts?.limit ?? 50;
    const offset = opts?.offset ?? 0;

    // Build SELECT — include ready_age_hours when manifests are joined
    let selectFields: string;
    if (needsManifestJoin) {
      selectFields = [
        'j.*',
        'm.finalized_at AS manifest_finalized_at',
        `CASE WHEN m.finalized_at IS NOT NULL THEN (julianday('now') - julianday(m.finalized_at)) * 24.0 ELSE NULL END AS ready_age_hours`,
        'i.incident_id AS active_incident_id',
        'i.status AS active_incident_status',
        'i.severity AS active_incident_severity',
      ].join(', ');
    } else {
      selectFields = [
        'j.*',
        'i.incident_id AS active_incident_id',
        'i.status AS active_incident_status',
        'i.severity AS active_incident_severity',
      ].join(', ');
    }

    const rawRows = this.db
      .prepare(
        `SELECT ${selectFields} FROM efos_print_jobs j ${joins} ${where} ORDER BY j.created_at DESC LIMIT ? OFFSET ?`,
      )
      .all(...params, limit, offset) as (EfosRipJob & {
      manifest_finalized_at?: string | null;
      ready_age_hours?: number | null;
    })[];

    // ── SLA policy-driven tier computation ──────────────────────
    // Load once per request — lightweight single-row lookup
    let slaEnabled = false;
    let warnH = 1;
    let critH = 24;
    let sevH = 168;

    try {
      const policy = this.db.prepare(`
        SELECT is_enabled, ready_unanchored_warn_hours AS warnH,
               ready_unanchored_crit_hours AS critH,
               ready_unanchored_severe_hours AS sevH
        FROM efos_sla_policy WHERE policy_id = 'default'
      `).get() as { is_enabled: number; warnH: number; critH: number; sevH: number } | undefined;

      if (policy) {
        slaEnabled = policy.is_enabled === 1;
        warnH = Number(policy.warnH);
        critH = Number(policy.critH);
        sevH = Number(policy.sevH);
      }
    } catch {
      // Table may not exist in test environments — degrade gracefully
    }

    const slaTier = (hours: number | null): string | null => {
      if (!slaEnabled || hours == null) return null;
      if (hours >= sevH) return 'severe';
      if (hours >= critH) return 'critical';
      if (hours >= warnH) return 'warning';
      return 'ok';
    };

    // Enrich rows with normalised ready_age_hours + sla_tier + active_incident
    const jobs = rawRows.map((r) => {
      const rah = r.ready_age_hours == null ? null : Number(r.ready_age_hours);
      return {
        ...r,
        ready_age_hours: rah,
        sla_tier: slaTier(rah),
        active_incident_id: (r as any).active_incident_id ?? null,
        active_incident_status: (r as any).active_incident_status ?? null,
        active_incident_severity: (r as any).active_incident_severity ?? null,
      };
    });

    return {
      jobs,
      total,
      meta: {
        sla_enabled: slaEnabled,
        warn_hours: warnH,
        crit_hours: critH,
        severe_hours: sevH,
      },
    };
  }

  // ── State Machine ─────────────────────────────────────────────

  transitionJob(jobId: string, toStatus: EfosRipJobStatus): EfosRipJob {
    const job = this.getJob(jobId);
    if (!job) {
      throw new Error(`RIP job not found: ${jobId}`);
    }

    const allowed = EFOS_RIP_STATUS_TRANSITIONS[job.status];
    if (!allowed.includes(toStatus)) {
      throw new Error(
        `Invalid RIP job transition: ${job.status} → ${toStatus} (allowed: ${allowed.join(', ') || 'none'})`,
      );
    }

    const now = new Date().toISOString();
    const isTerminal = EFOS_RIP_TERMINAL_STATUSES.has(toStatus);

    this.db.prepare(`
      UPDATE efos_print_jobs
      SET status = ?, updated_at = ?${isTerminal ? ', finished_at = ?' : ''}
      WHERE job_id = ?
    `).run(
      ...(isTerminal ? [toStatus, now, now, jobId] : [toStatus, now, jobId]),
    );

    this.log?.info({ jobId, from: job.status, to: toStatus }, 'RIP job transitioned');
    return this.getJob(jobId)!;
  }

  failJob(jobId: string, errorCode: string, errorMessage: string): void {
    const job = this.getJob(jobId);
    if (!job) {
      throw new Error(`RIP job not found: ${jobId}`);
    }
    if (EFOS_RIP_TERMINAL_STATUSES.has(job.status)) {
      throw new Error(`Cannot fail RIP job in terminal status: ${job.status}`);
    }

    const now = new Date().toISOString();
    this.db.prepare(`
      UPDATE efos_print_jobs
      SET status = 'failed', error_code = ?, error_message = ?,
          updated_at = ?, finished_at = ?
      WHERE job_id = ?
    `).run(errorCode, errorMessage, now, now, jobId);

    this.log?.error({ jobId, errorCode }, 'RIP job failed');
  }

  cancelJob(jobId: string): void {
    const job = this.getJob(jobId);
    if (!job) {
      throw new Error(`RIP job not found: ${jobId}`);
    }
    if (EFOS_RIP_TERMINAL_STATUSES.has(job.status)) {
      throw new Error(`Cannot cancel RIP job in terminal status: ${job.status}`);
    }

    const now = new Date().toISOString();
    this.db.prepare(`
      UPDATE efos_print_jobs
      SET status = 'canceled', updated_at = ?, finished_at = ?
      WHERE job_id = ?
    `).run(now, now, jobId);

    this.log?.info({ jobId }, 'RIP job canceled');
  }

  completeJob(jobId: string, rasterSha256: string, jobHash: string): void {
    const job = this.getJob(jobId);
    if (!job) {
      throw new Error(`RIP job not found: ${jobId}`);
    }
    if (job.status !== 'spooling') {
      throw new Error(`Cannot complete RIP job from status: ${job.status} (must be spooling)`);
    }

    const now = new Date().toISOString();
    this.db.prepare(`
      UPDATE efos_print_jobs
      SET status = 'completed', raster_sha256 = ?, job_hash = ?,
          updated_at = ?, finished_at = ?
      WHERE job_id = ?
    `).run(rasterSha256, jobHash, now, now, jobId);

    this.log?.info({ jobId, rasterSha256, jobHash }, 'RIP job completed');
  }

  updateJobDimensions(jobId: string, widthPx: number, heightPx: number): void {
    const now = new Date().toISOString();
    this.db.prepare(`
      UPDATE efos_print_jobs SET width_px = ?, height_px = ?, updated_at = ?
      WHERE job_id = ?
    `).run(widthPx, heightPx, now, jobId);
  }

  /**
   * Option A: Persist color pipeline metadata fields set during RIP.
   * Only fields present in `fields` are updated (partial update).
   */
  updateJobColorMeta(jobId: string, fields: {
    input_color_profile_status?: string;
    color_lane?: string;
    calibration_lut_version?: string;
    normalization_intent?: string;
    output_intent?: string;
  }): void {
    const now = new Date().toISOString();
    const sets: string[] = ['updated_at = ?'];
    const vals: unknown[] = [now];
    if (fields.input_color_profile_status !== undefined) {
      sets.unshift('input_color_profile_status = ?');
      vals.unshift(fields.input_color_profile_status);
    }
    if (fields.color_lane !== undefined) {
      sets.unshift('color_lane = ?');
      vals.unshift(fields.color_lane);
    }
    if (fields.calibration_lut_version !== undefined) {
      sets.unshift('calibration_lut_version = ?');
      vals.unshift(fields.calibration_lut_version);
    }
    if (fields.normalization_intent !== undefined) {
      sets.unshift('normalization_intent = ?');
      vals.unshift(fields.normalization_intent);
    }
    if (fields.output_intent !== undefined) {
      sets.unshift('output_intent = ?');
      vals.unshift(fields.output_intent);
    }
    if (sets.length === 1) return; // nothing to update
    this.db.prepare(
      `UPDATE efos_print_jobs SET ${sets.join(', ')} WHERE job_id = ?`
    ).run(...vals, jobId);
  }

  claimNextJob(_workerId?: string): EfosRipJob | null {
    const now = new Date().toISOString();

    // SQLite doesn't support UPDATE ... ORDER BY ... RETURNING in all versions,
    // so we use a transaction with SELECT + UPDATE.
    const claim = this.db.transaction(() => {
      const row = this.db.prepare(
        `SELECT job_id FROM efos_print_jobs WHERE status = 'queued' ORDER BY created_at ASC LIMIT 1`,
      ).get() as { job_id: string } | undefined;

      if (!row) return null;

      this.db.prepare(
        `UPDATE efos_print_jobs SET status = 'claimed', updated_at = ? WHERE job_id = ? AND status = 'queued'`,
      ).run(now, row.job_id);

      return this.db.prepare('SELECT * FROM efos_print_jobs WHERE job_id = ?').get(row.job_id) as EfosRipJob;
    });

    const job = claim();
    if (job) {
      this.log?.info({ jobId: job.job_id }, 'RIP job claimed');
    }
    return job;
  }

  // ── Events ────────────────────────────────────────────────────

  logEvent(
    jobId: string,
    stage: EfosRipStage,
    status: EfosRipEventStatus,
    opts?: {
      message?: string;
      sha256Before?: string;
      sha256After?: string;
      durationMs?: number;
      metadata?: Record<string, unknown>;
    },
  ): string {
    const eventId = crypto.randomBytes(16).toString('hex');
    const now = new Date().toISOString();

    this.db.prepare(`
      INSERT INTO efos_print_job_events (
        job_event_id, job_id, stage, status, message,
        sha256_before, sha256_after, duration_ms, metadata_json, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      eventId, jobId, stage, status, opts?.message ?? null,
      opts?.sha256Before ?? null, opts?.sha256After ?? null,
      opts?.durationMs ?? null,
      opts?.metadata ? JSON.stringify(opts.metadata) : null,
      now,
    );

    return eventId;
  }

  getJobEvents(jobId: string): EfosRipJobEvent[] {
    return this.db.prepare(
      'SELECT * FROM efos_print_job_events WHERE job_id = ? ORDER BY created_at ASC',
    ).all(jobId) as EfosRipJobEvent[];
  }

  // ── Artifacts ─────────────────────────────────────────────────

  registerArtifact(
    jobId: string,
    artifactType: string,
    filePath: string,
    opts?: { sha256?: string; sizeBytes?: number },
  ): string {
    const artifactId = crypto.randomBytes(16).toString('hex');
    const now = new Date().toISOString();

    this.db.prepare(`
      INSERT INTO efos_artifacts (
        artifact_id, job_id, artifact_type, file_path, sha256, size_bytes, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(
      artifactId, jobId, artifactType, filePath,
      opts?.sha256 ?? null, opts?.sizeBytes ?? null, now,
    );

    return artifactId;
  }

  getJobArtifacts(jobId: string): EfosRipArtifact[] {
    return this.db.prepare(
      'SELECT * FROM efos_artifacts WHERE job_id = ? ORDER BY created_at ASC',
    ).all(jobId) as EfosRipArtifact[];
  }

  // ── Stats ─────────────────────────────────────────────────────

  getQueueStats(): QueueStats {
    const rows = this.db.prepare(`
      SELECT status, COUNT(*) as cnt FROM efos_print_jobs GROUP BY status
    `).all() as Array<{ status: string; cnt: number }>;

    const counts: Record<string, number> = {};
    for (const row of rows) {
      counts[row.status] = row.cnt;
    }

    const processing = (counts['decoding'] ?? 0) + (counts['geometry'] ?? 0) +
      (counts['color'] ?? 0) + (counts['screening'] ?? 0) +
      (counts['packing'] ?? 0) + (counts['spooling'] ?? 0);

    return {
      queued: counts['queued'] ?? 0,
      claimed: counts['claimed'] ?? 0,
      processing,
      completed: counts['completed'] ?? 0,
      failed: counts['failed'] ?? 0,
      canceled: counts['canceled'] ?? 0,
    };
  }

  // ── Stage 2: Additional Update Methods ───────────────────────

  updateJobManifest(jobId: string, manifestJson: string): void {
    const now = new Date().toISOString();
    this.db.prepare(`
      UPDATE efos_print_jobs SET raster_manifest_json = ?, updated_at = ?
      WHERE job_id = ?
    `).run(manifestJson, now, jobId);
  }

  updateJobPdfPath(jobId: string, pdfPath: string): void {
    const now = new Date().toISOString();
    this.db.prepare(`
      UPDATE efos_print_jobs SET pdf_path = ?, updated_at = ?
      WHERE job_id = ?
    `).run(pdfPath, now, jobId);
  }

  updateJobTransportId(jobId: string, transportJobId: string): void {
    const now = new Date().toISOString();
    this.db.prepare(`
      UPDATE efos_print_jobs SET transport_job_id = ?, updated_at = ?
      WHERE job_id = ?
    `).run(transportJobId, now, jobId);
  }

  selectNextQueuedJob(): EfosRipJob | null {
    const row = this.db.prepare(
      `SELECT * FROM efos_print_jobs WHERE status = 'queued' ORDER BY created_at ASC LIMIT 1`,
    ).get();
    return (row as EfosRipJob) ?? null;
  }

  // ── Hash Computation (private) ────────────────────────────────

  _computeFileSha256(filePath: string): string {
    try {
      const data = fs.readFileSync(filePath);
      return crypto.createHash('sha256').update(data).digest('hex');
    } catch {
      // For tests / FEP where source file may not exist yet,
      // compute from the path string as a fallback
      return crypto.createHash('sha256').update(filePath).digest('hex');
    }
  }

  _computeJobSpecHash(spec: EfosJobSpec): string {
    // Deterministic: sort keys, stringify, then hash
    const canonical = JSON.stringify({
      dpiX: spec.dpiX,
      dpiY: spec.dpiY,
      engineBuildId: spec.engineBuildId,
      policyHash: spec.policyHash ?? null,
      presetHash: spec.presetHash ?? null,
      bundleHash: spec.bundleHash ?? null,
      sourceFilePath: spec.sourceFilePath,
      tileSize: spec.tileSize ?? 512,
      transportProfileId: spec.transportProfileId,
    });
    return crypto.createHash('sha256').update(canonical).digest('hex');
  }

  computeJobHash(
    inputSha256: string,
    rasterSha256: string,
    specHash: string,
    engineBuildId: string,
    screeningVersion: string,
  ): string {
    const canonical = JSON.stringify({
      engineBuildId,
      inputSha256,
      rasterSha256,
      screeningVersion,
      specHash,
    });
    return crypto.createHash('sha256').update(canonical).digest('hex');
  }

  // ── Stage 3: Retry/Resume ──────────────────────────────────────

  /**
   * Re-queue a failed job for retry.
   * Bypasses the normal state machine to reset failed → queued.
   * Increments retry_count but preserves cache_dir (tile cache survives).
   *
   * @param jobId - the failed job to re-queue
   * @param maxRetries - maximum allowed retries (default 3)
   * @returns true if re-queued, false if max retries exceeded
   * @throws if job not found or not in 'failed' status
   */
  requeueFailedJob(jobId: string, maxRetries = 3): boolean {
    const job = this.getJob(jobId);
    if (!job) {
      throw new Error(`RIP job not found: ${jobId}`);
    }
    if (job.status !== 'failed') {
      throw new Error(`Cannot re-queue job in status: ${job.status} (must be failed)`);
    }
    if ((job.retry_count ?? 0) >= maxRetries) {
      this.log?.warn({ jobId, retryCount: job.retry_count, maxRetries }, 'Max retries exceeded for RIP job');
      return false;
    }

    const now = new Date().toISOString();
    this.db.prepare(`
      UPDATE efos_print_jobs
      SET status = 'queued',
          error_code = NULL,
          error_message = NULL,
          finished_at = NULL,
          retry_count = retry_count + 1,
          updated_at = ?
      WHERE job_id = ?
    `).run(now, jobId);

    this.log?.info({ jobId, retryCount: (job.retry_count ?? 0) + 1 }, 'RIP job re-queued for retry');
    return true;
  }

  /**
   * Update the cache_dir for a job (set during Stage 3 processing).
   */
  updateJobCacheDir(jobId: string, cacheDir: string): void {
    const now = new Date().toISOString();
    this.db.prepare(
      'UPDATE efos_print_jobs SET cache_dir = ?, updated_at = ? WHERE job_id = ?',
    ).run(cacheDir, now, jobId);
  }

  // ── Stage 3.5: Render Snapshot v2 ────────────────────────────────

  /**
   * Seal the render snapshot for a job. Called once after first decode.
   * Persists the canonical JSON, its SHA-256 hash, and the seal timestamp.
   */
  sealRenderSnapshot(jobId: string, snapshotJson: string, snapshotHash: string): void {
    const now = new Date().toISOString();
    this.db.prepare(`
      UPDATE efos_print_jobs
      SET render_snapshot_json = ?, render_snapshot_hash = ?, render_sealed_at = ?, updated_at = ?
      WHERE job_id = ?
    `).run(snapshotJson, snapshotHash, now, now, jobId);
  }

  // ── ETA v2: Tile Geometry + Phase Timestamps ──────────────────

  /**
   * Persist the tile geometry for a job after decode + tile grid computation.
   * Called once per job when geometry is first resolved.
   */
  updateJobTileGeometry(
    jobId: string,
    geometry: {
      raster_width_px: number;
      raster_height_px: number;
      tile_w: number;
      tile_h: number;
      tiles_x: number;
      tiles_y: number;
    },
  ): void {
    const now = new Date().toISOString();
    this.db.prepare(`
      UPDATE efos_print_jobs
      SET raster_width_px = ?, raster_height_px = ?,
          tile_w = ?, tile_h = ?, tiles_x = ?, tiles_y = ?,
          updated_at = ?
      WHERE job_id = ?
    `).run(
      geometry.raster_width_px, geometry.raster_height_px,
      geometry.tile_w, geometry.tile_h,
      geometry.tiles_x, geometry.tiles_y,
      now, jobId,
    );
  }

  /**
   * Mark the start of the RIP phase.
   */
  markRipStarted(jobId: string): void {
    const now = new Date().toISOString();
    this.db.prepare(`
      UPDATE efos_print_jobs
      SET rip_started_at = COALESCE(rip_started_at, ?), updated_at = ?
      WHERE job_id = ?
    `).run(now, now, jobId);
  }

  /**
   * Mark the end of the RIP phase.
   */
  markRipFinished(jobId: string): void {
    const now = new Date().toISOString();
    this.db.prepare(`
      UPDATE efos_print_jobs
      SET rip_finished_at = ?, updated_at = ?
      WHERE job_id = ?
    `).run(now, now, jobId);
  }

  /**
   * Mark the start of the transport phase.
   */
  markTransportStarted(jobId: string): void {
    const now = new Date().toISOString();
    this.db.prepare(`
      UPDATE efos_print_jobs
      SET transport_started_at = COALESCE(transport_started_at, ?), updated_at = ?
      WHERE job_id = ?
    `).run(now, now, jobId);
  }

  /**
   * Mark the end of the transport phase.
   */
  markTransportFinished(jobId: string): void {
    const now = new Date().toISOString();
    this.db.prepare(`
      UPDATE efos_print_jobs
      SET transport_finished_at = ?, updated_at = ?
      WHERE job_id = ?
    `).run(now, now, jobId);
  }
}
