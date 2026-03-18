-- Link merch order items to production jobs
ALTER TABLE merch_order_items ADD COLUMN production_job_ids TEXT;
