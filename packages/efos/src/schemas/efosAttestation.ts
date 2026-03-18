/**
 * EFOS Anchor Attestation — JSON Schemas for route validation
 */

// ── GET /attestation ─────────────────────────────────────────────

export const getAttestationParamsSchema = {
  $id: 'GetAttestationParams',
  type: 'object',
  required: ['job_id'],
  additionalProperties: false,
  properties: {
    job_id: { type: 'string', minLength: 4, maxLength: 128 },
  },
} as const;

export const getAttestationResponseSchema = {
  $id: 'GetAttestationResponse',
  type: 'object',
  required: ['ok', 'job_id', 'attestation'],
  additionalProperties: false,
  properties: {
    ok: { type: 'boolean', enum: [true] },
    job_id: { type: 'string' },
    attestation: {
      type: ['object', 'null'],
      properties: {
        attestation_id: { type: 'string' },
        attestation_version: { type: 'string' },
        attestation_hash: { type: 'string', pattern: '^[a-f0-9]{64}$' },
        attestation_json: { type: 'string' },
        attested_at: { type: 'string' },
        commitments: {
          type: 'object',
          properties: {
            merkle_root_sha256: { type: 'string' },
            manifest_hash: { type: 'string' },
            transport_options_hash: { type: 'string' },
          },
        },
        engine: {
          type: 'object',
          properties: {
            engine_build_id: { type: ['string', 'null'] },
            engine_git_sha: { type: ['string', 'null'] },
          },
        },
        manifest_signature: {
          type: 'object',
          properties: {
            alg: { type: ['string', 'null'] },
            signature_b64: { type: ['string', 'null'] },
            pubkey_id: { type: ['string', 'null'] },
          },
        },
        signature: {
          type: 'object',
          properties: {
            alg: { type: 'string' },
            signature_b64: { type: 'string' },
            pubkey_id: { type: 'string' },
            pubkey_pem: { type: ['string', 'null'] },
          },
        },
        chain: {
          type: ['object', 'null'],
          properties: {
            chain: { type: ['string', 'null'] },
            chain_network: { type: ['string', 'null'] },
            chain_tx_hash: { type: ['string', 'null'] },
            chain_anchor_type: { type: ['string', 'null'] },
            anchored_at: { type: ['string', 'null'] },
          },
        },
      },
    },
  },
} as const;

// ── POST /attestation/anchor ─────────────────────────────────────

export const postAnchorParamsSchema = {
  $id: 'PostAnchorParams',
  type: 'object',
  required: ['job_id'],
  additionalProperties: false,
  properties: {
    job_id: { type: 'string', minLength: 4, maxLength: 128 },
  },
} as const;

export const postAnchorBodySchema = {
  $id: 'PostAnchorBody',
  type: 'object',
  required: ['chain', 'chain_network', 'chain_tx_hash', 'chain_anchor_type'],
  additionalProperties: false,
  properties: {
    chain: { type: 'string', minLength: 1, maxLength: 64 },
    chain_network: { type: 'string', minLength: 1, maxLength: 64 },
    chain_tx_hash: { type: 'string', minLength: 1, maxLength: 256 },
    chain_anchor_type: { type: 'string', minLength: 1, maxLength: 64 },
  },
} as const;

export const postAnchorResponseSchema = {
  $id: 'PostAnchorResponse',
  type: 'object',
  required: ['ok', 'job_id', 'attestation_id', 'anchored_at'],
  additionalProperties: false,
  properties: {
    ok: { type: 'boolean', enum: [true] },
    job_id: { type: 'string' },
    attestation_id: { type: 'string' },
    anchored_at: { type: 'string' },
    idempotent: { type: 'boolean' },
    chain_anchor_hash: { type: 'string', pattern: '^[a-f0-9]{64}$' },
  },
} as const;

// ── GET /attestation/verify ──────────────────────────────────────

export const verifyAttestationParamsSchema = {
  $id: 'VerifyAttestationParams',
  type: 'object',
  required: ['job_id'],
  additionalProperties: false,
  properties: {
    job_id: { type: 'string', minLength: 4, maxLength: 128 },
  },
} as const;

export const verifyAttestationResponseSchema = {
  $id: 'VerifyAttestationResponse',
  type: 'object',
  required: ['ok', 'verified', 'reasons'],
  additionalProperties: false,
  properties: {
    ok: { type: 'boolean', enum: [true] },
    verified: { type: 'boolean' },
    reasons: { type: 'array', items: { type: 'string' } },
    attestation: {
      type: ['object', 'null'],
      properties: {
        attestation_id: { type: 'string' },
        attestation_hash: { type: 'string' },
        computed_attestation_hash: { type: 'string' },
        signature_verified: { type: ['boolean', 'null'] },
      },
    },
    manifest: {
      type: ['object', 'null'],
      properties: {
        manifest_hash: { type: ['string', 'null'] },
        signature_verified: { type: ['boolean', 'null'] },
      },
    },
  },
} as const;

// ── POST /attestation/rotate ──────────────────────────────────────

export const postRotateParamsSchema = {
  $id: 'PostRotateParams',
  type: 'object',
  required: ['job_id'],
  additionalProperties: false,
  properties: {
    job_id: { type: 'string', minLength: 4, maxLength: 128 },
  },
} as const;

export const postRotateResponseSchema = {
  $id: 'PostRotateResponse',
  type: 'object',
  required: ['ok', 'job_id', 'attestation_id', 'attestation_hash', 'attested_at', 'previous_attestation_id'],
  additionalProperties: false,
  properties: {
    ok: { type: 'boolean', enum: [true] },
    job_id: { type: 'string' },
    attestation_id: { type: 'string' },
    attestation_hash: { type: 'string', pattern: '^[a-f0-9]{64}$' },
    attested_at: { type: 'string' },
    previous_attestation_id: { type: 'string' },
  },
} as const;
