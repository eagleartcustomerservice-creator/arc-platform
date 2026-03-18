/**
 * Arc Data Trust Layer — Forensic Analysis Engine
 *
 * When a work enters the CMS, it undergoes forensic validation.
 * This module determines whether the file has been altered, duplicated,
 * or manipulated.
 *
 * Process chain:
 *   Uploaded File
 *         ↓
 *   Format Validation
 *         ↓
 *   Color Space Normalization Check
 *         ↓
 *   Metadata Extraction
 *         ↓
 *   Duplicate Detection
 *         ↓
 *   Manipulation Detection
 *         ↓
 *   Forensic Report
 *
 * Prevents: duplicate asset fraud, fake originals, manipulated reproductions.
 * Cortex supervises this stage.
 */

import { createHash, randomUUID } from 'node:crypto';
import type { Database } from 'better-sqlite3';
import type { AssetFingerprintService, SimilarityMatch } from './assetFingerprint.js';

// ── Types ──

export type ForensicVerdict = 'clean' | 'suspicious' | 'fraudulent' | 'inconclusive';

export type ForensicCheckType =
  | 'format_validation'
  | 'color_space_check'
  | 'metadata_integrity'
  | 'duplicate_detection'
  | 'manipulation_detection'
  | 'exif_consistency'
  | 'resolution_check';

export interface ForensicCheck {
  check_type: ForensicCheckType;
  passed: boolean;
  severity: 'info' | 'warning' | 'critical';
  message: string;
  details: Record<string, unknown>;
}

export interface ForensicReport {
  report_id: string;
  master_asset_id: string;
  verdict: ForensicVerdict;
  risk_score: number;
  checks: ForensicCheck[];
  duplicates_found: SimilarityMatch[];
  metadata_extracted: ExtractedMetadata;
  created_at: string;
}

export interface ExtractedMetadata {
  format: string;
  mime_type: string;
  file_size_bytes: number;
  color_space: string | null;
  bit_depth: number | null;
  width: number | null;
  height: number | null;
  dpi: number | null;
  has_exif: boolean;
  has_icc_profile: boolean;
  exif_camera: string | null;
  exif_lens: string | null;
  exif_datetime: string | null;
  exif_software: string | null;
}

export interface ForensicAnalysisInput {
  master_asset_id: string;
  file_buffer: Buffer;
  original_filename: string;
  declared_mime_type?: string;
  /** Pre-computed perceptual hash */
  phash?: string;
  phash_bits?: number;
  /** Pre-extracted EXIF/metadata (from external tool) */
  metadata?: Partial<ExtractedMetadata>;
}

// ── Known formats ──

const SUPPORTED_FORMATS: Record<string, { magic: number[]; extensions: string[] }> = {
  'image/jpeg': { magic: [0xFF, 0xD8, 0xFF], extensions: ['.jpg', '.jpeg'] },
  'image/png': { magic: [0x89, 0x50, 0x4E, 0x47], extensions: ['.png'] },
  'image/tiff': { magic: [0x49, 0x49, 0x2A, 0x00], extensions: ['.tif', '.tiff'] },
  'image/tiff-be': { magic: [0x4D, 0x4D, 0x00, 0x2A], extensions: ['.tif', '.tiff'] },
  'image/webp': { magic: [0x52, 0x49, 0x46, 0x46], extensions: ['.webp'] },
  'image/bmp': { magic: [0x42, 0x4D], extensions: ['.bmp'] },
  'application/pdf': { magic: [0x25, 0x50, 0x44, 0x46], extensions: ['.pdf'] },
};

const KNOWN_COLOR_SPACES = [
  'sRGB', 'AdobeRGB', 'ProPhotoRGB', 'Display P3', 'Rec.2020',
  'CMYK', 'Lab', 'Grayscale', 'Gray Gamma 2.2', 'sRGB IEC61966-2.1',
];

