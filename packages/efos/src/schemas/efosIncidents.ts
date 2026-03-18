/**
 * EFOS Incidents — AJV Schemas
 *
 * Request/response schemas for the SLA incident ledger API:
 *   GET  /efos/incidents        — list incidents (query filter)
 *   GET  /efos/incidents/counts — aggregate counts
 *   POST /efos/incidents/:id/ack     — acknowledge
 *   POST /efos/incidents/:id/resolve — resolve
 */

export const listIncidentsQuerySchema = {
  $id: 'ListIncidentsQuery',
  type: 'object',
  additionalProperties: false,
  properties: {
    status: {
      type: 'string',
      enum: ['open', 'acknowledged', 'resolved'],
    },
    severity: {
      type: 'string',
      enum: ['warning', 'critical', 'severe'],
    },
    kind: { type: 'string', minLength: 1 },
    job_id: { type: 'string', minLength: 1 },
    limit: { type: 'integer', minimum: 1, maximum: 200, default: 50 },
    offset: { type: 'integer', minimum: 0, default: 0 },
  },
} as const;

export const incidentParamsSchema = {
  $id: 'IncidentParams',
  type: 'object',
  required: ['id'],
  properties: {
    id: { type: 'string', minLength: 1 },
  },
} as const;

export const incidentsCountsResponseSchema = {
  $id: 'IncidentsCountsResponse',
  type: 'object',
  required: ['ok', 'data'],
  properties: {
    ok: { type: 'boolean', enum: [true] },
    data: {
      type: 'object',
      required: ['total', 'open', 'acknowledged', 'resolved', 'severe_active', 'critical_active', 'warning_active'],
      additionalProperties: false,
      properties: {
        total: { type: 'integer' },
        open: { type: 'integer' },
        acknowledged: { type: 'integer' },
        resolved: { type: 'integer' },
        severe_active: { type: 'integer' },
        critical_active: { type: 'integer' },
        warning_active: { type: 'integer' },
      },
    },
  },
} as const;
