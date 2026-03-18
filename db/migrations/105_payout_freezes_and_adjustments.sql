-- Migration 105: Payout Freezes & Artist Balance Adjustments
--
-- Adds payout freeze mechanism for refund clawbacks, dispute losses, and
-- compliance holds. Also creates the artist_balance_adjustments table
-- (already referenced in payments.ts but never created).

-- ── Payout Freezes ──────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS payout_freezes (
  freeze_id          TEXT PRIMARY KEY,
  person_id          TEXT NOT NULL,
  reason             TEXT NOT NULL CHECK(reason IN (
                       'refund_clawback',
                       'dispute_loss',
                       'compliance_hold',
                       'manual'
                     )),
  trigger_event_id   TEXT,           -- stripe_refund_id, stripe_dispute_id, or manual ref
  trigger_order_id   TEXT,           -- related order, if any
  amount_cents       INTEGER NOT NULL,
  status             TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'lifted')),
  created_at         TEXT NOT NULL DEFAULT (datetime('now')),
  lifted_at          TEXT,
  lifted_by          TEXT,
  notes              TEXT,

  FOREIGN KEY(person_id) REFERENCES people(person_id)
);

CREATE INDEX IF NOT EXISTS idx_payout_freeze_person_status ON payout_freezes(person_id, status);
CREATE INDEX IF NOT EXISTS idx_payout_freeze_created ON payout_freezes(created_at);

-- ── Artist Balance Adjustments ──────────────────────────────────────────────
-- Tracks negative balance entries from refund clawbacks and dispute losses.
-- Referenced by payments.ts but was never created.
CREATE TABLE IF NOT EXISTS artist_balance_adjustments (
  adjustment_id      TEXT PRIMARY KEY,
  artist_person_id   TEXT NOT NULL,
  amount_cents       INTEGER NOT NULL,  -- negative for clawbacks
  reason             TEXT NOT NULL,
  order_id           TEXT,
  stripe_refund_id   TEXT,
  stripe_dispute_id  TEXT,
  created_at         TEXT NOT NULL DEFAULT (datetime('now')),

  FOREIGN KEY(artist_person_id) REFERENCES people(person_id)
);

CREATE INDEX IF NOT EXISTS idx_balance_adj_artist ON artist_balance_adjustments(artist_person_id);
CREATE INDEX IF NOT EXISTS idx_balance_adj_order ON artist_balance_adjustments(order_id);
