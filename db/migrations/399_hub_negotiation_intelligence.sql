-- Hub Negotiation: offer/counteroffer workflow for licensing deals
CREATE TABLE IF NOT EXISTS hub_negotiation_offers (
  offer_id TEXT PRIMARY KEY,
  deal_id TEXT NOT NULL,
  proposer_person_id TEXT NOT NULL,
  offer_type TEXT NOT NULL CHECK(offer_type IN ('initial','counter','final','accept','reject','withdraw')),
  terms_json TEXT NOT NULL DEFAULT '{}',
  amount_usd REAL,
  message TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','accepted','rejected','expired','withdrawn')),
  expires_at TEXT,
  parent_offer_id TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  responded_at TEXT
);

-- Cultural Intelligence: trend snapshots and insights
CREATE TABLE IF NOT EXISTS hub_cultural_trends (
  trend_id TEXT PRIMARY KEY,
  dimension TEXT NOT NULL CHECK(dimension IN ('exhibition','quality','community','institutional','market','overall')),
  period TEXT NOT NULL CHECK(period IN ('daily','weekly','monthly')),
  period_start TEXT NOT NULL,
  avg_score REAL NOT NULL DEFAULT 0,
  top_master_id TEXT,
  top_score REAL,
  asset_count INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(dimension, period, period_start)
);

CREATE TABLE IF NOT EXISTS hub_cultural_insights (
  insight_id TEXT PRIMARY KEY,
  insight_type TEXT NOT NULL CHECK(insight_type IN ('rising_star','declining','breakout','sleeper','institutional_darling','community_favorite')),
  master_id TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT,
  confidence REAL NOT NULL DEFAULT 0.5,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