const KNOWN_EDITING_SOFTWARE = [
  'photoshop', 'lightroom', 'gimp', 'affinity', 'capture one',
  'darktable', 'rawtherapee', 'pixelmator', 'luminar', 'on1',
];

// ── DDL ──

const FORENSIC_REPORTS_DDL = `
  CREATE TABLE IF NOT EXISTS arc_forensic_reports (
    report_id TEXT PRIMARY KEY,
    master_asset_id TEXT NOT NULL,
    verdict TEXT NOT NULL CHECK (verdict IN ('clean','suspicious','fraudulent','inconclusive')),
    risk_score REAL NOT NULL DEFAULT 0,
    checks_json TEXT NOT NULL DEFAULT '[]',
    duplicates_json TEXT NOT NULL DEFAULT '[]',
    metadata_json TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX IF NOT EXISTS idx_afr_asset ON arc_forensic_reports (master_asset_id);
  CREATE INDEX IF NOT EXISTS idx_afr_verdict ON arc_forensic_reports (verdict, created_at);
`;

// ── Forensic Analysis Engine ──

export class ForensicAnalysisEngine {
  constructor(
    private readonly db: Database,
    private readonly fingerprints: AssetFingerprintService,
  ) {
    this.ensureTable();
  }

  private ensureTable(): void {
    this.db.exec(FORENSIC_REPORTS_DDL);
  }

  /**
   * Run full forensic analysis on an uploaded asset.
   * Returns a comprehensive report with verdict and risk score.
   */
  analyze(input: ForensicAnalysisInput): ForensicReport {
    const checks: ForensicCheck[] = [];
    const reportId = `frs_${randomUUID()}`;

    // Extract metadata from input or use provided
    const metadata = this.extractMetadata(input);

    // 1. Format validation
    checks.push(this.checkFormat(input.file_buffer, input.original_filename, input.declared_mime_type));

    // 2. Color space check
    checks.push(this.checkColorSpace(metadata));

    // 3. Metadata integrity
    checks.push(this.checkMetadataIntegrity(metadata));

    // 4. EXIF consistency
    checks.push(this.checkExifConsistency(metadata));

    // 5. Resolution check
    checks.push(this.checkResolution(metadata));

    // 6. Duplicate detection
    const binaryHash = createHash('sha256').update(input.file_buffer).digest('hex');
    const { check: dupCheck, matches } = this.checkDuplicates(
      binaryHash, input.phash ?? '', input.master_asset_id,
    );
    checks.push(dupCheck);

    // 7. Manipulation detection
    checks.push(this.checkManipulation(metadata, input.file_buffer));

    // Calculate risk score (0-100)
    const riskScore = this.calculateRiskScore(checks);

    // Determine verdict
    const verdict = this.determineVerdict(riskScore, checks, matches);

    const report: ForensicReport = {
      report_id: reportId,
      master_asset_id: input.master_asset_id,
      verdict,
      risk_score: riskScore,
      checks,
      duplicates_found: matches,
      metadata_extracted: metadata,
      created_at: new Date().toISOString(),
    };

    // Persist
    this.persistReport(report);

    return report;
  }

  /**
   * Get forensic reports for an asset.
   */
  getReports(masterAssetId: string): ForensicReport[] {
    const rows = this.db.prepare(
      'SELECT * FROM arc_forensic_reports WHERE master_asset_id = ? ORDER BY created_at DESC',
    ).all(masterAssetId) as Record<string, unknown>[];

    return rows.map((r) => ({
      report_id: String(r.report_id),
      master_asset_id: String(r.master_asset_id),
      verdict: r.verdict as ForensicVerdict,
      risk_score: Number(r.risk_score),
      checks: safeParseJson(r.checks_json, []),
      duplicates_found: safeParseJson(r.duplicates_json, []),
      metadata_extracted: safeParseJson(r.metadata_json, {} as ExtractedMetadata),
      created_at: String(r.created_at),
    }));
  }

