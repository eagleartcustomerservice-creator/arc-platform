/**
 * Recommendation Verification Write — Insert immutable audit rows.
 *
 * Every verification (single or bulk) writes an append-only row
 * recording the stored vs expected hashes and match result.
 */

import { randomUUID } from 'node:crypto';
import type { Database } from 'better-sqlite3';

function nowIso(): string {
  return new Date().toISOString();
}

function newVerificationId(): string {
  return `rcv_${randomUUID()}`;
}

export interface VerificationRow {
  recommendation_id: string;
  attestation_id: string;

  stored_payload_sha256: string;
  stored_rec_sha256: string;
  stored_evidence_sha256: string;

  expected_payload_sha256: string;
  expected_rec_sha256: string;
  expected_evidence_sha256: string;

  matches: 0 | 1;
  verifier: string;
  incident_id?: string | null;
}

/**
 * Insert a verification audit row.  Returns the verified_at timestamp.
 */
export function insertRecVerification(
  db: Database,
  v: VerificationRow,
): string {
  const t = nowIso();
  const verification_id = newVerificationId();

  db.prepare(
    `INSERT INTO efos_recommendation_attestation_verifications
       (verification_id, recommendation_id, attestation_id,
        stored_payload_sha256, stored_rec_sha256, stored_evidence_sha256,
        expected_payload_sha256, expected_rec_sha256, expected_evidence_sha256,
        matches, verifier, incident_id, verified_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    verification_id,
    v.recommendation_id,
    v.attestation_id,
    v.stored_payload_sha256,
    v.stored_rec_sha256,
    v.stored_evidence_sha256,
    v.expected_payload_sha256,
    v.expected_rec_sha256,
    v.expected_evidence_sha256,
    v.matches,
    v.verifier,
    v.incident_id ?? null,
    t,
  );

  return t;
}
