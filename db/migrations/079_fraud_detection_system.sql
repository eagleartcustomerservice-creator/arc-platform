-- Migration: Fraud Detection System
-- Purpose: AI-powered fraud detection and authentication verification
-- Created: 2026-02-16
-- Dependencies: Requires master_assets, image_files, vision_analysis tables

-- ============================================================================
-- Fraud Detection Scans Table
-- ============================================================================

-- Stores fraud detection scan results for each master asset
CREATE TABLE IF NOT EXISTS fraud_detection_scans (
  scan_id TEXT PRIMARY KEY,
  master_id TEXT NOT NULL,
  scan_type TEXT NOT NULL CHECK(scan_type IN ('duplicate', 'manipulation', 'copyright', 'statistical', 'full')),
  risk_score REAL NOT NULL CHECK(risk_score >= 0 AND risk_score <= 1), -- 0=safe, 1=high risk
  confidence REAL NOT NULL CHECK(confidence >= 0 AND confidence <= 1),
  status TEXT NOT NULL CHECK(status IN ('pending', 'processing', 'completed', 'failed')),
  scanned_at TEXT NOT NULL DEFAULT (datetime('now')),
  completed_at TEXT,
  scan_duration_ms INTEGER,
  ai_model_version TEXT NOT NULL DEFAULT 'fraud_detection_v1',
  FOREIGN KEY (master_id) REFERENCES master_assets(master_id)
);

CREATE INDEX IF NOT EXISTS idx_fraud_scans_master
  ON fraud_detection_scans(master_id, scanned_at DESC);

CREATE INDEX IF NOT EXISTS idx_fraud_scans_risk
  ON fraud_detection_scans(risk_score DESC)
  WHERE status = 'completed' AND risk_score > 0.5;

-- ============================================================================
-- Fraud Flags Table (Detailed findings per scan)
-- ============================================================================

CREATE TABLE IF NOT EXISTS fraud_flags (
  flag_id TEXT PRIMARY KEY,
  scan_id TEXT NOT NULL,
  flag_type TEXT NOT NULL CHECK(flag_type IN (
    'duplicate_suspected',
    'duplicate_confirmed',
    'manipulation_detected',
    'gan_generated',
    'photoshop_detected',
    'copyright_match',
    'stolen_artwork',
    'statistical_anomaly',
    'metadata_inconsistency',
    'low_quality_forgery'
  )),
  severity TEXT NOT NULL CHECK(severity IN ('low', 'medium', 'high', 'critical')),
  confidence REAL NOT NULL CHECK(confidence >= 0 AND confidence <= 1),
  evidence_data JSON NOT NULL, -- Detailed evidence (hashes, URLs, scores, etc.)
  recommended_action TEXT NOT NULL CHECK(recommended_action IN (
    'approve',
    'manual_review',
    'reject',
    'contact_authorities'
  )),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (scan_id) REFERENCES fraud_detection_scans(scan_id)
);

CREATE INDEX IF NOT EXISTS idx_fraud_flags_scan
  ON fraud_flags(scan_id);

CREATE INDEX IF NOT EXISTS idx_fraud_flags_severity
  ON fraud_flags(severity, created_at DESC)
  WHERE severity IN ('high', 'critical');

-- ============================================================================
-- Perceptual Hashes Table (For duplicate detection)
-- ============================================================================

-- Stores multiple perceptual hash types for fast similarity matching
CREATE TABLE IF NOT EXISTS perceptual_hashes (
  hash_id TEXT PRIMARY KEY,
  master_id TEXT NOT NULL,
  image_file_id TEXT NOT NULL,
  hash_type TEXT NOT NULL CHECK(hash_type IN ('phash', 'dhash', 'ahash', 'whash', 'colorhash')),
  hash_value TEXT NOT NULL, -- Hex-encoded hash
  hash_bits INTEGER NOT NULL DEFAULT 64, -- Hash size in bits
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (master_id) REFERENCES master_assets(master_id),
  FOREIGN KEY (image_file_id) REFERENCES image_files(file_id),
  UNIQUE(master_id, image_file_id, hash_type)
);

-- Index for fast hash lookups (duplicate detection)
CREATE INDEX IF NOT EXISTS idx_perceptual_hashes_value
  ON perceptual_hashes(hash_type, hash_value);

CREATE INDEX IF NOT EXISTS idx_perceptual_hashes_master
  ON perceptual_hashes(master_id);

-- ============================================================================
-- Reverse Image Search Results Table
-- ============================================================================

