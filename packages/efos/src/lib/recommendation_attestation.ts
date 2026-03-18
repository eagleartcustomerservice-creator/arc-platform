/**
 * Recommendation Attestation — Deterministic Envelope Builder
 *
 * Produces a forensic snapshot of a recommendation at a point in time.
 * The envelope hashes inner objects separately, then hashes the envelope
 * itself to produce a single attestation hash (payload_sha256).
 *
 * Attestation contract (v1):
 *
 *   rec_sha256      = sha256Hex(recommendation_json)
 *   evidence_sha256 = sha256Hex(evidence_json)
 *   payload_json    = canonicalStringify({
 *                       schema_version: 1,
 *                       recommendation_id,
 *                       rec_sha256,
 *                       evidence_sha256,
 *                     })
 *   payload_sha256  = sha256Hex(payload_json)
 *
 * Deterministic: given the same recommendation_json + evidence_json,
 * the output is always identical — making UNIQUE(rec_id, payload_sha256)
 * an idempotency guard.
 */

import { randomUUID } from 'node:crypto';
import { canonicalStringify, sha256Hex } from './canonical_json.js';

export interface AttestationEnvelope {
  schema_version: number;
  recommendation_id: string;
  rec_sha256: string;
  evidence_sha256: string;
  payload_json: string;
  payload_sha256: string;
}

/**
 * Build a deterministic attestation envelope for the given recommendation.
 *
 * @param recommendation_id  The rec_<uuid> identifier
 * @param recommendation_json  Raw canonical JSON from the DB column
 * @param evidence_json  Raw canonical JSON from the DB column
 */
export function buildRecommendationAttestationEnvelope(
  recommendation_id: string,
  recommendation_json: string,
  evidence_json: string,
): AttestationEnvelope {
  const rec_sha256 = sha256Hex(recommendation_json);
  const evidence_sha256 = sha256Hex(evidence_json);

  const payload_json = canonicalStringify({
    schema_version: 1,
    recommendation_id,
    rec_sha256,
    evidence_sha256,
  });

  const payload_sha256 = sha256Hex(payload_json);

  return {
    schema_version: 1,
    recommendation_id,
    rec_sha256,
    evidence_sha256,
    payload_json,
    payload_sha256,
  };
}

/** Generate a prefixed attestation ID. */
export function newAttestationId(): string {
  return `att_${randomUUID()}`;
}
