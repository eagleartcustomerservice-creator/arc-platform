/**
 * EFOS Admin Dashboard — JSON Schemas for route validation
 */

export const stripEventsQuerySchema = {
  $id: 'EfosAdminStripEventsQuery',
  type: 'object',
  required: ['job_id'],
  additionalProperties: false,
  properties: {
    job_id: { type: 'string', minLength: 1 },
    event_type: { type: 'string', minLength: 1 },
    limit: { type: 'integer', minimum: 1, maximum: 500, default: 50 },
    offset: { type: 'integer', minimum: 0, default: 0 },
  },
} as const;

export const stripRatesQuerySchema = {
  $id: 'EfosAdminStripRatesQuery',
  type: 'object',
  required: ['job_id'],
  additionalProperties: false,
  properties: {
    job_id: { type: 'string', minLength: 1 },
  },
} as const;

export const kpisQuerySchema = {
  $id: 'EfosAdminKpisQuery',
  type: 'object',
  required: ['job_id'],
  additionalProperties: false,
  properties: {
    job_id: { type: 'string', minLength: 1 },
  },
} as const;
