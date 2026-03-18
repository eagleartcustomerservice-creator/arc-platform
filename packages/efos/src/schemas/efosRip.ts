/**
 * EFOS RIP Engine — JSON Schemas for route validation
 */

export const createEfosRipJobSchema = {
  $id: 'CreateEfosRipJob',
  type: 'object',
  required: ['sourceFilePath', 'dpiX', 'dpiY', 'transportProfileId', 'engineBuildId'],
  additionalProperties: false,
  properties: {
    sourceFilePath: { type: 'string', minLength: 1 },
    dpiX: { type: 'integer', enum: [300, 360, 600] },
    dpiY: { type: 'integer', enum: [300, 360, 600] },
    tileSize: { type: 'integer', enum: [512, 1024], default: 512 },
    transportProfileId: { type: 'string', minLength: 1 },
    engineBuildId: { type: 'string', minLength: 1 },
    policyHash: { type: 'string' },
    presetHash: { type: 'string' },
    bundleHash: { type: 'string' },
    outputDir: { type: 'string' },
    // Geometry
    widthIn: { type: 'number', minimum: 1, maximum: 120 },
    heightIn: { type: 'number', minimum: 1, maximum: 120 },
    fitMode: { type: 'string', enum: ['exact', 'fit', 'fill'] },
    // Color
    normalizationIntent: { type: 'string', enum: ['perceptual', 'relative_colorimetric', 'absolute_colorimetric'] },
    outputIntent: { type: 'string', enum: ['perceptual', 'relative_colorimetric', 'absolute_colorimetric'] },
    mediaIccProfileId: { type: 'string', minLength: 1 },
    // Metadata
    title: { type: 'string', maxLength: 255 },
    // Layout & finishing
    borderSizeIn: { type: 'number', minimum: 0, maximum: 6 },
    borderColor: { type: 'string', enum: ['white', 'black'] },
    cropMarks: { type: 'boolean' },
    rollWidthIn: { type: 'number', enum: [17, 24, 36, 44] },
    cutMode: { type: 'string', enum: ['cut', 'roll'] },
  },
} as const;

export const listEfosRipJobsSchema = {
  $id: 'ListEfosRipJobs',
  type: 'object',
  additionalProperties: false,
  properties: {
    status: {
      type: 'string',
      enum: ['queued', 'claimed', 'decoding', 'geometry', 'color', 'screening', 'packing', 'spooling', 'completed', 'failed', 'canceled'],
    },
    anchored: { type: 'integer', enum: [0, 1] },
    age_bucket: { type: 'string', enum: ['lt_1h', 'h1_24', 'd1_7', 'gt_7d'] },
    ready: { type: 'string', enum: ['1'] },
    ready_age_bucket: { type: 'string', enum: ['lt_1h', 'h1_24', 'd1_7', 'gt_7d'] },
    limit: { type: 'integer', minimum: 1, maximum: 200, default: 50 },
    offset: { type: 'integer', minimum: 0, default: 0 },
  },
} as const;
