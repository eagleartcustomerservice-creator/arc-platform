/**
 * JSON Schema definitions for time-based utility routes
 *
 * Covers: hold tracking start, token transfer recording.
 */

export const startHoldTrackingSchema = {
  $id: 'startHoldTracking',
  type: 'object',
  required: ['token_id', 'token_type', 'master_id', 'edition_class_id', 'holder_id'],
  properties: {
    token_id: {
      type: 'string',
      minLength: 1,
      description: 'Token being held',
    },
    token_type: {
      type: 'string',
      enum: ['physical', 'digital'],
      description: 'Type of token (physical print or digital NFT)',
    },
    master_id: {
      type: 'string',
      minLength: 1,
      description: 'Master asset ID',
    },
    edition_class_id: {
      type: 'string',
      minLength: 1,
      description: 'Edition class identifier',
    },
    holder_id: {
      type: 'string',
      minLength: 1,
      description: 'Person ID or wallet address of the holder',
    },
    wallet_address: {
      type: 'string',
      description: 'Optional blockchain wallet address',
    },
  },
  additionalProperties: false,
};

export const recordTransferSchema = {
  $id: 'recordTransfer',
  type: 'object',
  required: ['from_holder_id', 'to_holder_id', 'is_sale'],
  properties: {
    from_holder_id: {
      type: 'string',
      minLength: 1,
      description: 'Previous holder ID',
    },
    to_holder_id: {
      type: 'string',
      minLength: 1,
      description: 'New holder ID',
    },
    from_wallet_address: {
      type: 'string',
      description: 'Sender wallet address',
    },
    to_wallet_address: {
      type: 'string',
      description: 'Receiver wallet address',
    },
    transaction_hash: {
      type: 'string',
      description: 'Blockchain transaction hash',
    },
    blockchain_network: {
      type: 'string',
      description: 'Blockchain network (e.g., ethereum, polygon)',
    },
    transfer_price_cents: {
      type: 'integer',
      minimum: 0,
      description: 'Transfer price in cents (if sale)',
    },
    is_sale: {
      type: 'boolean',
      description: 'Whether this transfer is a sale',
    },
  },
  additionalProperties: false,
};
