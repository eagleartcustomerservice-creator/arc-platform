import { randomUUID, createHash } from 'crypto';
import { DerivativeIdentityService } from './derivativeIdentity.js';
import { DerivativeRenderingEngine } from './derivativeRenderingEngine.js';
import type {
  ImpactAnalysis,
  ReplanTriggerType,
  ReplanScopeType,
  ReplanJobPayload,
} from '../../packages/efos/src/types/derivativeEngine.js';

/**
 * Derivative Impact Analyzer
 *
 * Performs diff-based analysis to determine which derivatives need re-rendering
 * after a spec change, watermark update, policy change, or renderer upgrade.
 * Produces an ImpactAnalysis report and can execute replans.
 */
export class DerivativeImpactAnalyzer {
  private db: any;
  private logger: any;
  private identityService: DerivativeIdentityService;
  private engine: DerivativeRenderingEngine;

  /** Estimated seconds per render — used for cost projection */
  private static readonly EST_RENDER_SECONDS = 2.5;
  /** Estimated cost per render-second in USD */
  private static readonly EST_COST_PER_SECOND = 0.0001;

  constructor(db: any, engine: DerivativeRenderingEngine, logger?: any) {
    this.db = db;
    this.logger = logger || console;
    this.identityService = new DerivativeIdentityService(db, logger);
    this.engine = engine;
  }

  /**
   * Analyze the impact of a replan trigger.
   * Returns an ImpactAnalysis without executing anything.
   */
  analyzeImpact(opts: {
    triggerType: ReplanTriggerType;
    scopeType: ReplanScopeType;
    scopeSpecKey?: string;
    scopeMasterId?: string;
    selectiveFields?: ('spec' | 'watermark' | 'policy' | 'renderer')[];
  }): ImpactAnalysis {
    const replanId = randomUUID();
    const stale = this.identityService.findStaleDerivatives({
      specKey: opts.scopeSpecKey,
      masterId: opts.scopeMasterId,
    });

    // Filter by selective fields if provided
    const filtered = opts.selectiveFields?.length
      ? stale.filter((d) => d.reasons.some((r) => this.matchesSelectiveField(r, opts.selectiveFields!)))
      : stale;

    // Aggregate by spec
    const bySpec: Record<string, { count: number; reason: string }> = {};
    const masterSet = new Set<string>();

    for (const d of filtered) {
      masterSet.add(d.master_id);
      if (!bySpec[d.spec_key]) {
        bySpec[d.spec_key] = { count: 0, reason: d.reasons.join(', ') };
      }
      bySpec[d.spec_key].count++;
    }

    const totalDerivatives = this.countTotalDerivatives(opts);
    const estimatedRenderSec = filtered.length * DerivativeImpactAnalyzer.EST_RENDER_SECONDS;
    const estimatedCostUsd = estimatedRenderSec * DerivativeImpactAnalyzer.EST_COST_PER_SECOND;

    return {
      replan_id: replanId,
      total_derivatives: totalDerivatives,
      stale_count: filtered.length,
      affected_masters: masterSet.size,
      affected_specs: Object.keys(bySpec),
      estimated_render_seconds: estimatedRenderSec,
      estimated_cost_usd: Math.round(estimatedCostUsd * 100) / 100,
      breakdown: Object.entries(bySpec).map(([spec_key, v]) => ({
        spec_key,
        count: v.count,
        reason: v.reason,
      })),
    };
  }

  /**
   * Create a replan log entry with impact analysis results.
   */
  createReplanLog(opts: {
    triggerType: ReplanTriggerType;
    triggerDetail?: string;
    scopeType: ReplanScopeType;
    scopeSpecKey?: string;
    scopeMasterId?: string;
    initiatedBy: string;
    impact: ImpactAnalysis;
  }): string {
    const replanId = opts.impact.replan_id;
    const now = new Date().toISOString();

    this.db.prepare(`
      INSERT INTO derivative_replan_log (
        replan_id, trigger_type, trigger_detail,
        scope_type, scope_spec_key, scope_master_id,
        impact_total_derivatives, impact_stale_count, impact_estimated_cost_usd,
        status, initiated_by, correlation_id,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'analyzing', ?, ?, ?, ?)
    `).run(
      replanId,
      opts.triggerType,
      opts.triggerDetail || null,
      opts.scopeType,
      opts.scopeSpecKey || null,
      opts.scopeMasterId || null,
      opts.impact.total_derivatives,
      opts.impact.stale_count,
      opts.impact.estimated_cost_usd,
      opts.initiatedBy,
      replanId, // correlation_id = replan_id
      now, now,
    );

    return replanId;
  }

