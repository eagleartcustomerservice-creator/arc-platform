/**
 * EFOS Color Policy + ICC Registry — JSON Schemas for Fastify validation.
 */

// ── Color Policy Create/Update Body ─────────────────────────────

export const createColorPolicySchema = {
  type: 'object',
  additionalProperties: false,
  required: ['label'],
  properties: {
    label: { type: 'string', minLength: 2, maxLength: 200 },
    description: { type: 'string', maxLength: 2000 },
    allowed_source_spaces_json: { type: 'string' },
    default_intent: {
      type: 'string',
      enum: ['perceptual', 'relative_colorimetric', 'absolute_colorimetric', 'saturation'],
    },
    default_bpc: { type: 'integer', enum: [0, 1] },
    allowed_intents_json: { type: 'string' },
    allow_saturation_intent: { type: 'integer', enum: [0, 1] },
    allow_untagged_source: { type: 'integer', enum: [0, 1] },
    default_untagged_source_space: {
      type: 'string',
      enum: ['sRGB', 'AdobeRGB1998', 'ProPhotoRGB'],
    },
    drift_warning_delta_e: { type: 'number', minimum: 0 },
    drift_critical_delta_e: { type: 'number', minimum: 0 },
    auto_block_on_drift_critical: { type: 'integer', enum: [0, 1] },
    adaptation: { type: 'string', maxLength: 50 },
    cmm_engine: { type: 'string', maxLength: 50 },
  },
} as const;

export const updateColorPolicySchema = {
  type: 'object',
  additionalProperties: false,
  properties: {
    label: { type: 'string', minLength: 2, maxLength: 200 },
    description: { type: 'string', maxLength: 2000 },
    allowed_source_spaces_json: { type: 'string' },
    default_intent: {
      type: 'string',
      enum: ['perceptual', 'relative_colorimetric', 'absolute_colorimetric', 'saturation'],
    },
    default_bpc: { type: 'integer', enum: [0, 1] },
    allowed_intents_json: { type: 'string' },
    allow_saturation_intent: { type: 'integer', enum: [0, 1] },
    allow_untagged_source: { type: 'integer', enum: [0, 1] },
    default_untagged_source_space: {
      type: 'string',
      enum: ['sRGB', 'AdobeRGB1998', 'ProPhotoRGB'],
    },
    drift_warning_delta_e: { type: 'number', minimum: 0 },
    drift_critical_delta_e: { type: 'number', minimum: 0 },
    auto_block_on_drift_critical: { type: 'integer', enum: [0, 1] },
    adaptation: { type: 'string', maxLength: 50 },
    cmm_engine: { type: 'string', maxLength: 50 },
  },
} as const;

// ── ICC Profile Create Body ──────────────────────────────────────

export const createIccProfileSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['name', 'source_kind'],
  properties: {
    name: { type: 'string', minLength: 2, maxLength: 200 },
    source_kind: { type: 'string', enum: ['builtin', 'uploaded', 'vendor', 'measurement'] },

    // Either provide base64 bytes OR precomputed sha256 + size (metadata-only)
    profile_b64: { type: 'string', minLength: 8 },
    icc_sha256: { type: 'string', minLength: 64, maxLength: 64 },
    icc_size_bytes: { type: 'integer', minimum: 1 },

    description: { type: 'string', maxLength: 2000 },

    // Device binding
    printer_family: { type: 'string', maxLength: 100 },
    ink_set: { type: 'string', maxLength: 100 },
    media_sku: { type: 'string', maxLength: 200 },
    mode_key: { type: 'string', maxLength: 200 },

    // Pipeline role
    role: { type: 'string', enum: ['source', 'device', 'proof', 'working'] },
    color_space: { type: 'string', maxLength: 20 },
    profile_class: { type: 'string', maxLength: 30 },
    rendering_intent: { type: 'string', maxLength: 30 },
  },
} as const;

// ── ICC Bundle Create Body ───────────────────────────────────────

export const createIccBundleSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['label'],
  properties: {
    label: { type: 'string', minLength: 2, maxLength: 200 },
    description: { type: 'string', maxLength: 2000 },
    profile_ids: {
      type: 'array',
      items: { type: 'string', minLength: 1 },
    },
  },
} as const;

// ── Query String Schemas ─────────────────────────────────────────

export const listColorPoliciesQuerySchema = {
  type: 'object',
  properties: {
    status: { type: 'string', enum: ['draft', 'active', 'retired'] },
    limit: { type: 'string' },
  },
} as const;

export const listIccProfilesQuerySchema = {
  type: 'object',
  properties: {
    status: { type: 'string' },
    approval_status: { type: 'string', enum: ['pending', 'approved', 'disabled'] },
    role: { type: 'string', enum: ['source', 'device', 'proof', 'working'] },
    search: { type: 'string' },
    limit: { type: 'string' },
  },
} as const;

export const listIccBundlesQuerySchema = {
  type: 'object',
  properties: {
    status: { type: 'string', enum: ['draft', 'signed', 'revoked'] },
    limit: { type: 'string' },
  },
} as const;
