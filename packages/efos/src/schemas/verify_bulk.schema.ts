/**
 * VerifyBulk — Ajv JSON Schema
 *
 * Governs the request body for
 *   POST /v1/efos/recommendations/attestations/verify-bulk
 *
 * Schema ID is a stable URI — do not change once in prod.
 */

export const VerifyBulkSchemaId = 'https://efos/schemas/verify_bulk.json';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const VerifyBulkSchema: any = {
  $id: VerifyBulkSchemaId,
  type: 'object',
  additionalProperties: false,
  required: ['items'],
  properties: {
    items: {
      type: 'array',
      minItems: 1,
      maxItems: 200,
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['recommendation_id', 'attestation_id'],
        properties: {
          recommendation_id: { type: 'string', minLength: 4, maxLength: 200 },
          attestation_id:    { type: 'string', minLength: 4, maxLength: 200 },
        },
      },
    },
  },
};
