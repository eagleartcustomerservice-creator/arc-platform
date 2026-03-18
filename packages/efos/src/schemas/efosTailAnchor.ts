/**
 * EFOS Tail Anchor — AJV Schemas
 *
 * Request schemas for the tail anchor batch endpoints:
 *   POST /efos/anchors/tail/batches               — create batch
 *   GET  /efos/anchors/tail/batches               — list batches
 *   GET  /efos/anchors/tail/batches/:id            — get batch detail
 *   POST /efos/anchors/tail/batches/:id/submit     — record tx_hash
 *   POST /efos/anchors/tail/batches/:id/confirm    — confirm batch
 *   POST /efos/anchors/tail/run-hourly             — convenience hourly trigger
 */

export const createBatchBodySchema = {
  $id: 'TailAnchorCreateBatchBody',
  type: 'object',
  additionalProperties: false,
  required: ['chain_id', 'network'],
  properties: {
    chain_id: { type: 'string', minLength: 1, maxLength: 64 },
    network: { type: 'string', minLength: 1, maxLength: 64 },
    cadence: { type: 'string', enum: ['hourly', 'daily', 'manual'], default: 'hourly' },
    window_end_at: { type: 'string', minLength: 1 },
    dry_run: { type: 'boolean', default: false },
  },
} as const;

export const listBatchesQuerySchema = {
  $id: 'TailAnchorListBatchesQuery',
  type: 'object',
  additionalProperties: false,
  properties: {
    limit: { type: 'integer', minimum: 1, maximum: 200, default: 50 },
    offset: { type: 'integer', minimum: 0, default: 0 },
    status: { type: 'string', enum: ['created', 'submitted', 'confirmed', 'failed'] },
  },
} as const;

export const batchIdParamsSchema = {
  $id: 'TailAnchorBatchIdParams',
  type: 'object',
  additionalProperties: false,
  required: ['id'],
  properties: {
    id: { type: 'string', minLength: 1 },
  },
} as const;

export const submitBatchBodySchema = {
  $id: 'TailAnchorSubmitBatchBody',
  type: 'object',
  additionalProperties: false,
  required: ['tx_hash'],
  properties: {
    tx_hash: { type: 'string', minLength: 1, maxLength: 128 },
  },
} as const;

export const confirmBatchBodySchema = {
  $id: 'TailAnchorConfirmBatchBody',
  type: 'object',
  additionalProperties: false,
  properties: {
    confirmed_at: { type: 'string', minLength: 1 },
  },
} as const;

export const runHourlyBodySchema = {
  $id: 'TailAnchorRunHourlyBody',
  type: 'object',
  additionalProperties: false,
  properties: {
    chain_id: { type: 'string', minLength: 1, maxLength: 64, default: 'polygon' },
    network: { type: 'string', minLength: 1, maxLength: 64, default: 'mainnet' },
  },
} as const;

export const proofQuerySchema = {
  $id: 'TailAnchorProofQuery',
  type: 'object',
  additionalProperties: false,
  required: ['batch_id', 'attestation_id'],
  properties: {
    batch_id: { type: 'string', minLength: 1 },
    attestation_id: { type: 'string', minLength: 1 },
  },
} as const;

export const latestBatchesQuerySchema = {
  $id: 'TailAnchorLatestBatchesQuery',
  type: 'object',
  additionalProperties: false,
  required: ['chain_id', 'network'],
  properties: {
    chain_id: { type: 'string', minLength: 1, maxLength: 64 },
    network: { type: 'string', minLength: 1, maxLength: 64 },
    cadence: { type: 'string', enum: ['hourly', 'daily', 'manual'], default: 'hourly' },
    limit: { type: 'integer', minimum: 1, maximum: 100, default: 20 },
  },
} as const;
