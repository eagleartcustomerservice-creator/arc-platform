-- 223_fraud_review_open_dedupe.sql
--
-- Keep at most one open fraud review per master asset.
-- Open statuses are: pending, in_review.

DELETE FROM fraud_review_queue
WHERE rowid IN (
  SELECT older.rowid
  FROM fraud_review_queue older
  JOIN fraud_review_queue newer
    ON older.master_id = newer.master_id
   AND older.status IN ('pending', 'in_review')
   AND newer.status IN ('pending', 'in_review')
   AND (
     older.created_at < newer.created_at
     OR (older.created_at = newer.created_at AND older.rowid < newer.rowid)
   )
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_fraud_review_queue_open_master
  ON fraud_review_queue(master_id)
  WHERE status IN ('pending', 'in_review');
