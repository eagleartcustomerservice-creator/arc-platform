/**
 * Asset Passport + Utility Schedule — Fastify JSON Schemas
 */

export const createUtilityScheduleBody = {
  $id: 'createUtilityScheduleBody',
  type: 'object',
  required: ['master_asset_id', 'milestone_at', 'utility_code', 'label', 'created_by'],
  additionalProperties: false,
  properties: {
    master_asset_id: { type: 'string', minLength: 1 },
    milestone_at: { type: 'string', minLength: 1 },
    utility_code: {
      type: 'string',
      enum: [
        'PRINT_BUY', 'HIRES_VIEW', 'LICENSE_TIER_A', 'LICENSE_TIER_B',
        'COLLECTOR_PERKS', 'MINT_ELIGIBLE', 'CUSTOM',
      ],
    },
    label: { type: 'string', minLength: 1 },
    description: { type: 'string' },
    condition_json: { type: 'string' },
    created_by: { type: 'string', minLength: 1 },
  },
} as const;

export const updateUtilityScheduleBody = {
  $id: 'updateUtilityScheduleBody',
  type: 'object',
  additionalProperties: false,
  properties: {
    milestone_at: { type: 'string', minLength: 1 },
    label: { type: 'string', minLength: 1 },
    description: { type: 'string' },
    condition_json: { type: 'string' },
    is_enabled: { type: 'integer', minimum: 0, maximum: 1 },
  },
} as const;
