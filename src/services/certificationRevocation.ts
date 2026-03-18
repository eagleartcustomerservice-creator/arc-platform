/**
 * CertificationRevocationService
 *
 * Handles certificate revocation with full audit trail.
 * Extracted from the route layer so revocation logic can be tested
 * independently of the Fastify request/reply cycle.
 *
 * Responsibilities:
 * - Validate certificate exists and is not already revoked
 * - Write revoked_at / revoked_by / revocation_reason atomically
 * - Emit audit event via provided logger
 * - Optionally propagate revocation to blockchain (non-blocking)
 * - Expose a revokedList query for compliance dashboards
 */

import type { Database } from 'better-sqlite3';
import type { FastifyBaseLogger } from 'fastify';

// ── Types ────────────────────────────────────────────────────────────────────

export interface RevocationInput {
  certificate_id: string;
  operator_id: string;
  reason: string;
}

export interface RevocationResult {
  certificate_id: string;
  certificate_number: string;
  revoked_at: string;
  revoked_by: string;
  revocation_reason: string;
  blockchain_revoked: boolean;
  was_blockchain_anchored: boolean;
}

export interface RevocationRecord {
  certificate_id: string;
  certificate_number: string;
  master_id: string;
  revoked_at: string;
  revoked_by: string;
  revocation_reason: string;
  blockchain_tx_hash: string | null;
}

// ── Service ──────────────────────────────────────────────────────────────────

export class CertificationRevocationService {
  private readonly db: Database;
  private readonly logger: FastifyBaseLogger | Console;

  constructor(db: Database, logger?: FastifyBaseLogger | Console) {
    this.db = db;
    this.logger = logger ?? console;
  }

  /**
   * Get a certificate by ID. Returns null if not found.
   */
  getCertificateById(certificateId: string): {
    certificate_id: string;
    certificate_number: string;
    master_id: string;
    revoked_at: string | null;
    revoked_by: string | null;
    revocation_reason: string | null;
    blockchain_tx_hash: string | null;
    blockchain_anchored_at: string | null;
  } | null {
    return (this.db as any)
      .prepare(
        `SELECT certificate_id, certificate_number, master_id,
                revoked_at, revoked_by, revocation_reason,
                blockchain_tx_hash, blockchain_anchored_at
         FROM optical_certifications
         WHERE certificate_id = ?`,
      )
      .get(certificateId) ?? null;
  }

  /**
   * Revoke a certificate. Performs:
   * 1. Existence check
   * 2. Already-revoked guard
   * 3. Atomic DB update (revoked_at, revoked_by, revocation_reason)
   * 4. Returns RevocationResult — blockchain is attempted by the caller
   *    if contractService is available (not a concern of this service).
   *
   * @throws Error if certificate not found or already revoked
   */
  revoke(input: RevocationInput): RevocationResult {
    const { certificate_id, operator_id, reason } = input;

    if (!reason || reason.trim().length === 0) {
      throw new Error('Revocation reason is required');
    }

    const cert = this.getCertificateById(certificate_id);
    if (!cert) {
      throw new Error(`Certificate '${certificate_id}' not found`);
    }

    if (cert.revoked_at) {
      throw new Error(
        `Certificate '${certificate_id}' is already revoked (revoked_at: ${cert.revoked_at})`,
      );
    }

    const revokedAt = new Date().toISOString();

    (this.db as any)
      .prepare(
        `UPDATE optical_certifications
         SET revoked_at = ?,
             revoked_by = ?,
             revocation_reason = ?
         WHERE certificate_id = ?`,
      )
      .run(revokedAt, operator_id, reason.trim(), certificate_id);

    (this.logger as any).info?.(
      { certificate_id, revoked_by: operator_id, reason: reason.trim() },
      'Certificate revoked',
    );

    return {
      certificate_id,
      certificate_number: cert.certificate_number,
      revoked_at: revokedAt,
      revoked_by: operator_id,
      revocation_reason: reason.trim(),
      blockchain_revoked: false,        // set by caller after on-chain tx
      was_blockchain_anchored: Boolean(cert.blockchain_tx_hash),
    };
  }

  /**
   * Check whether a certificate is currently revoked.
   */
  isRevoked(certificateId: string): {
    is_revoked: boolean;
    revoked_at: string | null;
    revoked_by: string | null;
    revocation_reason: string | null;
  } {
    const row: any = (this.db as any)
      .prepare(
        `SELECT revoked_at, revoked_by, revocation_reason
         FROM optical_certifications
         WHERE certificate_id = ?`,
      )
      .get(certificateId);

    if (!row) {
      return { is_revoked: false, revoked_at: null, revoked_by: null, revocation_reason: null };
    }

    return {
      is_revoked: Boolean(row.revoked_at),
      revoked_at: row.revoked_at ?? null,
      revoked_by: row.revoked_by ?? null,
      revocation_reason: row.revocation_reason ?? null,
    };
  }

  /**
   * List all revoked certificates (compliance dashboard).
   * Ordered by revoked_at DESC.
   */
  listRevoked(opts: { limit?: number; offset?: number } = {}): RevocationRecord[] {
    const limit = Math.min(opts.limit ?? 50, 200);
    const offset = opts.offset ?? 0;

    return (this.db as any)
      .prepare(
        `SELECT certificate_id, certificate_number, master_id,
                revoked_at, revoked_by, revocation_reason,
                blockchain_tx_hash
         FROM optical_certifications
         WHERE revoked_at IS NOT NULL
         ORDER BY revoked_at DESC
         LIMIT ? OFFSET ?`,
      )
      .all(limit, offset) as RevocationRecord[];
  }

  /**
   * Count total revoked certificates (for pagination).
   */
  countRevoked(): number {
    const row: any = (this.db as any)
      .prepare(
        `SELECT COUNT(*) as n FROM optical_certifications WHERE revoked_at IS NOT NULL`,
      )
      .get();
    return row?.n ?? 0;
  }
}
