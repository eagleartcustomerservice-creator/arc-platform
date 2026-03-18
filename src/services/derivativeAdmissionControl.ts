import type { PriorityClass, QuotaConfig } from '../../packages/efos/src/types/derivativeEngine.js';

/**
 * Derivative Admission Control
 *
 * Manages quotas and priority-based admission for derivative jobs.
 * Provides rate limiting per priority class, job type, and master.
 * Advisory — leaves jobs in pending rather than rejecting.
 */
export class DerivativeAdmissionControl {
  private db: any;
  private logger: any;

  constructor(db: any, logger?: any) {
    this.db = db;
    this.logger = logger || console;
  }

  /**
   * Check if a job can be admitted based on quota constraints.
   * Returns { admitted: true } or { admitted: false, reason: string }.
   */
  checkAdmission(opts: {
    priorityClass: PriorityClass;
    jobType: string;
    masterId: string;
  }): { admitted: boolean; reason?: string } {
    // 1. Check global concurrency
    const globalQuota = this.getQuota('global', null);
    if (globalQuota) {
      const concurrent = this.countConcurrent();
      if (concurrent >= globalQuota.max_concurrent) {
        return { admitted: false, reason: `Global concurrency limit (${globalQuota.max_concurrent})` };
      }

      const hourly = this.countCompletedInWindow(60);
      if (hourly >= globalQuota.max_per_hour) {
        return { admitted: false, reason: `Global hourly limit (${globalQuota.max_per_hour})` };
      }

      const daily = this.countCompletedInWindow(1440);
      if (daily >= globalQuota.max_per_day) {
        return { admitted: false, reason: `Global daily limit (${globalQuota.max_per_day})` };
      }
    }

    // 2. Check priority class limits
    const classQuota = this.getQuota('priority_class', opts.priorityClass);
    if (classQuota) {
      const classConcurrent = this.countConcurrentByClass(opts.priorityClass);
      if (classConcurrent >= classQuota.max_concurrent) {
        return { admitted: false, reason: `${opts.priorityClass} concurrency limit (${classQuota.max_concurrent})` };
      }

      const classHourly = this.countCompletedByClassInWindow(opts.priorityClass, 60);
      if (classHourly >= classQuota.max_per_hour) {
        return { admitted: false, reason: `${opts.priorityClass} hourly limit (${classQuota.max_per_hour})` };
      }
    }

    return { admitted: true };
  }

  /**
   * Assign priority values based on priority class.
   * Interactive gets highest priority (lowest number), backfill gets lowest.
   */
  assignPriority(priorityClass: PriorityClass, jobType: string): number {
    const classBase: Record<PriorityClass, number> = {
      interactive: 1,
      standard: 5,
      backfill: 9,
    };

    const typeOffset: Record<string, number> = {
      'analyze.v1': 0,
      'plan.v1': 1,
      'render.v1': 2,
      'validate.v1': 3,
      'replan.v1': 1,
      'tile.v1': 4,
      'print.v1': 3,
    };

    return (classBase[priorityClass] || 5) + (typeOffset[jobType] || 0);
  }

  /* ── Quota CRUD ──────────────────────────────────────────────────────────── */

  /**
   * Get a quota by scope and scope_value.
   */
  getQuota(scope: string, scopeValue: string | null): QuotaConfig | null {
    const row = scopeValue
      ? this.db.prepare(`SELECT * FROM derivative_quota_config WHERE scope = ? AND scope_value = ? AND is_active = 1`).get(scope, scopeValue)
      : this.db.prepare(`SELECT * FROM derivative_quota_config WHERE scope = ? AND scope_value IS NULL AND is_active = 1`).get(scope);
    return (row as QuotaConfig) || null;
  }

  /**
   * List all active quotas.
   */
  listQuotas(): QuotaConfig[] {
    return this.db.prepare(
      `SELECT * FROM derivative_quota_config ORDER BY scope, scope_value`,
    ).all() as QuotaConfig[];
  }

  /**
   * Update a quota's limits.
   */
  updateQuota(quotaId: string, updates: {
    max_concurrent?: number;
    max_per_hour?: number;
    max_per_day?: number;
    is_active?: number;
  }): void {
    const now = new Date().toISOString();
    const sets: string[] = ['updated_at = ?'];
    const params: any[] = [now];

    if (updates.max_concurrent !== undefined) {
      sets.push('max_concurrent = ?');
      params.push(updates.max_concurrent);
    }
    if (updates.max_per_hour !== undefined) {
      sets.push('max_per_hour = ?');
      params.push(updates.max_per_hour);
    }
    if (updates.max_per_day !== undefined) {
      sets.push('max_per_day = ?');
      params.push(updates.max_per_day);
    }
    if (updates.is_active !== undefined) {
      sets.push('is_active = ?');
      params.push(updates.is_active);
    }

    params.push(quotaId);
    this.db.prepare(`UPDATE derivative_quota_config SET ${sets.join(', ')} WHERE quota_id = ?`).run(...params);
  }

  /* ── Global Config ───────────────────────────────────────────────────────── */

  /**
   * Get a global config value.
   */
  getGlobalConfig(key: string): string | null {
    const row = this.db.prepare(
      `SELECT config_value FROM derivative_global_config WHERE config_key = ?`,
    ).get(key) as { config_value: string } | undefined;
    return row?.config_value ?? null;
  }

  /**
   * Set a global config value.
   */
  setGlobalConfig(key: string, value: string, updatedBy?: string): void {
    const now = new Date().toISOString();
    this.db.prepare(`
      INSERT INTO derivative_global_config (config_key, config_value, updated_at, updated_by)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(config_key) DO UPDATE SET
        config_value = excluded.config_value,
        updated_at = excluded.updated_at,
        updated_by = excluded.updated_by
    `).run(key, value, now, updatedBy || null);
  }

  /**
   * List all global config entries.
   */
  listGlobalConfig(): { config_key: string; config_value: string; description: string | null; updated_at: string; updated_by: string | null }[] {
    return this.db.prepare(
      `SELECT * FROM derivative_global_config ORDER BY config_key`,
    ).all() as any[];
  }

  /* ── Private Query Helpers ───────────────────────────────────────────────── */

  private countConcurrent(): number {
    const row = this.db.prepare(
      `SELECT COUNT(*) as count FROM derivative_job_queue WHERE state = 'processing'`,
    ).get() as { count: number };
    return row.count ?? 0;
  }

  private countConcurrentByClass(priorityClass: string): number {
    const row = this.db.prepare(
      `SELECT COUNT(*) as count FROM derivative_job_queue WHERE state = 'processing' AND priority_class = ?`,
    ).get(priorityClass) as { count: number };
    return row.count ?? 0;
  }

  private countCompletedInWindow(minutes: number): number {
    const since = new Date(Date.now() - minutes * 60_000).toISOString();
    const row = this.db.prepare(
      `SELECT COUNT(*) as count FROM derivative_job_queue WHERE state = 'completed' AND completed_at >= ?`,
    ).get(since) as { count: number };
    return row.count ?? 0;
  }

  private countCompletedByClassInWindow(priorityClass: string, minutes: number): number {
    const since = new Date(Date.now() - minutes * 60_000).toISOString();
    const row = this.db.prepare(
      `SELECT COUNT(*) as count FROM derivative_job_queue WHERE state = 'completed' AND priority_class = ? AND completed_at >= ?`,
    ).get(priorityClass, since) as { count: number };
    return row.count ?? 0;
  }
}
