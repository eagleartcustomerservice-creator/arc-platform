-- Migration 194: Add fail_reason to efos_tail_anchor_batches
--
-- efos_anchor_jobs already has failure_code + failure_detail (migration 152).
-- efos_tail_anchor_batches has confirmed_at (migration 176) but no failure
-- tracking column; add fail_reason TEXT for scheduler-side failure notes.

ALTER TABLE efos_tail_anchor_batches ADD COLUMN fail_reason TEXT NULL;
