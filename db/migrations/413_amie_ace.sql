-- Migration 413: AMIE Market Intelligence + ACE Autonomous Curator

CREATE TABLE IF NOT EXISTS amie_artist_indexes (
  index_id            TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  artist_id           TEXT NOT NULL,
  performance_score   REAL NOT NULL DEFAULT 0,
  sales_volume        INTEGER DEFAULT 0,
  price_growth        REAL DEFAULT 0,
  collector_demand    REAL DEFAULT 0,
  listing_activity    INTEGER DEFAULT 0,
  liquidity_score     REAL DEFAULT 0,
  market_cap_cents    INTEGER DEFAULT 0,
  created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_amie_artist ON amie_artist_indexes(artist_id);
CREATE INDEX IF NOT EXISTS idx_amie_performance ON amie_artist_indexes(performance_score);

CREATE TABLE IF NOT EXISTS amie_artwork_valuations (
  valuation_id        TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  artwork_id          TEXT NOT NULL,
  estimated_value_cents INTEGER NOT NULL DEFAULT 0,
  last_sale_price_cents INTEGER,
  demand_factor       REAL DEFAULT 0,
  artist_growth_factor REAL DEFAULT 0,
  liquidity_score     REAL DEFAULT 0,
  valuation_method    TEXT NOT NULL DEFAULT 'algorithmic'
    CHECK(valuation_method IN ('algorithmic','manual','market')),
  created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_amie_val_artwork ON amie_artwork_valuations(artwork_id);

CREATE TABLE IF NOT EXISTS ace_discovery_scores (
  score_id            TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  artwork_id          TEXT NOT NULL,
  artist_id           TEXT NOT NULL,
  visual_quality      REAL DEFAULT 0,
  artist_momentum     REAL DEFAULT 0,
  market_demand       REAL DEFAULT 0,
  collector_interest  REAL DEFAULT 0,
  rarity              REAL DEFAULT 0,
  discovery_score     REAL NOT NULL DEFAULT 0,
  created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_ace_disc_artwork ON ace_discovery_scores(artwork_id);
CREATE INDEX IF NOT EXISTS idx_ace_disc_score ON ace_discovery_scores(discovery_score);
CREATE INDEX IF NOT EXISTS idx_ace_disc_artist ON ace_discovery_scores(artist_id);
