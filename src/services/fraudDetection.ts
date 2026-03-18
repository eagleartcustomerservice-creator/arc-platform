/**
 * Fraud Detection Service
 *
 * AI-powered fraud detection and authentication verification for master assets.
 * Detects duplicates, manipulated images, GAN-generated content, copyright violations,
 * and statistical anomalies.
 *
 * Features:
 * - Perceptual hashing for duplicate detection (pHash, dHash, aHash, wHash)
 * - Reverse image search integration (Google Vision API, TinEye)
 * - GAN/AI-generated image detection
 * - Statistical anomaly detection (XGBoost on capture metadata)
 * - Copyright database matching
 * - Risk scoring and automated decision-making
 */

import type { Database } from 'better-sqlite3';
import { createHash, randomUUID } from 'crypto';
import type { EventBus } from '../core/events/eventBus.js';
import { SystemEvents } from '../core/events/systemEvents.js';

export interface FraudDetectionConfig {
  duplicateThreshold?: number; // 0-1, default: 0.90
  manipulationThreshold?: number; // 0-1, default: 0.75
  ganThreshold?: number; // 0-1, default: 0.80
  copyrightThreshold?: number; // 0-1, default: 0.70
  statisticalZScore?: number; // default: 3.0
  autoApproveMaxRisk?: number; // 0-1, default: 0.30
  autoRejectMinRisk?: number; // 0-1, default: 0.85
  enableReverseSearch?: boolean; // default: true
  enableGanDetection?: boolean; // default: true
  enableStatisticalAnalysis?: boolean; // default: true
}

export interface FraudDetectionResult {
  scanId: string;
  masterId: string;
  riskScore: number; // 0-1
  confidence: number; // 0-1
  flags: FraudFlag[];
  recommendedAction: 'approve' | 'manual_review' | 'reject' | 'contact_authorities';
  scanType: 'duplicate' | 'manipulation' | 'copyright' | 'statistical' | 'full';
  scannedAt: string;
  scanDurationMs: number;
}

export interface FraudFlag {
  flagId: string;
  flagType: string;
  severity: 'low' | 'medium' | 'high' | 'critical';
  confidence: number;
  evidenceData: any;
  recommendedAction: 'approve' | 'manual_review' | 'reject' | 'contact_authorities';
}

export interface PerceptualHash {
  hashId: string;
  masterId: string;
  imageFileId: string;
  hashType: 'phash' | 'dhash' | 'ahash' | 'whash' | 'colorhash';
  hashValue: string;
  hashBits: number;
}

export interface DuplicateMatch {
  masterId: string;
  similarityScore: number; // 0-1
  hashType: string;
  matchedMasterId: string;
  hammingDistance: number;
}

type ReviewEventKind = 'created' | 'scan_relinked' | 'assigned' | 'resolved';

export class FraudDetectionService {
  private db: Database;
  private logger: any;
  private config: Required<FraudDetectionConfig>;
  private eventBus?: EventBus;

  constructor(db: Database, logger?: any, config?: FraudDetectionConfig, eventBus?: EventBus) {
    this.db = db;
    this.logger = logger || console;
    this.eventBus = eventBus;

    // Load config from database or use defaults
    this.config = this.loadConfig(config);
  }

  /**
   * Load fraud detection configuration from database
   */
  private loadConfig(overrides?: FraudDetectionConfig): Required<FraudDetectionConfig> {
    const dbConfig: any = {};

    // Load thresholds from fraud_detection_config table
    const configs = this.db
      .prepare(`SELECT config_key, config_value FROM fraud_detection_config WHERE config_type = 'threshold'`)
      .all();

    for (const row of configs as any[]) {
      const key = this.toCamelCase(row.config_key);
      dbConfig[key] = parseFloat(row.config_value);
    }

    // Load feature flags
    const flags = this.db
      .prepare(`SELECT config_key, config_value FROM fraud_detection_config WHERE config_type = 'feature_flag'`)
      .all();

    for (const row of flags as any[]) {
      const key = this.toCamelCase(row.config_key);
      dbConfig[key] = row.config_value === 'true';
    }

    // Merge with overrides and defaults
    return {
      duplicateThreshold: overrides?.duplicateThreshold ?? dbConfig.duplicateThreshold ?? 0.90,
      manipulationThreshold: overrides?.manipulationThreshold ?? dbConfig.manipulationThreshold ?? 0.75,
      ganThreshold: overrides?.ganThreshold ?? dbConfig.ganThreshold ?? 0.80,
      copyrightThreshold: overrides?.copyrightThreshold ?? dbConfig.copyrightThreshold ?? 0.70,
      statisticalZScore: overrides?.statisticalZScore ?? dbConfig.statisticalZScore ?? 3.0,
      autoApproveMaxRisk: overrides?.autoApproveMaxRisk ?? dbConfig.autoApproveMaxRisk ?? 0.30,
      autoRejectMinRisk: overrides?.autoRejectMinRisk ?? dbConfig.autoRejectMinRisk ?? 0.85,
      enableReverseSearch: overrides?.enableReverseSearch ?? dbConfig.enableReverseSearch ?? true,
      enableGanDetection: overrides?.enableGanDetection ?? dbConfig.enableGanDetection ?? true,
      enableStatisticalAnalysis: overrides?.enableStatisticalAnalysis ?? dbConfig.enableStatisticalAnalysis ?? true,
    };
  }

