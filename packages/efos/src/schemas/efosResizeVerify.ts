/**
 * EFOS Derivative Resize — Verify + Proof JSON Schemas (Ajv)
 *
 * Params schemas for the GET endpoints:
 *   GET /efos/derivatives/resize/jobs/:job_id/verify
 *   GET /efos/derivatives/resize/jobs/:job_id/proof/:tile_index
 */

export const verifyResizeJobParamsSchema = {
  $id: 'VerifyResizeJobParams',
  type: 'object',
  required: ['job_id'],
  additionalProperties: false,
  properties: {
    job_id: { type: 'string', minLength: 1 },
  },
} as const;

export const resizeProofParamsSchema = {
  $id: 'ResizeProofParams',
  type: 'object',
  required: ['job_id', 'tile_index'],
  additionalProperties: false,
  properties: {
    job_id: { type: 'string', minLength: 1 },
    tile_index: { type: 'string', pattern: '^[0-9]+$' },
  },
} as const;
