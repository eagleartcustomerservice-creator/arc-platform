-- ─────────────────────────────────────────────────────────────────
-- 196  Action Challenges + Signatures — Two-step commit for
--      dangerous admin actions (anchor submit, fail, rotate, …).
--
--      Every destructive action requires a short-lived, nonce-bound,
--      payload-bound challenge that the admin must explicitly confirm.
--      The challenge is burned atomically when the action executes.
-- ─────────────────────────────────────────────────────────────────

-- ── Action Challenges ──────────────────────────────────────────

CREATE TABLE IF NOT EXISTS efos_action_challenges (
  challenge_id    TEXT PRIMARY KEY,          -- ach_<uuid>
  scope           TEXT NOT NULL,             -- "anchor.submit" | "anchor.fail" | …
  ref_kind        TEXT NOT NULL,             -- "anchor_job" | "incident" | …
  ref_id          TEXT NOT NULL,             -- e.g. anchor_job_id

  payload_hash    TEXT NOT NULL,             -- sha256(canonical(payload))
  nonce           TEXT NOT NULL UNIQUE,      -- random 32 bytes hex
  expires_at      TEXT NOT NULL,
  consumed_at     TEXT,

  actor_user_id   TEXT NOT NULL,             -- admin identity
  actor_roles_json TEXT NOT NULL DEFAULT '[]', -- snapshot at creation time
  created_at      TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_ach_scope_ref
  ON efos_action_challenges(scope, ref_kind, ref_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_ach_expires
  ON efos_action_challenges(expires_at);

-- ── Action Signatures (audit-grade proof of intent) ────────────

CREATE TABLE IF NOT EXISTS efos_action_signatures (
  signed_action_id TEXT PRIMARY KEY,         -- asi_<uuid>
  challenge_id     TEXT NOT NULL,
  scope            TEXT NOT NULL,
  ref_kind         TEXT NOT NULL,
  ref_id           TEXT NOT NULL,

  payload_hash     TEXT NOT NULL,
  nonce            TEXT NOT NULL,

  signature_type   TEXT NOT NULL,            -- "typed" | "webauthn" | "ed25519"
  signature_json   TEXT NOT NULL,            -- proof blob
  verified         INTEGER NOT NULL,         -- 1/0

  actor_user_id    TEXT NOT NULL,
  created_at       TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_asi_challenge
  ON efos_action_signatures(challenge_id);

CREATE INDEX IF NOT EXISTS idx_asi_scope_ref
  ON efos_action_signatures(scope, ref_kind, ref_id, created_at DESC);
