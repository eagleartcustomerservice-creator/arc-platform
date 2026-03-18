-- Migration 103: Seed Chroma Booking Catalog
-- Populates the Chroma service catalog with a studio location, capture services,
-- resources (capture bays), and weekly availability rules so the booking flow works.

-- 1. Studio Location
INSERT OR IGNORE INTO chroma_locations (location_id, name, address, timezone, status, created_at, updated_at)
VALUES (
  'loc-chroma-main',
  'Chroma Main Studio',
  '245 Eagle Arts District, Brooklyn, NY 11201',
  'America/New_York',
  'active',
  datetime('now'),
  datetime('now')
);

-- 2. Capture Services (3 tiers matching the public storefront)

-- Standard Capture — 60 min, up to 3 artworks, $250
INSERT OR IGNORE INTO chroma_services (service_id, location_id, name, description, session_type, duration_minutes, price_cents, currency, status, max_artworks, created_at, updated_at)
VALUES (
  'svc-standard-capture',
  'loc-chroma-main',
  'Standard Capture',
  'Professional high-resolution digital capture of your artwork. Includes color-calibrated photography, basic post-processing, and delivery of print-ready files.',
  'standard',
  60,
  25000,
  'usd',
  'active',
  3,
  datetime('now'),
  datetime('now')
);

-- Pro Capture — 90 min, up to 5 artworks, $450
INSERT OR IGNORE INTO chroma_services (service_id, location_id, name, description, session_type, duration_minutes, price_cents, currency, status, max_artworks, created_at, updated_at)
VALUES (
  'svc-pro-capture',
  'loc-chroma-main',
  'Pro Capture',
  'Premium museum-grade digitization with multi-angle capture, advanced color science, and ICC profile generation. Ideal for archival, licensing, and high-end reproduction.',
  'museum_grade',
  90,
  45000,
  'usd',
  'active',
  5,
  datetime('now'),
  datetime('now')
);

-- Quick Scan — 30 min, 1 artwork, $150
INSERT OR IGNORE INTO chroma_services (service_id, location_id, name, description, session_type, duration_minutes, price_cents, currency, status, max_artworks, created_at, updated_at)
VALUES (
  'svc-quick-scan',
  'loc-chroma-main',
  'Quick Scan',
  'Fast single-artwork capture for portfolios, insurance documentation, or social media. Turnaround in under 24 hours.',
  'quick_scan',
  30,
  15000,
  'usd',
  'active',
  1,
  datetime('now'),
  datetime('now')
);

-- 3. Capture Resources (2 capture bays)

INSERT OR IGNORE INTO chroma_resources (resource_id, location_id, name, resource_type, status, metadata_json, created_at)
VALUES (
  'res-bay-alpha',
  'loc-chroma-main',
  'Capture Bay Alpha',
  'capture_bay',
  'active',
  '{"max_artwork_inches": 96, "lighting": "phase_one_xt", "camera": "hasselblad_h6d_400c"}',
  datetime('now')
);

INSERT OR IGNORE INTO chroma_resources (resource_id, location_id, name, resource_type, status, metadata_json, created_at)
VALUES (
  'res-bay-bravo',
  'loc-chroma-main',
  'Capture Bay Bravo',
  'capture_bay',
  'active',
  '{"max_artwork_inches": 72, "lighting": "broncolor_scoro", "camera": "phase_one_iq4_150mp"}',
  datetime('now')
);

-- 4. Availability Rules — Mon through Sat, 9 AM – 5 PM for both bays
-- day_of_week: 0=Sun, 1=Mon, 2=Tue, 3=Wed, 4=Thu, 5=Fri, 6=Sat

