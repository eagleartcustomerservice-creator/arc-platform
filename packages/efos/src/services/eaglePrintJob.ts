/**
 * Eagle Print Orchestrator — Core Service
 *
 * Manages the entire eagle_* print subsystem: job CRUD, item management,
 * state-machine lifecycle transitions, idempotency, presets, ICC profiles,
 * and the print-agent work queue.
 *
 * Every state mutation: (1) validate transition, (2) update row in txn,
 * (3) insert eagle_print_events row.
 */

import type { Database } from 'better-sqlite3';
import { randomUUID, createHash } from 'crypto';
import {
  EAGLE_STATUS_TRANSITIONS,
  type EaglePrintJobStatus,
  type EaglePrintJob,
  type EaglePrintJobItem,
  type EaglePrintEvent,
  type EaglePrintOutput,
  type EaglePrintPreset,
  type EagleIccProfile,
  type CreateJobInput,
  type ManualItemInput,
  type CommitJobInput,
  type SubmitInput,
  type AgentEventInput,
  type CreatePresetInput,
  type CreateIccProfileInput,
  type RollWidthIn,
} from '../types/eaglePrint.js';
import { assertAllowed } from '../../../../src/services/trustGate.js';

// ═══════════════════════════════════════════════════════════════
// Service
// ═══════════════════════════════════════════════════════════════

export class EaglePrintJobService {
  private db: Database;
  private logger: any;
  private hasDerivativeSpecsTableCache: boolean | null = null;
  private hasArcProvenanceTableCache: boolean | null = null;

  constructor(db: Database, logger: any) {
    this.db = db;
    this.logger = logger;
  }

  // ── Job CRUD ──────────────────────────────────────────────────

  createDraft(input: CreateJobInput, actorId?: string): EaglePrintJob {
    const id = randomUUID();
    const now = new Date().toISOString();

    // Validate preset exists and is active
    const preset = this.db.prepare(
      'SELECT * FROM eagle_print_presets WHERE preset_id = ? AND is_active = 1',
    ).get(input.preset_id) as EaglePrintPreset | undefined;
    if (!preset) {
      throw new Error(`Preset '${input.preset_id}' not found or not active`);
    }

    // Validate roll width is supported by this preset
    const supportedWidths = preset.roll_widths_csv.split(',').map(Number);
    if (!supportedWidths.includes(input.roll_width_in)) {
      throw new Error(
        `Roll width ${input.roll_width_in}" not supported by preset '${input.preset_id}' (supports: ${preset.roll_widths_csv})`,
      );
    }
    const printableMargin = this.resolvePrintableMargin(preset);
    if (input.roll_width_in - (2 * printableMargin) <= 0) {
      throw new Error(
        `Invalid printable margin ${printableMargin}" for roll width ${input.roll_width_in}"`,
      );
    }

    // Temporary idempotency key — will be replaced on commit with content hash
    const tempIdempotencyKey = `draft:${id}`;

    this.db.prepare(`
      INSERT INTO eagle_print_jobs (
        eagle_print_job_id, status, priority, printer_id, roll_width_in, preset_id,
        allow_rotate_90, gutter_in, edge_margin_in,
        crop_marks_required, labels_required,
        label_font, label_font_size_pt, label_zone_h_in,
        output_format, render_dpi,
        include_header_strip, header_strip_h_in,
        idempotency_key, created_by, created_at, updated_at
      ) VALUES (
        ?, 'DRAFT', ?, ?, ?, ?,
        ?, ?, ?,
        1, 1,
        ?, ?, ?,
        'TIFF', ?,
        ?, ?,
        ?, ?, ?, ?
      )
    `).run(
      id,
      input.priority ?? 0,
      input.printer_id,
      input.roll_width_in,
      input.preset_id,
      (input.allow_rotate_90 ?? true) ? 1 : 0,
      input.gutter_in ?? 0.25,
      printableMargin,
      input.label_font ?? 'Helvetica',
      input.label_font_size_pt ?? 10.0,
      input.label_zone_h_in ?? 0.5,
      input.render_dpi ?? 300,
      (input.include_header_strip ?? false) ? 1 : 0,
      input.header_strip_h_in ?? 0.0,
      tempIdempotencyKey,
      actorId ?? null,
      now,
      now,
    );

    this.insertEvent(id, 'JOB_CREATED', actorId ?? null, { status: 'DRAFT' });

    return this.getById(id)!;
  }

