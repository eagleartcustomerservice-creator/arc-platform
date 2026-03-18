PRAGMA foreign_keys = ON;

-- ============================================================================
-- TRUST BOUNDARY BACKFILL
-- Purpose:
--   - Fill missing content hashes / object keys for legacy media rows.
--   - Fill missing certification digest + identity binding fields for legacy rows.
-- Notes:
--   - Idempotent: safe to run multiple times.
--   - Does not overwrite existing non-empty values.
-- ============================================================================

-- --------------------------------------------------------------------------
-- Media backfill: infer SHA-256 from linked master asset digest (when possible)
-- --------------------------------------------------------------------------
UPDATE media_files
SET content_hash_sha256 = (
  SELECT lower(trim(ma.asset_digest))
  FROM master_asset_media mam
  JOIN master_assets ma ON ma.master_id = mam.master_id
  WHERE mam.file_id = media_files.file_id
    AND mam.media_role IN ('primary', 'proof')
    AND ma.asset_digest IS NOT NULL
    AND length(trim(ma.asset_digest)) = 64
  LIMIT 1
)
WHERE (content_hash_sha256 IS NULL OR length(trim(content_hash_sha256)) = 0)
  AND EXISTS (
    SELECT 1
    FROM master_asset_media mam
    JOIN master_assets ma ON ma.master_id = mam.master_id
    WHERE mam.file_id = media_files.file_id
      AND mam.media_role IN ('primary', 'proof')
      AND ma.asset_digest IS NOT NULL
      AND length(trim(ma.asset_digest)) = 64
  );

UPDATE media_files
SET storage_provider = 'filesystem'
WHERE storage_provider IS NULL OR length(trim(storage_provider)) = 0;

UPDATE media_files
SET bucket_name = 'local'
WHERE bucket_name IS NULL OR length(trim(bucket_name)) = 0;

-- Build deterministic content-addressed object key for legacy rows missing object_key.
UPDATE media_files
SET object_key =
  'media/sha256/'
  || substr(lower(trim(content_hash_sha256)), 1, 2)
  || '/'
  || substr(lower(trim(content_hash_sha256)), 3, 2)
  || '/'
  || lower(trim(content_hash_sha256))
  || '.'
  || CASE
      WHEN instr(stored_filename, '.') > 0 THEN lower(substr(stored_filename, instr(stored_filename, '.') + 1))
      ELSE 'bin'
    END
WHERE (object_key IS NULL OR length(trim(object_key)) = 0)
  AND content_hash_sha256 IS NOT NULL
  AND length(trim(content_hash_sha256)) = 64
  AND NOT EXISTS (
    SELECT 1
    FROM media_files mf2
    WHERE mf2.file_id <> media_files.file_id
      AND COALESCE(trim(mf2.storage_provider), 'filesystem') = COALESCE(trim(media_files.storage_provider), 'filesystem')
      AND COALESCE(trim(mf2.bucket_name), 'local') = COALESCE(trim(media_files.bucket_name), 'local')
      AND mf2.object_key =
        'media/sha256/'
        || substr(lower(trim(media_files.content_hash_sha256)), 1, 2)
        || '/'
        || substr(lower(trim(media_files.content_hash_sha256)), 3, 2)
        || '/'
        || lower(trim(media_files.content_hash_sha256))
        || '.'
        || CASE
            WHEN instr(media_files.stored_filename, '.') > 0 THEN lower(substr(media_files.stored_filename, instr(media_files.stored_filename, '.') + 1))
            ELSE 'bin'
          END
  );

-- --------------------------------------------------------------------------
-- Certification backfill: digest binding + capture/calibration + verify payload
-- --------------------------------------------------------------------------
UPDATE optical_certifications
SET asset_digest_sha256 = COALESCE(
  NULLIF(lower(trim(asset_digest_sha256)), ''),
  (
    SELECT lower(trim(mas.content_fingerprint))
    FROM master_asset_archive_state mas
    WHERE mas.master_id = optical_certifications.master_id
      AND mas.content_fingerprint IS NOT NULL
      AND length(trim(mas.content_fingerprint)) = 64
    LIMIT 1
  ),
  (
    SELECT lower(trim(ma.asset_digest))
    FROM master_assets ma
    WHERE ma.master_id = optical_certifications.master_id
      AND ma.asset_digest IS NOT NULL
      AND length(trim(ma.asset_digest)) = 64
    LIMIT 1
  )
)
WHERE asset_digest_sha256 IS NULL OR length(trim(asset_digest_sha256)) = 0;

