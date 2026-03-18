/**
 * Cortex Proof Packet Reporter — compliance gap analysis.
 *
 * Reads policy decisions (obligations) and evidence links to detect
 * missing required evidence and produce an actionable compliance report.
 *
 * Process chain:
 *   Evidence Requirements → Evidence Links → Compliance Report → Readiness Flags
 *
 * Uses sync better-sqlite3 matching the existing codebase pattern.
 */

import { createHash } from 'node:crypto';
import type { Database } from 'better-sqlite3';

// ── Types ──

export interface MissingEvidenceItem {
  requirement: string;
  satisfied: boolean;
  notes?: string;
}

export interface ComplianceReport {
  schema: 'cortex.compliance_report.v1';
  trace_id: string;
  generated_at_utc: string;
  decision_effect: string;
  missing_count: number;
  items: MissingEvidenceItem[];
  blockers: string[];
  summary: {
    ok_to_deliver_external: boolean;
    ok_to_publish_public: boolean;
    ok_to_mint: boolean;
  };
  report_sha256: string;
}

// ── Helpers ──

function sha256OfJson(obj: unknown): string {
  return createHash('sha256').update(JSON.stringify(obj)).digest('hex');
}

function safeJson(s: string): Record<string, unknown> | null {
  try { return JSON.parse(s); } catch { return null; }
}

function extractRequiredEvidenceFromObligations(obligationsJson: string): string[] {
  try {
    const obs = JSON.parse(obligationsJson) as { type?: string; params?: { required?: string[] } }[];
    const req: string[] = [];
    for (const o of obs ?? []) {
      if (o?.type === 'evidence') {
        for (const r of (o?.params?.required ?? [])) req.push(String(r));
      }
    }
    return Array.from(new Set(req));
  } catch {
    return [];
  }
}

// ── Reporter ──

export class ProofPacketReporter {
  constructor(private readonly db: Database) {}

  /**
   * Generate a compliance report for a trace.
   *
   * Computes directly from policy obligations — does NOT assume
   * declareRequiredEvidence() was called. Works from the raw
   * obligations_json on the policy decision.
   */
  generate(traceId: string): ComplianceReport {
    const decision = this.getRow(
      `SELECT * FROM cortex_policy_decisions WHERE trace_id = ? ORDER BY created_at DESC LIMIT 1`,
      traceId,
    ) as Record<string, unknown> | null;

    if (!decision) {
      throw new Error(`CORTEX_NO_DECISION_FOR_TRACE:${traceId}`);
    }

    const effect = String(decision.outcome ?? decision.effect ?? 'unknown');
    const required = extractRequiredEvidenceFromObligations(
      String(decision.obligations_json ?? '[]'),
    );

    // Collect all produced/attached evidence for this trace
    const producedEvidence = this.getRows(
      `SELECT e.evidence_type, e.sha256, e.metadata_json, l.role
       FROM cortex_evidence_links l
       JOIN cortex_evidence e ON e.evidence_id = l.evidence_id
       WHERE l.trace_id = ?`,
      traceId,
    ) as { evidence_type: string; sha256: string; metadata_json: string; role: string }[];

    // Build an index of what exists
    const has: Record<string, boolean> = {
      'certification': false,
      'provenance_anchor': false,
      'hash.sha256': false,
      'license_grant': false,
      'approval': false,
      'backup_attestation': false,
      'delivery_manifest': false,
      'bundle_hash': false,
    };

    for (const row of producedEvidence) {
      const role = String(row.role);
      if (role !== 'produced' && role !== 'attached') continue;

      const type = String(row.evidence_type);
      const meta = safeJson(String(row.metadata_json ?? '{}'));

      if (type === 'hash') has['hash.sha256'] = true;
      if (type === 'bundle') has['bundle_hash'] = true;
      if (type === 'delivery') has['delivery_manifest'] = true;
      if (type === 'certificate') has['certification'] = true;
      if (type === 'attestation') has['provenance_anchor'] = true;
      if (type === 'approval') has['approval'] = true;
      if (type === 'attestation' && meta?.kind === 'backup_attestation') {
        has['backup_attestation'] = true;
      }
    }

    // Check each required item
    const items: MissingEvidenceItem[] = [];
    for (const r of required) {
      const satisfied = has[r] ?? false;
      items.push({
        requirement: r,
        satisfied,
        notes: satisfied ? 'present' : 'missing',
      });
    }

    const missing = items.filter((i) => !i.satisfied);
    const blockers: string[] = [];
    if (missing.length > 0) blockers.push('MISSING_REQUIRED_EVIDENCE');

    // Derive readiness flags from destination context
    const ctx = safeJson(String(decision.context_json ?? '{}'));
    const dest = String(ctx?.destination ?? 'internal');
    const actionJson = String(decision.action_json ?? '{}');

    const ok_to_deliver_external = dest === 'external_partner'
      ? missing.length === 0 : true;
    const ok_to_publish_public = dest === 'public_web'
      ? missing.length === 0 && Boolean(ctx?.approval_ticket_id) : true;
    const ok_to_mint = actionJson.includes('"mint.')
      ? missing.length === 0 : true;

    const reportBase = {
      schema: 'cortex.compliance_report.v1' as const,
      trace_id: traceId,
      generated_at_utc: new Date().toISOString(),
      decision_effect: effect,
      missing_count: missing.length,
      items,
      blockers,
      summary: {
        ok_to_deliver_external,
        ok_to_publish_public,
        ok_to_mint,
      },
    };

    const report_sha256 = sha256OfJson(reportBase);
    return { ...reportBase, report_sha256 };
  }

  // ── Internals ──

  private getRow(sql: string, ...params: unknown[]): unknown {
    try {
      return this.db.prepare(sql).get(...params) ?? null;
    } catch {
      return null;
    }
  }

  private getRows(sql: string, ...params: unknown[]): unknown[] {
    try {
      return this.db.prepare(sql).all(...params);
    } catch {
      return [];
    }
  }
}