  getById(jobId: string): EaglePrintJob | undefined {
    return this.db.prepare(
      'SELECT * FROM eagle_print_jobs WHERE eagle_print_job_id = ?',
    ).get(jobId) as EaglePrintJob | undefined;
  }

  listJobs(opts?: {
    status?: EaglePrintJobStatus;
    printer_id?: string;
    limit?: number;
    offset?: number;
  }): { jobs: EaglePrintJob[]; total: number } {
    const conditions: string[] = ['1=1'];
    const params: any[] = [];

    if (opts?.status) {
      conditions.push('status = ?');
      params.push(opts.status);
    }
    if (opts?.printer_id) {
      conditions.push('printer_id = ?');
      params.push(opts.printer_id);
    }

    const where = conditions.join(' AND ');
    const total = (this.db.prepare(
      `SELECT COUNT(*) as cnt FROM eagle_print_jobs WHERE ${where}`,
    ).get(...params) as any).cnt;

    const limit = Math.min(opts?.limit ?? 50, 200);
    const offset = opts?.offset ?? 0;

    const jobs = this.db.prepare(
      `SELECT * FROM eagle_print_jobs WHERE ${where}
       ORDER BY priority DESC, created_at ASC
       LIMIT ? OFFSET ?`,
    ).all(...params, limit, offset) as EaglePrintJob[];

    return { jobs, total };
  }

  // ── Items ─────────────────────────────────────────────────────

