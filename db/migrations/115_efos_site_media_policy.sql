PRAGMA foreign_keys = ON;

-- ============================================================================
-- 115 — EFOS site-level media policy
--
-- Makes automatic-sensing enforcement site-policy driven instead of env-only.
-- ============================================================================

ALTER TABLE eagle_sites
ADD COLUMN media_policy_mode TEXT NOT NULL DEFAULT 'automatic_only'
CHECK(media_policy_mode IN ('automatic_only', 'mixed'));

ALTER TABLE eagle_sites
ADD COLUMN media_policy_allow_operator_override INTEGER NOT NULL DEFAULT 0
CHECK(media_policy_allow_operator_override IN (0, 1));

ALTER TABLE eagle_sites
ADD COLUMN media_policy_unknown_media_policy TEXT NOT NULL DEFAULT 'hard_block'
CHECK(media_policy_unknown_media_policy IN ('hard_block', 'warn'));

UPDATE eagle_sites
SET media_policy_allow_operator_override = 0
WHERE media_policy_mode = 'automatic_only';
