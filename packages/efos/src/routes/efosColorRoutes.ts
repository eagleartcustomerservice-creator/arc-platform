/**
 * EFOS Color Governance Routes — Phase 2
 *
 * Supplements efosColorPolicyRoutes.ts (which handles policies,
 * ICC profiles, and ICC bundles) with the remaining pipeline layers:
 *
 *   Transform Specs
 *   ──────────────
 *   GET    /efos/color/transform-specs                    — list specs
 *   GET    /efos/color/transform-specs/:spec_id           — get detail
 *   POST   /efos/color/transform-specs                    — create spec (builds canonical hash)
 *   GET    /efos/color/transform-specs/:spec_id/verify    — verify hash integrity
 *   POST   /efos/color/transform-specs/:spec_id/archive   — archive spec
 *   POST   /efos/color/transform-specs/:spec_id/supersede — supersede spec
 *
 *   Preflight
 *   ─────────
 *   POST   /efos/color/preflight                          — run 10-gate preflight
 *
 *   QA Runs
 *   ───────
 *   GET    /efos/color/qa-runs                            — list QA runs
 *   GET    /efos/color/qa-runs/:qa_run_id                 — get detail
 *   POST   /efos/color/qa-runs                            — create QA run (pending)
 *   POST   /efos/color/qa-runs/:qa_run_id/complete        — complete: upload measurements + update drift
 *   POST   /efos/color/qa-runs/:qa_run_id/fail            — fail QA run
 *
 *   Drift State
 *   ───────────
 *   GET    /efos/color/drift                              — list all device+media pairs
 *   GET    /efos/color/drift/:device_id/:media_sku        — get drift state for device+media
 *   POST   /efos/color/drift/:device_id/:media_sku/reset  — reset drift after recalibration (admin)
 */

import type { FastifyInstance } from 'fastify';
import { createHash } from 'node:crypto';
import { sha256Hex } from '../lib/canonical_json.js';
import {
  sendOk,
  sendCreated,
  sendNotFound,
  sendBadRequest,
  sendConflict,
} from '@arc/shared/utils/response';
import { requireCapability } from '@arc/shared/auth/guard';
import { CAPABILITIES } from '@arc/shared/auth/capabilities';
import { runPreflight, colorPolicyFromRow } from '../lib/color_preflight.js';
import type { PreflightInput } from '../lib/color_preflight.js';
import { evaluateDrift } from '../lib/color_drift_detector.js';
import type { DriftPolicyThresholds } from '../lib/color_drift_detector.js';

function nowIso(): string {
  return new Date().toISOString();
}

function newId(): string {
  return createHash('sha256').update(`${Date.now()}${Math.random()}`).digest('hex').slice(0, 16);
}

