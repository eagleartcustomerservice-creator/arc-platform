/**
 * Cortex Chain Anchorer — tamper-evident audit hash chain + optional external anchoring.
 *
 * Builds the cortex_audit_chain by computing:
 *   payload_sha256  = SHA-256 of (trace + decision + invocations + evidence summary)
 *   chain_sha256    = SHA-256 of (prev_chain_id : prev_chain_sha256 : payload_sha256)
 *
 * Optionally hands off the proof hash to an external anchor client
 * (e.g. provenance anchor tool, blockchain, or internal hash registry).
 *
 * Process chain:
 *   Proof Packet Hash → Payload Digest → Chain Link → External Anchor (optional)
 *
 * Uses sync better-sqlite3 matching the existing codebase pattern.
 */

import { createHash, randomUUID } from 'node:crypto';
import type { Database } from 'better-sqlite3';

// ── Types ──

export interface ChainAppendResult {
  chain_id: string;
  prev_chain_id: string | null;
  payload_sha256: string;
  chain_sha256: string;
  anchor?: { anchor_id: string; anchor_ref: string };
}

/**
 * Optional external anchor client.
 * Implement by calling your registered provenance anchor tool
 * or a dedicated hash registry service.
 */
export interface ExternalAnchorClient {
  anchorProof(params: {
    trace_id: string;
    proof_sha256: string;
  }): { anchor_id: string; anchor_ref: string };
}

// ── Helpers ──

function sha256(input: string): string {
  return createHash('sha256').update(input).digest('hex');
}

function sha256OfJson(obj: unknown): string {
  return sha256(JSON.stringify(obj));
}

// ── Chain Anchorer ──

export class CortexChainAnchorer {
  constructor(
    private readonly db: Database,
    private readonly externalAnchor?: ExternalAnchorClient,
  ) {}

  /**
   * Append a tamper-evident chain record for a trace.
   *
   * Call after generating proof packet hash (and optionally compliance report hash).
   * The chain hash ties each record to its predecessor, forming an append-only
   * tamper-evident sequence across all Cortex runs.
   */
  appendForTrace(
    traceId: string,
    proofSha256: string,
    extras?: Record<string, unknown>,
  ): ChainAppendResult {
    const trace = this.getRow(
      `SELECT * FROM cortex_traces WHERE trace_id = ?`, traceId,
    ) as Record<string, unknown> | null;

    if (!trace) {
      throw new Error(`CORTEX_TRACE_NOT_FOUND:${traceId}`);
    }

    const decision = this.getRow(
      `SELECT * FROM cortex_policy_decisions WHERE trace_id = ? ORDER BY created_at DESC LIMIT 1`,
      traceId,
    ) as Record<string, unknown> | null;

    const invocations = this.getRows(
      `SELECT tool_id, status, output_hash, error_code
       FROM cortex_tool_invocations WHERE trace_id = ?
       ORDER BY invoked_at_utc`,
      traceId,
    ) as { tool_id: string; status: string; output_hash: string | null; error_code: string | null }[];

    const evidence = this.getRows(
      `SELECT e.evidence_type, e.sha256
       FROM cortex_evidence_links l
       JOIN cortex_evidence e ON e.evidence_id = l.evidence_id
       WHERE l.trace_id = ?
       ORDER BY e.evidence_type, e.sha256`,
      traceId,
    ) as { evidence_type: string; sha256: string }[];

    // Payload digest: minimal but meaningful, stable ordering
    const payload = {
      schema: 'cortex.audit_chain_payload.v1',
      trace_id: traceId,
      trace_created_at_utc: trace.created_at_utc,
      principal_id: trace.principal_id,
      decision_effect: decision?.outcome ?? decision?.effect ?? null,
      proof_sha256: proofSha256,
      invocations: invocations.map((i) => ({
        tool_id: i.tool_id,
        status: i.status,
        output_hash: i.output_hash ?? null,
        error_code: i.error_code ?? null,
      })),
      evidence: evidence.map((e) => ({
        type: e.evidence_type,
        sha256: e.sha256,
      })),
      extras: extras ?? {},
    };

    const payload_sha256 = sha256OfJson(payload);

    // Get previous chain head
    const prev = this.getRow(
      `SELECT chain_id, chain_sha256 FROM cortex_audit_chain ORDER BY created_at_utc DESC LIMIT 1`,
    ) as { chain_id: string; chain_sha256: string } | null;

    const prev_chain_id = prev?.chain_id ?? null;
    const prev_chain_sha256 = prev?.chain_sha256 ?? '';

    // Chain hash ties to previous hash
    const chain_sha256 = sha256(
      `${prev_chain_id ?? ''}:${prev_chain_sha256}:${payload_sha256}`,
    );

    const chain_id = `chn_${randomUUID()}`;
    const now = new Date().toISOString();

    try {
      this.db.prepare(`
        INSERT INTO cortex_audit_chain (
          chain_id, created_at_utc, trace_id, prev_chain_id,
          payload_sha256, chain_sha256
        ) VALUES (?, ?, ?, ?, ?, ?)
      `).run(chain_id, now, traceId, prev_chain_id, payload_sha256, chain_sha256);
    } catch {
      // Table may not exist yet
    }

    const result: ChainAppendResult = {
      chain_id,
      prev_chain_id,
      payload_sha256,
      chain_sha256,
    };

    // Optional external anchoring (blockchain, provenance service, etc.)
    if (this.externalAnchor) {
      try {
        const anchored = this.externalAnchor.anchorProof({
          trace_id: traceId,
          proof_sha256: proofSha256,
        });
        result.anchor = anchored;

        // Store anchor as attestation evidence
        const anchorSha = sha256OfJson({
          trace_id: traceId,
          ...anchored,
          proof_sha256: proofSha256,
        });
        this.storeAnchorEvidence(traceId, anchorSha, anchored, proofSha256);
      } catch {
        // External anchor is best-effort
      }
    }

    return result;
  }

