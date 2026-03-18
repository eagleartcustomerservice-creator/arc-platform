/**
 * JSON Schema definitions for provider API routes
 *
 * Covers: basic quote, rich quote, order submission,
 * order events, asset authorization.
 */

export const providerQuoteSchema = {
  $id: 'providerQuote',
  type: 'object',
  required: ['order_id', 'print_size', 'paper_type', 'quantity'],
  properties: {
    order_id: {
      type: 'string',
      minLength: 1,
      description: 'Order ID to generate quote for',
    },
    print_size: {
      type: 'string',
      minLength: 1,
      description: 'Print size (e.g., "8x10", "24x36")',
    },
    paper_type: {
      type: 'string',
      minLength: 1,
      description: 'Paper type (e.g., "fine_art_matte", "canvas")',
    },
    quantity: {
      type: 'number',
      minimum: 1,
      description: 'Number of prints',
    },
    rush: {
      type: 'boolean',
      description: 'Whether this is a rush order',
    },
  },
  additionalProperties: false,
} as const;

export const providerRichQuoteSchema = {
  $id: 'providerRichQuote',
  type: 'object',
  required: ['order_id', 'media_sku_id', 'width_inches', 'height_inches', 'quantity'],
  properties: {
    partner_id: {
      type: 'string',
      description: 'Partner ID (defaults to partner_efa_master)',
    },
    order_id: {
      type: 'string',
      minLength: 1,
      description: 'Order ID to generate rich quote for',
    },
    media_sku_id: {
      type: 'string',
      minLength: 1,
      description: 'Media SKU identifier',
    },
    width_inches: {
      type: 'number',
      minimum: 0.1,
      description: 'Print width in inches',
    },
    height_inches: {
      type: 'number',
      minimum: 0.1,
      description: 'Print height in inches',
    },
    quantity: {
      type: 'number',
      minimum: 1,
      description: 'Number of prints',
    },
    finish_id: {
      type: 'string',
      description: 'Finish option ID',
    },
    packing_id: {
      type: 'string',
      description: 'Packing option ID',
    },
    service_level: {
      type: 'string',
      description: 'Service level (e.g., "standard", "express")',
    },
    ship_to: {
      type: 'object',
      description: 'Shipping destination address',
    },
  },
  additionalProperties: false,
} as const;

export const providerOrderSchema = {
  $id: 'providerOrder',
  type: 'object',
  required: ['order_id', 'print_size', 'paper_type'],
  properties: {
    order_id: {
      type: 'string',
      minLength: 1,
      description: 'Order ID',
    },
    print_size: {
      type: 'string',
      minLength: 1,
      description: 'Print size',
    },
    paper_type: {
      type: 'string',
      minLength: 1,
      description: 'Paper type',
    },
    quantity: {
      type: 'number',
      minimum: 1,
      description: 'Number of prints (default 1)',
    },
    fulfillment_node: {
      type: 'string',
      description: 'Fulfillment node (default efa_master)',
    },
    media_sku_id: {
      type: 'string',
      description: 'Media SKU for job ticket creation',
    },
    width_inches: {
      type: 'number',
      minimum: 0.1,
      description: 'Print width in inches',
    },
    height_inches: {
      type: 'number',
      minimum: 0.1,
      description: 'Print height in inches',
    },
    border_inches: {
      type: 'number',
      minimum: 0,
      description: 'Border width in inches',
    },
    finish_id: {
      type: 'string',
      description: 'Finish option ID',
    },
    packing_id: {
      type: 'string',
      description: 'Packing option ID',
    },
    instructions: {
      type: 'string',
      description: 'Special printing instructions',
    },
    ship_to: {
      type: 'object',
      description: 'Shipping destination address',
    },
    service_level: {
      type: 'string',
      description: 'Service level (e.g., "standard", "express")',
    },
    quote_id: {
      type: 'string',
      description: 'Quote ID from a previous quote request',
    },
  },
  additionalProperties: false,
} as const;

export const providerOrderEventSchema = {
  $id: 'providerOrderEvent',
  type: 'object',
  required: ['event_type'],
  properties: {
    event_type: {
      type: 'string',
      minLength: 1,
      description: 'Status event type (e.g., "printing", "completed", "cancelled")',
    },
    note: {
      type: 'string',
      description: 'Optional note for the status event',
    },
  },
  additionalProperties: false,
} as const;

export const providerAssetAuthorizeSchema = {
  $id: 'providerAssetAuthorize',
  type: 'object',
  required: ['order_id', 'master_id', 'partner_id'],
  properties: {
    order_id: {
      type: 'string',
      minLength: 1,
      description: 'Order ID to authorize asset access for',
    },
    master_id: {
      type: 'string',
      minLength: 1,
      description: 'Master asset ID',
    },
    partner_id: {
      type: 'string',
      minLength: 1,
      description: 'Partner ID requesting access',
    },
    scope: {
      type: 'string',
      description: 'Access scope (default "print_file")',
    },
    max_downloads: {
      type: 'number',
      minimum: 1,
      description: 'Maximum number of downloads allowed (default 3)',
    },
    expires_in_seconds: {
      type: 'number',
      minimum: 60,
      description: 'Token expiry in seconds (default 4 hours)',
    },
  },
  additionalProperties: false,
} as const;
