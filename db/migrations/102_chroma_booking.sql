-- Migration 102: Chroma Booking + Checkout
-- Adds tables for booking flow: service catalog → availability → hold → checkout → booking → intake

-- 1. Chroma Locations (physical studio locations)
CREATE TABLE IF NOT EXISTS chroma_locations (
  location_id       TEXT PRIMARY KEY,
  name              TEXT NOT NULL,
  address           TEXT,
  timezone          TEXT NOT NULL DEFAULT 'America/New_York',
  status            TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','inactive')),
  created_at        TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at        TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 2. Chroma Services (capture service catalog)
CREATE TABLE IF NOT EXISTS chroma_services (
  service_id        TEXT PRIMARY KEY,
  location_id       TEXT NOT NULL,
  name              TEXT NOT NULL,
  description       TEXT,
  session_type      TEXT NOT NULL CHECK(session_type IN ('museum_grade','standard','quick_scan')),
  duration_minutes  INTEGER NOT NULL DEFAULT 60,
  price_cents       INTEGER NOT NULL,
  currency          TEXT NOT NULL DEFAULT 'usd',
  status            TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','inactive','archived')),
  max_artworks      INTEGER NOT NULL DEFAULT 1,
  created_at        TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at        TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (location_id) REFERENCES chroma_locations(location_id)
);
CREATE INDEX IF NOT EXISTS idx_chroma_services_location ON chroma_services(location_id, status);

-- 3. Chroma Resources (cameras, capture bays, lighting setups)
CREATE TABLE IF NOT EXISTS chroma_resources (
  resource_id       TEXT PRIMARY KEY,
  location_id       TEXT NOT NULL,
  name              TEXT NOT NULL,
  resource_type     TEXT NOT NULL CHECK(resource_type IN ('capture_bay','camera_rig','lighting_setup','processing_station')),
  status            TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','maintenance','inactive')),
  metadata_json     TEXT,
  created_at        TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (location_id) REFERENCES chroma_locations(location_id)
);
CREATE INDEX IF NOT EXISTS idx_chroma_resources_location ON chroma_resources(location_id, status);

-- 4. Chroma Availability Rules (recurring weekly windows per resource)
CREATE TABLE IF NOT EXISTS chroma_availability_rules (
  rule_id           TEXT PRIMARY KEY,
  resource_id       TEXT NOT NULL,
  service_id        TEXT,
  day_of_week       INTEGER NOT NULL CHECK(day_of_week BETWEEN 0 AND 6),
  start_time        TEXT NOT NULL,
  end_time          TEXT NOT NULL,
  effective_from    TEXT NOT NULL,
  effective_until   TEXT,
  created_at        TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (resource_id) REFERENCES chroma_resources(resource_id),
  FOREIGN KEY (service_id) REFERENCES chroma_services(service_id)
);
CREATE INDEX IF NOT EXISTS idx_chroma_avail_resource ON chroma_availability_rules(resource_id, day_of_week);

-- 5. Chroma Blackout Windows (holiday/maintenance exceptions)
CREATE TABLE IF NOT EXISTS chroma_blackout_windows (
  blackout_id       TEXT PRIMARY KEY,
  resource_id       TEXT,
  location_id       TEXT,
  start_at          TEXT NOT NULL,
  end_at            TEXT NOT NULL,
  reason            TEXT,
  created_at        TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (resource_id) REFERENCES chroma_resources(resource_id),
  FOREIGN KEY (location_id) REFERENCES chroma_locations(location_id)
);
CREATE INDEX IF NOT EXISTS idx_chroma_blackouts_resource ON chroma_blackout_windows(resource_id, start_at, end_at);
CREATE INDEX IF NOT EXISTS idx_chroma_blackouts_location ON chroma_blackout_windows(location_id, start_at, end_at);

-- 6. Chroma Booking Holds (10-min TTL, idempotent via idempotency_key)
CREATE TABLE IF NOT EXISTS chroma_booking_holds (
  hold_id           TEXT PRIMARY KEY,
  person_id         TEXT NOT NULL,
  service_id        TEXT NOT NULL,
  resource_id       TEXT NOT NULL,
  slot_start        TEXT NOT NULL,
  slot_end          TEXT NOT NULL,
  idempotency_key   TEXT NOT NULL UNIQUE,
  status            TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','released','expired','converted')),
  stripe_session_id TEXT,
  expires_at        TEXT NOT NULL,
  created_at        TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (person_id) REFERENCES people(person_id),
  FOREIGN KEY (service_id) REFERENCES chroma_services(service_id),
  FOREIGN KEY (resource_id) REFERENCES chroma_resources(resource_id)
);
CREATE INDEX IF NOT EXISTS idx_chroma_holds_slot ON chroma_booking_holds(resource_id, slot_start, slot_end, status);
CREATE INDEX IF NOT EXISTS idx_chroma_holds_person ON chroma_booking_holds(person_id, status);
CREATE INDEX IF NOT EXISTS idx_chroma_holds_expires ON chroma_booking_holds(expires_at) WHERE status = 'active';
CREATE INDEX IF NOT EXISTS idx_chroma_holds_idempotency ON chroma_booking_holds(idempotency_key);
CREATE INDEX IF NOT EXISTS idx_chroma_holds_stripe ON chroma_booking_holds(stripe_session_id) WHERE stripe_session_id IS NOT NULL;

-- 7. Chroma Bookings (confirmed after Stripe payment)
CREATE TABLE IF NOT EXISTS chroma_bookings (
  booking_id        TEXT PRIMARY KEY,
  hold_id           TEXT NOT NULL UNIQUE,
  person_id         TEXT NOT NULL,
  service_id        TEXT NOT NULL,
  resource_id       TEXT NOT NULL,
  slot_start        TEXT NOT NULL,
  slot_end          TEXT NOT NULL,
  status            TEXT NOT NULL DEFAULT 'confirmed' CHECK(status IN ('confirmed','intake_complete','in_progress','completed','cancelled','no_show')),
  price_cents       INTEGER NOT NULL,
  currency          TEXT NOT NULL DEFAULT 'usd',
  stripe_session_id TEXT NOT NULL,
  stripe_payment_intent_id TEXT,
  capture_session_id TEXT,
  notes             TEXT,
  created_at        TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at        TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (hold_id) REFERENCES chroma_booking_holds(hold_id),
  FOREIGN KEY (person_id) REFERENCES people(person_id),
  FOREIGN KEY (service_id) REFERENCES chroma_services(service_id),
  FOREIGN KEY (resource_id) REFERENCES chroma_resources(resource_id),
  FOREIGN KEY (capture_session_id) REFERENCES capture_sessions_v2(session_id)
);
CREATE INDEX IF NOT EXISTS idx_chroma_bookings_person ON chroma_bookings(person_id, status);
CREATE INDEX IF NOT EXISTS idx_chroma_bookings_slot ON chroma_bookings(resource_id, slot_start, slot_end);
CREATE INDEX IF NOT EXISTS idx_chroma_bookings_date ON chroma_bookings(slot_start);
CREATE INDEX IF NOT EXISTS idx_chroma_bookings_status ON chroma_bookings(status);

-- 8. Chroma Booking Intake (pre-session artwork details form)
CREATE TABLE IF NOT EXISTS chroma_booking_intake (
  intake_id         TEXT PRIMARY KEY,
  booking_id        TEXT NOT NULL UNIQUE,
  artwork_title     TEXT NOT NULL,
  artwork_medium    TEXT,
  artwork_dimensions TEXT,
  artwork_year      TEXT,
  special_requirements TEXT,
  artist_statement  TEXT,
  insurance_value_usd INTEGER,
  fragile           INTEGER NOT NULL DEFAULT 0,
  requires_crating  INTEGER NOT NULL DEFAULT 0,
  metadata_json     TEXT,
  submitted_at      TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (booking_id) REFERENCES chroma_bookings(booking_id)
);

-- 9. Chroma Payment Events (idempotent webhook event log)
CREATE TABLE IF NOT EXISTS chroma_payment_events (
  event_id          TEXT PRIMARY KEY,
  provider_event_id TEXT NOT NULL UNIQUE,
  booking_id        TEXT,
  hold_id           TEXT,
  event_type        TEXT NOT NULL,
  payload_json      TEXT,
  processed_at      TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (booking_id) REFERENCES chroma_bookings(booking_id),
  FOREIGN KEY (hold_id) REFERENCES chroma_booking_holds(hold_id)
);
CREATE INDEX IF NOT EXISTS idx_chroma_payment_events_provider ON chroma_payment_events(provider_event_id);
CREATE INDEX IF NOT EXISTS idx_chroma_payment_events_booking ON chroma_payment_events(booking_id);
