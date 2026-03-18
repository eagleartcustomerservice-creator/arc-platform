-- Migration 056: Orphan Table Audit
--
-- Documents tables created by migrations that have no current src/ references.
-- These are reserved for future features and should not be dropped (downstream
-- tooling or analytics may depend on the schema).
--
-- Audited tables (no src/ references as of Sprint 12):
--   utility_engagement_events, licensing_requests,
--   sdk_downloads, playground_examples, developer_invoices, api_endpoint_stats,
--   rate_limit_buckets, archive_packages, metadata_cores, rights_profiles,
--   edition_policies, print_certificates, partner_certifications, partner_pricing,
--   artist_payout_schedule, client_types, print_facilities,
--   asset_ownership, print_fulfillment_queue_events, event_snapshot,
--   support_ticket_messages
--
-- Note: FTS5 internal tables (asset_search_*) are excluded — they are managed
-- by SQLite automatically and referenced via the parent virtual table.
--
-- Action: No DROP — these schemas are reserved. This migration serves as
-- documentation and creates an audit view.

CREATE VIEW IF NOT EXISTS v_orphan_table_audit AS
SELECT name, 'reserved' as status, 'Sprint 12 audit' as notes
FROM sqlite_master
WHERE type = 'table'
  AND name IN (
    'utility_engagement_events', 'licensing_requests',
    'sdk_downloads', 'playground_examples', 'developer_invoices', 'api_endpoint_stats',
    'rate_limit_buckets', 'archive_packages', 'metadata_cores', 'rights_profiles',
    'edition_policies', 'print_certificates', 'partner_certifications', 'partner_pricing',
    'artist_payout_schedule', 'client_types', 'print_facilities',
    'asset_ownership', 'print_fulfillment_queue_events', 'event_snapshot',
    'support_ticket_messages'
  );