  /**
   * Verify the integrity of the audit chain.
   *
   * Walks the chain from most recent to oldest, re-computing each
   * chain_sha256 and verifying it matches the stored value.
   * Returns { valid, entries_checked, first_invalid_id }.
   */
  verifyChainIntegrity(limit = 100): {
    valid: boolean;
    entries_checked: number;
    first_invalid_id: string | null;
  } {
    const rows = this.getRows(
      `SELECT chain_id, prev_chain_id, payload_sha256, chain_sha256
       FROM cortex_audit_chain ORDER BY created_at_utc DESC LIMIT ?`,
      limit,
    ) as {
      chain_id: string;
      prev_chain_id: string | null;
      payload_sha256: string;
      chain_sha256: string;
    }[];

    // Build lookup for prev chain hash
    const hashById = new Map<string, string>();
    for (const r of rows) {
      hashById.set(r.chain_id, r.chain_sha256);
    }

    let entries_checked = 0;
    for (const row of rows) {
      entries_checked++;
      const prevHash = row.prev_chain_id
        ? (hashById.get(row.prev_chain_id) ?? '')
        : '';
      const expected = sha256(
        `${row.prev_chain_id ?? ''}:${prevHash}:${row.payload_sha256}`,
      );
      if (expected !== row.chain_sha256) {
        return { valid: false, entries_checked, first_invalid_id: row.chain_id };
      }
    }

    return { valid: true, entries_checked, first_invalid_id: null };
  }

  /**
   * Get the latest chain head.
   */
  getChainHead(): ChainAppendResult | null {
    const row = this.getRow(
      `SELECT chain_id, prev_chain_id, payload_sha256, chain_sha256
       FROM cortex_audit_chain ORDER BY created_at_utc DESC LIMIT 1`,
    ) as ChainAppendResult | null;
    return row ?? null;
  }

  // ── Internals ──

  private storeAnchorEvidence(
    traceId: string,
    anchorSha: string,
    anchored: { anchor_id: string; anchor_ref: string },
    proofSha256: string,
  ): void {
    const evidenceId = `evi_${randomUUID()}`;
    try {
      // Upsert evidence (dedup on sha256)
      this.db.prepare(`
        INSERT OR IGNORE INTO cortex_evidence (
          evidence_id, created_at_utc, evidence_type, sha256,
          object_key, media_type, size_bytes, metadata_json
        ) VALUES (?, ?, 'attestation', ?, NULL, 'application/json', NULL, ?)
      `).run(
        evidenceId,
        new Date().toISOString(),
        anchorSha,
        JSON.stringify({
          kind: 'external_anchor',
          ...anchored,
          proof_sha256: proofSha256,
        }),
      );

      // Link to trace
      this.db.prepare(`
        INSERT INTO cortex_evidence_links (
          link_id, trace_id, decision_id, invocation_id,
          evidence_id, role, note, created_at_utc
        ) VALUES (?, ?, NULL, NULL, ?, 'produced', 'External anchor attestation', ?)
      `).run(
        `lnk_${randomUUID()}`,
        traceId,
        evidenceId,
        new Date().toISOString(),
      );
    } catch {
      // Best-effort
    }
  }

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