-- Stores results from reverse image search APIs (Google Vision, TinEye, etc.)
CREATE TABLE IF NOT EXISTS reverse_image_searches (
  search_id TEXT PRIMARY KEY,
  master_id TEXT NOT NULL,
  image_file_id TEXT NOT NULL,
  search_provider TEXT NOT NULL CHECK(search_provider IN ('google_vision', 'tineye', 'yandex', 'bing')),
  total_matches INTEGER NOT NULL DEFAULT 0,
  best_match_url TEXT,
  best_match_similarity REAL CHECK(best_match_similarity >= 0 AND best_match_similarity <= 1),
  search_results JSON, -- Full results from API
  searched_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (master_id) REFERENCES master_assets(master_id),
  FOREIGN KEY (image_file_id) REFERENCES image_files(file_id)
);

CREATE INDEX IF NOT EXISTS idx_reverse_searches_master
  ON reverse_image_searches(master_id, searched_at DESC);

CREATE INDEX IF NOT EXISTS idx_reverse_searches_matches
  ON reverse_image_searches(total_matches DESC)
  WHERE total_matches > 0;

-- ============================================================================
-- Copyright Database Matches Table
-- ============================================================================

-- Stores matches against copyright databases (WIPO, USPTO, Getty, etc.)
CREATE TABLE IF NOT EXISTS copyright_matches (
  match_id TEXT PRIMARY KEY,
  master_id TEXT NOT NULL,
  copyright_database TEXT NOT NULL CHECK(copyright_database IN ('wipo', 'uspto', 'getty', 'shutterstock', 'custom')),
  match_type TEXT NOT NULL CHECK(match_type IN ('exact', 'similar', 'partial')),
  copyright_holder TEXT,
  registration_number TEXT,
  registration_date TEXT,
  match_confidence REAL NOT NULL CHECK(match_confidence >= 0 AND match_confidence <= 1),
  match_details JSON,
  checked_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (master_id) REFERENCES master_assets(master_id)
);

CREATE INDEX IF NOT EXISTS idx_copyright_matches_master
  ON copyright_matches(master_id);

CREATE INDEX IF NOT EXISTS idx_copyright_matches_confidence
  ON copyright_matches(match_confidence DESC)
  WHERE match_confidence > 0.7;

-- ============================================================================
-- GAN Detection Results Table
-- ============================================================================

-- Stores results from GAN/AI-generated image detection
CREATE TABLE IF NOT EXISTS gan_detection_results (
  detection_id TEXT PRIMARY KEY,
  master_id TEXT NOT NULL,
  image_file_id TEXT NOT NULL,
  detection_model TEXT NOT NULL DEFAULT 'cnn_detection_v1', -- Model used for detection
  is_gan_generated BOOLEAN NOT NULL DEFAULT 0,
  gan_probability REAL NOT NULL CHECK(gan_probability >= 0 AND gan_probability <= 1),
  gan_type TEXT, -- 'stylegan', 'progan', 'dall-e', 'midjourney', etc.
  confidence REAL NOT NULL CHECK(confidence >= 0 AND confidence <= 1),
  detection_details JSON,
  detected_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (master_id) REFERENCES master_assets(master_id),
  FOREIGN KEY (image_file_id) REFERENCES image_files(file_id)
);

CREATE INDEX IF NOT EXISTS idx_gan_detection_master
  ON gan_detection_results(master_id);

CREATE INDEX IF NOT EXISTS idx_gan_detection_positive
  ON gan_detection_results(is_gan_generated, gan_probability DESC)
  WHERE is_gan_generated = 1;

-- ============================================================================
-- Statistical Anomaly Detection Table
-- ============================================================================

-- Stores statistical anomaly flags based on capture metadata, quality signals, etc.
CREATE TABLE IF NOT EXISTS statistical_anomalies (
  anomaly_id TEXT PRIMARY KEY,
  master_id TEXT NOT NULL,
  anomaly_type TEXT NOT NULL CHECK(anomaly_type IN (
    'quality_outlier',
    'metadata_outlier',
    'capture_pattern_anomaly',
    'workflow_anomaly',
    'timing_anomaly',
    'equipment_inconsistency'
  )),
  anomaly_score REAL NOT NULL CHECK(anomaly_score >= 0 AND anomaly_score <= 1),
  baseline_mean REAL,
  baseline_stddev REAL,
  observed_value REAL,
  z_score REAL, -- Standard deviations from mean
  anomaly_details JSON,
  detected_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (master_id) REFERENCES master_assets(master_id)
);

