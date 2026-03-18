/**
 * EFOS Print Jobs Counts — AJV Schemas
 *
 * Response schema for GET /efos/print/jobs/counts
 * Aggregates anchored/unanchored totals overall and per-chain.
 *
 * Note: sendOk() wraps payload as { ok: true, data: { ... } }
 */

export const jobsCountsResponseSchema = {
  $id: 'JobsCountsResponse',
  type: 'object',
  required: ['ok', 'data'],
  properties: {
    ok: { type: 'boolean', enum: [true] },
    data: {
      type: 'object',
      required: ['overall', 'by_chain', 'registry_chains', 'unanchored_age', 'ready_unanchored_age'],
      additionalProperties: false,
      properties: {
        overall: {
          type: 'object',
          additionalProperties: false,
          required: ['total', 'anchored', 'unanchored'],
          properties: {
            total: { type: 'integer' },
            anchored: { type: 'integer' },
            unanchored: { type: 'integer' },
          },
        },
        by_chain: {
          type: 'array',
          items: {
            type: 'object',
            additionalProperties: false,
            required: ['chain', 'total', 'anchored', 'unanchored'],
            properties: {
              chain: { type: 'string' },
              total: { type: 'integer' },
              anchored: { type: 'integer' },
              unanchored: { type: 'integer' },
            },
          },
        },
        registry_chains: {
          type: 'array',
          items: {
            type: 'object',
            additionalProperties: false,
            required: ['chain', 'networks_enabled'],
            properties: {
              chain: { type: 'string' },
              networks_enabled: { type: 'integer' },
            },
          },
        },
        unanchored_age: {
          type: 'object',
          additionalProperties: false,
          required: ['lt_1h', 'h1_24', 'd1_7', 'gt_7d'],
          properties: {
            lt_1h: { type: 'integer' },
            h1_24: { type: 'integer' },
            d1_7: { type: 'integer' },
            gt_7d: { type: 'integer' },
          },
        },
        ready_unanchored_age: {
          type: 'object',
          additionalProperties: false,
          required: ['ready_total', 'lt_1h', 'h1_24', 'd1_7', 'gt_7d'],
          properties: {
            ready_total: { type: 'integer' },
            lt_1h: { type: 'integer' },
            h1_24: { type: 'integer' },
            d1_7: { type: 'integer' },
            gt_7d: { type: 'integer' },
          },
        },
      },
    },
  },
} as const;