  /**
   * Execute a replan: enqueue render jobs for all stale derivatives.
   * Requires the replan to be in 'analyzing' or 'approved' status.
   */
  executeReplan(replanId: string): { jobs_enqueued: number; errors: number } {
    const replan = this.db.prepare(
      `SELECT * FROM derivative_replan_log WHERE replan_id = ?`,
    ).get(replanId) as any;

    if (!replan) throw new Error('Replan not found');
    if (!['analyzing', 'approved'].includes(replan.status)) {
      throw new Error(`Cannot execute replan in status: ${replan.status}`);
    }

    // Check if approval is required
    const requiresApproval = this.getGlobalConfig('replan_requires_approval') === 'true';
    if (requiresApproval && replan.status !== 'approved') {
      throw new Error('Replan requires approval before execution');
    }

    const now = new Date().toISOString();

    // Mark as executing
    this.db.prepare(`
      UPDATE derivative_replan_log SET status = 'executing', updated_at = ? WHERE replan_id = ?
    `).run(now, replanId);

    // Find stale derivatives in scope
    const stale = this.identityService.findStaleDerivatives({
      specKey: replan.scope_spec_key || undefined,
      masterId: replan.scope_master_id || undefined,
    });

    let jobsEnqueued = 0;
    let errors = 0;

    for (const d of stale) {
      try {
        // Get the derivative's source info
        const derivative = this.db.prepare(
          `SELECT source_file_id, source_sha256 FROM asset_derivatives WHERE derivative_id = ?`,
        ).get(d.derivative_id) as any;

        if (!derivative?.source_file_id || !derivative?.source_sha256) {
          errors++;
          continue;
        }

        // Get the media file's object key
        const mediaFile = this.db.prepare(
          `SELECT object_key FROM media_files WHERE file_id = ?`,
        ).get(derivative.source_file_id) as any;

        if (!mediaFile?.object_key) {
          errors++;
          continue;
        }

        // Get the current spec
        const spec = this.engine.getSpec(d.spec_key);
        if (!spec || !spec.is_active) {
          errors++;
          continue;
        }

        // Enqueue render with 'standard' priority class
        const jobId = this.engine.enqueueRender({
          masterId: d.master_id,
          fileId: derivative.source_file_id,
          objectKey: mediaFile.object_key,
          contentHashSha256: derivative.source_sha256,
          specKey: spec.spec_key,
          specVersion: spec.spec_version,
          renderParams: spec.render_params,
          correlationId: replanId,
        });

        if (jobId) {
          // Set the priority class on the job
          this.db.prepare(`
            UPDATE derivative_job_queue SET priority_class = 'standard' WHERE job_id = ?
          `).run(jobId);
          jobsEnqueued++;
        }
      } catch (err: any) {
        this.logger.warn?.({ error: err.message, derivative_id: d.derivative_id }, 'Replan enqueue failed');
        errors++;
      }
    }

    // Update replan log
    const finalStatus = errors === stale.length && stale.length > 0 ? 'completed' : 'completed';
    this.db.prepare(`
      UPDATE derivative_replan_log
      SET status = ?, jobs_enqueued = ?, jobs_failed = ?, completed_at = ?, updated_at = ?
      WHERE replan_id = ?
    `).run(finalStatus, jobsEnqueued, errors, now, now, replanId);

    return { jobs_enqueued: jobsEnqueued, errors };
  }

  /**
   * Approve a replan that requires approval.
   */
  approveReplan(replanId: string, approvedBy: string): void {
    const now = new Date().toISOString();
    const result = this.db.prepare(`
      UPDATE derivative_replan_log
      SET status = 'approved', approved_by = ?, approved_at = ?, updated_at = ?
      WHERE replan_id = ? AND status = 'analyzing'
    `).run(approvedBy, now, now, replanId);

    if (result.changes === 0) {
      throw new Error('Replan not found or not in analyzing status');
    }
  }

  /**
   * Cancel a replan.
   */
  cancelReplan(replanId: string): void {
    const now = new Date().toISOString();
    const result = this.db.prepare(`
      UPDATE derivative_replan_log
      SET status = 'cancelled', updated_at = ?
      WHERE replan_id = ? AND status IN ('pending', 'analyzing', 'approved')
    `).run(now, replanId);

    if (result.changes === 0) {
      throw new Error('Replan not found or already executing/completed');
    }
  }

  /**
   * Get replan log entry.
   */
  getReplan(replanId: string): any {
    return this.db.prepare(
      `SELECT * FROM derivative_replan_log WHERE replan_id = ?`,
    ).get(replanId);
  }

  /**
   * List replan logs with optional filters.
   */
  listReplans(opts?: { status?: string; triggerType?: string; limit?: number }): any[] {
    let query = 'SELECT * FROM derivative_replan_log WHERE 1=1';
    const params: any[] = [];

    if (opts?.status) {
      query += ' AND status = ?';
      params.push(opts.status);
    }
    if (opts?.triggerType) {
      query += ' AND trigger_type = ?';
      params.push(opts.triggerType);
    }

    query += ' ORDER BY created_at DESC LIMIT ?';
    params.push(opts?.limit || 50);

    return this.db.prepare(query).all(...params);
  }

  /* ── Private ─────────────────────────────────────────────────────────────── */

  private countTotalDerivatives(opts: {
    scopeSpecKey?: string;
    scopeMasterId?: string;
  }): number {
    let query = `SELECT COUNT(*) as count FROM asset_derivatives WHERE is_active = 1 AND status = 'ready'`;
    const params: any[] = [];

    if (opts.scopeSpecKey) {
      query += ' AND spec_key = ?';
      params.push(opts.scopeSpecKey);
    }
    if (opts.scopeMasterId) {
      query += ' AND master_id = ?';
      params.push(opts.scopeMasterId);
    }

    const row = this.db.prepare(query).get(...params) as { count: number };
    return row.count ?? 0;
  }

  private matchesSelectiveField(reason: string, fields: ('spec' | 'watermark' | 'policy' | 'renderer')[]): boolean {
    const map: Record<string, string> = {
      spec_version_changed: 'spec',
      watermark_changed: 'watermark',
      policy_changed: 'policy',
      renderer_upgraded: 'renderer',
    };
    const field = map[reason];
    return field ? fields.includes(field as any) : false;
  }

  private getGlobalConfig(key: string): string {
    const row = this.db.prepare(
      `SELECT config_value FROM derivative_global_config WHERE config_key = ?`,
    ).get(key) as { config_value: string } | undefined;
    return row?.config_value || '';
  }
}
