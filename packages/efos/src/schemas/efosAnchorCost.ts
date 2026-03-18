/**
 * EFOS Anchor Cost Analytics — AJV Schemas
 *
 * Request/response schemas for cost analytics endpoints:
 *   GET /efos/anchor-jobs/:id/cost     — per-job cost breakdown
 *   GET /efos/anchors/cost/summary     — global cost KPIs (bigint-safe)
 *   GET /efos/anchors/cost/by-day      — daily cost series for charting
 */

export const anchorCostJobParamsSchema = {
  $id: 'AnchorCostJobParams',
  type: 'object',
  required: ['id'],
  properties: {
    id: { type: 'string', minLength: 1 },
  },
} as const;

export const anchorCostSummaryQuerySchema = {
  $id: 'AnchorCostSummaryQuery',
  type: 'object',
  additionalProperties: false,
  properties: {
    chain_key: { type: 'string', minLength: 1 },
    days: { type: 'integer', minimum: 1, maximum: 365, default: 30 },
  },
} as const;

export const anchorCostByDayQuerySchema = {
  $id: 'AnchorCostByDayQuery',
  type: 'object',
  additionalProperties: false,
  properties: {
    chain_key: { type: 'string', minLength: 1 },
    days: { type: 'integer', minimum: 1, maximum: 365, default: 30 },
  },
} as const;
