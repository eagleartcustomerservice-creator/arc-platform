-- Create domain_events view as alias for domain_event table
-- Fixes naming inconsistency: migration 026 creates domain_event (singular)
-- but hub services, routes, and tests reference domain_events (plural)

CREATE VIEW IF NOT EXISTS domain_events AS
SELECT * FROM domain_event;
