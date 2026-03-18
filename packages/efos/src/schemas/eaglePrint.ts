/**
 * JSON Schema definitions for Eagle Print Orchestrator routes.
 *
 * Used with Fastify native `schema: { body: ... }` validation.
 * Mirrors the types in src/types/eaglePrint.ts.
 */

// ═══════════════════════════════════════════════════════════════
// ICC Profiles
// ═══════════════════════════════════════════════════════════════

export const eagleCreateIccProfileBody = {
  $id: 'eagleCreateIccProfile',
  type: 'object',
  required: ['icc_profile_id', 'vendor', 'paper_name', 'printer_model', 'profile_version', 'file_sha256'],
  properties: {
    icc_profile_id: { type: 'string', minLength: 1, maxLength: 200 },
    vendor: { type: 'string', minLength: 1, maxLength: 200 },
    paper_name: { type: 'string', minLength: 1, maxLength: 200 },
    printer_model: { type: 'string', minLength: 1, maxLength: 100 },
    profile_version: { type: 'string', minLength: 1, maxLength: 50 },
    file_sha256: { type: 'string', minLength: 32, maxLength: 128 },
    notes: { type: 'string', maxLength: 2000 },
  },
  additionalProperties: false,
};

// ═══════════════════════════════════════════════════════════════
// Presets
// ═══════════════════════════════════════════════════════════════

export const eagleCreatePresetBody = {
  $id: 'eagleCreatePreset',
  type: 'object',
  required: [
    'preset_id', 'printer_model', 'paper_vendor', 'paper_name',
    'roll_widths_csv', 'quality_mode', 'resolution_dpi', 'rendering_intent',
    'icc_profile_id', 'hotfolder_key',
  ],
  properties: {
    preset_id: { type: 'string', minLength: 6, maxLength: 200 },
    printer_model: { type: 'string', minLength: 1, maxLength: 100 },
    paper_vendor: { type: 'string', minLength: 1, maxLength: 200 },
    paper_name: { type: 'string', minLength: 1, maxLength: 200 },
    gsm: { type: 'integer', minimum: 1, maximum: 2000 },
    roll_widths_csv: { type: 'string', minLength: 1, maxLength: 100 },
    quality_mode: { type: 'string', enum: ['DRAFT', 'NORMAL', 'HQ', 'MAX'] },
    resolution_dpi: { type: 'integer', minimum: 72, maximum: 2400 },
    rendering_intent: { type: 'string', enum: ['RELATIVE', 'PERCEPTUAL', 'ABSOLUTE', 'SATURATION'] },
    black_point_comp: { type: 'boolean', default: true },
    printable_margin_each_side_in: { type: 'number', minimum: 0.0, maximum: 2.0, default: 0.25 },
    icc_profile_id: { type: 'string', minLength: 1, maxLength: 200 },
    hotfolder_key: { type: 'string', minLength: 1, maxLength: 200 },
  },
  additionalProperties: false,
};

// ═══════════════════════════════════════════════════════════════
// Jobs — Create Draft
// ═══════════════════════════════════════════════════════════════

export const eagleCreateJobBody = {
  $id: 'eagleCreateJob',
  type: 'object',
  required: ['printer_id', 'roll_width_in', 'preset_id'],
  properties: {
    printer_id: { type: 'string', minLength: 1, maxLength: 64 },
    roll_width_in: { type: 'integer', enum: [24, 36, 44] },
    preset_id: { type: 'string', minLength: 6, maxLength: 200 },
    allow_rotate_90: { type: 'boolean', default: true },
    gutter_in: { type: 'number', minimum: 0.0, maximum: 2.0, default: 0.25 },
    label_font: { type: 'string', maxLength: 100, default: 'Helvetica' },
    label_font_size_pt: { type: 'number', minimum: 6, maximum: 24, default: 10 },
    label_zone_h_in: { type: 'number', minimum: 0.25, maximum: 2.0, default: 0.5 },
    render_dpi: { type: 'integer', enum: [200, 240, 300, 360, 400, 600], default: 300 },
    include_header_strip: { type: 'boolean', default: false },
    header_strip_h_in: { type: 'number', minimum: 0.0, maximum: 6.0, default: 0.0 },
    priority: { type: 'integer', minimum: 0, maximum: 100, default: 0 },
  },
  additionalProperties: false,
};

// ═══════════════════════════════════════════════════════════════
// Jobs — Add Items
// ═══════════════════════════════════════════════════════════════