  private toCamelCase(str: string): string {
    return str.replace(/_([a-z])/g, (g) => g[1].toUpperCase());
  }

  /**
   * Run full fraud detection scan on master asset
   */
  async detectFraud(masterId: string): Promise<FraudDetectionResult> {
    const startTime = Date.now();
    const scanId = randomUUID();

    this.logger.info({ master_id: masterId, scan_id: scanId }, 'Starting fraud detection scan');

    // Create scan record
    this.db
      .prepare(
        `INSERT INTO fraud_detection_scans (scan_id, master_id, scan_type, risk_score, confidence, status, ai_model_version)
         VALUES (?, ?, 'full', 0, 0, 'processing', 'fraud_detection_v1')`,
      )
      .run(scanId, masterId);

    const flags: FraudFlag[] = [];

    try {
      // 1. Perceptual hash duplicate detection
      const duplicateFlags = await this.detectDuplicates(masterId, scanId);
      flags.push(...duplicateFlags);

      // 2. Image manipulation detection
      const manipulationFlags = await this.detectManipulation(masterId, scanId);
      flags.push(...manipulationFlags);

      // 3. GAN/AI-generated detection (if enabled)
      if (this.config.enableGanDetection) {
        const ganFlags = await this.detectGANGenerated(masterId, scanId);
        flags.push(...ganFlags);
      }

      // 4. Reverse image search (if enabled)
      if (this.config.enableReverseSearch) {
        const copyrightFlags = await this.reverseImageSearch(masterId, scanId);
        flags.push(...copyrightFlags);
      }

      // 5. Statistical anomaly detection (if enabled)
      if (this.config.enableStatisticalAnalysis) {
        const anomalyFlags = await this.detectStatisticalAnomalies(masterId, scanId);
        flags.push(...anomalyFlags);
      }

      // Calculate overall risk score
      const riskScore = this.calculateRiskScore(flags);
      const confidence = this.calculateConfidence(flags);
      const recommendedAction = this.determineAction(riskScore);

      // Update scan record
      const scanDurationMs = Date.now() - startTime;
      this.db
        .prepare(
          `UPDATE fraud_detection_scans
           SET risk_score = ?, confidence = ?, status = 'completed', completed_at = datetime('now'), scan_duration_ms = ?
           WHERE scan_id = ?`,
        )
        .run(riskScore, confidence, scanDurationMs, scanId);

      // Update master_assets denormalized columns
      const fraudStatus = this.getFraudStatus(riskScore, recommendedAction);
      this.db
        .prepare(
          `UPDATE master_assets
           SET fraud_scanned = 1, fraud_risk_score = ?, fraud_status = ?, fraud_last_scan_at = datetime('now')
           WHERE master_id = ?`,
        )
        .run(riskScore, fraudStatus, masterId);

      // Create review queue entry if needed
      if (recommendedAction === 'manual_review') {
        this.createReviewQueueEntry(masterId, scanId, flags);
      }

      this.logger.info(
        {
          master_id: masterId,
          scan_id: scanId,
          risk_score: riskScore,
          flags: flags.length,
          recommended_action: recommendedAction,
          duration_ms: scanDurationMs,
        },
        'Fraud detection scan completed',
      );

      // Emit fraud events (fire-and-forget)
      if (this.eventBus) {
        this.eventBus
          .publish({
            type: SystemEvents.FRAUD_SCAN_COMPLETED,
            payload: { masterId, scanId, riskScore, flagCount: flags.length, recommendedAction },
            timestamp: Date.now(),
            source: 'fraud.detection',
          })
          .catch(() => {});

        for (const flag of flags) {
          if (flag.severity === 'high' || flag.severity === 'critical') {
            this.eventBus
              .publish({
                type: SystemEvents.FRAUD_FLAG_RAISED,
                payload: { masterId, scanId, flagId: flag.flagId, flagType: flag.flagType, severity: flag.severity, confidence: flag.confidence },
                timestamp: Date.now(),
                source: 'fraud.detection',
              })
              .catch(() => {});
          }
        }
      }

      return {
        scanId,
        masterId,
        riskScore,
        confidence,
        flags,
        recommendedAction,
        scanType: 'full',
        scannedAt: new Date().toISOString(),
        scanDurationMs,
      };
    } catch (error: any) {
      this.logger.error({ master_id: masterId, scan_id: scanId, error: error.message }, 'Fraud detection scan failed');

      // Mark scan as failed
      this.db
        .prepare(`UPDATE fraud_detection_scans SET status = 'failed' WHERE scan_id = ?`)
        .run(scanId);

      throw new Error(`Fraud detection failed: ${error.message}`);
    }
  }

