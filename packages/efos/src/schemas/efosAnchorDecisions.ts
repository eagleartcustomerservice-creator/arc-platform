/**
 * EFOS Anchor Decisions — AJV Schemas
 *
 * Request/response schemas for the anchor decision audit API:
 *   GET /efos/anchor-jobs/:id/decisions — decision timeline for a job
 *   GET /efos/anchor-decisions/:id      — full decision detail
 *   GET /efos/anchors/kpis              — live anchoring KPIs
 */

export const anchorDecisionListQuerySchema = {
  $id: 'AnchorDecisionListQuery',
  type: 'object',
  additionalProperties: false,
  properties: {
    limit: { type: 'integer', minimum: 1, maximum: 500, default: 100 },
  },
} as const;

export const anchorDecisionParamsSchema = {
  $id: 'AnchorDecisionParams',
  type: 'object',
  required: ['id'],
  properties: {
    id: { type: 'string', minLength: 1 },
  },
} as const;

export const anchorKpisQuerySchema = {
  $id: 'AnchorKpisQuery',
  type: 'object',
  additionalProperties: false,
  properties: {
    chain_key: { type: 'string', minLength: 1 },
  },
} as const;

export const anchorKpisResponseSchema = {
  $id: 'AnchorKpisResponse',
  type: 'object',
  required: ['ok', 'data'],
  properties: {
    ok: { type: 'boolean', enum: [true] },
    data: {
      type: 'object',
      required: [
        'status_counts',
        'pending_age_buckets',
        'avg_confirm_sec',
        'avg_bumps',
        'avg_rebroadcasts',
        'stuck_rate',
        'decision_kind_counts',
      ],
      additionalProperties: false,
      properties: {
        status_counts: {
          type: 'object',
          additionalProperties: false,
          required: ['prepared', 'submitted', 'confirmed', 'failed'],
          properties: {
            prepared:  { type: 'integer' },
            submitted: { type: 'integer' },
            confirmed: { type: 'integer' },
            failed:    { type: 'integer' },
          },
        },
        pending_age_buckets: {
          type: 'object',
          additionalProperties: false,
          required: ['under_15m', 'm15_to_30', 'm30_to_60', 'over_60m'],
          properties: {
            under_15m: { type: 'integer' },
            m15_to_30: { type: 'integer' },
            m30_to_60: { type: 'integer' },
            over_60m:  { type: 'integer' },
          },
        },
        avg_confirm_sec:  { type: 'number' },
        avg_bumps:        { type: 'number' },
        avg_rebroadcasts: { type: 'number' },
        stuck_rate:       { type: 'number' },
        decision_kind_counts: {
          type: 'array',
          items: {
            type: 'object',
            additionalProperties: false,
            required: ['kind', 'count'],
            properties: {
              kind:  { type: 'string' },
              count: { type: 'integer' },
            },
          },
        },
      },
    },
  },
} as const;