  /**
   * Get summary statistics.
   */
  stats(): { total: number; by_verdict: Record<ForensicVerdict, number>; avg_risk_score: number } {
    const rows = this.db.prepare(`
      SELECT verdict, COUNT(*) as c, AVG(risk_score) as avg_risk
      FROM arc_forensic_reports GROUP BY verdict
    `).all() as { verdict: ForensicVerdict; c: number; avg_risk: number }[];

    const by_verdict: Record<ForensicVerdict, number> = {
      clean: 0, suspicious: 0, fraudulent: 0, inconclusive: 0,
    };
    let total = 0;
    let totalRisk = 0;

    for (const row of rows) {
      by_verdict[row.verdict] = row.c;
      total += row.c;
      totalRisk += row.avg_risk * row.c;
    }

    return {
      total,
      by_verdict,
      avg_risk_score: total > 0 ? Math.round((totalRisk / total) * 10) / 10 : 0,
    };
  }

  // ── Check implementations ──

  private checkFormat(
    buffer: Buffer,
    filename: string,
    declaredMime?: string,
  ): ForensicCheck {
    // Magic byte detection
    let detectedMime: string | null = null;
    for (const [mime, spec] of Object.entries(SUPPORTED_FORMATS)) {
      const magicMatch = spec.magic.every((b, i) => buffer[i] === b);
      if (magicMatch) {
        detectedMime = mime === 'image/tiff-be' ? 'image/tiff' : mime;
        break;
      }
    }

    if (!detectedMime) {
      return {
        check_type: 'format_validation',
        passed: false,
        severity: 'critical',
        message: 'File format not recognized. Magic bytes do not match any supported format.',
        details: {
          first_bytes: buffer.slice(0, 8).toString('hex'),
          filename,
          declared_mime: declaredMime,
        },
      };
    }

    // Check extension vs content mismatch
    const ext = filename.toLowerCase().split('.').pop();
    const validExts = Object.values(SUPPORTED_FORMATS)
      .filter((_, i) => Object.keys(SUPPORTED_FORMATS)[i] === detectedMime
        || (detectedMime === 'image/tiff' && Object.keys(SUPPORTED_FORMATS)[i] === 'image/tiff-be'))
      .flatMap((s) => s.extensions.map((e) => e.slice(1)));

    const extMismatch = ext && !validExts.includes(ext);

    if (declaredMime && declaredMime !== detectedMime) {
      return {
        check_type: 'format_validation',
        passed: false,
        severity: 'warning',
        message: `MIME type mismatch: declared ${declaredMime} but detected ${detectedMime}`,
        details: { declared_mime: declaredMime, detected_mime: detectedMime, extension: ext },
      };
    }

    return {
      check_type: 'format_validation',
      passed: true,
      severity: extMismatch ? 'warning' : 'info',
      message: extMismatch
        ? `Format valid (${detectedMime}) but extension ".${ext}" is unusual`
        : `Format validated: ${detectedMime}`,
      details: { detected_mime: detectedMime, extension: ext },
    };
  }

  private checkColorSpace(metadata: ExtractedMetadata): ForensicCheck {
    if (!metadata.color_space) {
      return {
        check_type: 'color_space_check',
        passed: true,
        severity: 'warning',
        message: 'No embedded color space detected. Asset may render differently across devices.',
        details: { has_icc_profile: metadata.has_icc_profile },
      };
    }

    const normalized = metadata.color_space.replace(/[_\-.\s]/g, '').toLowerCase();
    const known = KNOWN_COLOR_SPACES.find((cs) =>
      cs.replace(/[_\-.\s]/g, '').toLowerCase() === normalized,
    );

    if (known) {
      return {
        check_type: 'color_space_check',
        passed: true,
        severity: 'info',
        message: `Color space recognized: ${metadata.color_space} (matched: ${known})`,
        details: { color_space: metadata.color_space, matched: known, has_icc: metadata.has_icc_profile },
      };
    }

    return {
      check_type: 'color_space_check',
      passed: true,
      severity: 'warning',
      message: `Color space "${metadata.color_space}" not in standard list — manual review recommended`,
      details: { color_space: metadata.color_space, known_spaces: KNOWN_COLOR_SPACES },
    };
  }