export default async function efosColorRoutes(fastify: FastifyInstance) {
  const db = (fastify as any).db;

  function actorId(request: any): string {
    return request?.actor?.person_id ?? 'system';
  }

  // ═══════════════════════════════════════════════════════════════
  // PREFLIGHT
  // ═══════════════════════════════════════════════════════════════

  // NOTE: transform-spec routes (GET/POST /efos/color/transform-specs, etc.)
  // are registered in efosColorPolicyRoutes.ts — do not re-register here.

  // ═══════════════════════════════════════════════════════════════
  // PREFLIGHT
  // ═══════════════════════════════════════════════════════════════

  /**
   * POST /efos/color/preflight — run 10-gate color preflight
   *
   * Body: PreflightInput (file metadata + declared params)
   * Optionally pass policy_id to validate against a specific policy;
   * otherwise the active policy (or a permissive default) is used.
   */
  fastify.post(
    '/efos/color/preflight',
    { preHandler: [requireCapability(CAPABILITIES.EFOS_TRANSFORM_SPEC_READ)] },
    async (request: any, reply) => {
      const body = request.body as PreflightInput & { policy_id?: string };
      if (!body.file_type) return sendBadRequest(reply, 'Missing file_type');

      let policyRow: any = null;
      if (body.policy_id) {
        policyRow = db.prepare(`SELECT * FROM efos_color_policies WHERE policy_id = ? AND status = 'active'`).get(body.policy_id);
        if (!policyRow) return sendNotFound(reply, `Active color policy '${body.policy_id}' not found`);
      } else {
        policyRow = db.prepare(`SELECT * FROM efos_color_policies WHERE status = 'active' ORDER BY activated_at DESC LIMIT 1`).get();
      }

      const policy = colorPolicyFromRow(policyRow);

      const { policy_id: _pid, ...preflightInput } = body;
      const result = runPreflight(preflightInput as PreflightInput, policy);

      return sendOk(reply, {
        passed: result.passed,
        gates: result.gates,
        resolved_source_space: result.resolved_source_space,
        resolved_intent: result.resolved_intent,
        resolved_bpc: result.resolved_bpc,
        policy_id: policy.policy_id,
        evaluated_at: nowIso(),
      });
    },
  );

  // ═══════════════════════════════════════════════════════════════
  // QA RUNS
  // ═══════════════════════════════════════════════════════════════

  /** GET /efos/color/qa-runs — list */
  fastify.get(
    '/efos/color/qa-runs',
    { preHandler: [requireCapability(CAPABILITIES.EFOS_COLOR_QA_READ)] },
    async (request: any, reply) => {
      const q = request.query as Record<string, string>;
      const device_id = q.device_id ?? null;
      const status = q.status ?? null;
      const profile_id = q.profile_id ?? null;
      const limit = Math.min(parseInt(q.limit ?? '50', 10) || 50, 200);

      const clauses: string[] = [];
      const params: unknown[] = [];
      if (device_id) { clauses.push('printer_device_id = ?'); params.push(device_id); }
      if (status)    { clauses.push('status = ?'); params.push(status); }
      if (profile_id){ clauses.push('profile_id = ?'); params.push(profile_id); }

      const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
      params.push(limit);

      const rows = db.prepare(`
        SELECT qa_run_id, printer_device_id, profile_id, transform_spec_id,
               media_sku, target_type, status,
               delta_e_mean, delta_e_p95, delta_e_max, delta_e_formula,
               patches_measured, patches_pass, patches_fail, pass_threshold,
               passed_policy, policy_id,
               measurement_device, illuminant, observer,
               completed_at, created_by, created_at, updated_at
        FROM efos_qa_runs
        ${where}
        ORDER BY created_at DESC
        LIMIT ?
      `).all(...params);

      return sendOk(reply, { rows, count: rows.length });
    },
  );

  /** GET /efos/color/qa-runs/:qa_run_id — detail */
  fastify.get(
    '/efos/color/qa-runs/:qa_run_id',
    { preHandler: [requireCapability(CAPABILITIES.EFOS_COLOR_QA_READ)] },
    async (request: any, reply) => {
      const { qa_run_id } = request.params as { qa_run_id: string };
      const row = db.prepare(`SELECT * FROM efos_qa_runs WHERE qa_run_id = ?`).get(qa_run_id);
      if (!row) return sendNotFound(reply, `QA run '${qa_run_id}' not found`);
      return sendOk(reply, { qa_run: row });
    },
  );

  /** POST /efos/color/qa-runs — create QA run (status: pending) */
  fastify.post(
    '/efos/color/qa-runs',
    { preHandler: [requireCapability(CAPABILITIES.EFOS_COLOR_QA_OPERATE)] },
    async (request: any, reply) => {
      const body = request.body as {
        printer_device_id: string;
        profile_id?: string;
        transform_spec_id?: string;
        media_sku?: string;
        target_type?: string;
        target_patch_count?: number;
        measurement_device?: string;
        measurement_conditions?: string;
        illuminant?: string;
        observer?: string;
        delta_e_formula?: string;
        pass_threshold?: number;
        policy_id?: string;
      };

      if (!body.printer_device_id) return sendBadRequest(reply, 'Missing printer_device_id');

      const qa_run_id = `qa_${newId()}`;
      const now = nowIso();
      const actor = actorId(request);

      db.prepare(`
        INSERT INTO efos_qa_runs (
          qa_run_id, printer_device_id, profile_id, transform_spec_id,
          media_sku, target_type, target_patch_count,
          measurement_device, measurement_conditions, illuminant, observer,
          delta_e_formula, pass_threshold, policy_id,
          status, created_by, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?)
      `).run(
        qa_run_id,
        body.printer_device_id,
        body.profile_id ?? null,
        body.transform_spec_id ?? null,
        body.media_sku ?? null,
        body.target_type ?? 'IT8',
        body.target_patch_count ?? null,
        body.measurement_device ?? null,
        body.measurement_conditions ?? null,
        body.illuminant ?? 'D50',
        body.observer ?? '2deg',
        body.delta_e_formula ?? 'CIEDE2000',
        body.pass_threshold ?? 3.0,
        body.policy_id ?? null,
        actor, now, now,
      );

      return sendCreated(reply, { qa_run_id });
    },
  );

  /**
   * POST /efos/color/qa-runs/:qa_run_id/complete
   *
   * Upload spectrophotometer measurement results.
   * Computes delta_e statistics, evaluates policy, and updates drift state.
   */
  fastify.post(
    '/efos/color/qa-runs/:qa_run_id/complete',
    { preHandler: [requireCapability(CAPABILITIES.EFOS_COLOR_QA_OPERATE)] },
    async (request: any, reply) => {
      const { qa_run_id } = request.params as { qa_run_id: string };
      const body = request.body as {
        delta_e_mean: number;
        delta_e_p95?: number;
        delta_e_max?: number;
        patches_measured?: number;
        patches_pass?: number;
        patches_fail?: number;
        measurement_data_json?: string;
      };

      const run = db.prepare(`SELECT * FROM efos_qa_runs WHERE qa_run_id = ?`).get(qa_run_id) as any;
      if (!run) return sendNotFound(reply, `QA run '${qa_run_id}' not found`);
      if (run.status === 'complete') return sendConflict(reply, 'QA run already completed');
      if (run.status === 'failed')   return sendConflict(reply, 'QA run has already failed');
      if (typeof body.delta_e_mean !== 'number') return sendBadRequest(reply, 'Missing delta_e_mean (number)');

      const now = nowIso();

      // Hash measurement data if provided
      let measurement_sha256: string | null = null;
      if (body.measurement_data_json) {
        measurement_sha256 = sha256Hex(body.measurement_data_json);
      }

      // Policy evaluation
      let passed_policy = 1;
      let policy_eval: any = {};
      if (run.policy_id || run.pass_threshold) {
        const threshold = run.pass_threshold ?? 3.0;
        passed_policy = body.delta_e_mean <= threshold ? 1 : 0;
        policy_eval = { threshold, delta_e_mean: body.delta_e_mean, passed: passed_policy === 1 };
      }

      // Persist QA run results
      db.prepare(`
        UPDATE efos_qa_runs SET
          delta_e_mean = ?, delta_e_p95 = ?, delta_e_max = ?,
          patches_measured = ?, patches_pass = ?, patches_fail = ?,
          measurement_data_json = ?, measurement_sha256 = ?,
          passed_policy = ?, policy_eval_json = ?,
          status = 'complete', completed_at = ?, updated_at = ?
        WHERE qa_run_id = ?
      `).run(
        body.delta_e_mean,
        body.delta_e_p95 ?? null,
        body.delta_e_max ?? null,
        body.patches_measured ?? null,
        body.patches_pass ?? null,
        body.patches_fail ?? null,
        body.measurement_data_json ?? null,
        measurement_sha256,
        passed_policy,
        JSON.stringify(policy_eval),
        now, now,
        qa_run_id,
      );

      // ── Update drift state ────────────────────────────────────────
      if (run.printer_device_id && run.media_sku) {
        const currentDrift = db.prepare(`
          SELECT * FROM efos_drift_state
          WHERE printer_device_id = ? AND media_sku = ?
        `).get(run.printer_device_id, run.media_sku) as any;

        // Load active policy for thresholds
        let policyThresholds: DriftPolicyThresholds = {
          drift_warning_delta_e: 2.0,
          drift_critical_delta_e: 4.0,
          auto_block_on_drift_critical: true,
        };
        const policyRow = db.prepare(`SELECT * FROM efos_color_policies WHERE policy_id = ? AND status = 'active'`).get(run.policy_id) as any;
        if (policyRow) {
          policyThresholds = {
            drift_warning_delta_e: policyRow.drift_warning_delta_e ?? 2.0,
            drift_critical_delta_e: policyRow.drift_critical_delta_e ?? 4.0,
            auto_block_on_drift_critical: policyRow.auto_block_on_drift_critical === 1,
          };
        }

        const driftEval = evaluateDrift(
          currentDrift ? {
            drift_status: currentDrift.drift_status,
            window_size: currentDrift.window_size ?? 10,
            recent_qa_run_ids_json: currentDrift.recent_qa_run_ids_json ?? '[]',
            rolling_mean_delta_e: currentDrift.rolling_mean_delta_e,
            rolling_max_delta_e: currentDrift.rolling_max_delta_e,
            trend_slope: currentDrift.trend_slope,
            last_warning_at: currentDrift.last_warning_at,
            last_critical_at: currentDrift.last_critical_at,
            blocked_at: currentDrift.blocked_at,
            blocked_reason: currentDrift.blocked_reason,
          } : null,
          { qa_run_id, delta_e_mean: body.delta_e_mean, completed_at: now },
          policyThresholds,
          now,
        );

        const f = driftEval.updated_fields;
        if (currentDrift) {
          db.prepare(`
            UPDATE efos_drift_state SET
              drift_status = ?, rolling_mean_delta_e = ?, rolling_max_delta_e = ?,
              trend_slope = ?, last_delta_e_mean = ?, last_qa_run_id = ?, last_qa_at = ?,
              last_warning_at = ?, last_critical_at = ?, blocked_at = ?, blocked_reason = ?,
              recent_qa_run_ids_json = ?, updated_at = ?
            WHERE printer_device_id = ? AND media_sku = ?
          `).run(
            f.drift_status, f.rolling_mean_delta_e, f.rolling_max_delta_e,
            f.trend_slope, f.last_delta_e_mean, f.last_qa_run_id, f.last_qa_at,
            f.last_warning_at, f.last_critical_at, f.blocked_at, f.blocked_reason,
            f.recent_qa_run_ids_json, now,
            run.printer_device_id, run.media_sku,
          );
        } else {
          const drift_state_id = `ds_${newId()}`;
          db.prepare(`
            INSERT INTO efos_drift_state (
              drift_state_id, printer_device_id, media_sku, profile_id, window_size,
              recent_qa_run_ids_json, trend_slope, rolling_mean_delta_e, rolling_max_delta_e,
              last_delta_e_mean, last_qa_run_id, last_qa_at,
              last_warning_at, last_critical_at, drift_status,
              blocked_at, blocked_reason, created_at, updated_at
            ) VALUES (?, ?, ?, ?, 10, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          `).run(
            drift_state_id,
            run.printer_device_id, run.media_sku, run.profile_id ?? null,
            f.recent_qa_run_ids_json,
            f.trend_slope, f.rolling_mean_delta_e, f.rolling_max_delta_e,
            f.last_delta_e_mean, f.last_qa_run_id, f.last_qa_at,
            f.last_warning_at, f.last_critical_at, f.drift_status,
            f.blocked_at, f.blocked_reason,
            now, now,
          );
        }

        return sendOk(reply, {
          qa_run_id,
          passed_policy: passed_policy === 1,
          delta_e_mean: body.delta_e_mean,
          drift_status: f.drift_status,
          drift_reason: driftEval.reason,
        });
      }

      return sendOk(reply, {
        qa_run_id,
        passed_policy: passed_policy === 1,
        delta_e_mean: body.delta_e_mean,
      });
    },
  );

  /** POST /efos/color/qa-runs/:qa_run_id/fail — fail QA run */
  fastify.post(
    '/efos/color/qa-runs/:qa_run_id/fail',
    { preHandler: [requireCapability(CAPABILITIES.EFOS_COLOR_QA_OPERATE)] },
    async (request: any, reply) => {
      const { qa_run_id } = request.params as { qa_run_id: string };
      const body = request.body as { reason?: string };
      const run = db.prepare(`SELECT qa_run_id, status FROM efos_qa_runs WHERE qa_run_id = ?`).get(qa_run_id) as any;
      if (!run) return sendNotFound(reply, `QA run '${qa_run_id}' not found`);
      if (run.status === 'complete') return sendConflict(reply, 'Cannot fail a completed QA run');
      if (run.status === 'failed')   return sendConflict(reply, 'QA run is already failed');

      const now = nowIso();
      db.prepare(`
        UPDATE efos_qa_runs SET
          status = 'failed', policy_eval_json = ?, updated_at = ?
        WHERE qa_run_id = ?
      `).run(JSON.stringify({ reason: body.reason ?? 'Manually failed', failed_at: now }), now, qa_run_id);

      return sendOk(reply, { qa_run_id, status: 'failed' });
    },
  );

  // ═══════════════════════════════════════════════════════════════
  // DRIFT STATE
  // ═══════════════════════════════════════════════════════════════

  /** GET /efos/color/drift — list all device+media drift states */
  fastify.get(
    '/efos/color/drift',
    { preHandler: [requireCapability(CAPABILITIES.EFOS_COLOR_QA_READ)] },
    async (request: any, reply) => {
      const q = request.query as Record<string, string>;
      const drift_status = q.drift_status ?? null;
      const device_id = q.device_id ?? null;
      const limit = Math.min(parseInt(q.limit ?? '100', 10) || 100, 500);

      const clauses: string[] = [];
      const params: unknown[] = [];
      if (drift_status) { clauses.push('drift_status = ?'); params.push(drift_status); }
      if (device_id)    { clauses.push('printer_device_id = ?'); params.push(device_id); }

      const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
      params.push(limit);

      const rows = db.prepare(`
        SELECT drift_state_id, printer_device_id, media_sku, profile_id,
               drift_status, rolling_mean_delta_e, rolling_max_delta_e, trend_slope,
               last_delta_e_mean, last_qa_run_id, last_qa_at,
               last_warning_at, last_critical_at, blocked_at, blocked_reason,
               cleared_at, cleared_by, prints_since_recal, last_recal_at,
               window_size, updated_at
        FROM efos_drift_state
        ${where}
        ORDER BY updated_at DESC
        LIMIT ?
      `).all(...params);

      return sendOk(reply, { rows, count: rows.length });
    },
  );

  /** GET /efos/color/drift/:device_id/:media_sku — single device+media drift state */
  fastify.get(
    '/efos/color/drift/:device_id/:media_sku',
    { preHandler: [requireCapability(CAPABILITIES.EFOS_COLOR_QA_READ)] },
    async (request: any, reply) => {
      const { device_id, media_sku } = request.params as { device_id: string; media_sku: string };
      const row = db.prepare(`SELECT * FROM efos_drift_state WHERE printer_device_id = ? AND media_sku = ?`).get(device_id, media_sku);
      if (!row) return sendNotFound(reply, `No drift state for device '${device_id}' + media '${media_sku}'`);
      return sendOk(reply, { drift_state: row });
    },
  );

  /**
   * POST /efos/color/drift/:device_id/:media_sku/reset
   *
   * Clear a drift block after confirmed recalibration.
   * Requires EFOS_COLOR_QA_ADMIN capability (admin-only).
   * Body: { reason: string }
   */
  fastify.post(
    '/efos/color/drift/:device_id/:media_sku/reset',
    { preHandler: [requireCapability(CAPABILITIES.EFOS_COLOR_QA_ADMIN)] },
    async (request: any, reply) => {
      const { device_id, media_sku } = request.params as { device_id: string; media_sku: string };
      const body = request.body as { reason?: string };
      const actor = actorId(request);

      const row = db.prepare(`SELECT * FROM efos_drift_state WHERE printer_device_id = ? AND media_sku = ?`).get(device_id, media_sku) as any;
      if (!row) return sendNotFound(reply, `No drift state for device '${device_id}' + media '${media_sku}'`);

      if (row.drift_status === 'ok') {
        return sendBadRequest(reply, `Drift state is already 'ok' — nothing to reset`);
      }

      const now = nowIso();
      db.prepare(`
        UPDATE efos_drift_state SET
          drift_status = 'ok',
          blocked_at = NULL, blocked_reason = NULL,
          cleared_at = ?, cleared_by = ?,
          prints_since_recal = 0, last_recal_at = ?,
          rolling_mean_delta_e = NULL, rolling_max_delta_e = NULL,
          trend_slope = NULL, recent_qa_run_ids_json = '[]',
          updated_at = ?
        WHERE printer_device_id = ? AND media_sku = ?
      `).run(now, actor, now, now, device_id, media_sku);

      return sendOk(reply, {
        device_id,
        media_sku,
        drift_status: 'ok',
        cleared_at: now,
        cleared_by: actor,
        reason: body.reason ?? 'Recalibration confirmed',
      });
    },
  );
}
