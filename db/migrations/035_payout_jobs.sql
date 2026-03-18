PRAGMA foreign_keys = ON;

-- =============================================================================
-- ORDER ITEMS: Individual items within marketplace orders with payment splits
-- =============================================================================

CREATE TABLE IF NOT EXISTS order_items (
  order_item_id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL,
  token_id TEXT NOT NULL,
  artist_person_id TEXT NOT NULL,

  -- Pricing
  price_cents INTEGER NOT NULL CHECK(price_cents >= 0),

  -- Payment splits
  platform_fee_cents INTEGER NOT NULL DEFAULT 0 CHECK(platform_fee_cents >= 0),
  artist_royalty_cents INTEGER NOT NULL DEFAULT 0 CHECK(artist_royalty_cents >= 0),

  -- Payout tracking
  payout_status TEXT NOT NULL DEFAULT 'escrowed' CHECK(payout_status IN (
    'escrowed',   -- Held pending payout
    'pending',    -- Included in pending payout job
    'paid',       -- Successfully paid out
    'cancelled'   -- Order cancelled/refunded
  )),
  payout_id TEXT,

  -- Audit trail
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),

  FOREIGN KEY(order_id) REFERENCES marketplace_orders(order_id),
  FOREIGN KEY(token_id) REFERENCES tokens(token_id),
  FOREIGN KEY(artist_person_id) REFERENCES people(person_id),
  FOREIGN KEY(payout_id) REFERENCES payout_jobs(payout_id)
);

CREATE INDEX IF NOT EXISTS idx_order_items_order
  ON order_items(order_id);

CREATE INDEX IF NOT EXISTS idx_order_items_token
  ON order_items(token_id);

CREATE INDEX IF NOT EXISTS idx_order_items_artist
  ON order_items(artist_person_id, payout_status);

CREATE INDEX IF NOT EXISTS idx_order_items_payout
  ON order_items(payout_id)
  WHERE payout_id IS NOT NULL;

-- =============================================================================
-- PAYOUT JOBS: Batch payout processing with state machine
-- =============================================================================

CREATE TABLE IF NOT EXISTS payout_jobs (
  payout_id TEXT PRIMARY KEY,

  -- Payee information
  payee_person_id TEXT NOT NULL,
  payee_type TEXT NOT NULL CHECK(payee_type IN ('artist', 'partner', 'platform')),

  -- Payout details
  gross_amount_cents INTEGER NOT NULL CHECK(gross_amount_cents >= 0),
  fee_cents INTEGER NOT NULL DEFAULT 0 CHECK(fee_cents >= 0),
  net_amount_cents INTEGER NOT NULL CHECK(net_amount_cents >= 0),
  currency TEXT NOT NULL DEFAULT 'USD',

  -- Period covered
  period_start TEXT NOT NULL,
  period_end TEXT NOT NULL,

  -- Items included in payout
  order_item_ids_json TEXT, -- Array of order_item_id values
  transaction_count INTEGER NOT NULL DEFAULT 0,

  -- State machine
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN (
    'pending',       -- Ready to process
    'processing',    -- Transfer in progress
    'completed',     -- Successfully paid
    'failed',        -- Transfer failed
    'cancelled'      -- Manually cancelled
  )),

  -- Stripe Connect references
  stripe_account_id TEXT,
  stripe_transfer_id TEXT,
  stripe_payout_id TEXT,

  -- Error tracking
  failure_reason TEXT,
  failure_code TEXT,
  retry_count INTEGER NOT NULL DEFAULT 0,

  -- Audit trail
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  processed_at TEXT,
  completed_at TEXT,
  cancelled_at TEXT,
  created_by TEXT NOT NULL DEFAULT 'system',

  -- Metadata
  metadata_json TEXT,

  FOREIGN KEY(payee_person_id) REFERENCES people(person_id)
);

-- Indexes for payout job queries
CREATE INDEX IF NOT EXISTS idx_payout_jobs_payee
  ON payout_jobs(payee_person_id, status);

CREATE INDEX IF NOT EXISTS idx_payout_jobs_status
  ON payout_jobs(status, created_at);

CREATE INDEX IF NOT EXISTS idx_payout_jobs_period
  ON payout_jobs(period_start, period_end);

CREATE INDEX IF NOT EXISTS idx_payout_jobs_stripe_transfer
  ON payout_jobs(stripe_transfer_id);

CREATE INDEX IF NOT EXISTS idx_payout_jobs_completed
  ON payout_jobs(completed_at)
  WHERE completed_at IS NOT NULL;

-- =============================================================================
-- PAYOUT ELIGIBILITY VIEW
-- =============================================================================

-- View showing artists with pending royalties ready for payout
CREATE VIEW IF NOT EXISTS v_payout_eligibility AS
SELECT
  p.person_id,
  p.full_name,
  p.email,
  COUNT(DISTINCT oi.order_item_id) as pending_items,
  SUM(oi.artist_royalty_cents) as pending_royalties_cents,
  MIN(oi.created_at) as oldest_pending_date,
  MAX(oi.created_at) as newest_pending_date
FROM people p
JOIN order_items oi ON p.person_id = oi.artist_person_id
WHERE oi.payout_status = 'escrowed'
  AND oi.artist_royalty_cents > 0
GROUP BY p.person_id, p.full_name, p.email
HAVING SUM(oi.artist_royalty_cents) >= 1000; -- Minimum $10.00 threshold

-- =============================================================================
-- PAYOUT HISTORY VIEW
-- =============================================================================

CREATE VIEW IF NOT EXISTS v_payout_history AS
SELECT
  pj.payout_id,
  pj.payee_person_id,
  p.full_name as payee_name,
  pj.net_amount_cents,
  pj.currency,
  pj.period_start,
  pj.period_end,
  pj.transaction_count,
  pj.status,
  pj.stripe_transfer_id,
  pj.completed_at,
  pj.created_at
FROM payout_jobs pj
JOIN people p ON pj.payee_person_id = p.person_id
ORDER BY pj.created_at DESC;

-- =============================================================================
-- PAYOUT ORDER ITEMS: Link order items to payout jobs
-- =============================================================================

CREATE TABLE IF NOT EXISTS payout_order_items (
  payout_item_id TEXT PRIMARY KEY,
  payout_id TEXT NOT NULL,
  order_item_id TEXT NOT NULL,
  artist_person_id TEXT NOT NULL,
  royalty_cents INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),

  FOREIGN KEY(payout_id) REFERENCES payout_jobs(payout_id) ON DELETE CASCADE,
  FOREIGN KEY(order_item_id) REFERENCES order_items(order_item_id),
  FOREIGN KEY(artist_person_id) REFERENCES people(person_id),

  UNIQUE(payout_id, order_item_id)
);

CREATE INDEX IF NOT EXISTS idx_payout_order_items_payout
  ON payout_order_items(payout_id);

CREATE INDEX IF NOT EXISTS idx_payout_order_items_order_item
  ON payout_order_items(order_item_id);

CREATE INDEX IF NOT EXISTS idx_payout_order_items_artist
  ON payout_order_items(artist_person_id);
