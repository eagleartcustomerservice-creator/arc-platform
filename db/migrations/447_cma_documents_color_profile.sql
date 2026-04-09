-- db/migrations/447_cma_documents_color_profile.sql
-- Adds ICC color profile tracking to documents so CMA and CMS match color literally.

ALTER TABLE cma_documents ADD COLUMN color_profile TEXT NOT NULL DEFAULT 'sRGB';
ALTER TABLE cma_documents ADD COLUMN color_profile_icc_path TEXT DEFAULT NULL;