UPDATE optical_certifications
SET digest_source = CASE
  WHEN EXISTS (
    SELECT 1
    FROM master_asset_archive_state mas
    WHERE mas.master_id = optical_certifications.master_id
      AND lower(trim(mas.content_fingerprint)) = lower(trim(optical_certifications.asset_digest_sha256))
  ) THEN 'archive_fingerprint'
  WHEN EXISTS (
    SELECT 1
    FROM master_assets ma
    WHERE ma.master_id = optical_certifications.master_id
      AND lower(trim(ma.asset_digest)) = lower(trim(optical_certifications.asset_digest_sha256))
  ) THEN 'master_asset_asset_digest'
  ELSE 'certification_backfill'
END
WHERE (digest_source IS NULL OR length(trim(digest_source)) = 0)
  AND asset_digest_sha256 IS NOT NULL
  AND length(trim(asset_digest_sha256)) = 64;

UPDATE optical_certifications
SET capture_session_id = (
  SELECT cs.session_id
  FROM capture_sessions_v2 cs
  WHERE cs.master_id = optical_certifications.master_id
  ORDER BY
    CASE cs.status
      WHEN 'approved' THEN 0
      WHEN 'qc' THEN 1
      ELSE 9
    END,
    COALESCE(cs.completed_at, cs.started_at, cs.created_at) DESC
  LIMIT 1
)
WHERE capture_session_id IS NULL OR length(trim(capture_session_id)) = 0;

UPDATE optical_certifications
SET capture_session_snapshot_json = (
  SELECT
    '{'
    || '"session_id":"' || replace(cs.session_id, '"', '') || '",'
    || '"status":"' || replace(cs.status, '"', '') || '",'
    || '"color_calibration_id":'
      || CASE
           WHEN cs.color_calibration_id IS NULL THEN 'null'
           ELSE '"' || replace(cs.color_calibration_id, '"', '') || '"'
         END
    || '}'
  FROM capture_sessions_v2 cs
  WHERE cs.session_id = optical_certifications.capture_session_id
  LIMIT 1
)
WHERE (capture_session_snapshot_json IS NULL OR length(trim(capture_session_snapshot_json)) = 0)
  AND capture_session_id IS NOT NULL;

UPDATE optical_certifications
SET capture_session_snapshot_json = '{}'
WHERE capture_session_snapshot_json IS NULL OR length(trim(capture_session_snapshot_json)) = 0;

UPDATE optical_certifications
SET calibration_context_json =
  '{'
  || '"color_calibration_id":null,'
  || '"target_chart":null,'
  || '"profile":'
    || CASE
         WHEN color_profile IS NULL THEN 'null'
         ELSE '"' || replace(color_profile, '"', '') || '"'
       END
  || '}'
WHERE calibration_context_json IS NULL OR length(trim(calibration_context_json)) = 0;

UPDATE optical_certifications
SET verification_url = '/public/verify-certificate?certificate_number=' || certificate_number
WHERE (verification_url IS NULL OR length(trim(verification_url)) = 0)
  AND certificate_number IS NOT NULL
  AND length(trim(certificate_number)) > 0;

UPDATE optical_certifications
SET qr_payload =
  '{'
  || '"certificate_number":"' || replace(certificate_number, '"', '') || '",'
  || '"qr_code_hash":"' || replace(COALESCE(qr_code_hash, ''), '"', '') || '",'
  || '"asset_digest_sha256":"' || replace(COALESCE(lower(trim(asset_digest_sha256)), ''), '"', '') || '",'
  || '"verify_url":"' || replace(COALESCE(verification_url, ''), '"', '') || '"'
  || '}'
WHERE (qr_payload IS NULL OR length(trim(qr_payload)) = 0)
  AND certificate_number IS NOT NULL
  AND length(trim(certificate_number)) > 0;
