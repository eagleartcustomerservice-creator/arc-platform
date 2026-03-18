/**
 * EFOS PrintOps Intelligence Service (EPIS) — Recommendation Engine
 *
 * Phase A: Advisory-only.
 *
 * AI generates structured recommendation objects; human operators
 * review, approve, or dismiss them via the admin panel.
 *
 * Core principle: "AI writes suggestions; EFOS writes reality."
 *
 * Recommendation types:
 *   color       — color governance (profile mismatch, intent, gamut)
 *   transport   — driver/spool config
 *   screening   — LPI, dither, dot shape
 *   maintenance — head clean, nozzle check, linearization
 *   workflow    — retry strategy, queue reorder, batch grouping
 *   incident    — root cause, next best action, severity adjustment
 */

import { randomUUID } from 'node:crypto';
import type { Database } from 'better-sqlite3';
import { appendOpsLedgerEvent } from './opsLedger.js';

// ── Types ───────────────────────────────────────────────────────

export type EpisRecommendationType =
  | 'color'
  | 'transport'
  | 'screening'
  | 'maintenance'
  | 'workflow'
  | 'incident';

export type EpisRiskLevel = 'low' | 'medium' | 'high' | 'critical';

export type EpisRecommendationStatus =
  | 'pending'
  | 'acknowledged'
  | 'approved'
  | 'applied'
  | 'dismissed'
  | 'expired';

export interface EpisEvidenceRef {
  type: string;
  id: string;
  label: string;
}

export interface EpisRecommendationInput {
  type: EpisRecommendationType;
  category?: string;
  title: string;
  summary: string;
  confidence: number;
  risk_level: EpisRiskLevel;
  proposed_change?: Record<string, unknown> | null;
  required_approver_role?: string;
  evidence_refs?: EpisEvidenceRef[];
  ref_type?: string;
  ref_id?: string;
  source_model?: string;
  source_version?: string;
  reasoning?: string;
  expires_at?: string;
}

export interface EpisRecommendationRow {
  recommendation_id: string;
  type: EpisRecommendationType;
  category: string;
  title: string;
  summary: string;
  confidence: number;
  risk_level: EpisRiskLevel;
  proposed_change: string | null;
  status: EpisRecommendationStatus;
  required_approver_role: string;
  evidence_refs: string | null;
  ref_type: string | null;
  ref_id: string | null;
  source_model: string;
  source_version: string | null;
  reasoning: string | null;
  operator_notes: string | null;
  resolved_by: string | null;
  resolved_at: string | null;
  ops_ledger_seq: number | null;
  created_at: string;
  updated_at: string;
  expires_at: string | null;
}

// ── Helpers ─────────────────────────────────────────────────────

export function newRecommendationId(): string {
  return `epis_${randomUUID()}`;
}

function nowIso(): string {
  return new Date().toISOString();
}

const VALID_TYPES = new Set<string>([
  'color',
  'transport',
  'screening',
  'maintenance',
  'workflow',
  'incident',
]);

const VALID_RISK_LEVELS = new Set<string>([
  'low',
  'medium',
  'high',
  'critical',
]);

const VALID_STATUSES = new Set<string>([
  'pending',
  'acknowledged',
  'approved',
  'applied',
  'dismissed',
  'expired',
]);

// ── Validation ──────────────────────────────────────────────────

export function validateRecommendationInput(input: EpisRecommendationInput): string | null {
  if (!input.title || !input.title.trim()) return 'title is required';
  if (!input.summary || !input.summary.trim()) return 'summary is required';
  if (!VALID_TYPES.has(input.type)) return `invalid type: ${input.type}`;
  if (!VALID_RISK_LEVELS.has(input.risk_level)) return `invalid risk_level: ${input.risk_level}`;
  if (typeof input.confidence !== 'number' || input.confidence < 0 || input.confidence > 1) {
    return 'confidence must be between 0.0 and 1.0';
  }
  return null;
}

// ── Create ──────────────────────────────────────────────────────

/**
 * Insert a new EPIS recommendation and optionally append an ops ledger event.
 *
 * Returns the inserted row.
 */
