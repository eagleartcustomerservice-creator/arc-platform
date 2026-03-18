/**
 * Cortex Evidence Linker — automatic evidence extraction and linking.
 *
 * Turns tool outputs (hashes, bundle manifests, contracts, certificates,
 * approval tickets) into hash-addressed evidence objects and links them
 * to the trace + decision + invocation so every Cortex run ends with
 * a defensible proof packet.
 *
 * Process chain:
 *   Tool Output → Evidence Normalize → Evidence Store → Link to Trace/Decision/Invocation → Proof Packet
 *
 * Uses sync better-sqlite3 matching the existing codebase pattern.
 * All writes are best-effort (table may not exist during early bootstrap).
 */

import { createHash, randomUUID } from 'node:crypto';
import type { Database } from 'better-sqlite3';
import type { Obligation } from './types.js';

export type EvidenceType =
  | 'hash'
  | 'bundle'
  | 'contract'
  | 'certificate'
  | 'delivery'
  | 'approval'
  | 'attestation'
  | 'report'
  | 'manifest'
  | 'proof_bundle';

export interface EvidenceRecord {
  evidence_id: string;
  evidence_type: EvidenceType;
  sha256: string;
  object_key?: string | null;
  media_type?: string | null;
  size_bytes?: number | null;
  metadata_json: Record<string, unknown>;
}

// ── Helpers ──

function sha256OfJson(obj: unknown): string {
  return createHash('sha256').update(JSON.stringify(obj)).digest('hex');
}

// ── Evidence Linker ──

export class CortexEvidenceLinker {
  constructor(private readonly db: Database) {}

  // ── Public API ──

