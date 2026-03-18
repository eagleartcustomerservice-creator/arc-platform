/**
 * JSON Schema definitions for capture workflow
 */

export const createCaptureSessionSchema = {
  type: 'object',
  required: ['master_id'],
  properties: {
    master_id: { type: 'string' },
    session_type: {
      type: 'string',
      enum: ['museum_grade', 'standard', 'quick_scan'],
    },
    equipment_manifest: {
      type: 'object',
      properties: {
        camera: { type: 'string' },
        lens: { type: 'string' },
        lighting: { type: 'string' },
        tripod: { type: 'string' },
        color_checker: { type: 'string' },
      },
    },
    color_calibration_id: { type: 'string' },
    notes: { type: 'string', maxLength: 5000 },
  },
  additionalProperties: false,
};

export const createQCCheckpointSchema = {
  type: 'object',
  required: ['checkpoint_type', 'passed'],
  properties: {
    checkpoint_type: {
      type: 'string',
      enum: ['color_accuracy', 'sharpness', 'exposure', 'alignment', 'resolution', 'grain'],
    },
    passed: { type: 'boolean' },
    score: { type: 'number', minimum: 0, maximum: 100 },
    notes: { type: 'string', maxLength: 2000 },
  },
  additionalProperties: false,
};
