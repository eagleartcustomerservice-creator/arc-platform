/**
 * EFOS Chain/Network Registry — JSON Schemas for route validation
 */

// ── GET /efos/chain-networks (public — enabled only, grouped by chain) ──

export const getChainNetworksResponseSchema = {
  $id: 'GetChainNetworksResponse',
  type: 'object',
  required: ['ok', 'chains'],
  additionalProperties: false,
  properties: {
    ok: { type: 'boolean', enum: [true] },
    chains: {
      type: 'array',
      items: {
        type: 'object',
        required: ['chain', 'networks'],
        additionalProperties: false,
        properties: {
          chain: { type: 'string' },
          networks: {
            type: 'array',
            items: {
              type: 'object',
              required: ['network', 'tx_hash_kind', 'explorer_tx_url_template'],
              additionalProperties: false,
              properties: {
                network: { type: 'string' },
                tx_hash_kind: { type: 'string', enum: ['evm', 'solana', 'bitcoin'] },
                explorer_tx_url_template: { type: ['string', 'null'] },
              },
            },
          },
        },
      },
    },
  },
} as const;

// ── GET /admin/efos/chain-networks (admin — all rows) ───────────────────

export const adminListChainNetworksResponseSchema = {
  $id: 'AdminListChainNetworksResponse',
  type: 'object',
  required: ['ok', 'rows'],
  additionalProperties: false,
  properties: {
    ok: { type: 'boolean', enum: [true] },
    rows: {
      type: 'array',
      items: {
        type: 'object',
        required: ['id', 'chain', 'network', 'tx_hash_kind', 'is_enabled', 'explorer_tx_url_template', 'created_at', 'updated_at'],
        additionalProperties: false,
        properties: {
          id: { type: 'string' },
          chain: { type: 'string' },
          network: { type: 'string' },
          tx_hash_kind: { type: 'string', enum: ['evm', 'solana', 'bitcoin'] },
          is_enabled: { type: 'integer', enum: [0, 1] },
          explorer_tx_url_template: { type: ['string', 'null'] },
          created_at: { type: 'string' },
          updated_at: { type: 'string' },
        },
      },
    },
  },
} as const;

// ── POST /admin/efos/chain-networks (create) ────────────────────────────

export const adminCreateChainNetworkBodySchema = {
  $id: 'AdminCreateChainNetworkBody',
  type: 'object',
  required: ['chain', 'network', 'tx_hash_kind'],
  additionalProperties: false,
  properties: {
    chain: { type: 'string', minLength: 2, maxLength: 32 },
    network: { type: 'string', minLength: 2, maxLength: 32 },
    tx_hash_kind: { type: 'string', enum: ['evm', 'solana', 'bitcoin'] },
    is_enabled: { type: 'integer', enum: [0, 1] },
    explorer_tx_url_template: { type: ['string', 'null'], maxLength: 300 },
  },
} as const;

// ── PATCH /admin/efos/chain-networks/:chain/:network (update) ───────────

export const adminPatchChainNetworkParamsSchema = {
  $id: 'AdminPatchChainNetworkParams',
  type: 'object',
  required: ['chain', 'network'],
  additionalProperties: false,
  properties: {
    chain: { type: 'string', minLength: 2, maxLength: 32 },
    network: { type: 'string', minLength: 2, maxLength: 32 },
  },
} as const;

export const adminPatchChainNetworkBodySchema = {
  $id: 'AdminPatchChainNetworkBody',
  type: 'object',
  additionalProperties: false,
  properties: {
    tx_hash_kind: { type: 'string', enum: ['evm', 'solana', 'bitcoin'] },
    is_enabled: { type: 'integer', enum: [0, 1] },
    explorer_tx_url_template: { type: ['string', 'null'], maxLength: 300 },
  },
} as const;

// ── DELETE /admin/efos/chain-networks/:chain/:network ───────────────────

export const adminDeleteChainNetworkParamsSchema = {
  $id: 'AdminDeleteChainNetworkParams',
  type: 'object',
  required: ['chain', 'network'],
  additionalProperties: false,
  properties: {
    chain: { type: 'string', minLength: 2, maxLength: 32 },
    network: { type: 'string', minLength: 2, maxLength: 32 },
  },
} as const;
