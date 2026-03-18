-- Migration 036: Time-Based Utility Unlock System
-- Purpose: Add temporal scarcity dimension to digital tokens
-- Dependencies: 035_digital_token_pricing.sql, 034_token_utility_entitlements.sql
-- Author: EFA-ARC Platform Team
-- Date: 2024

-- =============================================================================
-- TIME STATES
-- Four universal aging states across all editions (OE/LE/ME)
-- =============================================================================

CREATE TABLE IF NOT EXISTS time_states (
  state_id TEXT PRIMARY KEY DEFAULT ('ts_' || lower(hex(randomblob(16)))),
  state_code TEXT NOT NULL UNIQUE, -- T0, T1, T2, T3
  state_name TEXT NOT NULL,
  state_description TEXT,

  -- Duration thresholds in days
  min_hold_days INTEGER NOT NULL,
  max_hold_days INTEGER, -- NULL for T3 (unlimited)

  -- Time-based scarcity multiplier
  time_multiplier REAL NOT NULL DEFAULT 1.0,

  -- Display
  display_order INTEGER NOT NULL,

  -- Audit
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX idx_time_states_code ON time_states(state_code);
CREATE INDEX idx_time_states_order ON time_states(display_order);

-- =============================================================================
-- TIME-BASED UTILITY UNLOCKS
-- Edition-specific utility grants at each time state
-- =============================================================================

CREATE TABLE IF NOT EXISTS time_utility_unlocks (
  unlock_id TEXT PRIMARY KEY DEFAULT ('tuu_' || lower(hex(randomblob(16)))),
  edition_class_id TEXT NOT NULL,
  time_state_id TEXT NOT NULL,

  -- Utility unlock details
  unlock_name TEXT NOT NULL,
  unlock_description TEXT NOT NULL,
  unlock_category TEXT NOT NULL, -- 'access', 'viewing', 'licensing', 'governance', 'privilege'

  -- Capabilities
  grants_preview_access BOOLEAN DEFAULT FALSE,
  grants_voting_weight INTEGER DEFAULT 0,
  grants_licensing_eligibility BOOLEAN DEFAULT FALSE,
  grants_governance_rights BOOLEAN DEFAULT FALSE,
  grants_upgrade_path BOOLEAN DEFAULT FALSE,
  grants_priority_drops BOOLEAN DEFAULT FALSE,
  grants_derivative_approval BOOLEAN DEFAULT FALSE,
  grants_stewardship_rights BOOLEAN DEFAULT FALSE,

  -- Requirements
  requires_continuous_hold BOOLEAN DEFAULT TRUE,
  revoked_on_transfer BOOLEAN DEFAULT TRUE,

  -- Audit
  created_at TEXT NOT NULL DEFAULT (datetime('now')),

  FOREIGN KEY (edition_class_id) REFERENCES edition_classes(edition_class_id),
  FOREIGN KEY (time_state_id) REFERENCES time_states(state_id)
);

CREATE INDEX idx_time_utility_unlocks_edition ON time_utility_unlocks(edition_class_id);
CREATE INDEX idx_time_utility_unlocks_state ON time_utility_unlocks(time_state_id);
CREATE INDEX idx_time_utility_unlocks_category ON time_utility_unlocks(unlock_category);

-- =============================================================================
-- TOKEN HOLD TRACKING
-- Continuous ownership duration tracking for each token
-- =============================================================================

CREATE TABLE IF NOT EXISTS token_hold_tracking (
  tracking_id TEXT PRIMARY KEY DEFAULT ('tht_' || lower(hex(randomblob(16)))),

  -- Token reference (can be physical OR digital)
  token_id TEXT NOT NULL UNIQUE,
  token_type TEXT NOT NULL, -- 'physical', 'digital'
  master_id TEXT NOT NULL,
  edition_class_id TEXT NOT NULL,

  -- Current holder
  current_holder_id TEXT NOT NULL,
  wallet_address TEXT, -- For digital tokens

  -- Hold duration tracking
  hold_start_date TEXT NOT NULL,
  total_hold_days INTEGER DEFAULT 0,
  current_time_state_id TEXT,

  -- Transfer history
  transfer_count INTEGER DEFAULT 0,
  last_transfer_date TEXT,

  -- Calculated fields
  time_multiplier REAL DEFAULT 1.0,
  unlocked_utility_count INTEGER DEFAULT 0,

  -- Status
  is_active BOOLEAN DEFAULT TRUE,

  -- Audit
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),

  FOREIGN KEY (master_id) REFERENCES master_assets(master_id),
  FOREIGN KEY (edition_class_id) REFERENCES edition_classes(edition_class_id),
  FOREIGN KEY (current_time_state_id) REFERENCES time_states(state_id)
);

