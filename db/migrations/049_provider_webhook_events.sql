-- Migration 049: Provider Webhook Event Types
-- Purpose: Seed webhook_event_types with provider lifecycle events
-- Dependencies: 045_developer_portal.sql (webhook_event_types table)

-- =============================================================================
-- PROVIDER WEBHOOK EVENT TYPES
-- =============================================================================

INSERT OR IGNORE INTO webhook_event_types (event_type, category, description, payload_schema) VALUES
  ('partner.quote_generated', 'provider', 'Quote generated for print order',
   '{"type":"object","properties":{"quote_id":{"type":"string"},"order_id":{"type":"string"},"subtotal_cents":{"type":"integer"},"media_sku_id":{"type":"string"}}}'),

  ('partner.order_submitted', 'provider', 'Order submitted to print provider',
   '{"type":"object","properties":{"order_id":{"type":"string"},"partner_order_id":{"type":"string"},"ticket_id":{"type":"string"}}}'),

  ('partner.status_updated', 'provider', 'Order status changed',
   '{"type":"object","properties":{"order_id":{"type":"string"},"from_status":{"type":"string"},"to_status":{"type":"string"}}}'),

  ('partner.asset_authorized', 'provider', 'Asset access token issued',
   '{"type":"object","properties":{"order_id":{"type":"string"},"master_id":{"type":"string"},"partner_id":{"type":"string"},"scope":{"type":"string"},"max_downloads":{"type":"integer"}}}'),

  ('partner.asset_fetched', 'provider', 'Provider fetched print derivative',
   '{"type":"object","properties":{"order_id":{"type":"string"},"master_id":{"type":"string"},"download_count":{"type":"integer"},"remaining_downloads":{"type":"integer"}}}'),

  ('partner.job_package_assembled', 'provider', 'Job package assembled for production',
   '{"type":"object","properties":{"ticket_id":{"type":"string"},"order_id":{"type":"string"},"proof_hash":{"type":"string"}}}'),

  ('partner.webhook_received', 'provider', 'Inbound webhook received from partner',
   '{"type":"object","properties":{"partner_id":{"type":"string"},"event_type":{"type":"string"},"webhook_id":{"type":"string"}}}'),

  ('partner.asset_expired', 'provider', 'Asset access token expired',
   '{"type":"object","properties":{"order_id":{"type":"string"},"master_id":{"type":"string"},"token":{"type":"string"}}}'),

  ('partner.asset_revoked', 'provider', 'Asset access token revoked',
   '{"type":"object","properties":{"order_id":{"type":"string"},"master_id":{"type":"string"},"reason":{"type":"string"}}}');