CREATE INDEX IF NOT EXISTS idx_statistical_anomalies_master
  ON statistical_anomalies(master_id);

CREATE INDEX IF NOT EXISTS idx_statistical_anomalies_score
  ON statistical_anomalies(anomaly_score DESC)
  WHERE anomaly_score > 0.7;

-- ============================================================================
-- Fraud Review Queue Table
-- ============================================================================

-- Queue for manual review of flagged artworks
CREATE TABLE IF NOT EXISTS fraud_review_queue (
  review_id TEXT PRIMARY KEY,
  master_id TEXT NOT NULL,
  scan_id TEXT NOT NULL,
  priority TEXT NOT NULL CHECK(priority IN ('low', 'medium', 'high', 'urgent')) DEFAULT 'medium',
  assigned_to_person_id TEXT,
  status TEXT NOT NULL CHECK(status IN ('pending', 'in_review', 'approved', 'rejected', 'escalated')) DEFAULT 'pending',
  review_notes TEXT,
  reviewed_at TEXT,
  reviewed_by_person_id TEXT,
  final_decision TEXT CHECK(final_decision IN ('approve', 'reject', 'escalate', 'request_more_info')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (master_id) REFERENCES master_assets(master_id),
  FOREIGN KEY (scan_id) REFERENCES fraud_detection_scans(scan_id),
  FOREIGN KEY (assigned_to_person_id) REFERENCES people(person_id),
  FOREIGN KEY (reviewed_by_person_id) REFERENCES people(person_id)
);

CREATE INDEX IF NOT EXISTS idx_fraud_review_status
  ON fraud_review_queue(status, priority DESC, created_at ASC)
  WHERE status IN ('pending', 'in_review');

CREATE INDEX IF NOT EXISTS idx_fraud_review_assigned
  ON fraud_review_queue(assigned_to_person_id, status)
  WHERE assigned_to_person_id IS NOT NULL;

-- ============================================================================
-- Fraud Detection Config Table
-- ============================================================================

-- Configuration for fraud detection thresholds and settings
CREATE TABLE IF NOT EXISTS fraud_detection_config (
  config_key TEXT PRIMARY KEY,
  config_value TEXT NOT NULL,
  config_type TEXT NOT NULL CHECK(config_type IN ('threshold', 'api_key', 'model_version', 'feature_flag')),
  description TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_by_person_id TEXT,
  FOREIGN KEY (updated_by_person_id) REFERENCES people(person_id)
);

-- Default thresholds
INSERT OR IGNORE INTO fraud_detection_config (config_key, config_value, config_type, description) VALUES
  ('duplicate_threshold', '0.90', 'threshold', 'Hamming distance threshold for duplicate detection (0-1)'),
  ('manipulation_threshold', '0.75', 'threshold', 'Confidence threshold for manipulation detection'),
  ('gan_threshold', '0.80', 'threshold', 'Probability threshold for GAN-generated detection'),
  ('copyright_threshold', '0.70', 'threshold', 'Match confidence threshold for copyright flags'),
  ('statistical_z_score', '3.0', 'threshold', 'Z-score threshold for statistical anomalies'),
  ('auto_approve_max_risk', '0.30', 'threshold', 'Max risk score for auto-approval'),
  ('auto_reject_min_risk', '0.85', 'threshold', 'Min risk score for auto-rejection'),
  ('enable_reverse_search', 'true', 'feature_flag', 'Enable reverse image search'),
  ('enable_gan_detection', 'true', 'feature_flag', 'Enable GAN detection'),
  ('enable_statistical_analysis', 'true', 'feature_flag', 'Enable statistical anomaly detection');

-- ============================================================================
-- Master Assets Fraud Status (denormalized for fast queries)
-- ============================================================================

-- Add fraud status columns to master_assets for fast filtering
ALTER TABLE master_assets ADD COLUMN fraud_scanned INTEGER NOT NULL DEFAULT 0;
ALTER TABLE master_assets ADD COLUMN fraud_risk_score REAL CHECK(fraud_risk_score >= 0 AND fraud_risk_score <= 1);
ALTER TABLE master_assets ADD COLUMN fraud_status TEXT CHECK(fraud_status IN ('clean', 'flagged', 'under_review', 'rejected'));
ALTER TABLE master_assets ADD COLUMN fraud_last_scan_at TEXT;

-- Index for fraud status filtering
CREATE INDEX IF NOT EXISTS idx_master_assets_fraud_status
  ON master_assets(fraud_status, fraud_risk_score DESC)
  WHERE fraud_status IS NOT NULL;
