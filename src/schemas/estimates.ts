export const createEstimateSchema = {
  $id: 'createEstimate',
  type: 'object',
  required: ['account_id', 'lines'],
  properties: {
    account_id: { type: 'string', format: 'uuid' },
    currency: { type: 'string', minLength: 3, maxLength: 3 },
    notes: { type: 'string', maxLength: 5000 },
    terms_text: { type: 'string', maxLength: 10000 },
    valid_days: { type: 'integer', minimum: 1, maximum: 365 },
    metadata_json: { type: 'string' },
    lines: {
      type: 'array',
      minItems: 1,
      items: {
        type: 'object',
        required: ['description', 'quantity', 'unit_price_cents'],
        properties: {
          sku: { type: 'string', maxLength: 100 },
          description: { type: 'string', minLength: 1, maxLength: 500 },
          quantity: { type: 'integer', minimum: 1 },
          unit_price_cents: { type: 'integer', minimum: 0 },
          metadata_json: { type: 'string' },
        },
        additionalProperties: false,
      },
    },
  },
  additionalProperties: false,
};

export const updateEstimateSchema = {
  $id: 'updateEstimate',
  type: 'object',
  properties: {
    notes: { type: 'string', maxLength: 5000 },
    terms_text: { type: 'string', maxLength: 10000 },
    valid_until: { type: 'string' },
  },
  additionalProperties: false,
};

export const declineEstimateSchema = {
  $id: 'declineEstimate',
  type: 'object',
  properties: {
    reason: { type: 'string', maxLength: 1000 },
  },
  additionalProperties: false,
};
