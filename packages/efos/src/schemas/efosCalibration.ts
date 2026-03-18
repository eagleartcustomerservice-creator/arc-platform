/**
 * EFOS Calibration State — JSON Schemas for Fastify route validation
 */

// ── POST /efos/printers ─────────────────────────────────────────────────────

export const createPrinterBodySchema = {
  $id: 'CreatePrinterBody',
  type: 'object',
  required: ['vendor', 'model'],
  additionalProperties: false,
  properties: {
    vendor:   { type: 'string', minLength: 1, maxLength: 100 },
    model:    { type: 'string', minLength: 1, maxLength: 100 },
    serial:   { type: ['string', 'null'], maxLength: 100 },
    location: { type: ['string', 'null'], maxLength: 200 },
    notes:    { type: ['string', 'null'], maxLength: 2000 },
  },
} as const;

// ── POST /efos/media ────────────────────────────────────────────────────────

export const createMediaBodySchema = {
  $id: 'CreateMediaBody',
  type: 'object',
  required: ['brand', 'name'],
  additionalProperties: false,
  properties: {
    brand:        { type: 'string', minLength: 1, maxLength: 100 },
    name:         { type: 'string', minLength: 1, maxLength: 200 },
    surface:      { type: ['string', 'null'], maxLength: 100 },
    thickness_mm: { type: ['number', 'null'], minimum: 0 },
    notes:        { type: ['string', 'null'], maxLength: 2000 },
  },
} as const;

// ── POST /efos/calibrations ─────────────────────────────────────────────────

export const createCalibrationBodySchema = {
  $id: 'CreateCalibrationBody',
  type: 'object',
  required: [
    'printer_id', 'media_id', 'printer_family', 'ink_set',
    'channelset_id', 'linearization', 'ink_limits', 'media_settings',
  ],
  additionalProperties: false,
  properties: {
    printer_id:     { type: 'string', minLength: 1 },
    media_id:       { type: 'string', minLength: 1 },
    printer_family: { type: 'string', minLength: 1 },
    ink_set:        { type: 'string', minLength: 1 },
    channelset_id:  { type: 'string', minLength: 1 },
    linearization: {
      type: 'object',
      required: ['method', 'curves'],
      properties: {
        method: { type: 'string' },
        curves: { type: 'array' },
      },
    },
    ink_limits: {
      type: 'object',
      required: ['method', 'per_channel_max'],
      properties: {
        method:          { type: 'string' },
        per_channel_max: { type: 'object' },
        total_ink_max:   { type: ['number', 'null'] },
      },
    },
    media_settings: {
      type: 'object',
      required: ['resolution_dpi', 'bidirectional'],
      properties: {
        resolution_dpi: { type: 'integer', minimum: 1 },
        bidirectional:  { type: 'boolean' },
        feed_adjust:    { type: ['number', 'null'] },
        platen_gap:     { type: ['string', 'null'] },
      },
    },
    device_profile_sha256: { type: ['string', 'null'] },
    seed:                  { type: ['string', 'null'] },
    evidence: {
      type: 'object',
      properties: {
        measured_at:            { type: 'string' },
        measurement_device:     { type: ['string', 'null'] },
        measurement_conditions: {},
        artifacts:              { type: 'array' },
      },
    },
  },
} as const;

// ── GET /efos/calibrations ──────────────────────────────────────────────────

export const listCalibrationQuerySchema = {
  $id: 'ListCalibrationQuery',
  type: 'object',
  additionalProperties: false,
  properties: {
    status:         { type: 'string', enum: ['staged', 'approved', 'archived'] },
    printer_id:     { type: 'string' },
    media_id:       { type: 'string' },
    printer_family: { type: 'string' },
    limit:          { type: 'string', pattern: '^[0-9]+$' },
  },
} as const;

// ── GET /efos/calibrations/:id ──────────────────────────────────────────────

export const calibrationIdParamsSchema = {
  $id: 'CalibrationIdParams',
  type: 'object',
  required: ['id'],
  additionalProperties: false,
  properties: {
    id: { type: 'string', minLength: 1 },
  },
} as const;

// ── POST /efos/calibrations/:id/approve ─────────────────────────────────────

export const approveCalibrationBodySchema = {
  $id: 'ApproveCalibrationBody',
  type: 'object',
  additionalProperties: false,
  properties: {
    note: { type: ['string', 'null'], maxLength: 2000 },
  },
} as const;

// ── POST /efos/calibrations/:id/archive ─────────────────────────────────────

export const archiveCalibrationBodySchema = {
  $id: 'ArchiveCalibrationBody',
  type: 'object',
  additionalProperties: false,
  properties: {
    note: { type: ['string', 'null'], maxLength: 2000 },
  },
} as const;

// ── POST /efos/calibrations/:id/artifacts ───────────────────────────────────

export const linkArtifactBodySchema = {
  $id: 'LinkArtifactBody',
  type: 'object',
  required: ['artifact_id', 'role', 'sha256', 'size_bytes'],
  additionalProperties: false,
  properties: {
    artifact_id: { type: 'string', minLength: 1 },
    role: {
      type: 'string',
      enum: ['linearization_curves', 'ink_limits', 'chart_measurements', 'report_pdf', 'lut'],
    },
    sha256:     { type: 'string', minLength: 64, maxLength: 64 },
    size_bytes: { type: 'integer', minimum: 0 },
    label:      { type: ['string', 'null'], maxLength: 200 },
  },
} as const;

// ── GET /efos/printers ──────────────────────────────────────────────────────

export const listPrintersQuerySchema = {
  $id: 'ListPrintersQuery',
  type: 'object',
  additionalProperties: false,
  properties: {
    status: { type: 'string', enum: ['active', 'retired'] },
    vendor: { type: 'string' },
  },
} as const;

// ── GET /efos/media ─────────────────────────────────────────────────────────

export const listMediaQuerySchema = {
  $id: 'ListMediaQuery',
  type: 'object',
  additionalProperties: false,
  properties: {
    status: { type: 'string', enum: ['active', 'archived'] },
  },
} as const;
