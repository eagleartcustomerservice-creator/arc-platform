PRAGMA foreign_keys = ON;

-- Era status
CREATE TABLE IF NOT EXISTS eras (
  era_id TEXT PRIMARY KEY,
  status TEXT NOT NULL CHECK(status IN ('planned','active','closed'))
);

-- Capture session outcome (for captured->mastered guard)
CREATE TABLE IF NOT EXISTS capture_sessions (
  master_id TEXT PRIMARY KEY,
  result TEXT NOT NULL CHECK(result IN ('pass','fail')),
  updated_at TEXT NOT NULL,
  FOREIGN KEY(master_id) REFERENCES master_assets(master_id) ON DELETE CASCADE
);

-- Archive package restore test (guards for mastered + archived)
CREATE TABLE IF NOT EXISTS archive_packages (
  master_id TEXT PRIMARY KEY,
  restore_test_status TEXT NOT NULL CHECK(restore_test_status IN ('pass','fail')),
  updated_at TEXT NOT NULL,
  FOREIGN KEY(master_id) REFERENCES master_assets(master_id) ON DELETE CASCADE
);

-- Metadata core (multiple guards)
CREATE TABLE IF NOT EXISTS metadata_cores (
  master_id TEXT PRIMARY KEY,
  metadata_version INTEGER NOT NULL,
  rights_profile_id TEXT,
  edition_policy_id TEXT,
  updated_at TEXT NOT NULL,
  FOREIGN KEY(master_id) REFERENCES master_assets(master_id) ON DELETE CASCADE
);

-- Rights profile lock gate
CREATE TABLE IF NOT EXISTS rights_profiles (
  rights_profile_id TEXT PRIMARY KEY,
  locked_at TEXT
);

-- Edition policy lock gate
CREATE TABLE IF NOT EXISTS edition_policies (
  edition_policy_id TEXT PRIMARY KEY,
  locked_at TEXT
);

-- Orders settlement gate (for distributed->archived guard)
CREATE TABLE IF NOT EXISTS orders (
  order_id TEXT PRIMARY KEY,
  master_id TEXT NOT NULL,
  settlement_state TEXT NOT NULL CHECK(settlement_state IN ('open','settled','refunded','void')),
  updated_at TEXT NOT NULL,
  FOREIGN KEY(master_id) REFERENCES master_assets(master_id) ON DELETE CASCADE
);

-- Licenses gate (for distributed->archived guard)
CREATE TABLE IF NOT EXISTS licenses (
  license_id TEXT PRIMARY KEY,
  master_id TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('draft','active','expired','revoked')),
  updated_at TEXT NOT NULL,
  FOREIGN KEY(master_id) REFERENCES master_assets(master_id) ON DELETE CASCADE
);

-- Utilities gate (for distributed->archived guard)
CREATE TABLE IF NOT EXISTS utilities (
  utility_id TEXT PRIMARY KEY,
  master_id TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('locked','active','expired','revoked')),
  updated_at TEXT NOT NULL,
  FOREIGN KEY(master_id) REFERENCES master_assets(master_id) ON DELETE CASCADE
);

-- Seed an active era (dev convenience)
INSERT OR IGNORE INTO eras(era_id, status) VALUES ('era1', 'active');
