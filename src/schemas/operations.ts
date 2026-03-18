/**
 * JSON Schema definitions for operational routes
 *
 * Covers: security blocklist, observability rollup, payout initiation,
 * performance threshold.
 */

export const securityBlocklistSchema = {
  $id: 'securityBlocklist',
  type: 'object',
  required: ['ip_address', 'reason'],
  properties: {
    ip_address: {
      type: 'string',
      minLength: 1,
      description: 'IP address to block',
    },
    reason: {
      type: 'string',
      enum: ['manual', 'rate_limit', 'abuse', 'geographic'],
      description: 'Reason for blocking',
    },
    expires_at: {
      type: 'string',
      description: 'Optional expiration timestamp',
    },
    note: {
      type: 'string',
      maxLength: 2000,
      description: 'Optional note about the block',
    },
  },
  additionalProperties: false,
};

export const observabilityRollupSchema = {
  $id: 'observabilityRollup',
  type: 'object',
  properties: {
    period_start: {
      type: 'string',
      description: 'Start of the rollup period',
    },
    period_end: {
      type: 'string',
      description: 'End of the rollup period',
    },
  },
  additionalProperties: false,
};

export const payoutInitiateSchema = {
  $id: 'payoutInitiate',
  type: 'object',
  properties: {
    amount: {
      type: 'number',
      minimum: 0,
      description: 'Payout amount (defaults to full pending balance)',
    },
  },
  additionalProperties: false,
};

export const performanceThresholdSchema = {
  $id: 'performanceThreshold',
  type: 'object',
  required: ['threshold'],
  properties: {
    threshold: {
      type: 'number',
      minimum: 1,
      maximum: 1000,
      description: 'Slow query threshold in milliseconds (1-1000)',
    },
  },
  additionalProperties: false,
};