  /**
   * Insert evidence if not already present (deduped on SHA-256).
   * Returns the evidence_id (existing or new).
   */
  upsertEvidence(e: Omit<EvidenceRecord, 'evidence_id'>): string {
    const existing = this.findEvidenceBySha256(e.sha256);
    if (existing) return existing;

    const evidence_id = `evi_${randomUUID()}`;
    try {
      this.db.prepare(`
        INSERT INTO cortex_evidence (
          evidence_id, created_at_utc, evidence_type, sha256,
          object_key, media_type, size_bytes, metadata_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        evidence_id,
        new Date().toISOString(),
        e.evidence_type,
        e.sha256,
        e.object_key ?? null,
        e.media_type ?? null,
        e.size_bytes ?? null,
        JSON.stringify(e.metadata_json ?? {}),
      );
    } catch {
      // Table may not exist yet
    }
    return evidence_id;
  }

  /**
   * Create a link between evidence and a trace/decision/invocation.
   */
  linkEvidence(params: {
    trace_id: string;
    evidence_id: string;
    role: 'required' | 'produced' | 'attached' | 'consumed';
    decision_id?: string;
    invocation_id?: string;
    note?: string;
  }): void {
    const link_id = `lnk_${randomUUID()}`;
    try {
      this.db.prepare(`
        INSERT INTO cortex_evidence_links (
          link_id, trace_id, decision_id, invocation_id,
          evidence_id, role, note, created_at_utc
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        link_id,
        params.trace_id,
        params.decision_id ?? null,
        params.invocation_id ?? null,
        params.evidence_id,
        params.role,
        params.note ?? null,
        new Date().toISOString(),
      );
    } catch {
      // Table may not exist yet
    }
  }

  /**
   * Convenience: upsert evidence + link in one call.
   * Returns the evidence_id.
   */
  attach(params: {
    trace_id: string;
    decision_id?: string;
    invocation_id?: string;
    role: 'required' | 'produced' | 'attached' | 'consumed';
    evidence_type: EvidenceType;
    sha256: string;
    object_key?: string;
    media_type?: string;
    size_bytes?: number;
    metadata?: Record<string, unknown>;
    note?: string;
  }): string {
    const evidence_id = this.upsertEvidence({
      evidence_type: params.evidence_type,
      sha256: params.sha256,
      object_key: params.object_key ?? null,
      media_type: params.media_type ?? null,
      size_bytes: params.size_bytes ?? null,
      metadata_json: params.metadata ?? {},
    });

    this.linkEvidence({
      trace_id: params.trace_id,
      decision_id: params.decision_id,
      invocation_id: params.invocation_id,
      evidence_id,
      role: params.role,
      note: params.note,
    });

    return evidence_id;
  }

  // ── Evidence extraction from tool outputs ──

  /**
   * Extract evidence from a tool invocation output using deterministic rules.
   * Called after audit.writeInvocation() so the invocation_id exists.
   *
   * Supports both naming conventions:
   *   - arccore.*    (buildV1ToolSpecs / original workflow)
   *   - arc.*.v1     (TOOLS_V1 bootstrap / external workflow)
   */
  extractAndLinkFromInvocation(args: {
    trace_id: string;
    decision_id?: string;
    invocation_id: string;
    tool_id: string;
    output: Record<string, unknown>;
  }): void {
    const { trace_id, decision_id, invocation_id, tool_id, output } = args;
    if (!output) return;

    const base = { trace_id, decision_id, invocation_id, role: 'produced' as const };
    const is = (...ids: string[]) => ids.includes(tool_id);

    // 1. Hash computation evidence
    if (is('arccore.asset.ingest.compute_hashes', 'arc.asset.ingest.compute_hashes.v1') && output.sha256) {
      this.attach({
        ...base,
        evidence_type: 'hash',
        sha256: String(output.sha256),
        metadata: { algo: 'sha256', source: tool_id },
        note: 'Asset content hash',
      });
    }

    // 2. Derivative bundle hash evidence
    if (is('arccore.derivative.bundle.hash', 'arc.derivative.bundle.hash.v1') && output.bundle_sha256) {
      this.attach({
        ...base,
        evidence_type: 'bundle',
        sha256: String(output.bundle_sha256),
        metadata: { bundle_id: output.bundle_id, source: tool_id },
        note: 'Derivative bundle hash',
      });
    }

    // 3. Certification evidence
    if (is('arccore.asset.certification.issue', 'arc.asset.certification.issue.v1') && output.certificate_id) {
      const stable = sha256OfJson({ tool_id, certificate_id: output.certificate_id });
      this.attach({
        ...base,
        evidence_type: 'certificate',
        sha256: stable,
        metadata: { certificate_id: output.certificate_id, source: tool_id },
        note: 'Chroma certification issued',
      });
    }

    // 4. Contract pack evidence
    if (is('arccore.license.contract.generate', 'arc.license.contract.generate.v1') && output.contract_id) {
      const stable = sha256OfJson({
        tool_id,
        contract_id: output.contract_id,
        object_key: output.contract_object_key,
      });
      this.attach({
        ...base,
        evidence_type: 'contract',
        sha256: stable,
        object_key: output.contract_object_key as string | undefined,
        media_type: 'application/pdf',
        metadata: { contract_id: output.contract_id, source: tool_id },
        note: 'License contract pack generated',
      });
    }

    // 5. Delivery package evidence (manifest hash is first-class)
    if (is('arccore.license.delivery.package', 'arc.license.delivery.package.v1') && output.delivery_manifest_hash) {
      this.attach({
        ...base,
        evidence_type: 'delivery',
        sha256: String(output.delivery_manifest_hash),
        object_key: output.delivery_object_key as string | undefined,
        media_type: 'application/json',
        metadata: { delivery_id: output.delivery_id, source: tool_id },
        note: 'Governed delivery package manifest',
      });
    }

    // 6. Provenance anchor evidence
    if (is('arccore.mint.anchor.provenance', 'arc.mint.anchor.provenance.v1') && output.anchor_id) {
      const stable = sha256OfJson({
        tool_id,
        anchor_id: output.anchor_id,
        anchor_ref: output.anchor_ref,
      });
      this.attach({
        ...base,
        evidence_type: 'attestation',
        sha256: stable,
        metadata: {
          anchor_id: output.anchor_id,
          anchor_ref: output.anchor_ref,
          source: tool_id,
        },
        note: 'Provenance anchored',
      });
    }

    // 7. Mint certificate evidence
    if (is('arccore.mint.certificate.issue', 'arc.mint.certificate.issue.v1') && output.certificate_id) {
      const stable = sha256OfJson({ tool_id, certificate_id: output.certificate_id });
      this.attach({
        ...base,
        evidence_type: 'certificate',
        sha256: stable,
        metadata: { certificate_id: output.certificate_id, source: tool_id },
        note: 'Mint certificate issued',
      });
    }

    // 8. Watermark output evidence (DeliveryGuard-injected step)
    if (is('arccore.derivative.watermark.apply', 'arc.derivative.watermark.apply.v1') && output.new_output_hash) {
      this.attach({
        ...base,
        evidence_type: 'hash',
        sha256: String(output.new_output_hash),
        metadata: { output_id: output.output_id, source: tool_id },
        note: 'Watermark applied — output hash',
      });
    }

    // 9. Downsample output evidence (DeliveryGuard-injected step)
    if (is('arccore.derivative.downsample.apply', 'arc.derivative.downsample.apply.v1') && output.new_output_hash) {
      this.attach({
        ...base,
        evidence_type: 'hash',
        sha256: String(output.new_output_hash),
        metadata: { output_id: output.output_id, source: tool_id },
        note: 'Downsample applied — output hash',
      });
    }
  }

  /**
   * Declare required evidence from obligations so the trace records
   * what evidence is expected (for gap analysis / compliance reporting).
   */
  declareRequiredEvidence(args: {
    trace_id: string;
    decision_id: string;
    obligations: Obligation[];
  }): void {
    const { trace_id, decision_id, obligations } = args;

    for (const o of obligations) {
      if (o.type !== 'evidence') continue;
      const required = (o.params?.required as string[] | undefined) ?? [];
      for (const r of required) {
        const stable = sha256OfJson({ required: r, trace_id });
        this.attach({
          trace_id,
          decision_id,
          role: 'required',
          evidence_type: 'manifest',
          sha256: stable,
          metadata: { required: r },
          note: `Required evidence: ${r}`,
        });
      }
    }
  }

  // ── Proof packet ──

  /**
   * Generate a defensible proof packet for a trace.
   *
   * Collects trace + decisions + invocations + evidence links + evidence
   * into a single manifest whose SHA-256 is itself recorded as evidence.
   */
  generateProofPacket(traceId: string): { manifest: Record<string, unknown>; manifest_sha256: string } {
    const trace = this.getRow(
      `SELECT * FROM cortex_traces WHERE trace_id = ?`, traceId,
    );
    const decisions = this.getRows(
      `SELECT * FROM cortex_policy_decisions WHERE trace_id = ? ORDER BY created_at`, traceId,
    );
    const invocations = this.getRows(
      `SELECT * FROM cortex_tool_invocations WHERE trace_id = ? ORDER BY invoked_at_utc`, traceId,
    );
    const links = this.getRows(
      `SELECT * FROM cortex_evidence_links WHERE trace_id = ?`, traceId,
    );
    const evidence = this.getRows(
      `SELECT e.* FROM cortex_evidence e
       JOIN cortex_evidence_links l ON l.evidence_id = e.evidence_id
       WHERE l.trace_id = ?`, traceId,
    );

    const manifest: Record<string, unknown> = {
      schema: 'cortex.proof_packet.v1',
      generated_at_utc: new Date().toISOString(),
      trace,
      decisions,
      invocations,
      evidence_links: links,
      evidence,
    };

    const manifest_sha256 = sha256OfJson(manifest);

    // Store the proof packet itself as evidence
    this.attach({
      trace_id: traceId,
      role: 'produced',
      evidence_type: 'proof_bundle',
      sha256: manifest_sha256,
      media_type: 'application/json',
      metadata: { schema: 'cortex.proof_packet.v1' },
      note: 'Proof packet manifest',
    });

    return { manifest, manifest_sha256 };
  }

  // ── Query helpers ──

  /**
   * Get all evidence linked to a trace.
   */
  getEvidenceByTrace(traceId: string): unknown[] {
    return this.getRows(
      `SELECT e.*, l.role, l.note, l.invocation_id, l.decision_id
       FROM cortex_evidence e
       JOIN cortex_evidence_links l ON l.evidence_id = e.evidence_id
       WHERE l.trace_id = ?
       ORDER BY e.created_at_utc`, traceId,
    );
  }

  /**
   * Check whether all required evidence has a matching produced entry.
   * Returns { complete, missing[] } for compliance verification.
   */
  verifyEvidenceCompleteness(traceId: string): { complete: boolean; missing: string[] } {
    const required = this.getRows(
      `SELECT e.metadata_json FROM cortex_evidence e
       JOIN cortex_evidence_links l ON l.evidence_id = e.evidence_id
       WHERE l.trace_id = ? AND l.role = 'required'`, traceId,
    );
    const produced = this.getRows(
      `SELECT e.metadata_json FROM cortex_evidence e
       JOIN cortex_evidence_links l ON l.evidence_id = e.evidence_id
       WHERE l.trace_id = ? AND l.role = 'produced'`, traceId,
    );

    const producedSet = new Set<string>();
    for (const row of produced) {
      try {
        const meta = JSON.parse(String((row as Record<string, unknown>).metadata_json ?? '{}'));
        if (meta.source) producedSet.add(String(meta.source));
        if (meta.certificate_id) producedSet.add(`certificate:${meta.certificate_id}`);
        if (meta.required) producedSet.add(String(meta.required));
      } catch { /* skip */ }
    }

    const missing: string[] = [];
    for (const row of required) {
      try {
        const meta = JSON.parse(String((row as Record<string, unknown>).metadata_json ?? '{}'));
        if (meta.required && !producedSet.has(String(meta.required))) {
          missing.push(String(meta.required));
        }
      } catch { /* skip */ }
    }

    return { complete: missing.length === 0, missing };
  }

  // ── Internals ──

  private findEvidenceBySha256(sha256: string): string | null {
    try {
      const row = this.db.prepare(
        `SELECT evidence_id FROM cortex_evidence WHERE sha256 = ?`,
      ).get(sha256) as { evidence_id: string } | undefined;
      return row?.evidence_id ?? null;
    } catch {
      return null;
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
