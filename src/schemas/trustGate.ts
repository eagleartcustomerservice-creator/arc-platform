/**
 * Trust Gate + Derivative Factory + Rights Ledger Lite — Fastify JSON Schemas
 */

export const assignProvenanceBody = {
  $id: 'assignProvenanceBody',
  type: 'object',
  required: ['provenance_class', 'evidence_type'],
  additionalProperties: false,
  properties: {
    provenance_class: {
      type: 'string',
      enum: ['CHROMA_CAPTURED', 'ARTIST_VERIFIED', 'UNVERIFIED'],
    },
    evidence_type: {
      type: 'string',
      enum: ['CAPTURE_SESSION', 'ARTIST_KYC', 'MANUAL_ADMIN'],
    },
    evidence_id: { type: 'string' },
    notes: { type: 'string' },
  },
} as const;

export const createChromaCaptureSessionBody = {
  $id: 'createChromaCaptureSessionBody',
  type: 'object',
  required: ['operator_person_id', 'session_type'],
  additionalProperties: false,
  properties: {
    operator_person_id: { type: 'string', minLength: 1 },
    session_type: {
      type: 'string',
      enum: ['full_capture', 're_capture', 'calibration_only'],
    },
    equipment_manifest_json: { type: 'string' },
    calibration_profile_id: { type: 'string' },
    notes: { type: 'string' },
  },
} as const;

export const attachMasterBody = {
  $id: 'attachMasterBody',
  type: 'object',
  required: ['master_asset_id'],
  additionalProperties: false,
  properties: {
    master_asset_id: { type: 'string', minLength: 1 },
  },
} as const;

export const verifyArtistBody = {
  $id: 'verifyArtistBody',
  type: 'object',
  required: ['verification_method', 'verification_level'],
  additionalProperties: false,
  properties: {
    verification_method: {
      type: 'string',
      enum: ['kyc_identity', 'portfolio_review', 'in_person', 'institutional_voucher'],
    },
    verification_level: {
      type: 'string',
      enum: ['basic', 'standard', 'enhanced'],
    },
    evidence_json: { type: 'string' },
  },
} as const;

export const createRecipeBody = {
  $id: 'createRecipeBody',
  type: 'object',
  required: ['recipe_name', 'recipe_spec_json', 'output_type'],
  additionalProperties: false,
  properties: {
    recipe_name: { type: 'string', minLength: 1 },
    recipe_spec_json: {
      type: 'object',
      required: ['target_w_in', 'target_h_in', 'dpi', 'color_policy', 'sharpen_policy', 'resample_policy', 'crop_policy', 'border_baked'],
      additionalProperties: false,
      properties: {
        target_w_in: { type: 'number', minimum: 0.1 },
        target_h_in: { type: 'number', minimum: 0.1 },
        dpi: { type: 'integer', minimum: 72, maximum: 1200 },
        color_policy: { type: 'string', enum: ['tag_only', 'convert'] },
        sharpen_policy: { type: 'string', enum: ['off', 'default'] },
        resample_policy: { type: 'string', enum: ['lanczos', 'bicubic'] },
        crop_policy: { type: 'string', enum: ['fit', 'fill', 'none'] },
        border_baked: { type: 'boolean' },
        output_icc: { type: 'string' },
      },
    },
    output_type: {
      type: 'string',
      enum: ['print', 'web', 'thumbnail', 'analysis'],
    },
    media_family: { type: 'string' },
  },
} as const;

export const approveRecipeBody = {
  $id: 'approveRecipeBody',
  type: 'object',
  additionalProperties: false,
  properties: {},
} as const;

export const generateDerivativeBody = {
  $id: 'generateDerivativeBody',
  type: 'object',
  required: ['master_asset_id', 'recipe_id'],
  additionalProperties: false,
  properties: {
    master_asset_id: { type: 'string', minLength: 1 },
    recipe_id: { type: 'string', minLength: 1 },
  },
} as const;

export const createRightsGrantBody = {
  $id: 'createRightsGrantBody',
  type: 'object',
  required: ['master_asset_id', 'right_type', 'grantee_type', 'granted_by'],
  additionalProperties: false,
  properties: {
    master_asset_id: { type: 'string', minLength: 1 },
    right_type: {
      type: 'string',
      enum: ['PRINT', 'LICENSE', 'MINT'],
    },
    grantee_type: {
      type: 'string',
      enum: ['platform', 'person', 'institution', 'partner'],
    },
    grantee_id: { type: 'string' },
    territory: { type: 'string', default: 'WORLDWIDE' },
    max_editions: { type: 'integer', minimum: 1 },
    valid_from: { type: 'string' },
    valid_until: { type: 'string' },
    granted_by: { type: 'string', minLength: 1 },
  },
} as const;
