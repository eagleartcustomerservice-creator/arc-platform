/**
 * JSON Schema definitions for AI metadata routes
 *
 * Covers: certify revision, reject revision.
 *
 * Most AI metadata POST endpoints are params-only triggers
 * (derivatives, vision, ocr, embeddings, process) and don't
 * accept meaningful request bodies — they are exempt from
 * body schema validation.
 */

export const certifyRevisionSchema = {
  $id: 'certifyRevision',
  type: 'object',
  required: ['certified_by'],
  properties: {
    certified_by: {
      type: 'string',
      minLength: 1,
      description: 'Person ID of the curator certifying this revision',
    },
  },
  additionalProperties: false,
} as const;

export const rejectRevisionSchema = {
  $id: 'rejectRevision',
  type: 'object',
  required: ['rejected_by'],
  properties: {
    rejected_by: {
      type: 'string',
      minLength: 1,
      description: 'Person ID of the curator rejecting this revision',
    },
    reason: {
      type: 'string',
      maxLength: 2000,
      description: 'Reason for rejection',
    },
  },
  additionalProperties: false,
} as const;
