/**
 * EFOS Derivative Resize — JSON Schemas (Ajv)
 *
 * Request body schemas for the resize plan and render endpoints.
 * Follows the existing $id convention from src/schemas/.
 */

export const createResizePlanSchema = {
  $id: 'CreateResizePlan',
  type: 'object',
  required: ['master_id', 'target_physical_width_m', 'target_physical_height_m'],
  additionalProperties: false,
  properties: {
    master_id: { type: 'string', minLength: 1 },
    target_physical_width_m: { type: 'number', exclusiveMinimum: 0 },
    target_physical_height_m: { type: 'number', exclusiveMinimum: 0 },
    kernel: { type: 'string', enum: ['nearest', 'bilinear'] },
    tile_size: { type: 'integer', enum: [256, 512, 1024] },
  },
} as const;

export const renderResizePlanSchema = {
  $id: 'RenderResizePlan',
  type: 'object',
  required: ['plan'],
  additionalProperties: false,
  properties: {
    plan: {
      type: 'object',
      required: [
        'spec_version', 'source_master_id', 'source_width_px', 'source_height_px',
        'source_ppm', 'target_physical_width_m', 'target_physical_height_m',
        'target_width_px', 'target_height_px', 'scale_x', 'scale_y',
        'kernel', 'tile_size', 'pixel_type', 'plan_hash',
      ],
      additionalProperties: false,
      properties: {
        spec_version: { type: 'string', const: 'resize.v1' },
        source_master_id: { type: 'string', minLength: 1 },
        source_width_px: { type: 'integer', minimum: 1 },
        source_height_px: { type: 'integer', minimum: 1 },
        source_ppm: { type: 'number', exclusiveMinimum: 0 },
        target_physical_width_m: { type: 'number', exclusiveMinimum: 0 },
        target_physical_height_m: { type: 'number', exclusiveMinimum: 0 },
        target_width_px: { type: 'integer', minimum: 1 },
        target_height_px: { type: 'integer', minimum: 1 },
        scale_x: { type: 'number', minimum: 1 },
        scale_y: { type: 'number', minimum: 1 },
        kernel: { type: 'string', enum: ['nearest', 'bilinear'] },
        tile_size: { type: 'integer', enum: [256, 512, 1024] },
        pixel_type: { type: 'string', const: 'u16_rgb' },
        plan_hash: { type: 'string', pattern: '^[a-f0-9]{64}$' },
      },
    },
    dry_run: { type: 'boolean' },
  },
} as const;