  private checkMetadataIntegrity(metadata: ExtractedMetadata): ForensicCheck {
    const issues: string[] = [];

    if (metadata.file_size_bytes === 0) issues.push('Zero-byte file');
    if (metadata.width && metadata.width < 10) issues.push('Width below 10px');
    if (metadata.height && metadata.height < 10) issues.push('Height below 10px');
    if (metadata.bit_depth && metadata.bit_depth < 1) issues.push('Invalid bit depth');

    if (issues.length > 0) {
      return {
        check_type: 'metadata_integrity',
        passed: false,
        severity: 'critical',
        message: `Metadata integrity issues: ${issues.join(', ')}`,
        details: { issues, metadata },
      };
    }

    return {
      check_type: 'metadata_integrity',
      passed: true,
      severity: 'info',
      message: 'Metadata integrity check passed',
      details: {
        file_size: metadata.file_size_bytes,
        dimensions: metadata.width && metadata.height ? `${metadata.width}x${metadata.height}` : 'unknown',
      },
    };
  }

  private checkExifConsistency(metadata: ExtractedMetadata): ForensicCheck {
    if (!metadata.has_exif) {
      return {
        check_type: 'exif_consistency',
        passed: true,
        severity: 'info',
        message: 'No EXIF data present — this is common for processed/exported files',
        details: {},
      };
    }

    const issues: string[] = [];

    // Check for editing software in EXIF
    if (metadata.exif_software) {
      const sw = metadata.exif_software.toLowerCase();
      const isEditor = KNOWN_EDITING_SOFTWARE.some((e) => sw.includes(e));
      if (isEditor) {
        issues.push(`Editing software detected: ${metadata.exif_software}`);
      }
    }

    // Check for suspicious datetime
    if (metadata.exif_datetime) {
      const exifDate = new Date(metadata.exif_datetime);
      if (exifDate.getFullYear() < 1990 || exifDate > new Date()) {
        issues.push(`Suspicious EXIF date: ${metadata.exif_datetime}`);
      }
    }

    if (issues.length > 0) {
      return {
        check_type: 'exif_consistency',
        passed: true,
        severity: 'warning',
        message: `EXIF notes: ${issues.join('; ')}`,
        details: {
          camera: metadata.exif_camera,
          lens: metadata.exif_lens,
          software: metadata.exif_software,
          datetime: metadata.exif_datetime,
          issues,
        },
      };
    }

    return {
      check_type: 'exif_consistency',
      passed: true,
      severity: 'info',
      message: 'EXIF data consistent',
      details: {
        camera: metadata.exif_camera,
        lens: metadata.exif_lens,
        datetime: metadata.exif_datetime,
      },
    };
  }

  private checkResolution(metadata: ExtractedMetadata): ForensicCheck {
    if (!metadata.width || !metadata.height) {
      return {
        check_type: 'resolution_check',
        passed: true,
        severity: 'info',
        message: 'Resolution could not be determined',
        details: {},
      };
    }

    const megapixels = (metadata.width * metadata.height) / 1_000_000;
    const minMp = 0.5; // 500K pixels minimum for archival
    const archivalMp = 12; // 12MP+ for archival grade

    if (megapixels < minMp) {
      return {
        check_type: 'resolution_check',
        passed: false,
        severity: 'warning',
        message: `Resolution too low: ${megapixels.toFixed(1)}MP (minimum ${minMp}MP)`,
        details: { width: metadata.width, height: metadata.height, megapixels },
      };
    }

    return {
      check_type: 'resolution_check',
      passed: true,
      severity: megapixels >= archivalMp ? 'info' : 'warning',
      message: megapixels >= archivalMp
        ? `Archival-grade resolution: ${megapixels.toFixed(1)}MP`
        : `Acceptable resolution: ${megapixels.toFixed(1)}MP (archival grade requires ${archivalMp}MP+)`,
      details: { width: metadata.width, height: metadata.height, megapixels, dpi: metadata.dpi },
    };
  }