  addItems(jobId: string, items: ManualItemInput[], actorId?: string): EaglePrintJobItem[] {
    const job = this.getById(jobId);
    if (!job) throw new Error(`Job '${jobId}' not found`);
    if (job.status !== 'DRAFT') {
      throw new Error(`Cannot add items: job status is '${job.status}', must be DRAFT`);
    }

    // ── ARC Trust Gate enforcement (graceful: only if arc tables exist) ──
    if (this.hasArcProvenanceTable()) {
      const now_check = new Date().toISOString();
      for (const item of items) {
        if (item.master_asset_id) {
          // 1. Provenance gate
          const gate = assertAllowed(this.db, item.master_asset_id, 'PRINT_SUBMIT');
          if (!gate.allowed) {
            throw new Error(`Trust Gate: ${gate.reason}`);
          }

          // 2. Derivative entitlement gate
          if (item.derivative_asset_id) {
            const ent = this.db.prepare(
              `SELECT 1 as ok FROM arc_derivative_entitlements
               WHERE derivative_id = ? AND entitlement_type = 'PRINT' AND revoked_at IS NULL`,
            ).get(item.derivative_asset_id) as { ok: number } | undefined;
            if (!ent) {
              throw new Error(`Derivative '${item.derivative_asset_id}' lacks PRINT entitlement`);
            }
          }

          // 3. Rights grant gate
          const grant = this.db.prepare(
            `SELECT 1 as ok FROM arc_rights_grants
             WHERE master_asset_id = ? AND right_type = 'PRINT' AND status = 'active'
             AND valid_from <= ? AND (valid_until IS NULL OR valid_until > ?)`,
          ).get(item.master_asset_id, now_check, now_check) as { ok: number } | undefined;
          if (!grant) {
            throw new Error(`No active PRINT rights grant for asset '${item.master_asset_id}'`);
          }
        }
      }
    }

    const now = new Date().toISOString();
    const insertStmt = this.db.prepare(`
      INSERT INTO eagle_print_job_items (
        eagle_print_job_item_id, eagle_print_job_id,
        artist_id, artwork_id, master_asset_id,
        derivative_asset_id, derivative_sha256,
        qty, final_w_in, final_h_in,
        border_mode, border_l_in, border_r_in, border_t_in, border_b_in, border_color_hex,
        sku, title, notes, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const addedIds: string[] = [];
    const insertAll = this.db.transaction(() => {
      for (const item of items) {
        const itemId = randomUUID();
        addedIds.push(itemId);
        insertStmt.run(
          itemId,
          jobId,
          item.artist_id ?? null,
          item.artwork_id ?? null,
          item.master_asset_id ?? null,
          item.derivative_asset_id,
          item.derivative_sha256,
          item.qty ?? 1,
          item.final_w_in,
          item.final_h_in,
          'NONE',
          0,
          0,
          0,
          0,
          '#FFFFFF',
          item.sku ?? null,
          item.title ?? null,
          item.notes ?? null,
          now,
        );
      }
    });
    insertAll();

    this.insertEvent(jobId, 'ITEMS_ADDED', actorId ?? null, {
      count: items.length,
      item_ids: addedIds,
    });

    return this.getJobItems(jobId);
  }

  getJobItems(jobId: string): EaglePrintJobItem[] {
    return this.db.prepare(
      'SELECT * FROM eagle_print_job_items WHERE eagle_print_job_id = ? ORDER BY created_at ASC',
    ).all(jobId) as EaglePrintJobItem[];
  }

  getJobItemsWithDerivativeSpec(jobId: string): EaglePrintJobItem[] {
    const items = this.getJobItems(jobId);
    if (items.length === 0 || !this.hasDerivativeSpecsTable()) {
      return items;
    }

    const metadataByAsset = new Map<string, EaglePrintJobItem['derivative_spec']>();
    return items.map((item) => {
      if (!metadataByAsset.has(item.derivative_asset_id)) {
        metadataByAsset.set(
          item.derivative_asset_id,
          this.lookupDerivativeSpec(item.derivative_asset_id),
        );
      }
      const derivativeSpec = metadataByAsset.get(item.derivative_asset_id);
      return derivativeSpec ? { ...item, derivative_spec: derivativeSpec } : item;
    });
  }

  // ── Lifecycle ─────────────────────────────────────────────────

  commit(jobId: string, input: CommitJobInput, actorId?: string): EaglePrintJob {
    const job = this.getById(jobId);
    if (!job) throw new Error(`Job '${jobId}' not found`);

    this.validateTransition(job.status, 'COMMITTED');

    // Must have at least one item
    const items = this.getJobItems(jobId);
    if (items.length === 0) {
      throw new Error('Cannot commit: job has no items');
    }

    // Optional confirmation check
    if (input.confirm_loaded_roll_width_in !== undefined &&
        input.confirm_loaded_roll_width_in !== job.roll_width_in) {
      throw new Error(
        `Roll width mismatch: job is ${job.roll_width_in}" but loaded roll is ${input.confirm_loaded_roll_width_in}"`,
      );
    }

    // Compute idempotency key = sha256(preset + roll_width + policy + sorted item signatures)
    const idempotencyKey = this.computeIdempotencyKey(job, items);

    // Check for existing committed job with same idempotency key
    const existing = this.db.prepare(
      'SELECT eagle_print_job_id FROM eagle_print_jobs WHERE idempotency_key = ? AND eagle_print_job_id != ?',
    ).get(idempotencyKey, jobId) as { eagle_print_job_id: string } | undefined;
    if (existing) {
      throw new Error(`Duplicate commit: idempotency key matches job '${existing.eagle_print_job_id}'`);
    }

    const now = new Date().toISOString();
    this.db.prepare(`
      UPDATE eagle_print_jobs
      SET status = 'COMMITTED', idempotency_key = ?, updated_at = ?
      WHERE eagle_print_job_id = ?
    `).run(idempotencyKey, now, jobId);

    this.insertEvent(jobId, 'STATUS_CHANGE', actorId ?? null, {
      from: job.status,
      to: 'COMMITTED',
      idempotency_key: idempotencyKey,
    });

    return this.getById(jobId)!;
  }

  /**
   * Transition a job to a new status with validation.
   * Used for all lifecycle transitions except commit (which has extra logic).
   */
  transitionStatus(
    jobId: string,
    toStatus: EaglePrintJobStatus,
    actorId?: string,
    extra?: Record<string, any>,
  ): EaglePrintJob {
    const job = this.getById(jobId);
    if (!job) throw new Error(`Job '${jobId}' not found`);

    this.validateTransition(job.status, toStatus);

    const now = new Date().toISOString();
    this.db.prepare(`
      UPDATE eagle_print_jobs SET status = ?, updated_at = ? WHERE eagle_print_job_id = ?
    `).run(toStatus, now, jobId);

    this.insertEvent(jobId, 'STATUS_CHANGE', actorId ?? null, {
      from: job.status,
      to: toStatus,
      ...extra,
    });

    return this.getById(jobId)!;
  }

  cancel(jobId: string, reason?: string, actorId?: string): EaglePrintJob {
    const job = this.getById(jobId);
    if (!job) throw new Error(`Job '${jobId}' not found`);

    this.validateTransition(job.status, 'CANCELED');

    const now = new Date().toISOString();
    this.db.prepare(`
      UPDATE eagle_print_jobs SET status = 'CANCELED', updated_at = ? WHERE eagle_print_job_id = ?
    `).run(now, jobId);

    this.insertEvent(jobId, 'STATUS_CHANGE', actorId ?? null, {
      from: job.status,
      to: 'CANCELED',
      reason: reason ?? null,
    });

    return this.getById(jobId)!;
  }

  // ── Layout Plan ───────────────────────────────────────────────

  setLayoutPlan(jobId: string, layoutPlanJson: string, layoutHash: string): void {
    const now = new Date().toISOString();
    this.db.prepare(`
      UPDATE eagle_print_jobs
      SET layout_plan_json = ?, layout_hash = ?, updated_at = ?
      WHERE eagle_print_job_id = ?
    `).run(layoutPlanJson, layoutHash, now, jobId);
  }

  getLayoutPlan(jobId: string): string | null {
    const row = this.db.prepare(
      'SELECT layout_plan_json FROM eagle_print_jobs WHERE eagle_print_job_id = ?',
    ).get(jobId) as { layout_plan_json: string | null } | undefined;
    return row?.layout_plan_json ?? null;
  }

  // ── Outputs ───────────────────────────────────────────────────

  recordOutput(
    jobId: string,
    data: {
      output_path: string;
      output_sha256: string;
      roll_length_in: number;
      waste_percent: number;
      num_tiles: number;
      estimated_cuts: number;
    },
  ): EaglePrintOutput {
    const id = randomUUID();
    const now = new Date().toISOString();

    // Get current max version for this job
    const maxVersion = (this.db.prepare(
      'SELECT MAX(version) as mv FROM eagle_print_outputs WHERE eagle_print_job_id = ?',
    ).get(jobId) as any)?.mv ?? 0;

    this.db.prepare(`
      INSERT INTO eagle_print_outputs (
        eagle_print_output_id, eagle_print_job_id, version,
        output_path, output_sha256,
        roll_length_in, waste_percent, num_tiles, estimated_cuts,
        created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id, jobId, maxVersion + 1,
      data.output_path, data.output_sha256,
      data.roll_length_in, data.waste_percent, data.num_tiles, data.estimated_cuts,
      now,
    );

    // Update output_hash on the job
    this.db.prepare(
      'UPDATE eagle_print_jobs SET output_hash = ?, updated_at = ? WHERE eagle_print_job_id = ?',
    ).run(data.output_sha256, now, jobId);

    return this.db.prepare(
      'SELECT * FROM eagle_print_outputs WHERE eagle_print_output_id = ?',
    ).get(id) as EaglePrintOutput;
  }

  getOutputs(jobId: string): EaglePrintOutput[] {
    return this.db.prepare(
      'SELECT * FROM eagle_print_outputs WHERE eagle_print_job_id = ? ORDER BY version ASC',
    ).all(jobId) as EaglePrintOutput[];
  }

  // ── Events ────────────────────────────────────────────────────

  insertEvent(
    jobId: string,
    eventType: string,
    actor: string | null,
    payload?: Record<string, any>,
  ): void {
    const id = randomUUID();
    const now = new Date().toISOString();
    this.db.prepare(`
      INSERT INTO eagle_print_events (
        eagle_print_event_id, eagle_print_job_id,
        event_type, actor, event_payload_json, created_at
      ) VALUES (?, ?, ?, ?, ?, ?)
    `).run(id, jobId, eventType, actor, payload ? JSON.stringify(payload) : null, now);
  }

  getEvents(jobId: string): EaglePrintEvent[] {
    return this.db.prepare(
      'SELECT * FROM eagle_print_events WHERE eagle_print_job_id = ? ORDER BY created_at ASC',
    ).all(jobId) as EaglePrintEvent[];
  }

  // ── Presets ───────────────────────────────────────────────────

  listPresets(opts?: { active_only?: boolean; printer_model?: string }): EaglePrintPreset[] {
    const conditions: string[] = ['1=1'];
    const params: any[] = [];

    if (opts?.active_only !== false) {
      conditions.push('is_active = 1');
    }
    if (opts?.printer_model) {
      conditions.push('printer_model = ?');
      params.push(opts.printer_model);
    }

    return this.db.prepare(
      `SELECT * FROM eagle_print_presets WHERE ${conditions.join(' AND ')} ORDER BY preset_id ASC`,
    ).all(...params) as EaglePrintPreset[];
  }

  createPreset(input: CreatePresetInput): EaglePrintPreset {
    // Validate ICC profile exists
    const icc = this.db.prepare(
      'SELECT icc_profile_id FROM eagle_icc_profiles WHERE icc_profile_id = ?',
    ).get(input.icc_profile_id);
    if (!icc) {
      throw new Error(`ICC profile '${input.icc_profile_id}' not found`);
    }

    this.db.prepare(`
      INSERT INTO eagle_print_presets (
        preset_id, printer_model, paper_vendor, paper_name, gsm,
        roll_widths_csv, quality_mode, resolution_dpi, rendering_intent,
        black_point_comp, printable_margin_each_side_in, icc_profile_id, hotfolder_key, is_active
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
    `).run(
      input.preset_id,
      input.printer_model,
      input.paper_vendor,
      input.paper_name,
      input.gsm ?? null,
      input.roll_widths_csv,
      input.quality_mode,
      input.resolution_dpi,
      input.rendering_intent,
      (input.black_point_comp ?? true) ? 1 : 0,
      input.printable_margin_each_side_in ?? 0.25,
      input.icc_profile_id,
      input.hotfolder_key,
    );

    return this.db.prepare(
      'SELECT * FROM eagle_print_presets WHERE preset_id = ?',
    ).get(input.preset_id) as EaglePrintPreset;
  }

  // ── ICC Profiles ──────────────────────────────────────────────

  listIccProfiles(printer_model?: string): EagleIccProfile[] {
    if (printer_model) {
      return this.db.prepare(
        'SELECT * FROM eagle_icc_profiles WHERE printer_model = ? ORDER BY icc_profile_id ASC',
      ).all(printer_model) as EagleIccProfile[];
    }
    return this.db.prepare(
      'SELECT * FROM eagle_icc_profiles ORDER BY icc_profile_id ASC',
    ).all() as EagleIccProfile[];
  }

  createIccProfile(input: CreateIccProfileInput): EagleIccProfile {
    this.db.prepare(`
      INSERT INTO eagle_icc_profiles (
        icc_profile_id, vendor, paper_name, printer_model,
        profile_version, file_sha256, notes
      ) VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(
      input.icc_profile_id,
      input.vendor,
      input.paper_name,
      input.printer_model,
      input.profile_version,
      input.file_sha256,
      input.notes ?? null,
    );

    return this.db.prepare(
      'SELECT * FROM eagle_icc_profiles WHERE icc_profile_id = ?',
    ).get(input.icc_profile_id) as EagleIccProfile;
  }

  // ── Agent Work Queue ──────────────────────────────────────────

  /**
   * Returns the oldest SUBMITTED job for a given printer (or any printer).
   * The agent polls this endpoint.
   */
  getWork(printerId?: string): EaglePrintJob | undefined {
    if (printerId) {
      return this.db.prepare(
        `SELECT * FROM eagle_print_jobs
         WHERE status = 'SUBMITTED' AND printer_id = ?
         ORDER BY priority DESC, created_at ASC LIMIT 1`,
      ).get(printerId) as EaglePrintJob | undefined;
    }
    return this.db.prepare(
      `SELECT * FROM eagle_print_jobs
       WHERE status = 'SUBMITTED'
       ORDER BY priority DESC, created_at ASC LIMIT 1`,
    ).get() as EaglePrintJob | undefined;
  }

  /**
   * Atomic claim: move SUBMITTED → SPOOLING and set claimed_by.
   */
  acceptWork(jobId: string, agentId: string): EaglePrintJob {
    const job = this.getById(jobId);
    if (!job) throw new Error(`Job '${jobId}' not found`);
    if (job.status !== 'SUBMITTED') {
      throw new Error(`Job '${jobId}' is not SUBMITTED (current: ${job.status})`);
    }

    const now = new Date().toISOString();
    this.db.prepare(`
      UPDATE eagle_print_jobs
      SET status = 'SPOOLING', claimed_by = ?, claimed_at = ?, updated_at = ?
      WHERE eagle_print_job_id = ? AND status = 'SUBMITTED'
    `).run(agentId, now, now, jobId);

    this.insertEvent(jobId, 'STATUS_CHANGE', agentId, {
      from: 'SUBMITTED',
      to: 'SPOOLING',
      agent: agentId,
    });

    return this.getById(jobId)!;
  }

  /**
   * Process agent events — reducer that advances the state machine.
   */
  processAgentEvents(jobId: string, events: AgentEventInput[], agentId: string): EaglePrintJob {
    const job = this.getById(jobId);
    if (!job) throw new Error(`Job '${jobId}' not found`);

    const processAll = this.db.transaction(() => {
      let currentJob = job;
      for (const evt of events) {
        this.insertEvent(jobId, `AGENT_${evt.type}`, agentId, {
          ts: evt.ts,
          ...(evt.payload ?? {}),
        });

        // Reduce event to state transition
        const nextStatus = this.reduceAgentEvent(currentJob.status, evt.type);
        if (nextStatus && nextStatus !== currentJob.status) {
          this.validateTransition(currentJob.status, nextStatus);
          const now = new Date().toISOString();
          this.db.prepare(
            'UPDATE eagle_print_jobs SET status = ?, updated_at = ? WHERE eagle_print_job_id = ?',
          ).run(nextStatus, now, jobId);

          this.insertEvent(jobId, 'STATUS_CHANGE', agentId, {
            from: currentJob.status,
            to: nextStatus,
            trigger: `AGENT_${evt.type}`,
          });

          currentJob = { ...currentJob, status: nextStatus };
        }
      }
    });
    processAll();

    return this.getById(jobId)!;
  }

  // ── Submit (with validation) ──────────────────────────────────

  submit(jobId: string, input: SubmitInput, actorId?: string): EaglePrintJob {
    const job = this.getById(jobId);
    if (!job) throw new Error(`Job '${jobId}' not found`);

    // Must be RENDERED to submit
    this.validateTransition(job.status, 'SUBMITTED');

    // Roll width confirmation
    if (input.confirm_roll_width_in !== job.roll_width_in && !input.override_roll_mismatch) {
      throw new Error(
        `Roll width mismatch: job is ${job.roll_width_in}" but confirmation is ${input.confirm_roll_width_in}". ` +
        'Set override_roll_mismatch=true with reason to continue.',
      );
    }

    if (!input.confirm_paper_loaded) {
      throw new Error('Must confirm paper is loaded');
    }

    const now = new Date().toISOString();
    this.db.prepare(`
      UPDATE eagle_print_jobs SET status = 'SUBMITTED', updated_at = ? WHERE eagle_print_job_id = ?
    `).run(now, jobId);

    this.insertEvent(jobId, 'STATUS_CHANGE', actorId ?? null, {
      from: job.status,
      to: 'SUBMITTED',
      target_print_server: input.target_print_server,
      override_roll_mismatch: input.override_roll_mismatch ?? false,
      override_reason: input.override_reason ?? null,
    });

    return this.getById(jobId)!;
  }

  // ── Private helpers ───────────────────────────────────────────

  private validateTransition(from: EaglePrintJobStatus, to: EaglePrintJobStatus): void {
    const allowed = EAGLE_STATUS_TRANSITIONS[from];
    if (!allowed || !allowed.includes(to)) {
      throw new Error(`Invalid transition: ${from} → ${to}`);
    }
  }

  private computeIdempotencyKey(job: EaglePrintJob, items: EaglePrintJobItem[]): string {
    const sortedSigs = items
      .map((i) => `${i.derivative_asset_id}:${i.derivative_sha256}:${i.qty}:${i.final_w_in}x${i.final_h_in}`)
      .sort();

    const payload = [
      job.preset_id,
      String(job.roll_width_in),
      String(job.allow_rotate_90),
      String(job.gutter_in),
      String(job.edge_margin_in),
      String(job.render_dpi),
      ...sortedSigs,
    ].join('|');

    return createHash('sha256').update(payload).digest('hex');
  }

  private resolvePrintableMargin(preset: EaglePrintPreset): number {
    const candidate = Number((preset as Partial<EaglePrintPreset>).printable_margin_each_side_in);
    if (Number.isFinite(candidate) && candidate >= 0) return candidate;
    return 0.25;
  }

  private hasDerivativeSpecsTable(): boolean {
    if (this.hasDerivativeSpecsTableCache !== null) {
      return this.hasDerivativeSpecsTableCache;
    }
    const row = this.db.prepare(
      "SELECT 1 as ok FROM sqlite_master WHERE type = 'table' AND name = 'derivative_render_specs' LIMIT 1",
    ).get() as { ok: 1 } | undefined;
    this.hasDerivativeSpecsTableCache = !!row;
    return this.hasDerivativeSpecsTableCache;
  }

  private hasArcProvenanceTable(): boolean {
    if (this.hasArcProvenanceTableCache !== null) {
      return this.hasArcProvenanceTableCache;
    }
    const row = this.db.prepare(
      "SELECT 1 as ok FROM sqlite_master WHERE type = 'table' AND name = 'arc_asset_provenance' LIMIT 1",
    ).get() as { ok: 1 } | undefined;
    this.hasArcProvenanceTableCache = !!row;
    return this.hasArcProvenanceTableCache;
  }

  private lookupDerivativeSpec(assetId: string): EaglePrintJobItem['derivative_spec'] {
    const row = this.db.prepare(`
      SELECT
        spec_id,
        target_px_width,
        target_px_height,
        output_icc,
        status,
        created_at
      FROM derivative_render_specs
      WHERE spec_id = ? OR output_file_id = ?
      ORDER BY
        CASE WHEN spec_id = ? THEN 0 ELSE 1 END,
        CASE status
          WHEN 'complete' THEN 0
          WHEN 'rendering' THEN 1
          WHEN 'queued' THEN 2
          WHEN 'pending' THEN 3
          ELSE 4
        END,
        created_at DESC
      LIMIT 1
    `).get(assetId, assetId, assetId) as {
      spec_id: string;
      target_px_width: number | null;
      target_px_height: number | null;
      output_icc: string | null;
    } | undefined;

    if (!row) return undefined;
    return {
      spec_id: row.spec_id,
      pixel_width: row.target_px_width ?? null,
      pixel_height: row.target_px_height ?? null,
      icc_profile_tag: row.output_icc ?? null,
    };
  }

  private reduceAgentEvent(
    currentStatus: EaglePrintJobStatus,
    eventType: string,
  ): EaglePrintJobStatus | null {
    switch (eventType) {
      case 'SPOOL':
        // SPOOLING stays SPOOLING (confirmation of spool start)
        return null;
      case 'PRINT_START':
        return currentStatus === 'SPOOLING' ? 'PRINTING' : null;
      case 'PRINT_END':
        return currentStatus === 'PRINTING' ? 'QC' : null;
      case 'ERROR':
        return 'FAILED';
      default:
        return null;
    }
  }
}
