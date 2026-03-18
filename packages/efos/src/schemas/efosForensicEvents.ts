/**
 * EFOS Forensic Events — AJV Schemas
 *
 * Request schemas for the forensic SLA breach event endpoints:
 *   GET /efos/forensic/events        — list all breach events
 *   GET /efos/forensic/events/:jobId — events for a specific job
 *   GET /efos/forensic/verify/:jobId — verify hash chain integrity
 */

export const forensicEventsQuerySchema = {
  $id: 'ForensicEventsQuery',
  type: 'object',
  additionalProperties: false,
  properties: {
    limit: { type: 'integer', minimum: 1, maximum: 500, default: 100 },
    offset: { type: 'integer', minimum: 0, default: 0 },
    job_id: { type: 'string', minLength: 1 },
    incident_id: { type: 'string', minLength: 1 },
    severity: { type: 'string', enum: ['warning', 'critical', 'severe'] },
  },
} as const;

export const forensicJobParamsSchema = {
  $id: 'ForensicJobParams',
  type: 'object',
  additionalProperties: false,
  required: ['jobId'],
  properties: {
    jobId: { type: 'string', minLength: 1 },
  },
} as const;