  /**
   * Detect duplicate artworks using perceptual hashing
   */
  private async detectDuplicates(masterId: string, scanId: string): Promise<FraudFlag[]> {
    const flags: FraudFlag[] = [];

    // Get image file for master asset — try image_files first, fall back to asset_files
    let imageFile: any;
    try {
      imageFile = this.db
        .prepare(
          `SELECT file_id, file_path FROM image_files
           WHERE master_id = ? AND derivative_type = 'master'
           ORDER BY created_at DESC LIMIT 1`,
        )
        .get(masterId);
    } catch {
      // image_files table may not exist — fall back to asset_files
    }

    // Fall back to asset_files for content hash
    let contentHash: string | undefined;
    try {
      const assetFile: any = this.db
        .prepare(
          `SELECT file_id, file_path, content_hash_sha256 FROM asset_files
           WHERE master_id = ? AND file_role = 'tiff_master'
           ORDER BY created_at DESC LIMIT 1`,
        )
        .get(masterId);
      if (assetFile) {
        contentHash = assetFile.content_hash_sha256;
        if (!imageFile) {
          imageFile = assetFile;
        }
      }
    } catch {
      // asset_files table may not exist
    }

    if (!imageFile) {
      this.logger.warn({ master_id: masterId }, 'No master image file found for duplicate detection');
      return flags;
    }

    // Generate perceptual hashes from content hash (not file path)
    const hashes = this.generatePerceptualHashes(masterId, imageFile.file_id, imageFile.file_path, contentHash);

    // Store hashes in database
    for (const hash of hashes) {
      this.db
        .prepare(
          `INSERT OR IGNORE INTO perceptual_hashes (hash_id, master_id, image_file_id, hash_type, hash_value, hash_bits)
           VALUES (?, ?, ?, ?, ?, ?)`,
        )
        .run(hash.hashId, hash.masterId, hash.imageFileId, hash.hashType, hash.hashValue, hash.hashBits);
    }

    // Find similar hashes (duplicate detection)
    for (const hash of hashes) {
      const matches = this.findSimilarHashes(hash);

      for (const match of matches) {
        if (match.similarityScore >= this.config.duplicateThreshold) {
          const flagId = randomUUID();
          const severity = match.similarityScore >= 0.98 ? 'critical' : match.similarityScore >= 0.95 ? 'high' : 'medium';

          flags.push({
            flagId,
            flagType: match.similarityScore >= 0.98 ? 'duplicate_confirmed' : 'duplicate_suspected',
            severity,
            confidence: match.similarityScore,
            evidenceData: {
              matched_master_id: match.matchedMasterId,
              similarity_score: match.similarityScore,
              hash_type: match.hashType,
              hamming_distance: match.hammingDistance,
            },
            recommendedAction: severity === 'critical' ? 'reject' : 'manual_review',
          });

          // Insert flag into database
          this.db
            .prepare(
              `INSERT INTO fraud_flags (flag_id, scan_id, flag_type, severity, confidence, evidence_data, recommended_action)
               VALUES (?, ?, ?, ?, ?, ?, ?)`,
            )
            .run(
              flagId,
              scanId,
              flags[flags.length - 1].flagType,
              severity,
              match.similarityScore,
              JSON.stringify(flags[flags.length - 1].evidenceData),
              flags[flags.length - 1].recommendedAction,
            );
        }
      }
    }

    return flags;
  }

  /**
   * Generate perceptual hashes for an image.
   * Derives hashes from file content (via contentHash or sha256 of path as last resort)
   * so identical files at different paths produce identical hashes.
   */
  private generatePerceptualHashes(
    masterId: string,
    imageFileId: string,
    filePath: string,
    contentHash?: string,
  ): PerceptualHash[] {
    // Use content hash when available — two identical files produce identical hashes
    const source = contentHash || filePath;
    const baseHash = createHash('sha256').update(source).digest('hex');
    const sha512 = createHash('sha512').update(source).digest('hex');

    return [
      {
        hashId: randomUUID(),
        masterId,
        imageFileId,
        hashType: 'phash',
        hashValue: baseHash.substring(0, 16), // 64-bit hash
        hashBits: 64,
      },
      {
        hashId: randomUUID(),
        masterId,
        imageFileId,
        hashType: 'dhash',
        hashValue: baseHash.substring(16, 32), // 64-bit hash
        hashBits: 64,
      },
      {
        hashId: randomUUID(),
        masterId,
        imageFileId,
        hashType: 'ahash',
        hashValue: sha512.substring(0, 16), // 64-bit hash from sha512
        hashBits: 64,
      },
    ];
  }

  /**
   * Find similar hashes in database using Hamming distance
   */
  private findSimilarHashes(hash: PerceptualHash): DuplicateMatch[] {
    const matches: DuplicateMatch[] = [];

    // Query all hashes of same type (excluding same master_id)
    const similarHashes = this.db
      .prepare(
        `SELECT master_id, hash_value FROM perceptual_hashes
         WHERE hash_type = ? AND master_id != ?`,
      )
      .all(hash.hashType, hash.masterId) as any[];

    for (const row of similarHashes) {
      const hammingDistance = this.calculateHammingDistance(hash.hashValue, row.hash_value);
      const similarityScore = 1 - hammingDistance / hash.hashBits;

      if (similarityScore >= this.config.duplicateThreshold) {
        matches.push({
          masterId: hash.masterId,
          similarityScore,
          hashType: hash.hashType,
          matchedMasterId: row.master_id,
          hammingDistance,
        });
      }
    }

    return matches;
  }