  private checkDuplicates(
    binaryHash: string,
    visualHash: string,
    currentAssetId: string,
  ): { check: ForensicCheck; matches: SimilarityMatch[] } {
    // Check for exact binary duplicate
    const exactDup = this.fingerprints.checkDuplicate(binaryHash);
    if (exactDup.duplicate && exactDup.existing_asset_id !== currentAssetId) {
      return {
        check: {
          check_type: 'duplicate_detection',
          passed: false,
          severity: 'critical',
          message: `Exact binary duplicate found: asset ${exactDup.existing_asset_id}`,
          details: { existing_asset_id: exactDup.existing_asset_id, binary_hash: binaryHash },
        },
        matches: [{
          master_asset_id: exactDup.existing_asset_id!,
          fingerprint_id: '',
          binary_match: true,
          visual_similarity: 1,
          vector_similarity: null,
          composite_similarity: 1,
          confidence: 'exact_duplicate',
        }],
      };
    }

    // Check for visual similarity
    if (visualHash) {
      const similar = this.fingerprints.findSimilar(binaryHash, visualHash, undefined, {
        limit: 5,
        minSimilarity: 0.85,
      }).filter((m) => m.master_asset_id !== currentAssetId);

      if (similar.length > 0) {
        const nearDuplicates = similar.filter((m) => m.confidence === 'near_duplicate' || m.confidence === 'exact_duplicate');
        if (nearDuplicates.length > 0) {
          return {
            check: {
              check_type: 'duplicate_detection',
              passed: false,
              severity: 'warning',
              message: `${nearDuplicates.length} near-duplicate(s) found — possible modified copy`,
              details: {
                near_duplicates: nearDuplicates.map((m) => m.master_asset_id),
                highest_similarity: nearDuplicates[0].composite_similarity,
              },
            },
            matches: similar,
          };
        }
      }
    }

    return {
      check: {
        check_type: 'duplicate_detection',
        passed: true,
        severity: 'info',
        message: 'No duplicates or near-duplicates detected',
        details: { binary_hash: binaryHash },
      },
      matches: [],
    };
  }

  private checkManipulation(metadata: ExtractedMetadata, buffer: Buffer): ForensicCheck {
    const signals: string[] = [];

    // Check for editing software
    if (metadata.exif_software) {
      const sw = metadata.exif_software.toLowerCase();
      if (KNOWN_EDITING_SOFTWARE.some((e) => sw.includes(e))) {
        signals.push(`Editing software: ${metadata.exif_software}`);
      }
    }

    // Check for suspiciously uniform file structure (could indicate generation)
    // Simple entropy check on a sample of the file
    const sampleSize = Math.min(buffer.length, 8192);
    const sample = buffer.slice(0, sampleSize);
    const entropy = shannonEntropy(sample);

    if (entropy < 3.0) {
      signals.push(`Low file entropy (${entropy.toFixed(2)}) — may be synthetic or heavily compressed`);
    }

    // Check for JPEG quantization artifacts indicative of re-saving
    if (metadata.mime_type === 'image/jpeg' && buffer.length > 100) {
      // Multiple JFIF/Exif markers could indicate re-saving
      let markerCount = 0;
      for (let i = 0; i < Math.min(buffer.length - 1, 4096); i++) {
        if (buffer[i] === 0xFF && buffer[i + 1] === 0xE0) markerCount++;
        if (buffer[i] === 0xFF && buffer[i + 1] === 0xE1) markerCount++;
      }
      if (markerCount > 3) {
        signals.push('Multiple JFIF/EXIF markers — possible re-save artifact');
      }
    }

    if (signals.length === 0) {
      return {
        check_type: 'manipulation_detection',
        passed: true,
        severity: 'info',
        message: 'No manipulation signals detected',
        details: { entropy: Math.round(entropy * 100) / 100 },
      };
    }

    return {
      check_type: 'manipulation_detection',
      passed: true,
      severity: 'warning',
      message: `Manipulation signals detected: ${signals.join('; ')}`,
      details: { signals, entropy: Math.round(entropy * 100) / 100 },
    };
  }