CREATE INDEX idx_token_hold_tracking_token ON token_hold_tracking(token_id);
CREATE INDEX idx_token_hold_tracking_holder ON token_hold_tracking(current_holder_id);
CREATE INDEX idx_token_hold_tracking_state ON token_hold_tracking(current_time_state_id);
CREATE INDEX idx_token_hold_tracking_master ON token_hold_tracking(master_id);
CREATE INDEX idx_token_hold_tracking_active ON token_hold_tracking(is_active) WHERE is_active = TRUE;

-- =============================================================================
-- TOKEN UTILITY STATE
-- Current unlocked utilities for each token based on hold duration
-- =============================================================================

CREATE TABLE IF NOT EXISTS token_utility_state (
  state_id TEXT PRIMARY KEY DEFAULT ('tus_' || lower(hex(randomblob(16)))),
  tracking_id TEXT NOT NULL,
  unlock_id TEXT NOT NULL,

  -- Grant details
  granted_at TEXT NOT NULL DEFAULT (datetime('now')),
  is_active BOOLEAN DEFAULT TRUE,

  -- Usage tracking
  first_used_at TEXT,
  last_used_at TEXT,
  usage_count INTEGER DEFAULT 0,

  -- Audit
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  revoked_at TEXT,

  FOREIGN KEY (tracking_id) REFERENCES token_hold_tracking(tracking_id),
  FOREIGN KEY (unlock_id) REFERENCES time_utility_unlocks(unlock_id)
);

CREATE INDEX idx_token_utility_state_tracking ON token_utility_state(tracking_id);
CREATE INDEX idx_token_utility_state_unlock ON token_utility_state(unlock_id);
CREATE INDEX idx_token_utility_state_active ON token_utility_state(is_active) WHERE is_active = TRUE;

-- =============================================================================
-- TOKEN TRANSFER EVENTS
-- Track transfers and reset hold duration
-- =============================================================================

CREATE TABLE IF NOT EXISTS token_transfer_events (
  transfer_id TEXT PRIMARY KEY DEFAULT ('tte_' || lower(hex(randomblob(16)))),
  tracking_id TEXT NOT NULL,

  -- Transfer details
  from_holder_id TEXT,
  to_holder_id TEXT NOT NULL,
  from_wallet_address TEXT,
  to_wallet_address TEXT,

  -- Hold duration snapshot at transfer
  hold_days_at_transfer INTEGER NOT NULL,
  time_state_at_transfer TEXT,
  utilities_revoked_count INTEGER DEFAULT 0,

  -- Blockchain details (for digital tokens)
  transaction_hash TEXT,
  blockchain_network TEXT,

  -- Transfer price (if sale)
  transfer_price_cents INTEGER,
  is_sale BOOLEAN DEFAULT FALSE,

  -- Audit
  transferred_at TEXT NOT NULL DEFAULT (datetime('now')),

  FOREIGN KEY (tracking_id) REFERENCES token_hold_tracking(tracking_id)
);

CREATE INDEX idx_token_transfer_events_tracking ON token_transfer_events(tracking_id);
CREATE INDEX idx_token_transfer_events_from ON token_transfer_events(from_holder_id);
CREATE INDEX idx_token_transfer_events_to ON token_transfer_events(to_holder_id);
CREATE INDEX idx_token_transfer_events_date ON token_transfer_events(transferred_at);

-- =============================================================================
-- COMPOSITE DEMAND + TIME INDEX
-- Combines market demand with temporal conviction signals
-- =============================================================================

