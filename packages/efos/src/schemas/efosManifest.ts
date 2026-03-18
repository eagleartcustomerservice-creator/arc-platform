/**
 * EFOS Print Manifest — JSON Schemas for route validation
 */

export const getJobManifestParamsSchema = {
  $id: 'GetJobManifestParams',
  type: 'object',
  required: ['job_id'],
  additionalProperties: false,
  properties: {
    job_id: { type: 'string', minLength: 4, maxLength: 128 },
  },
} as const;

export const getJobManifestResponseSchema = {
  $id: 'GetJobManifestResponse',
  type: 'object',
  required: [
    'ok',
    'job_id',
    'manifest_id',
    'manifest_hash',
    'manifest_json',
    'merkle_root_sha256',
    'pdf_sha256',
    'transport_options_hash',
    'signature',
    'finalized_at',
  ],
  additionalProperties: false,
  properties: {
    ok: { type: 'boolean', enum: [true] },
    job_id: { type: 'string' },
    manifest_id: { type: 'string' },
    manifest_hash: { type: 'string', pattern: '^[a-f0-9]{64}$' },
    // Canonical JSON string (not parsed) — avoids reformat drift
    manifest_json: { type: 'string' },
    merkle_root_sha256: { type: 'string', pattern: '^[a-f0-9]{64}$' },
    pdf_sha256: { type: 'string', pattern: '^[a-f0-9]{64}$' },
    transport_options_hash: { type: 'string', pattern: '^[a-f0-9]{64}$' },
    // Stage 5: Governance gate fields
    transport_plan_hash: { type: ['string', 'null'] },
    lp_args_json: { type: ['string', 'null'] },
    engine_build_id: { type: ['string', 'null'] },
    engine_git_sha: { type: ['string', 'null'] },
    // Stage 6: Cryptographic attestation
    signature: {
      type: 'object',
      required: ['alg', 'signature_b64', 'pubkey_id', 'signed_at', 'pubkey_pem'],
      additionalProperties: false,
      properties: {
        alg: { type: ['string', 'null'] },
        signature_b64: { type: ['string', 'null'] },
        pubkey_id: { type: ['string', 'null'] },
        signed_at: { type: ['string', 'null'] },
        pubkey_pem: { type: ['string', 'null'] },
      },
    },
    finalized_at: { type: 'string' },
  },
} as const;

// ── Verify Endpoint Schemas ─────────────────────────────────────

export const verifyManifestParamsSchema = {
  $id: 'VerifyManifestParams',
  type: 'object',
  required: ['job_id'],
  additionalProperties: false,
  properties: {
    job_id: { type: 'string', minLength: 4, maxLength: 128 },
  },
} as const;

export const verifyManifestResponseSchema = {
  $id: 'VerifyManifestResponse',
  type: 'object',
  required: ['ok', 'verified', 'reasons'],
  additionalProperties: false,
  properties: {
    ok: { type: 'boolean', enum: [true] },
    verified: { type: 'boolean' },
    reasons: { type: 'array', items: { type: 'string' } },
    stored_manifest_hash: { type: ['string', 'null'] },
    computed_manifest_hash: { type: ['string', 'null'] },
    signature: {
      type: 'object',
      additionalProperties: false,
      properties: {
        alg: { type: ['string', 'null'] },
        signature_b64: { type: ['string', 'null'] },
        pubkey_id: { type: ['string', 'null'] },
        verified: { type: ['boolean', 'null'] },
      },
    },
  },
} as const;
