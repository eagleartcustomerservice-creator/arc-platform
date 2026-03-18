/**
 * JSON Schema definitions for provider webhook routes
 *
 * Covers: inbound print-partner webhook payload.
 * Note: additionalProperties is NOT set to false because external
 * providers may send arbitrary fields alongside known ones.
 */

export const printPartnerWebhookSchema = {
  $id: 'printPartnerWebhook',
  type: 'object',
  properties: {
    event: {
      type: 'string',
      description: 'Event name (e.g., order.shipped)',
    },
    event_type: {
      type: 'string',
      description: 'Alternative event type field',
    },
    partner_order_id: {
      type: 'string',
      description: 'Partner-side order identifier',
    },
    order_id: {
      type: 'string',
      description: 'Alternative order identifier',
    },
    tracking_number: {
      type: 'string',
      description: 'Shipment tracking number',
    },
    provider_event_id: {
      type: 'string',
      description: 'Provider-side event ID for replay protection',
    },
    event_id: {
      type: 'string',
      description: 'Alternative event ID field',
    },
  },
};