CREATE TABLE IF NOT EXISTS composite_value_index (
  index_id TEXT PRIMARY KEY DEFAULT ('cvi_' || lower(hex(randomblob(16)))),

  -- Reference (can be physical or digital pricing)
  pricing_id TEXT NOT NULL,
  pricing_type TEXT NOT NULL, -- 'physical', 'digital'

  -- Market demand signal
  demand_index REAL NOT NULL DEFAULT 0.0,
  units_sold INTEGER NOT NULL DEFAULT 0,

  -- Time conviction signal
  avg_hold_days REAL DEFAULT 0.0,
  avg_time_multiplier REAL DEFAULT 1.0,
  holder_retention_rate REAL DEFAULT 0.0, -- % of original holders still holding

  -- Composite index
  composite_index REAL GENERATED ALWAYS AS (demand_index * avg_time_multiplier) STORED,

  -- Price impact
  time_adjusted_price_cents INTEGER,

  -- Snapshot timestamp
  snapshot_at TEXT NOT NULL DEFAULT (datetime('now')),

  -- Audit
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX idx_composite_value_index_pricing ON composite_value_index(pricing_id);
CREATE INDEX idx_composite_value_index_type ON composite_value_index(pricing_type);
CREATE INDEX idx_composite_value_index_composite ON composite_value_index(composite_index);
CREATE INDEX idx_composite_value_index_snapshot ON composite_value_index(snapshot_at);

-- =============================================================================
-- SEED DATA: TIME STATES
-- =============================================================================

INSERT INTO time_states (state_code, state_name, state_description, min_hold_days, max_hold_days, time_multiplier, display_order)
VALUES
  ('T0', 'Initial', 'New holder, base utility access', 0, 89, 1.0, 1),
  ('T1', 'Committed', 'Demonstrated 3-month commitment', 90, 364, 1.1, 2),
  ('T2', 'Established', 'One-year+ holder, enhanced authority', 365, 1094, 1.25, 3),
  ('T3', 'Steward', 'Multi-year holder, maximum influence', 1095, NULL, 1.5, 4);

-- =============================================================================
-- SEED DATA: TIME-BASED UTILITY UNLOCKS
-- =============================================================================

-- OE-D Time Unlocks
-- T0: Standard access
INSERT INTO time_utility_unlocks (
  edition_class_id,
  time_state_id,
  unlock_name,
  unlock_description,
  unlock_category,
  grants_preview_access,
  grants_voting_weight,
  grants_licensing_eligibility,
  grants_governance_rights,
  grants_upgrade_path
)
SELECT
  ec.edition_class_id,
  ts.state_id,
  'OE Base Access',
  'Standard viewing and access rights',
  'access',
  FALSE, 0, FALSE, FALSE, FALSE
FROM edition_classes ec, time_states ts
WHERE ec.edition_code = 'OE' AND ts.state_code = 'T0';

-- T1: Early drop previews
INSERT INTO time_utility_unlocks (
  edition_class_id,
  time_state_id,
  unlock_name,
  unlock_description,
  unlock_category,
  grants_preview_access,
  grants_priority_drops
)
SELECT
  ec.edition_class_id,
  ts.state_id,
  'Early Preview Access',
  'Preview new drops 48 hours before public release',
  'privilege',
  TRUE, TRUE
FROM edition_classes ec, time_states ts
WHERE ec.edition_code = 'OE' AND ts.state_code = 'T1';

-- T2: Limited voting signals
INSERT INTO time_utility_unlocks (
  edition_class_id,
  time_state_id,
  unlock_name,
  unlock_description,
  unlock_category,
  grants_voting_weight
)
SELECT
  ec.edition_class_id,
  ts.state_id,
  'Community Voice',
  'Limited voting weight on platform proposals',
  'governance',
  1
FROM edition_classes ec, time_states ts
WHERE ec.edition_code = 'OE' AND ts.state_code = 'T2';

-- T3: Upgrade eligibility
INSERT INTO time_utility_unlocks (
  edition_class_id,
  time_state_id,
  unlock_name,
  unlock_description,
  unlock_category,
  grants_upgrade_path
)
SELECT
  ec.edition_class_id,
  ts.state_id,
  'Upgrade Path',
  'Eligibility to upgrade OE to LE through burn mechanism',
  'privilege',
  TRUE
FROM edition_classes ec, time_states ts
WHERE ec.edition_code = 'OE' AND ts.state_code = 'T3';

-- LE-D Time Unlocks
-- T0: Standard LE access
INSERT INTO time_utility_unlocks (
  edition_class_id,
  time_state_id,
  unlock_name,
  unlock_description,
  unlock_category,
  grants_preview_access,
  grants_voting_weight
)
SELECT
  ec.edition_class_id,
  ts.state_id,
  'LE Base Access',
  'Premium viewing and member access',
  'access',
  FALSE, 1
FROM edition_classes ec, time_states ts
WHERE ec.edition_code = 'LE' AND ts.state_code = 'T0';

-- T1: Priority drops
INSERT INTO time_utility_unlocks (
  edition_class_id,
  time_state_id,
  unlock_name,
  unlock_description,
  unlock_category,
  grants_priority_drops,
  grants_preview_access
)
SELECT
  ec.edition_class_id,
  ts.state_id,
  'Priority Access',
  'Priority allocation for new limited drops',
  'privilege',
  TRUE, TRUE
FROM edition_classes ec, time_states ts
WHERE ec.edition_code = 'LE' AND ts.state_code = 'T1';

-- T2: Conditional licensing eligibility
INSERT INTO time_utility_unlocks (
  edition_class_id,
  time_state_id,
  unlock_name,
  unlock_description,
  unlock_category,
  grants_licensing_eligibility
)
SELECT
  ec.edition_class_id,
  ts.state_id,
  'Licensing Eligibility',
  'Eligible to request editorial and limited commercial licensing',
  'licensing',
  TRUE
FROM edition_classes ec, time_states ts
WHERE ec.edition_code = 'LE' AND ts.state_code = 'T2';

-- T3: Governance weight increase
INSERT INTO time_utility_unlocks (
  edition_class_id,
  time_state_id,
  unlock_name,
  unlock_description,
  unlock_category,
  grants_voting_weight
)
SELECT
  ec.edition_class_id,
  ts.state_id,
  'Enhanced Governance',
  'Increased voting weight and proposal submission rights',
  'governance',
  5
FROM edition_classes ec, time_states ts
WHERE ec.edition_code = 'LE' AND ts.state_code = 'T3';

-- ME-D Time Unlocks
-- T0: Master access
INSERT INTO time_utility_unlocks (
  edition_class_id,
  time_state_id,
  unlock_name,
  unlock_description,
  unlock_category,
  grants_licensing_eligibility,
  grants_voting_weight
)
SELECT
  ec.edition_class_id,
  ts.state_id,
  'ME Base Access',
  'Canonical viewing and steward access',
  'access',
  TRUE, 10
FROM edition_classes ec, time_states ts
WHERE ec.edition_code = 'ME' AND ts.state_code = 'T0';

-- T1: Priority licensing review
INSERT INTO time_utility_unlocks (
  edition_class_id,
  time_state_id,
  unlock_name,
  unlock_description,
  unlock_category,
  grants_licensing_eligibility,
  grants_priority_drops
)
SELECT
  ec.edition_class_id,
  ts.state_id,
  'Priority Licensing',
  'Fast-track licensing review and approval process',
  'licensing',
  TRUE, TRUE
FROM edition_classes ec, time_states ts
WHERE ec.edition_code = 'ME' AND ts.state_code = 'T1';

-- T2: Derivative approval eligibility
INSERT INTO time_utility_unlocks (
  edition_class_id,
  time_state_id,
  unlock_name,
  unlock_description,
  unlock_category,
  grants_derivative_approval,
  grants_licensing_eligibility
)
SELECT
  ec.edition_class_id,
  ts.state_id,
  'Derivative Rights',
  'Eligible to create approved derivative works',
  'licensing',
  TRUE, TRUE
FROM edition_classes ec, time_states ts
WHERE ec.edition_code = 'ME' AND ts.state_code = 'T2';

-- T3: Ecosystem stewardship rights
INSERT INTO time_utility_unlocks (
  edition_class_id,
  time_state_id,
  unlock_name,
  unlock_description,
  unlock_category,
  grants_stewardship_rights,
  grants_governance_rights,
  grants_voting_weight
)
SELECT
  ec.edition_class_id,
  ts.state_id,
  'Ecosystem Steward',
  'Full stewardship rights including artist curation and protocol governance',
  'governance',
  TRUE, TRUE, 20
FROM edition_classes ec, time_states ts
WHERE ec.edition_code = 'ME' AND ts.state_code = 'T3';

-- =============================================================================
-- VIEWS
-- =============================================================================

-- View: Token Hold Summary
CREATE VIEW IF NOT EXISTS v_token_hold_summary AS
SELECT
  tht.tracking_id,
  tht.token_id,
  tht.token_type,
  m.title,
  m.artist_name,
  ec.edition_code,
  ec.edition_name,
  tht.current_holder_id,
  tht.wallet_address,

  -- Hold duration
  tht.hold_start_date,
  tht.total_hold_days,
  ts.state_code as current_time_state,
  ts.state_name as time_state_name,
  tht.time_multiplier,

  -- Transfer history
  tht.transfer_count,
  tht.last_transfer_date,

  -- Unlocked utilities
  tht.unlocked_utility_count,

  -- Days to next time state
  CASE
    WHEN ts.max_hold_days IS NOT NULL
    THEN ts.max_hold_days - tht.total_hold_days + 1
    ELSE NULL
  END as days_to_next_state,

  tht.is_active,
  tht.created_at

FROM token_hold_tracking tht
JOIN masters m ON tht.master_id = m.master_id
JOIN edition_classes ec ON tht.edition_class_id = ec.edition_class_id
LEFT JOIN time_states ts ON tht.current_time_state_id = ts.state_id;

-- View: Token Utility Inventory
CREATE VIEW IF NOT EXISTS v_token_utility_inventory AS
SELECT
  tht.tracking_id,
  tht.token_id,
  m.title,
  ec.edition_code,
  ts.state_code as time_state,

  -- Count utilities by category
  SUM(CASE WHEN tuu.unlock_category = 'access' THEN 1 ELSE 0 END) as access_utilities,
  SUM(CASE WHEN tuu.unlock_category = 'viewing' THEN 1 ELSE 0 END) as viewing_utilities,
  SUM(CASE WHEN tuu.unlock_category = 'licensing' THEN 1 ELSE 0 END) as licensing_utilities,
  SUM(CASE WHEN tuu.unlock_category = 'governance' THEN 1 ELSE 0 END) as governance_utilities,
  SUM(CASE WHEN tuu.unlock_category = 'privilege' THEN 1 ELSE 0 END) as privilege_utilities,

  -- Total unlocked
  COUNT(tus.state_id) as total_unlocked,

  -- Voting weight
  SUM(tuu.grants_voting_weight) as total_voting_weight

FROM token_hold_tracking tht
JOIN masters m ON tht.master_id = m.master_id
JOIN edition_classes ec ON tht.edition_class_id = ec.edition_class_id
LEFT JOIN time_states ts ON tht.current_time_state_id = ts.state_id
LEFT JOIN token_utility_state tus ON tht.tracking_id = tus.tracking_id AND tus.is_active = TRUE
LEFT JOIN time_utility_unlocks tuu ON tus.unlock_id = tuu.unlock_id
WHERE tht.is_active = TRUE
GROUP BY tht.tracking_id, tht.token_id, m.title, ec.edition_code, ts.state_code;

-- View: Time State Distribution
CREATE VIEW IF NOT EXISTS v_time_state_distribution AS
SELECT
  ec.edition_code,
  ts.state_code,
  ts.state_name,
  COUNT(tht.tracking_id) as token_count,
  AVG(tht.total_hold_days) as avg_hold_days,
  AVG(tht.time_multiplier) as avg_time_multiplier,
  SUM(CASE WHEN tht.transfer_count = 0 THEN 1 ELSE 0 END) as original_holders,
  ROUND(SUM(CASE WHEN tht.transfer_count = 0 THEN 1 ELSE 0 END) * 100.0 / COUNT(tht.tracking_id), 2) as original_holder_pct

FROM token_hold_tracking tht
JOIN edition_classes ec ON tht.edition_class_id = ec.edition_class_id
JOIN time_states ts ON tht.current_time_state_id = ts.state_id
WHERE tht.is_active = TRUE
GROUP BY ec.edition_code, ts.state_code, ts.state_name
ORDER BY ec.edition_code, ts.display_order;

-- =============================================================================
-- TRIGGERS
-- =============================================================================

-- Auto-update timestamps
CREATE TRIGGER IF NOT EXISTS trg_time_states_updated_at
AFTER UPDATE ON time_states
FOR EACH ROW
BEGIN
  UPDATE time_states
  SET updated_at = datetime('now')
  WHERE state_id = NEW.state_id;
END;

CREATE TRIGGER IF NOT EXISTS trg_token_hold_tracking_updated_at
AFTER UPDATE ON token_hold_tracking
FOR EACH ROW
BEGIN
  UPDATE token_hold_tracking
  SET updated_at = datetime('now')
  WHERE tracking_id = NEW.tracking_id;
END;

-- =============================================================================
-- VALIDATION QUERIES
-- =============================================================================

-- Verify time states
SELECT
  state_code,
  state_name,
  min_hold_days,
  max_hold_days,
  time_multiplier
FROM time_states
ORDER BY display_order;

-- Verify time utility unlocks per edition
SELECT
  ec.edition_code,
  ts.state_code,
  COUNT(tuu.unlock_id) as unlock_count,
  GROUP_CONCAT(DISTINCT tuu.unlock_category) as categories
FROM edition_classes ec
CROSS JOIN time_states ts
LEFT JOIN time_utility_unlocks tuu ON ec.edition_class_id = tuu.edition_class_id
  AND ts.state_id = tuu.time_state_id
GROUP BY ec.edition_code, ts.state_code
ORDER BY ec.edition_code, ts.display_order;

-- Migration complete
SELECT 'Migration 036: Time-Based Utility Unlock System - COMPLETE' as status;