  // ── Scoring ──

  private calculateRiskScore(checks: ForensicCheck[]): number {
    let score = 0;
    for (const check of checks) {
      if (!check.passed && check.severity === 'critical') score += 40;
      else if (!check.passed && check.severity === 'warning') score += 20;
      else if (check.passed && check.severity === 'warning') score += 5;
    }
    return Math.min(100, score);
  }

  private determineVerdict(
    riskScore: number,
    checks: ForensicCheck[],
    duplicates: SimilarityMatch[],
  ): ForensicVerdict {
    const exactDups = duplicates.filter((d) => d.confidence === 'exact_duplicate');
    if (exactDups.length > 0) return 'fraudulent';

    const criticalFails = checks.filter((c) => !c.passed && c.severity === 'critical');
    if (criticalFails.length > 0) return 'suspicious';

    if (riskScore >= 60) return 'suspicious';
    if (riskScore >= 20) return 'inconclusive';
    return 'clean';
  }

  // ── Metadata extraction ──

  private extractMetadata(input: ForensicAnalysisInput): ExtractedMetadata {
    const ext = input.original_filename.toLowerCase().split('.').pop() ?? '';
    const mimeMap: Record<string, string> = {
      jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png',
      tif: 'image/tiff', tiff: 'image/tiff', webp: 'image/webp',
      bmp: 'image/bmp', pdf: 'application/pdf',
    };

    return {
      format: ext,
      mime_type: input.declared_mime_type ?? mimeMap[ext] ?? 'application/octet-stream',
      file_size_bytes: input.file_buffer.length,
      color_space: input.metadata?.color_space ?? null,
      bit_depth: input.metadata?.bit_depth ?? null,
      width: input.metadata?.width ?? null,
      height: input.metadata?.height ?? null,
      dpi: input.metadata?.dpi ?? null,
      has_exif: input.metadata?.has_exif ?? false,
      has_icc_profile: input.metadata?.has_icc_profile ?? false,
      exif_camera: input.metadata?.exif_camera ?? null,
      exif_lens: input.metadata?.exif_lens ?? null,
      exif_datetime: input.metadata?.exif_datetime ?? null,
      exif_software: input.metadata?.exif_software ?? null,
    };
  }

  // ── Persistence ──

  private persistReport(report: ForensicReport): void {
    try {
      this.db.prepare(`
        INSERT INTO arc_forensic_reports
          (report_id, master_asset_id, verdict, risk_score,
           checks_json, duplicates_json, metadata_json, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        report.report_id, report.master_asset_id,
        report.verdict, report.risk_score,
        JSON.stringify(report.checks),
        JSON.stringify(report.duplicates_found),
        JSON.stringify(report.metadata_extracted),
        report.created_at,
      );
    } catch { /* best-effort */ }
  }
}

// ── Utility ──

function shannonEntropy(buffer: Buffer): number {
  const freq = new Array(256).fill(0);
  for (let i = 0; i < buffer.length; i++) freq[buffer[i]]++;
  let entropy = 0;
  const len = buffer.length;
  for (const f of freq) {
    if (f === 0) continue;
    const p = f / len;
    entropy -= p * Math.log2(p);
  }
  return entropy;
}

function safeParseJson<T>(raw: unknown, fallback: T): T {
  try { return JSON.parse(String(raw ?? JSON.stringify(fallback))); } catch { return fallback; }
}
