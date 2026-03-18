/**
 * JSON Schema definitions for blockchain routes
 *
 * Covers: mint, retry, burn operations.
 */

export const blockchainMintSchema = {
  $id: 'blockchainMint',
  type: 'object',
  required: ['token_id'],
  properties: {
    token_id: {
      type: 'string',
      minLength: 1,
      description: 'Token ID to mint on-chain',
    },
    recipient_address: {
      type: 'string',
      pattern: '^0x[a-fA-F0-9]{40}$',
      description: 'Ethereum address of the recipient',
    },
    metadata_uri: {
      type: 'string',
      format: 'uri',
      description: 'URI pointing to the token metadata (IPFS or HTTPS)',
    },
    royalty_bps: {
      type: 'integer',
      minimum: 0,
      maximum: 5000,
      description: 'Royalty in basis points (100 = 1%)',
    },
  },
  additionalProperties: false,
};

export const blockchainRetrySchema = {
  $id: 'blockchainRetry',
  type: 'object',
  required: ['token_id'],
  properties: {
    token_id: {
      type: 'string',
      minLength: 1,
      description: 'Token ID whose mint should be retried',
    },
    gas_multiplier: {
      type: 'number',
      minimum: 1.0,
      maximum: 5.0,
      description: 'Gas price multiplier for retry (default: 1.2)',
    },
  },
  additionalProperties: false,
};

export const blockchainBurnSchema = {
  $id: 'blockchainBurn',
  type: 'object',
  required: ['token_id'],
  properties: {
    token_id: {
      type: 'string',
      minLength: 1,
      description: 'Token ID to burn on-chain',
    },
    reason: {
      type: 'string',
      maxLength: 1000,
      description: 'Reason for burning the token',
    },
  },
  additionalProperties: false,
};