export const eagleAddItemsBody = {
  $id: 'eagleAddItems',
  type: 'object',
  required: ['items'],
  properties: {
    items: {
      type: 'array',
      minItems: 1,
      maxItems: 500,
      items: {
        type: 'object',
        required: ['derivative_asset_id', 'derivative_sha256', 'final_w_in', 'final_h_in'],
        properties: {
          derivative_asset_id: { type: 'string', minLength: 1, maxLength: 200 },
          derivative_sha256: { type: 'string', minLength: 32, maxLength: 128 },
          final_w_in: { type: 'number', exclusiveMinimum: 0, maximum: 1000 },
          final_h_in: { type: 'number', exclusiveMinimum: 0, maximum: 1000 },
          qty: { type: 'integer', minimum: 1, maximum: 100, default: 1 },
          artist_id: { type: 'string', maxLength: 200 },
          artwork_id: { type: 'string', maxLength: 200 },
          master_asset_id: { type: 'string', maxLength: 200 },
          sku: { type: 'string', maxLength: 200 },
          title: { type: 'string', maxLength: 500 },
          notes: { type: 'string', maxLength: 5000 },
        },
        additionalProperties: false,
      },
    },
  },
  additionalProperties: false,
};

// ═══════════════════════════════════════════════════════════════
// Jobs — Commit
// ═══════════════════════════════════════════════════════════════

export const eagleCommitJobBody = {
  $id: 'eagleCommitJob',
  type: 'object',
  properties: {
    confirm_loaded_roll_width_in: { type: 'integer', enum: [24, 36, 44] },
  },
  additionalProperties: false,
};

// ═══════════════════════════════════════════════════════════════
// Jobs — Impose
// ═══════════════════════════════════════════════════════════════

export const eagleImposeBody = {
  $id: 'eagleImpose',
  type: 'object',
  required: ['algorithm'],
  properties: {
    algorithm: { type: 'string', enum: ['MAXRECTS_BSSF'] },
    improve_passes: { type: 'integer', minimum: 0, maximum: 10, default: 2 },
  },
  additionalProperties: false,
};

// ═══════════════════════════════════════════════════════════════
// Jobs — Submit
// ═══════════════════════════════════════════════════════════════

export const eagleSubmitBody = {
  $id: 'eagleSubmit',
  type: 'object',
  required: ['target_print_server', 'confirm_roll_width_in', 'confirm_paper_loaded'],
  properties: {
    target_print_server: { type: 'string', minLength: 3, maxLength: 128 },
    confirm_roll_width_in: { type: 'integer', enum: [24, 36, 44] },
    confirm_paper_loaded: { type: 'boolean', enum: [true] },
    override_roll_mismatch: { type: 'boolean', default: false },
    override_reason: { type: 'string', maxLength: 500 },
    efos_job_version: { type: 'integer', minimum: 1, default: 1 },
    sensed_media_id: { type: 'string', minLength: 1, maxLength: 200 },
    calibration_age_hours: { type: 'number', minimum: 0, maximum: 9999 },
    require_device_sensed_media: { type: 'boolean', default: false },
  },
  additionalProperties: false,
};

// ═══════════════════════════════════════════════════════════════
// Jobs — QC
// ═══════════════════════════════════════════════════════════════

export const eagleQcPassBody = {
  $id: 'eagleQcPass',
  type: 'object',
  properties: {
    efos_job_version: { type: 'integer', minimum: 1, default: 1 },
    reason_codes: {
      type: 'array',
      maxItems: 100,
      items: { type: 'string', minLength: 1, maxLength: 120 },
    },
    notes: { type: 'string', maxLength: 5000 },
  },
  additionalProperties: false,
};

export const eagleQcFailBody = {
  $id: 'eagleQcFail',
  type: 'object',
  required: ['reason'],
  properties: {
    efos_job_version: { type: 'integer', minimum: 1, default: 1 },
    reason: { type: 'string', minLength: 1, maxLength: 1000 },
    reason_codes: {
      type: 'array',
      maxItems: 100,
      items: { type: 'string', minLength: 1, maxLength: 120 },
    },
    action: { type: 'string', enum: ['REPRINT', 'CANCEL', 'HOLD'], default: 'HOLD' },
    notes: { type: 'string', maxLength: 5000 },
  },
  additionalProperties: false,
};

// ═══════════════════════════════════════════════════════════════
// Agent — Events
// ═══════════════════════════════════════════════════════════════

export const eagleAgentEventsBody = {
  $id: 'eagleAgentEvents',
  type: 'object',
  required: ['eagle_print_job_id', 'events'],
  properties: {
    eagle_print_job_id: { type: 'string', minLength: 16, maxLength: 64 },
    efos_job_version: { type: 'integer', minimum: 1, default: 1 },
    events: {
      type: 'array',
      minItems: 1,
      maxItems: 50,
      items: {
        type: 'object',
        required: ['type', 'ts'],
        properties: {
          type: { type: 'string', enum: ['SPOOL', 'PRINT_START', 'PRINT_END', 'ERROR'] },
          ts: { type: 'string', format: 'date-time' },
          payload: { type: 'object' },
        },
        additionalProperties: false,
      },
    },
  },
  additionalProperties: false,
};

// ═══════════════════════════════════════════════════════════════
// Jobs — Cancel
// ═══════════════════════════════════════════════════════════════

export const eagleCancelJobBody = {
  $id: 'eagleCancelJob',
  type: 'object',
  properties: {
    reason: { type: 'string', maxLength: 1000 },
  },
  additionalProperties: false,
};
