CREATE TABLE IF NOT EXISTS profiles (
  sha256 TEXT PRIMARY KEY,
  label TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('icc_rgb', 'icc_cmyk', 'icc_gray', 'colorspace')),
  bytes INTEGER NOT NULL CHECK (bytes >= 0),
  object_key TEXT NOT NULL,
  approval_state TEXT NOT NULL CHECK (approval_state IN ('staged', 'approved', 'archived')),
  uploaded_by TEXT NOT NULL,
  uploaded_at TEXT NOT NULL,
  approved_by TEXT DEFAULT NULL,
  approved_at TEXT DEFAULT NULL,
  archived_at TEXT DEFAULT NULL
);

CREATE INDEX IF NOT EXISTS idx_profiles_state ON profiles(approval_state, uploaded_at);
CREATE INDEX IF NOT EXISTS idx_profiles_kind ON profiles(kind, approval_state);
