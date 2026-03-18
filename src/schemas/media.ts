/**
 * JSON Schema definitions for media attachment routes
 *
 * Covers: hardened attach-media (strict UUID + role enum),
 * standard attach-media (flexible with derivative support).
 */

export const attachMediaHardenedSchema = {
  $id: 'attachMediaHardened',
  type: 'object',
  required: ['file_id', 'role'],
  properties: {
    file_id: {
      type: 'string',
      format: 'uuid',
      description: 'UUID of the uploaded file to attach',
    },
    role: {
      type: 'string',
      enum: ['primary', 'thumbnail', 'derivative', 'proof'],
      description: 'Media role for the master asset',
    },
  },
  additionalProperties: false,
};

export const attachMediaSchema = {
  $id: 'attachMedia',
  type: 'object',
  required: ['file_id'],
  properties: {
    file_id: {
      type: 'string',
      minLength: 1,
      description: 'ID of the uploaded file to attach',
    },
    role: {
      type: 'string',
      description: 'Media role (defaults to primary)',
    },
    source_file_id: {
      type: 'string',
      description: 'Source file ID for derivatives',
    },
    derivative_kind: {
      type: 'string',
      description: 'Derivative profile kind',
    },
  },
  additionalProperties: false,
};