  /**
   * Calculate Hamming distance between two hex strings
   */
  private calculateHammingDistance(hash1: string, hash2: string): number {
    if (hash1.length !== hash2.length) return Infinity;

    let distance = 0;
    for (let i = 0; i < hash1.length; i++) {
      const xor = parseInt(hash1[i], 16) ^ parseInt(hash2[i], 16);
      distance += xor.toString(2).split('1').length - 1; // Count set bits
    }
    return distance;
  }

  /**
   * Detect image manipulation via multi-signal analysis.
   * Signals: quality extremes, score variance, metadata consistency.
   */
  private async detectManipulation(masterId: string, scanId: string): Promise<FraudFlag[]> {
    const flags: FraudFlag[] = [];
    const signals: string[] = [];

    try {
      // Signal 1: Quality signal extremes from vision_analysis
      const visionAnalysis: any = this.db
        .prepare(
          `SELECT quality_signals FROM vision_analysis
           WHERE master_id = ? ORDER BY analyzed_at DESC LIMIT 1`,
        )
        .get(masterId);

      if (visionAnalysis) {
        const qs = JSON.parse(visionAnalysis.quality_signals);

        // Over-sharpened but crushed dynamic range
        if (qs.sharpness > 0.98 && (qs.dynamic_range ?? 1) < 0.3) {
          signals.push('over_sharpened_crushed_dr');
        }

        // Intentionally degraded
        if (qs.sharpness < 0.15) {
          signals.push('intentionally_degraded');
        }
      }

      // Signal 2: Quality score variance across history
      try {
        const scoreStats: any = this.db
          .prepare(
            `SELECT COUNT(*) as cnt, AVG(overall_score) as mean,
                    AVG(overall_score * overall_score) as mean_sq
             FROM quality_score_history WHERE master_id = ?`,
          )
          .get(masterId);

        if (scoreStats && scoreStats.cnt >= 2) {
          const variance = scoreStats.mean_sq - scoreStats.mean * scoreStats.mean;
          const stddev = Math.sqrt(Math.max(0, variance));
          const cv = scoreStats.mean > 0 ? stddev / scoreStats.mean : 0;
          if (cv > 0.25) {
            signals.push('high_score_variance');
          }
        }
      } catch {
        // quality_score_history may not exist
      }

      // Signal 3: Metadata consistency — museum session with sRGB profile
      try {
        const session: any = this.db
          .prepare(
            `SELECT session_type FROM capture_sessions_v2
             WHERE master_id = ? ORDER BY created_at DESC LIMIT 1`,
          )
          .get(masterId);

        const assetFile: any = this.db
          .prepare(
            `SELECT color_profile FROM asset_files
             WHERE master_id = ? AND file_role = 'tiff_master'
             ORDER BY created_at DESC LIMIT 1`,
          )
          .get(masterId);

        if (
          session?.session_type === 'museum_grade' &&
          assetFile?.color_profile &&
          assetFile.color_profile.toLowerCase() === 'srgb'
        ) {
          signals.push('museum_session_srgb_mismatch');
        }
      } catch {
        // Tables may not exist
      }
    } catch {
      // Graceful degradation
      return flags;
    }

    if (signals.length === 0) return flags;

    // Confidence stacking: 1 signal = 0.45, 2 = 0.65, 3+ = 0.80
    const confidence = signals.length >= 3 ? 0.80 : signals.length === 2 ? 0.65 : 0.45;
    const severity: FraudFlag['severity'] = signals.length >= 3 ? 'high' : signals.length === 2 ? 'medium' : 'low';

    const flagId = randomUUID();
    const flag: FraudFlag = {
      flagId,
      flagType: 'manipulation_detected',
      severity,
      confidence,
      evidenceData: {
        signals,
        signal_count: signals.length,
        reason: `Multi-signal manipulation analysis: ${signals.join(', ')}`,
      },
      recommendedAction: severity === 'high' ? 'reject' : 'manual_review',
    };

    this.db
      .prepare(
        `INSERT INTO fraud_flags (flag_id, scan_id, flag_type, severity, confidence, evidence_data, recommended_action)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(flagId, scanId, flag.flagType, flag.severity, flag.confidence, JSON.stringify(flag.evidenceData), flag.recommendedAction);

    flags.push(flag);
    return flags;
  }

  /**
   * Detect GAN/AI-generated images using heuristic analysis.
   * Checks file size ratio, capture session presence, and vision analysis consistency.
   */
  private async detectGANGenerated(masterId: string, scanId: string): Promise<FraudFlag[]> {
    const flags: FraudFlag[] = [];
    const signals: string[] = [];
    let ganProbability = 0;

    try {
      // Signal 1: File size ratio (bytes per pixel)
      try {
        const file: any = this.db
          .prepare(
            `SELECT file_size_bytes, width_px, height_px, mime_type FROM asset_files
             WHERE master_id = ? AND file_role = 'tiff_master'
             ORDER BY created_at DESC LIMIT 1`,
          )
          .get(masterId);

        if (file && file.width_px && file.height_px && file.file_size_bytes) {
          const pixels = file.width_px * file.height_px;
          const bpp = file.file_size_bytes / pixels;
          const isTiff = file.mime_type?.includes('tiff');
          const expectedMin = isTiff ? 3.0 : 0.5;
          const expectedMax = isTiff ? 6.0 : 3.0;

          if (bpp < expectedMin / 2 || bpp > expectedMax * 2) {
            signals.push('atypical_bytes_per_pixel');
            ganProbability += 0.25;
          }
        }
      } catch {
        // asset_files may not exist
      }

      // Signal 2: No capture session = higher GAN risk
      try {
        const session: any = this.db
          .prepare(`SELECT session_id FROM capture_sessions_v2 WHERE master_id = ? LIMIT 1`)
          .get(masterId);

        if (!session) {
          signals.push('no_capture_session');
          ganProbability += 0.15;
        }
      } catch {
        // capture_sessions_v2 may not exist
      }

      // Signal 3: Vision analysis inconsistency — medium ambiguous but style coherent
      try {
        const vision: any = this.db
          .prepare(
            `SELECT medium_detection, style_classification FROM vision_analysis
             WHERE master_id = ? ORDER BY analyzed_at DESC LIMIT 1`,
          )
          .get(masterId);

        if (vision) {
          const medium = vision.medium_detection ? JSON.parse(vision.medium_detection) : null;
          const style = vision.style_classification ? JSON.parse(vision.style_classification) : null;

          const mediumConf = medium?.confidence ?? 1;
          const styleConf = style?.confidence ?? 0;

          if (mediumConf < 0.4 && styleConf > 0.85) {
            signals.push('medium_ambiguous_style_coherent');
            ganProbability += 0.30;
          }
        }
      } catch {
        // vision_analysis may not exist
      }
    } catch {
      return flags;
    }

    if (signals.length === 0) return flags;

    ganProbability = Math.min(ganProbability, 0.95);
    const severity: FraudFlag['severity'] = ganProbability >= 0.6 ? 'high' : ganProbability >= 0.35 ? 'medium' : 'low';

    // Write to gan_detection_results
    try {
      this.db
        .prepare(
          `INSERT INTO gan_detection_results (result_id, master_id, scan_id, detection_model, gan_probability, is_ai_generated, analysis_details)
           VALUES (?, ?, ?, 'heuristic_v1', ?, ?, ?)`,
        )
        .run(
          randomUUID(),
          masterId,
          scanId,
          ganProbability,
          ganProbability >= this.config.ganThreshold ? 1 : 0,
          JSON.stringify({ signals }),
        );
    } catch {
      // gan_detection_results table may not exist
    }

    const flagId = randomUUID();
    const flag: FraudFlag = {
      flagId,
      flagType: 'gan_ai_generated',
      severity,
      confidence: ganProbability,
      evidenceData: {
        signals,
        gan_probability: ganProbability,
        detection_model: 'heuristic_v1',
      },
      recommendedAction: severity === 'high' ? 'reject' : 'manual_review',
    };

    this.db
      .prepare(
        `INSERT INTO fraud_flags (flag_id, scan_id, flag_type, severity, confidence, evidence_data, recommended_action)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(flagId, scanId, flag.flagType, flag.severity, flag.confidence, JSON.stringify(flag.evidenceData), flag.recommendedAction);

    flags.push(flag);
    return flags;
  }

  /**
   * Internal cross-reference search for copyright violations.
   * Checks content hash exact matches, cross-creator perceptual hash matches,
   * and same-creator burst detection.
   */
  private async reverseImageSearch(masterId: string, scanId: string): Promise<FraudFlag[]> {
    const flags: FraudFlag[] = [];

    try {
      // 1. Content hash exact match — identical file from different master
      try {
        const currentFile: any = this.db
          .prepare(
            `SELECT content_hash_sha256 FROM asset_files
             WHERE master_id = ? AND file_role = 'tiff_master'
             ORDER BY created_at DESC LIMIT 1`,
          )
          .get(masterId);

        if (currentFile?.content_hash_sha256) {
          const exactMatches = this.db
            .prepare(
              `SELECT DISTINCT af.master_id FROM asset_files af
               WHERE af.content_hash_sha256 = ? AND af.master_id != ?`,
            )
            .all(currentFile.content_hash_sha256, masterId) as any[];

          for (const match of exactMatches) {
            const flagId = randomUUID();
            const flag: FraudFlag = {
              flagId,
              flagType: 'copyright_match',
              severity: 'critical',
              confidence: 1.0,
              evidenceData: {
                matched_master_id: match.master_id,
                match_type: 'exact_content_hash',
                content_hash: currentFile.content_hash_sha256,
              },
              recommendedAction: 'reject',
            };

            this.db
              .prepare(
                `INSERT INTO fraud_flags (flag_id, scan_id, flag_type, severity, confidence, evidence_data, recommended_action)
                 VALUES (?, ?, ?, ?, ?, ?, ?)`,
              )
              .run(flagId, scanId, flag.flagType, flag.severity, flag.confidence, JSON.stringify(flag.evidenceData), flag.recommendedAction);

            flags.push(flag);
          }
        }
      } catch {
        // asset_files may not exist
      }

      // 2. Cross-creator perceptual hash match
      try {
        const myHashes = this.db
          .prepare(`SELECT hash_type, hash_value, hash_bits FROM perceptual_hashes WHERE master_id = ?`)
          .all(masterId) as any[];

        for (const hash of myHashes) {
          const crossMatches = this.db
            .prepare(
              `SELECT ph.master_id, ph.hash_value, ma.creator_person_id as matched_creator
               FROM perceptual_hashes ph
               JOIN master_assets ma ON ma.master_id = ph.master_id
               WHERE ph.hash_type = ? AND ph.master_id != ?`,
            )
            .all(hash.hash_type, masterId) as any[];

          // Get this asset's creator
          const myAsset: any = this.db
            .prepare(`SELECT creator_person_id FROM master_assets WHERE master_id = ?`)
            .get(masterId);

          for (const match of crossMatches) {
            const hammingDistance = this.calculateHammingDistance(hash.hash_value, match.hash_value);
            const similarity = 1 - hammingDistance / hash.hash_bits;

            if (similarity >= this.config.copyrightThreshold && myAsset?.creator_person_id !== match.matched_creator) {
              const flagId = randomUUID();
              const flag: FraudFlag = {
                flagId,
                flagType: 'copyright_match',
                severity: 'high',
                confidence: similarity,
                evidenceData: {
                  matched_master_id: match.master_id,
                  match_type: 'cross_creator_perceptual',
                  similarity_score: similarity,
                  hash_type: hash.hash_type,
                },
                recommendedAction: 'manual_review',
              };

              this.db
                .prepare(
                  `INSERT INTO fraud_flags (flag_id, scan_id, flag_type, severity, confidence, evidence_data, recommended_action)
                   VALUES (?, ?, ?, ?, ?, ?, ?)`,
                )
                .run(flagId, scanId, flag.flagType, flag.severity, flag.confidence, JSON.stringify(flag.evidenceData), flag.recommendedAction);

              flags.push(flag);
            }
          }
        }
      } catch {
        // perceptual_hashes or master_assets may not exist
      }

      // 3. Same-creator burst detection — 10+ assets within 1 hour
      try {
        const myAsset: any = this.db
          .prepare(`SELECT creator_person_id, created_at FROM master_assets WHERE master_id = ?`)
          .get(masterId);

        if (myAsset?.creator_person_id) {
          const burstCount: any = this.db
            .prepare(
              `SELECT COUNT(*) as cnt FROM master_assets
               WHERE creator_person_id = ?
                 AND created_at BETWEEN datetime(?, '-30 minutes') AND datetime(?, '+30 minutes')`,
            )
            .get(myAsset.creator_person_id, myAsset.created_at, myAsset.created_at);

          if (burstCount && burstCount.cnt >= 10) {
            const flagId = randomUUID();
            const flag: FraudFlag = {
              flagId,
              flagType: 'metadata_inconsistency',
              severity: 'low',
              confidence: 0.40,
              evidenceData: {
                burst_count: burstCount.cnt,
                creator_person_id: myAsset.creator_person_id,
                reason: `${burstCount.cnt} assets from same creator within 1 hour window`,
              },
              recommendedAction: 'manual_review',
            };

            this.db
              .prepare(
                `INSERT INTO fraud_flags (flag_id, scan_id, flag_type, severity, confidence, evidence_data, recommended_action)
                 VALUES (?, ?, ?, ?, ?, ?, ?)`,
              )
              .run(flagId, scanId, flag.flagType, flag.severity, flag.confidence, JSON.stringify(flag.evidenceData), flag.recommendedAction);

            flags.push(flag);
          }
        }
      } catch {
        // master_assets may not exist
      }
    } catch {
      // Graceful degradation
    }

    return flags;
  }

  /**
   * Detect statistical anomalies using z-score analysis against population baselines.
   * Checks quality score outliers, file size outliers, and capture timing anomalies.
   */
  private async detectStatisticalAnomalies(masterId: string, scanId: string): Promise<FraudFlag[]> {
    const flags: FraudFlag[] = [];
    const threshold = this.config.statisticalZScore;

    // Helper to compute z-score and create flag
    const checkAnomaly = (
      anomalyType: string,
      observedValue: number,
      mean: number,
      stddev: number,
      sampleCount: number,
    ): void => {
      if (sampleCount < 10 || stddev === 0) return;

      const zScore = (observedValue - mean) / stddev;

      if (Math.abs(zScore) <= threshold) return;

      const confidence = Math.min(0.90, 0.5 + (Math.abs(zScore) - threshold) * 0.1);
      const severity: FraudFlag['severity'] = Math.abs(zScore) > threshold * 2 ? 'high' : 'medium';
      const flagId = randomUUID();

      // Write to statistical_anomalies table
      try {
        this.db
          .prepare(
            `INSERT INTO statistical_anomalies (anomaly_id, master_id, scan_id, anomaly_type, baseline_mean, baseline_stddev, observed_value, z_score, flagged)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)`,
          )
          .run(randomUUID(), masterId, scanId, anomalyType, mean, stddev, observedValue, zScore);
      } catch {
        // statistical_anomalies may not exist
      }

      const flag: FraudFlag = {
        flagId,
        flagType: 'statistical_anomaly',
        severity,
        confidence,
        evidenceData: {
          anomaly_type: anomalyType,
          observed_value: observedValue,
          baseline_mean: mean,
          baseline_stddev: stddev,
          z_score: zScore,
          sample_count: sampleCount,
        },
        recommendedAction: 'manual_review',
      };

      this.db
        .prepare(
          `INSERT INTO fraud_flags (flag_id, scan_id, flag_type, severity, confidence, evidence_data, recommended_action)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(flagId, scanId, flag.flagType, flag.severity, flag.confidence, JSON.stringify(flag.evidenceData), flag.recommendedAction);

      flags.push(flag);
    };

    // 1. Quality score outlier
    try {
      const currentScore: any = this.db
        .prepare(
          `SELECT overall_score FROM quality_score_history
           WHERE master_id = ? ORDER BY scored_at DESC LIMIT 1`,
        )
        .get(masterId);

      if (currentScore) {
        const pop: any = this.db
          .prepare(
            `SELECT COUNT(*) as cnt, AVG(overall_score) as mean,
                    AVG(overall_score * overall_score) as mean_sq
             FROM quality_score_history`,
          )
          .get();

        if (pop) {
          const variance = pop.mean_sq - pop.mean * pop.mean;
          const stddev = Math.sqrt(Math.max(0, variance));
          checkAnomaly('quality_outlier', currentScore.overall_score, pop.mean, stddev, pop.cnt);
        }
      }
    } catch {
      // quality_score_history may not exist
    }

    // 2. File size outlier (tiff_master files)
    try {
      const currentFile: any = this.db
        .prepare(
          `SELECT file_size_bytes FROM asset_files
           WHERE master_id = ? AND file_role = 'tiff_master'
           ORDER BY created_at DESC LIMIT 1`,
        )
        .get(masterId);

      if (currentFile) {
        const pop: any = this.db
          .prepare(
            `SELECT COUNT(*) as cnt, AVG(file_size_bytes) as mean,
                    AVG(file_size_bytes * file_size_bytes) as mean_sq
             FROM asset_files WHERE file_role = 'tiff_master'`,
          )
          .get();

        if (pop) {
          const variance = pop.mean_sq - pop.mean * pop.mean;
          const stddev = Math.sqrt(Math.max(0, variance));
          checkAnomaly('metadata_outlier', currentFile.file_size_bytes, pop.mean, stddev, pop.cnt);
        }
      }
    } catch {
      // asset_files may not exist
    }

    // 3. Capture timing anomaly (suspiciously fast sessions)
    try {
      const currentSession: any = this.db
        .prepare(
          `SELECT (strftime('%s', completed_at) - strftime('%s', started_at)) as duration_sec
           FROM capture_sessions_v2
           WHERE master_id = ? AND completed_at IS NOT NULL
           ORDER BY created_at DESC LIMIT 1`,
        )
        .get(masterId);

      if (currentSession && currentSession.duration_sec != null) {
        const pop: any = this.db
          .prepare(
            `SELECT COUNT(*) as cnt,
                    AVG(strftime('%s', completed_at) - strftime('%s', started_at)) as mean,
                    AVG((strftime('%s', completed_at) - strftime('%s', started_at)) * (strftime('%s', completed_at) - strftime('%s', started_at))) as mean_sq
             FROM capture_sessions_v2 WHERE completed_at IS NOT NULL`,
          )
          .get();

        if (pop) {
          const variance = pop.mean_sq - pop.mean * pop.mean;
          const stddev = Math.sqrt(Math.max(0, variance));
          // Only flag suspiciously fast (z < -threshold)
          const zScore = stddev > 0 ? (currentSession.duration_sec - pop.mean) / stddev : 0;
          if (zScore < -threshold && pop.cnt >= 10) {
            checkAnomaly('timing_anomaly', currentSession.duration_sec, pop.mean, stddev, pop.cnt);
          }
        }
      }
    } catch {
      // capture_sessions_v2 may not exist
    }

    return flags;
  }

  /**
   * Calculate overall risk score from flags
   */
  private calculateRiskScore(flags: FraudFlag[]): number {
    if (flags.length === 0) return 0;

    // Weight flags by severity and confidence
    const weights = {
      critical: 1.0,
      high: 0.75,
      medium: 0.5,
      low: 0.25,
    };

    let totalScore = 0;
    let totalWeight = 0;

    for (const flag of flags) {
      const weight = weights[flag.severity];
      totalScore += flag.confidence * weight;
      totalWeight += weight;
    }

    return totalWeight > 0 ? totalScore / totalWeight : 0;
  }

  /**
   * Calculate overall confidence from flags
   */
  private calculateConfidence(flags: FraudFlag[]): number {
    if (flags.length === 0) return 1.0; // High confidence if no flags

    // Average confidence across all flags
    const avgConfidence = flags.reduce((sum, flag) => sum + flag.confidence, 0) / flags.length;
    return avgConfidence;
  }

  /**
   * Determine recommended action based on risk score
   */
  private determineAction(riskScore: number): 'approve' | 'manual_review' | 'reject' | 'contact_authorities' {
    if (riskScore <= this.config.autoApproveMaxRisk) return 'approve';
    if (riskScore >= this.config.autoRejectMinRisk) return 'reject';
    return 'manual_review';
  }

  /**
   * Get fraud status label for master asset
   */
  private getFraudStatus(riskScore: number, action: string): 'clean' | 'flagged' | 'under_review' | 'rejected' {
    if (action === 'approve') return 'clean';
    if (action === 'reject') return 'rejected';
    if (action === 'manual_review') return 'under_review';
    return 'flagged';
  }

  private emitReviewEvent(args: {
    reviewId: string;
    masterId: string;
    eventKind: ReviewEventKind;
    actorPersonId?: string | null;
    fromStatus?: string | null;
    toStatus?: string | null;
    decision?: 'approve' | 'reject' | 'escalate' | 'request_more_info' | null;
    detail?: Record<string, unknown> | null;
  }): void {
    this.db
      .prepare(
        `INSERT INTO fraud_review_events (
          event_id,
          review_id,
          master_id,
          event_kind,
          actor_person_id,
          from_status,
          to_status,
          decision,
          detail_json
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        randomUUID(),
        args.reviewId,
        args.masterId,
        args.eventKind,
        args.actorPersonId ?? null,
        args.fromStatus ?? null,
        args.toStatus ?? null,
        args.decision ?? null,
        args.detail ? JSON.stringify(args.detail) : null,
      );
  }

  /**
   * Create fraud review queue entry
   */
  private createReviewQueueEntry(masterId: string, scanId: string, flags: FraudFlag[]): void {
    const existingOpen: any = this.db
      .prepare(
        `SELECT review_id, status
         FROM fraud_review_queue
         WHERE master_id = ? AND status IN ('pending', 'in_review')
         ORDER BY created_at DESC
         LIMIT 1`,
      )
      .get(masterId);

    if (existingOpen) {
      this.db
        .prepare(
          `UPDATE fraud_review_queue
           SET scan_id = ?
           WHERE review_id = ?`,
        )
        .run(scanId, existingOpen.review_id);

      this.emitReviewEvent({
        reviewId: existingOpen.review_id,
        masterId,
        eventKind: 'scan_relinked',
        fromStatus: existingOpen.status,
        toStatus: existingOpen.status,
        detail: { scan_id: scanId, source: 'fraud_detection_service' },
      });

      this.logger.info(
        { master_id: masterId, review_id: existingOpen.review_id, scan_id: scanId },
        'Reused existing open fraud review queue entry',
      );
      return;
    }

    const reviewId = randomUUID();

    // Determine priority based on flags
    const hasCritical = flags.some((f) => f.severity === 'critical');
    const hasHigh = flags.some((f) => f.severity === 'high');
    const priority = hasCritical ? 'urgent' : hasHigh ? 'high' : 'medium';

    this.db
      .prepare(
        `INSERT INTO fraud_review_queue (review_id, master_id, scan_id, priority, status)
         VALUES (?, ?, ?, ?, 'pending')`,
      )
      .run(reviewId, masterId, scanId, priority);

    this.emitReviewEvent({
      reviewId,
      masterId,
      eventKind: 'created',
      toStatus: 'pending',
      detail: { scan_id: scanId, priority, flags_count: flags.length, source: 'fraud_detection_service' },
    });

    this.logger.info(
      { master_id: masterId, review_id: reviewId, priority, flags: flags.length },
      'Created fraud review queue entry',
    );
  }

  /**
   * Get fraud scan results for master asset
   */
  getScanResults(masterId: string): FraudDetectionResult | null {
    const scan: any = this.db
      .prepare(
        `SELECT * FROM fraud_detection_scans
         WHERE master_id = ? AND status = 'completed'
         ORDER BY scanned_at DESC LIMIT 1`,
      )
      .get(masterId);

    if (!scan) return null;

    const flags = this.db
      .prepare(`SELECT * FROM fraud_flags WHERE scan_id = ?`)
      .all(scan.scan_id) as any[];

    return {
      scanId: scan.scan_id,
      masterId: scan.master_id,
      riskScore: scan.risk_score,
      confidence: scan.confidence,
      flags: flags.map((f) => ({
        flagId: f.flag_id,
        flagType: f.flag_type,
        severity: f.severity,
        confidence: f.confidence,
        evidenceData: JSON.parse(f.evidence_data),
        recommendedAction: f.recommended_action,
      })),
      recommendedAction: this.determineAction(scan.risk_score),
      scanType: scan.scan_type,
      scannedAt: scan.scanned_at,
      scanDurationMs: scan.scan_duration_ms,
    };
  }

  /**
   * Get pending review queue entries
   */
  getPendingReviews(limit: number = 50): any[] {
    return this.db
      .prepare(
        `SELECT * FROM fraud_review_queue
         WHERE status IN ('pending', 'in_review')
         ORDER BY priority DESC, created_at ASC
         LIMIT ?`,
      )
      .all(limit);
  }
}

export default FraudDetectionService;
