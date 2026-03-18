import type { Database } from 'better-sqlite3';

/**
 * Unfreeze Proof Gate — policy constants (v1)
 *
 * Before an operator can unfreeze a transport binding, they must produce
 * documented proof within the freshness window. Accepted proof kinds are
 * evidence records attached to the freeze incident (or directly to the scope).
 */

export const PROOF_WINDOW_HOURS = 24;

export const ACCEPTED_PROOF_KINDS = new Set([
  'efos_test_print_manifest',      // produced by EFOS test print flow
  'cms_verify_bundle',             // from CMS verify bundle export/upload
  'calibration_approval_bundle',   // calibration attestation within validity window
]);

export interface ProofSearchArgs {
  scope_type: 'printer' | 'queue';
  scope_id: string;
  incident_id?: string | null;
  window_hours?: number;
  accepted_kinds?: Set<string>;
}

export interface ProofFound {
  ok: true;
  proof: {
    evidence_id: string;
    evidence_type: string;
    evidence_sha256: string;
    created_at: string;
  };
  source: 'incident' | 'scope';
}

export interface ProofMissing {
  ok: false;
  reason: 'proof.not_found';
  since: string;
  incident_id: string | null;
  accepted_kinds: string[];
}

export type ProofResult = ProofFound | ProofMissing;

/**
 * Search for recent proof evidence that qualifies for unfreeze.
 *
 * Search order:
 *   1. Evidence on the freeze incident (ops_incident_evidence)
 *   2. Evidence on the scope itself (ops_incident_evidence via subject_id match)
 *
 * Returns the most recent matching proof or a structured "not found" result.
 */
export function findRecentUnfreezeProof(db: Database, args: ProofSearchArgs): ProofResult {
  const windowHours = args.window_hours ?? PROOF_WINDOW_HOURS;
  const accepted = args.accepted_kinds ?? ACCEPTED_PROOF_KINDS;
  const since = new Date(Date.now() - windowHours * 3600 * 1000).toISOString();
  const kinds = Array.from(accepted);

  // ── Search 1: Evidence linked to the freeze incident ──
  if (args.incident_id) {
    const placeholders = kinds.map(() => '?').join(',');
    try {
      const row = db.prepare(`
        SELECT id AS evidence_id, evidence_type, evidence_sha256, created_at
        FROM ops_incident_evidence
        WHERE incident_id = ?
          AND evidence_type IN (${placeholders})
          AND created_at >= ?
        ORDER BY created_at DESC
        LIMIT 1
      `).get(args.incident_id, ...kinds, since) as ProofFound['proof'] | undefined;

      if (row) {
        return { ok: true, proof: row, source: 'incident' };
      }
    } catch {
      // Table may not exist
    }
  }

  // ── Search 2: Evidence on any incident for this scope ──
  try {
    const placeholders = kinds.map(() => '?').join(',');
    const scopeSubjectType = args.scope_type === 'printer' ? 'scope_printer' : 'scope_queue';

    const row = db.prepare(`
      SELECT ie.id AS evidence_id, ie.evidence_type, ie.evidence_sha256, ie.created_at
      FROM ops_incident_evidence ie
      JOIN ops_incidents i ON i.id = ie.incident_id
      WHERE i.subject_type = ? AND i.subject_id = ?
        AND ie.evidence_type IN (${placeholders})
        AND ie.created_at >= ?
      ORDER BY ie.created_at DESC
      LIMIT 1
    `).get(scopeSubjectType, args.scope_id, ...kinds, since) as ProofFound['proof'] | undefined;

    if (row) {
      return { ok: true, proof: row, source: 'scope' };
    }
  } catch {
    // Tables may not exist
  }

  return {
    ok: false,
    reason: 'proof.not_found',
    since,
    incident_id: args.incident_id ?? null,
    accepted_kinds: kinds,
  };
}
