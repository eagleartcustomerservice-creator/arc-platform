/**
 * AJV schemas for FX rates routes.
 */

export const fxRatesLatestQuerySchema = {
  $id: 'FxRatesLatestQuery',
  type: 'object',
  additionalProperties: false,
  properties: {
    source: {
      type: 'string',
      minLength: 1,
      description: 'Filter by provider name: coingecko | coinbase | …',
    },
  },
} as const;

export const fxRatesIngestBodySchema = {
  $id: 'FxRatesIngestBody',
  type: 'object',
  additionalProperties: false,
  required: ['source'] as const,
  properties: {
    source: {
      type: 'string',
      enum: ['coingecko', 'coinbase'] as const,
      description: 'Which provider to call on-demand',
    },
  },
} as const;

export const fxRatesKpiUsdQuerySchema = {
  $id: 'FxRatesKpiUsdQuery',
  type: 'object',
  additionalProperties: false,
  properties: {
    days:      { type: 'integer', minimum: 1, maximum: 365, default: 30 },
    chain_key: { type: 'string', minLength: 1 },
    source:    { type: 'string', minLength: 1 },
  },
} as const;
