CREATE TABLE IF NOT EXISTS cpc (
  id TEXT PRIMARY KEY,
  label TEXT NOT NULL,
  working_space TEXT NOT NULL CHECK (working_space IN ('AdobeRGB1998', 'sRGB', 'ProPhotoRGB')),
  output_profile_sha256 TEXT NOT NULL,
  approval_state TEXT NOT NULL CHECK (approval_state IN ('staged', 'approved', 'archived')),
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  approved_by TEXT DEFAULT NULL,
  approved_at TEXT DEFAULT NULL,
  archived_at TEXT DEFAULT NULL,
  FOREIGN KEY (output_profile_sha256) REFERENCES profiles(sha256)
);

CREATE INDEX IF NOT EXISTS idx_cpc_state ON cpc(approval_state, created_at);
CREATE INDEX IF NOT EXISTS idx_cpc_output_profile ON cpc(output_profile_sha256);
