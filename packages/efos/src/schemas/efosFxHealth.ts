/**
 * EFOS FX Health — AJV Schemas
 *
 * Request schemas for FX health endpoints:
 *   GET /efos/fx/health/latest     — latest health snapshot
 *   GET /efos/fx/health            — health history
 *   GET /efos/fx/choose            — source selection recommendation
 */

export const fxHealthHistoryQuerySchema = {
  $id: 'FxHealthHistoryQuery',
  type: 'object',
  additionalProperties: false,
  properties: {
    limit: { type: 'integer', minimum: 1, maximum: 500, default: 50 },
  },
} as const;

export const fxHealthChooseQuerySchema = {
  $id: 'FxHealthChooseQuery',
  type: 'object',
  additionalProperties: false,
  properties: {
    at: { type: 'string', minLength: 1 },
  },
} as const;