-- Bay Alpha: Mon–Fri 09:00–17:00
INSERT OR IGNORE INTO chroma_availability_rules (rule_id, resource_id, service_id, day_of_week, start_time, end_time, effective_from, effective_until, created_at)
VALUES ('rule-alpha-mon', 'res-bay-alpha', NULL, 1, '09:00', '17:00', '2024-01-01', NULL, datetime('now'));
INSERT OR IGNORE INTO chroma_availability_rules (rule_id, resource_id, service_id, day_of_week, start_time, end_time, effective_from, effective_until, created_at)
VALUES ('rule-alpha-tue', 'res-bay-alpha', NULL, 2, '09:00', '17:00', '2024-01-01', NULL, datetime('now'));
INSERT OR IGNORE INTO chroma_availability_rules (rule_id, resource_id, service_id, day_of_week, start_time, end_time, effective_from, effective_until, created_at)
VALUES ('rule-alpha-wed', 'res-bay-alpha', NULL, 3, '09:00', '17:00', '2024-01-01', NULL, datetime('now'));
INSERT OR IGNORE INTO chroma_availability_rules (rule_id, resource_id, service_id, day_of_week, start_time, end_time, effective_from, effective_until, created_at)
VALUES ('rule-alpha-thu', 'res-bay-alpha', NULL, 4, '09:00', '17:00', '2024-01-01', NULL, datetime('now'));
INSERT OR IGNORE INTO chroma_availability_rules (rule_id, resource_id, service_id, day_of_week, start_time, end_time, effective_from, effective_until, created_at)
VALUES ('rule-alpha-fri', 'res-bay-alpha', NULL, 5, '09:00', '17:00', '2024-01-01', NULL, datetime('now'));
INSERT OR IGNORE INTO chroma_availability_rules (rule_id, resource_id, service_id, day_of_week, start_time, end_time, effective_from, effective_until, created_at)
VALUES ('rule-alpha-sat', 'res-bay-alpha', NULL, 6, '10:00', '15:00', '2024-01-01', NULL, datetime('now'));

-- Bay Bravo: Mon–Fri 09:00–17:00, Sat 10:00–15:00
INSERT OR IGNORE INTO chroma_availability_rules (rule_id, resource_id, service_id, day_of_week, start_time, end_time, effective_from, effective_until, created_at)
VALUES ('rule-bravo-mon', 'res-bay-bravo', NULL, 1, '09:00', '17:00', '2024-01-01', NULL, datetime('now'));
INSERT OR IGNORE INTO chroma_availability_rules (rule_id, resource_id, service_id, day_of_week, start_time, end_time, effective_from, effective_until, created_at)
VALUES ('rule-bravo-tue', 'res-bay-bravo', NULL, 2, '09:00', '17:00', '2024-01-01', NULL, datetime('now'));
INSERT OR IGNORE INTO chroma_availability_rules (rule_id, resource_id, service_id, day_of_week, start_time, end_time, effective_from, effective_until, created_at)
VALUES ('rule-bravo-wed', 'res-bay-bravo', NULL, 3, '09:00', '17:00', '2024-01-01', NULL, datetime('now'));
INSERT OR IGNORE INTO chroma_availability_rules (rule_id, resource_id, service_id, day_of_week, start_time, end_time, effective_from, effective_until, created_at)
VALUES ('rule-bravo-thu', 'res-bay-bravo', NULL, 4, '09:00', '17:00', '2024-01-01', NULL, datetime('now'));
INSERT OR IGNORE INTO chroma_availability_rules (rule_id, resource_id, service_id, day_of_week, start_time, end_time, effective_from, effective_until, created_at)
VALUES ('rule-bravo-fri', 'res-bay-bravo', NULL, 5, '09:00', '17:00', '2024-01-01', NULL, datetime('now'));
INSERT OR IGNORE INTO chroma_availability_rules (rule_id, resource_id, service_id, day_of_week, start_time, end_time, effective_from, effective_until, created_at)
VALUES ('rule-bravo-sat', 'res-bay-bravo', NULL, 6, '10:00', '15:00', '2024-01-01', NULL, datetime('now'));
