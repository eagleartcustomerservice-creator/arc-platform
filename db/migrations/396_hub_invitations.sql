-- Hub Phase 4a: Invitation System
-- Token-based invite codes with tier tracking and referral chains

CREATE TABLE IF NOT EXISTS hub_invitations (
  invitation_id TEXT PRIMARY KEY,
  invite_code TEXT NOT NULL UNIQUE,
  inviter_person_id TEXT NOT NULL,
  invitee_email TEXT,
  invitee_person_id TEXT,
  tier TEXT NOT NULL DEFAULT 'standard' CHECK(tier IN ('founding','pioneer','early','standard')),
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','accepted','expired','revoked')),
  message TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  accepted_at TEXT,
  expires_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_hub_inv_code ON hub_invitations(invite_code);
CREATE INDEX IF NOT EXISTS idx_hub_inv_inviter ON hub_invitations(inviter_person_id);
CREATE INDEX IF NOT EXISTS idx_hub_inv_status ON hub_invitations(status);

-- Founding Artist Program: tier tracking and milestones
CREATE TABLE IF NOT EXISTS hub_artist_tiers (
  person_id TEXT PRIMARY KEY,
  tier TEXT NOT NULL DEFAULT 'emerging' CHECK(tier IN ('founding','pioneer','established','emerging')),
  enrolled_at TEXT NOT NULL DEFAULT (datetime('now')),
  milestone_count INTEGER NOT NULL DEFAULT 0,
  perks_json TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS hub_artist_milestones (
  milestone_id TEXT PRIMARY KEY,
  person_id TEXT NOT NULL,
  milestone_type TEXT NOT NULL CHECK(milestone_type IN ('first_asset','first_sale','first_exhibition','quality_threshold','community_contribution','ten_assets','hundred_sales','institutional_recognition')),
  detail_json TEXT,
  achieved_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_hub_milestones_person ON hub_artist_milestones(person_id);
