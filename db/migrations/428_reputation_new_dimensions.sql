-- Add exchange and licensing reputation dimensions

ALTER TABLE reputation_scores ADD COLUMN exchange_score REAL NOT NULL DEFAULT 0;
ALTER TABLE reputation_scores ADD COLUMN licensing_score REAL NOT NULL DEFAULT 0;
