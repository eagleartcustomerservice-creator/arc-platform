/**
 * EFOS TransformSpec v1 — Ajv JSON Schemas
 *
 * TransformSpec is not a suggestion — it is a sealed execution plan.
 *
 *   TransformSpecV1Schema   — validates the sealed plan document
 *   CreatePrintJobV1Schema  — outer request envelope; embeds TransformSpec v1
 *
 * Compile once at module load via buildAjvV1() and reuse the validators.
 */

import Ajv from 'ajv';

// ── TransformSpec v1 Schema ────────────────────────────────────────────────

export const TRANSFORM_SPEC_V1_SCHEMA_ID = 'https://efos/schemas/transform_spec_v1.json';

export const TransformSpecV1Schema = {
  $id: TRANSFORM_SPEC_V1_SCHEMA_ID,
  type: 'object',
  additionalProperties: false,
  required: ['schema_version', 'policy_ref', 'color', 'screening', 'engine'],
  properties: {
    schema_version: { type: 'integer', const: 1 },

    // Policy binding — must reference the active policy by id + sha
    policy_ref: {
      type: 'object',
      additionalProperties: false,
      required: ['policy_id', 'policy_sha256'],
      properties: {
        policy_id:     { type: 'string', minLength: 3, maxLength: 200 },
        policy_sha256: { type: 'string', minLength: 64, maxLength: 64 },
      },
    },

    // Color intent — part of the plan, not a UI hint
    color: {
      type: 'object',
      additionalProperties: false,
      required: [
        'use_case', 'source_profile', 'dest_profile', 'intent',
        'black_point_compensation', 'white_point_adaptation', 'channelset_ref',
      ],
      properties: {
        use_case: { type: 'string', enum: ['fine_art_repro', 'proofing'] },

        source_profile: {
          type: 'object',
          additionalProperties: false,
          required: ['kind'],
          properties: {
            // "named" → one of the canonical allowed source spaces
            // "embedded" → file must carry an embedded profile (sha filled at preflight)
            kind:                { type: 'string', enum: ['named', 'embedded'] },
            named:               { type: 'string', enum: ['srgb', 'adobe_rgb_1998', 'prophoto_rgb'] },
            embedded_icc_sha256: { type: 'string', minLength: 64, maxLength: 64 },
          },
          allOf: [
            {
              if:   { properties: { kind: { const: 'named' } } },
              then: { required: ['named'] },
            },
            {
              if:   { properties: { kind: { const: 'embedded' } } },
              then: { required: ['embedded_icc_sha256'] },
            },
          ],
        },

        dest_profile: {
          type: 'object',
          additionalProperties: false,
          required: ['icc_profile_id', 'icc_sha256'],
          properties: {
            icc_profile_id: { type: 'string', minLength: 3, maxLength: 200 },
            icc_sha256:     { type: 'string', minLength: 64, maxLength: 64 },
          },
        },

        // Optional device-link profile (if present, worker uses multi-profile chain)
        device_link_profile_sha256: {
          anyOf: [
            { type: 'string', minLength: 64, maxLength: 64 },
            { type: 'null' },
          ],
        },

        intent: {
          type: 'string',
          enum: ['perceptual', 'relative_colorimetric', 'absolute_colorimetric', 'saturation'],
        },

        black_point_compensation: { type: 'boolean' },

        // Explicit adaptation — must be captured in snapshot, no silent default
        white_point_adaptation: {
          type: 'string',
          enum: ['bradford', 'cat02', 'none'],
        },

        // Device-plane definition — channelset must exist and be active
        channelset_ref: {
          type: 'object',
          additionalProperties: false,
          required: ['channelset_id', 'channelset_sha256'],
          properties: {
            channelset_id:    { type: 'string', minLength: 3, maxLength: 200 },
            channelset_sha256: { type: 'string', minLength: 64, maxLength: 64 },
          },
        },
      },
      // Hard-block any client attempt to submit out_channels — it is derived server-side
      not: { required: ['out_channels'] },
    },

    // Screening/dither — must be explicit and deterministic (locked seed)
    screening: {
      type: 'object',
      additionalProperties: false,
      required: ['mode', 'params', 'seed'],
      properties: {
        mode:   { type: 'string', enum: ['ordered', 'error_diffusion', 'stochastic'] },
        params: { type: 'object' },   // per-mode params validated at domain level
        seed:   { type: 'integer', minimum: 0, maximum: 2147483647 },
      },
    },

    // Engine pinning — locks the exact executable versions used
    engine: {
      type: 'object',
      additionalProperties: false,
      required: ['cmm_engine', 'cmm_version', 'rip_engine', 'rip_version'],
      properties: {
        cmm_engine:  { type: 'string', enum: ['efos_cmm'] },
        cmm_version: { type: 'string', minLength: 1, maxLength: 64 },
        rip_engine:  { type: 'string', enum: ['efos_rip'] },
        rip_version: { type: 'string', minLength: 1, maxLength: 64 },
      },
    },
  },
} as const;

// ── Create Print Job v1 Schema ─────────────────────────────────────────────

export const CREATE_PRINT_JOB_V1_SCHEMA_ID = 'https://efos/schemas/create_print_job_v1.json';

export const CreatePrintJobV1Schema = {
  $id: CREATE_PRINT_JOB_V1_SCHEMA_ID,
  type: 'object',
  additionalProperties: false,
  required: ['title', 'input', 'output', 'transform_spec'],
  properties: {
    title: { type: 'string', minLength: 2, maxLength: 200 },

    input: {
      type: 'object',
      additionalProperties: false,
      required: ['asset_id', 'input_sha256'],
      properties: {
        asset_id:     { type: 'string', minLength: 3, maxLength: 200 },
        input_sha256: { type: 'string', minLength: 64, maxLength: 64 },
      },
    },

    output: {
      type: 'object',
      additionalProperties: false,
      required: ['printer_family', 'media_sku', 'mode_key'],
      properties: {
        printer_family: { type: 'string', minLength: 2, maxLength: 100 },
        media_sku:      { type: 'string', minLength: 2, maxLength: 200 },
        mode_key:       { type: 'string', minLength: 1, maxLength: 200 },
      },
    },

    // Full sealed TransformSpec v1 document
    transform_spec: { $ref: TRANSFORM_SPEC_V1_SCHEMA_ID },
  },
};

// ── Compiled validators (module-level singleton) ───────────────────────────

const _ajv = new Ajv({ allErrors: true, strict: false, allowUnionTypes: true });
_ajv.addSchema(TransformSpecV1Schema, TRANSFORM_SPEC_V1_SCHEMA_ID);
_ajv.addSchema(CreatePrintJobV1Schema, CREATE_PRINT_JOB_V1_SCHEMA_ID);

export const validateTransformSpecV1 = _ajv.getSchema(TRANSFORM_SPEC_V1_SCHEMA_ID)!;
export const validateCreatePrintJobV1 = _ajv.getSchema(CREATE_PRINT_JOB_V1_SCHEMA_ID)!;