export function createRecommendation(
  db: Database,
  input: EpisRecommendationInput,
  opts?: { write_ops_ledger?: boolean },
): EpisRecommendationRow {
  const recId = newRecommendationId();
  const now = nowIso();

  const proposedChangeJson = input.proposed_change
    ? JSON.stringify(input.proposed_change)
    : null;

  const evidenceRefsJson = input.evidence_refs
    ? JSON.stringify(input.evidence_refs)
    : null;

  let opsLedgerSeq: number | null = null;

  const tx = db.transaction(() => {
    db.prepare(
      `INSERT INTO efos_epis_recommendations (
         recommendation_id, type, category, title, summary,
         confidence, risk_level, proposed_change, status,
         required_approver_role, evidence_refs, ref_type, ref_id,
         source_model, source_version, reasoning,
         ops_ledger_seq, created_at, updated_at, expires_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      recId,
      input.type,
      input.category ?? 'general',
      input.title,
      input.summary,
      input.confidence,
      input.risk_level,
      proposedChangeJson,
      input.required_approver_role ?? 'operator',
      evidenceRefsJson,
      input.ref_type ?? null,
      input.ref_id ?? null,
      input.source_model ?? 'epis-v1',
      input.source_version ?? null,
      input.reasoning ?? null,
      null,
      now,
      now,
      input.expires_at ?? null,
    );

    // Optionally record in ops ledger
    if (opts?.write_ops_ledger !== false) {
      try {
        const ledgerResult = appendOpsLedgerEvent(db, {
          kind: 'epis.recommendation.created',
          ref_type: 'epis_recommendation',
          ref_id: recId,
          source: { endpoint: 'epis', actor: 'system' },
        });
        opsLedgerSeq = ledgerResult.seq;

        // Write seq back
        db.prepare(
          `UPDATE efos_epis_recommendations
           SET ops_ledger_seq = ?
           WHERE recommendation_id = ?`,
        ).run(opsLedgerSeq, recId);
      } catch {
        // Ops ledger tables may not exist in test environments — graceful fallback
      }
    }
  });

  tx();

  return db
    .prepare(`SELECT * FROM efos_epis_recommendations WHERE recommendation_id = ?`)
    .get(recId) as EpisRecommendationRow;
}

// ── Status Transitions ──────────────────────────────────────────

const VALID_TRANSITIONS: Record<string, string[]> = {
  pending: ['acknowledged', 'approved', 'dismissed', 'expired'],
  acknowledged: ['approved', 'dismissed'],
  approved: ['applied', 'dismissed'],
  applied: [],
  dismissed: [],
  expired: [],
};

export interface ResolveInput {
  action: 'acknowledge' | 'approve' | 'apply' | 'dismiss';
  operator_notes?: string;
  resolved_by?: string;
}

/**
 * Transition a recommendation's status.
 *
 * Validates the transition is legal. Records operator notes and resolver.
 */
export function resolveRecommendation(
  db: Database,
  recommendationId: string,
  input: ResolveInput,
): EpisRecommendationRow | null {
  const now = nowIso();

  const row = db
    .prepare(`SELECT * FROM efos_epis_recommendations WHERE recommendation_id = ?`)
    .get(recommendationId) as EpisRecommendationRow | undefined;

  if (!row) return null;

  const actionToStatus: Record<string, EpisRecommendationStatus> = {
    acknowledge: 'acknowledged',
    approve: 'approved',
    apply: 'applied',
    dismiss: 'dismissed',
  };

  const targetStatus = actionToStatus[input.action];
  if (!targetStatus) {
    throw new Error(`Invalid action: ${input.action}`);
  }

  const allowed = VALID_TRANSITIONS[row.status] ?? [];
  if (!allowed.includes(targetStatus)) {
    throw new Error(
      `Cannot transition from '${row.status}' to '${targetStatus}' (allowed: ${allowed.join(', ') || 'none'})`,
    );
  }

  db.prepare(
    `UPDATE efos_epis_recommendations
     SET status = ?,
         operator_notes = COALESCE(?, operator_notes),
         resolved_by = COALESCE(?, resolved_by),
         resolved_at = ?,
         updated_at = ?
     WHERE recommendation_id = ?`,
  ).run(
    targetStatus,
    input.operator_notes ?? null,
    input.resolved_by ?? null,
    now,
    now,
    recommendationId,
  );

  return db
    .prepare(`SELECT * FROM efos_epis_recommendations WHERE recommendation_id = ?`)
    .get(recommendationId) as EpisRecommendationRow;
}

// ── Expire Stale ────────────────────────────────────────────────

/**
 * Mark all pending recommendations past their expires_at as 'expired'.
 *
 * Returns the count of expired recommendations.
 */
export function expireStaleRecommendations(db: Database): number {
  const now = nowIso();
  const result = db
    .prepare(
      `UPDATE efos_epis_recommendations
       SET status = 'expired', updated_at = ?
       WHERE status = 'pending'
         AND expires_at IS NOT NULL
         AND expires_at < ?`,
    )
    .run(now, now);
  return result.changes;
}

// ── Stats ───────────────────────────────────────────────────────

export interface EpisStats {
  total: number;
  by_status: Record<string, number>;
  by_type: Record<string, number>;
  by_risk: Record<string, number>;
  avg_confidence: number;
}

export function getEpisStats(db: Database): EpisStats {
  const totalRow = db
    .prepare(`SELECT COUNT(*) AS c FROM efos_epis_recommendations`)
    .get() as { c: number };

  const statusRows = db
    .prepare(
      `SELECT status, COUNT(*) AS c
       FROM efos_epis_recommendations
       GROUP BY status`,
    )
    .all() as Array<{ status: string; c: number }>;

  const typeRows = db
    .prepare(
      `SELECT type, COUNT(*) AS c
       FROM efos_epis_recommendations
       GROUP BY type`,
    )
    .all() as Array<{ type: string; c: number }>;

  const riskRows = db
    .prepare(
      `SELECT risk_level, COUNT(*) AS c
       FROM efos_epis_recommendations
       GROUP BY risk_level`,
    )
    .all() as Array<{ risk_level: string; c: number }>;

  const avgRow = db
    .prepare(
      `SELECT AVG(confidence) AS avg_conf
       FROM efos_epis_recommendations`,
    )
    .get() as { avg_conf: number | null };

  const byStatus: Record<string, number> = {};
  for (const r of statusRows) byStatus[r.status] = r.c;

  const byType: Record<string, number> = {};
  for (const r of typeRows) byType[r.type] = r.c;

  const byRisk: Record<string, number> = {};
  for (const r of riskRows) byRisk[r.risk_level] = r.c;

  return {
    total: totalRow.c,
    by_status: byStatus,
    by_type: byType,
    by_risk: byRisk,
    avg_confidence: avgRow.avg_conf ?? 0,
  };
}
