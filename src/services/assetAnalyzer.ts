import { randomUUID, createHash } from 'crypto';
import { fileTypeFromBuffer } from 'file-type';
import type {
  FormatClass,
  FormatFamily,
  AnalyzeErrorCode,
  AssetMasterFacts,
  AnalyzeJobPayload,
} from '../../packages/efos/src/types/derivativeEngine.js';

/* ── Constants ─────────────────────────────────────────────────────────────── */

/** Current analyzer version — included in idempotency key */
export const ANALYZER_VERSION = 'v1';

/** Maximum pixel count we'll attempt to decode (200 megapixels) */
const MAX_DECODE_PIXELS = 200_000_000;

/** Bytes per pixel estimate for memory usage (4 channels × 2 bytes for 16-bit) */
const BYTES_PER_PIXEL_ESTIMATE = 8;

/* ── Format Maps ──────────────────────────────────────────────────────────── */

/** MIME → format family (concrete identity) */
const MIME_TO_FAMILY: Record<string, FormatFamily> = {
  'image/jpeg': 'jpeg',
  'image/png': 'png',
  'image/tiff': 'tiff',
  'image/webp': 'webp',
  'image/avif': 'avif',
  'image/vnd.adobe.photoshop': 'psd',
  'image/x-adobe-dng': 'raw',
  'image/x-canon-cr2': 'raw',
  'image/x-nikon-nef': 'raw',
  'image/x-sony-arw': 'raw',
  'application/x-adobe-dng': 'raw',
};

/** Extension → format family fallback */
const EXT_TO_FAMILY: Record<string, FormatFamily> = {
  jpg: 'jpeg', jpeg: 'jpeg',
  png: 'png',
  tiff: 'tiff', tif: 'tiff',
  webp: 'webp',
  avif: 'avif',
  psd: 'psd',
  dng: 'raw', cr2: 'raw', nef: 'raw', arw: 'raw',
};

/** MIME types that Sharp can decode and produce derivatives from */
const DERIVATIVE_ELIGIBLE_MIMES = new Set([
  'image/jpeg',
  'image/png',
  'image/tiff',
  'image/webp',
  'image/avif',
]);

/** MIME types stored as archive-only (no automated derivatives) */
const ARCHIVE_ONLY_MIMES = new Set([
  'image/x-adobe-dng',
  'image/x-canon-cr2',
  'image/x-nikon-nef',
  'image/x-sony-arw',
  'image/vnd.adobe.photoshop',
  'application/x-adobe-dng',
]);

/** Extension-based fallback for formats file-type may not detect */
const ARCHIVE_ONLY_EXTENSIONS = new Set([
  'dng', 'cr2', 'nef', 'arw', 'psd',
]);

const DERIVATIVE_ELIGIBLE_EXTENSIONS = new Set([
  'jpg', 'jpeg', 'png', 'tiff', 'tif', 'webp', 'avif',
]);

/**
 * MIME families considered "compatible" for spoof-detection purposes.
 * e.g. image/tiff and image/x-tiff are the same family — don't flag that as a spoof.
 */
const MIME_EQUIVALENCE: Record<string, string> = {
  'image/jpeg': 'jpeg',
  'image/jpg': 'jpeg',
  'image/pjpeg': 'jpeg',
  'image/png': 'png',
  'image/x-png': 'png',
  'image/tiff': 'tiff',
  'image/x-tiff': 'tiff',
  'image/webp': 'webp',
  'image/avif': 'avif',
  'image/vnd.adobe.photoshop': 'psd',
  'application/x-photoshop': 'psd',
  'image/x-adobe-dng': 'raw_dng',
  'application/x-adobe-dng': 'raw_dng',
  'image/x-canon-cr2': 'raw_cr2',
  'image/x-nikon-nef': 'raw_nef',
  'image/x-sony-arw': 'raw_arw',
  'application/octet-stream': 'octet', // generic; never spoof-match
};

/* ── Service ───────────────────────────────────────────────────────────────── */

export class AssetAnalyzer {
  private db: any;
  private storage: any;
  private logger: any;

  constructor(db: any, storage: any, logger?: any) {
    this.db = db;
    this.storage = storage;
    this.logger = logger || console;
  }

  /* ── Public Classification Methods ─────────────────────────────────────── */

  /**
   * Classify the format capability based on sniffed MIME and extension fallback.
   */
  classifyFormat(sniffedMime: string | null, extension: string): FormatClass {
    const ext = extension.toLowerCase().replace('.', '');

    if (sniffedMime) {
      if (DERIVATIVE_ELIGIBLE_MIMES.has(sniffedMime)) return 'derivative_eligible';
      if (ARCHIVE_ONLY_MIMES.has(sniffedMime)) return 'archive_only';
    }

    if (DERIVATIVE_ELIGIBLE_EXTENSIONS.has(ext)) return 'derivative_eligible';
    if (ARCHIVE_ONLY_EXTENSIONS.has(ext)) return 'archive_only';

    return 'unsupported';
  }

  /**
   * Map MIME/extension to concrete format family identity.
   */
  classifyFamily(sniffedMime: string | null, extension: string): FormatFamily {
    if (sniffedMime && MIME_TO_FAMILY[sniffedMime]) {
      return MIME_TO_FAMILY[sniffedMime];
    }
    const ext = extension.toLowerCase().replace('.', '');
    if (EXT_TO_FAMILY[ext]) {
      return EXT_TO_FAMILY[ext];
    }
    return 'unknown';
  }

  /**
   * Detect MIME spoofing: compare sniffed truth against declared claim.
   * Returns true if the declared MIME resolves to a different format family
   * than the sniffed MIME.
   */
  detectSpoof(declaredMime: string, sniffedMime: string): boolean {
    const declaredFamily = MIME_EQUIVALENCE[declaredMime] || declaredMime;
    const sniffedFamily = MIME_EQUIVALENCE[sniffedMime] || sniffedMime;

    // application/octet-stream is a generic fallback — never a spoof
    if (declaredFamily === 'octet' || sniffedFamily === 'octet') return false;

    return declaredFamily !== sniffedFamily;
  }

  /**
   * Check if pixel count is within safe decode limits.
   */
  isDecodeSafe(widthPx: number, heightPx: number, maxPixels = MAX_DECODE_PIXELS): boolean {
    return widthPx * heightPx <= maxPixels;
  }

  /**
   * Estimate memory required to decode this image (in MB).
   */
  estimateDecodeMb(widthPx: number, heightPx: number): number {
    return (widthPx * heightPx * BYTES_PER_PIXEL_ESTIMATE) / (1024 * 1024);
  }

  /* ── Full Analysis Pipeline ────────────────────────────────────────────── */

  /**
   * Full analysis pipeline:
   *   fetch bytes → magic-byte sniff → spoof check → dimensions/metadata → persist facts
   *
   * Returns the persisted AssetMasterFacts row.
   */
  async analyze(payload: AnalyzeJobPayload): Promise<AssetMasterFacts> {
    const { master_id, file_id, object_key, content_hash_sha256, original_filename } = payload;
    const declaredMime = payload.mime_type || 'application/octet-stream';
    const now = new Date().toISOString();
    const factId = randomUUID();

    // ── 1. Read source buffer ───────────────────────────────────────
    let buffer: Buffer;
    try {
      buffer = await this.storage.readObjectBuffer({ objectKey: object_key });
    } catch (err: any) {
      const facts = this.buildFailedFacts(factId, master_id, file_id, declaredMime, now,
        `Failed to read object: ${err.message}`, 'io_error');
      this.upsertFacts(facts);
      return facts;
    }

    // ── 2. Magic-byte sniff ─────────────────────────────────────────
    let sniffedMime = declaredMime;
    let sniffedExt = this.getExtension(original_filename);
    try {
      const typeResult = await fileTypeFromBuffer(buffer);
      if (typeResult) {
        sniffedMime = typeResult.mime;
        sniffedExt = typeResult.ext;
      }
    } catch (err: any) {
      this.logger.warn?.({ error: err.message }, 'file-type sniff failed, using declared MIME');
    }

    // ── 3. Spoof detection ──────────────────────────────────────────
    const spoofDetected = this.detectSpoof(declaredMime, sniffedMime);
    if (spoofDetected) {
      this.logger.warn?.(
        { master_id, declared_mime: declaredMime, sniffed_mime: sniffedMime },
        'MIME spoof detected: declared does not match bytes',
      );
    }

    // ── 4. Format classification (capability + identity) ────────────
    const formatClass = this.classifyFormat(sniffedMime, sniffedExt);
    const formatFamily = this.classifyFamily(sniffedMime, sniffedExt);

    // ── 5. If spoof detected → record and halt (no derivative eligibility)
    if (spoofDetected) {
      const facts: AssetMasterFacts = {
        fact_id: factId,
        master_id,
        file_id,
        sniffed_mime: sniffedMime,
        sniffed_ext: sniffedExt,
        declared_mime: declaredMime,
        spoof_detected: 1,
        format_family: formatFamily,
        width_px: 0,
        height_px: 0,
        bit_depth: null,
        channels: null,
        color_space: null,
        icc_profile_name: null,
        icc_profile_hash: null,
        has_alpha: 0,
        is_animated: 0,
        pixel_density_dpi: null,
        total_pixels: 0,
        estimated_decode_mb: null,
        format_class: 'unsupported', // spoofed = not eligible
        decode_safe: 0,
        decode_error: null,
        exif_json: null,
        analyze_status: 'failed',
        analyzed_at: now,
        analyze_error: `MIME spoof: declared ${declaredMime} but bytes are ${sniffedMime}`,
        error_code: 'spoof_detected',
        analyzer_version: ANALYZER_VERSION,
        created_at: now,
        updated_at: now,
      };
      this.upsertFacts(facts);
      return facts;
    }

    // ── 6. If not derivative-eligible → record as skipped ───────────
    if (formatClass !== 'derivative_eligible') {
      const facts: AssetMasterFacts = {
        fact_id: factId,
        master_id,
        file_id,
        sniffed_mime: sniffedMime,
        sniffed_ext: sniffedExt,
        declared_mime: declaredMime,
        spoof_detected: 0,
        format_family: formatFamily,
        width_px: 0,
        height_px: 0,
        bit_depth: null,
        channels: null,
        color_space: null,
        icc_profile_name: null,
        icc_profile_hash: null,
        has_alpha: 0,
        is_animated: 0,
        pixel_density_dpi: null,
        total_pixels: 0,
        estimated_decode_mb: null,
        format_class: formatClass,
        decode_safe: 0,
        decode_error: null,
        exif_json: null,
        analyze_status: 'skipped',
        analyzed_at: now,
        analyze_error: null,
        error_code: null,
        analyzer_version: ANALYZER_VERSION,
        created_at: now,
        updated_at: now,
      };
      this.upsertFacts(facts);
      return facts;
    }

    // ── 7. Sharp metadata extraction ────────────────────────────────
    let metadata: any;
    try {
      const sharp = (await import('sharp')).default;
      metadata = await sharp(buffer).metadata();
    } catch (err: any) {
      const facts = this.buildFailedFacts(factId, master_id, file_id, declaredMime, now,
        `Sharp metadata failed: ${err.message}`, 'decode_failed');
      facts.sniffed_mime = sniffedMime;
      facts.sniffed_ext = sniffedExt;
      facts.format_class = formatClass;
      facts.format_family = formatFamily;
      facts.spoof_detected = 0;
      this.upsertFacts(facts);
      return facts;
    }

    const widthPx = metadata.width || 0;
    const heightPx = metadata.height || 0;
    const totalPixels = widthPx * heightPx;
    const decodeSafe = this.isDecodeSafe(widthPx, heightPx);
    const estimatedDecodeMb = this.estimateDecodeMb(widthPx, heightPx);

    // ── 8. Too-large check ──────────────────────────────────────────
    if (!decodeSafe) {
      const facts: AssetMasterFacts = {
        fact_id: factId,
        master_id,
        file_id,
        sniffed_mime: sniffedMime,
        sniffed_ext: sniffedExt,
        declared_mime: declaredMime,
        spoof_detected: 0,
        format_family: formatFamily,
        width_px: widthPx,
        height_px: heightPx,
        bit_depth: metadata.depth || null,
        channels: metadata.channels || null,
        color_space: metadata.space || null,
        icc_profile_name: metadata.space || null,
        icc_profile_hash: null,
        has_alpha: metadata.hasAlpha ? 1 : 0,
        is_animated: metadata.pages && metadata.pages > 1 ? 1 : 0,
        pixel_density_dpi: metadata.density || null,
        total_pixels: totalPixels,
        estimated_decode_mb: Math.round(estimatedDecodeMb * 100) / 100,
        format_class: formatClass,
        decode_safe: 0,
        decode_error: `Pixel count ${totalPixels} exceeds MAX_DECODE_PIXELS ${MAX_DECODE_PIXELS}`,
        exif_json: null,
        analyze_status: 'failed',
        analyzed_at: now,
        analyze_error: `Image too large: ${widthPx}x${heightPx} (${totalPixels} pixels)`,
        error_code: 'too_large',
        analyzer_version: ANALYZER_VERSION,
        created_at: now,
        updated_at: now,
      };
      this.upsertFacts(facts);
      return facts;
    }

    // ── 9. ICC profile extraction ───────────────────────────────────
    let iccProfileName: string | null = metadata.space || null;
    let iccProfileHash: string | null = null;
    if (metadata.icc && Buffer.isBuffer(metadata.icc)) {
      iccProfileHash = createHash('sha256').update(metadata.icc).digest('hex');
      // Use space as profile name; Sharp doesn't expose the ICC description directly
      iccProfileName = metadata.space || null;
    }

    // ── 10. EXIF summary ────────────────────────────────────────────
    const exifSummary: Record<string, unknown> = {};
    if (metadata.exif) {
      exifSummary.has_exif = true;
      exifSummary.orientation = metadata.orientation || null;
    }
    if (metadata.density) {
      exifSummary.density = metadata.density;
    }

    // ── 11. Construct facts ─────────────────────────────────────────
    const facts: AssetMasterFacts = {
      fact_id: factId,
      master_id,
      file_id,
      sniffed_mime: sniffedMime,
      sniffed_ext: sniffedExt,
      declared_mime: declaredMime,
      spoof_detected: 0,
      format_family: formatFamily,
      width_px: widthPx,
      height_px: heightPx,
      bit_depth: metadata.depth || null,
      channels: metadata.channels || null,
      color_space: metadata.space || null,
      icc_profile_name: iccProfileName,
      icc_profile_hash: iccProfileHash,
      has_alpha: metadata.hasAlpha ? 1 : 0,
      is_animated: metadata.pages && metadata.pages > 1 ? 1 : 0,
      pixel_density_dpi: metadata.density || null,
      total_pixels: totalPixels,
      estimated_decode_mb: Math.round(estimatedDecodeMb * 100) / 100,
      format_class: formatClass,
      decode_safe: 1,
      decode_error: null,
      exif_json: Object.keys(exifSummary).length > 0 ? JSON.stringify(exifSummary) : null,
      analyze_status: 'complete',
      analyzed_at: now,
      analyze_error: null,
      error_code: null,
      analyzer_version: ANALYZER_VERSION,
      created_at: now,
      updated_at: now,
    };

    this.upsertFacts(facts);

    // ── 12. Backfill master_assets.resolution if null ────────────────
    try {
      if (widthPx > 0 && heightPx > 0) {
        this.db.prepare(
          `UPDATE master_assets SET resolution = ?, updated_at = ? WHERE master_id = ? AND resolution IS NULL`,
        ).run(`${widthPx}x${heightPx}`, now, master_id);
      }
    } catch (_) { /* best-effort */ }

    return facts;
  }

  /* ── Helpers ──────────────────────────────────────────────────────────────── */

  private getExtension(filename: string): string {
    const dot = filename.lastIndexOf('.');
    return dot >= 0 ? filename.slice(dot + 1).toLowerCase() : '';
  }

  private buildFailedFacts(
    factId: string,
    masterId: string,
    fileId: string,
    declaredMime: string,
    now: string,
    error: string,
    errorCode: AnalyzeErrorCode,
  ): AssetMasterFacts {
    return {
      fact_id: factId,
      master_id: masterId,
      file_id: fileId,
      sniffed_mime: 'application/octet-stream',
      sniffed_ext: '',
      declared_mime: declaredMime,
      spoof_detected: 0,
      format_family: 'unknown',
      width_px: 0,
      height_px: 0,
      bit_depth: null,
      channels: null,
      color_space: null,
      icc_profile_name: null,
      icc_profile_hash: null,
      has_alpha: 0,
      is_animated: 0,
      pixel_density_dpi: null,
      total_pixels: 0,
      estimated_decode_mb: null,
      format_class: 'unsupported',
      decode_safe: 0,
      decode_error: null,
      exif_json: null,
      analyze_status: 'failed',
      analyzed_at: now,
      analyze_error: error,
      error_code: errorCode,
      analyzer_version: ANALYZER_VERSION,
      created_at: now,
      updated_at: now,
    };
  }

  upsertFacts(facts: AssetMasterFacts): void {
    try {
      this.db.prepare(`
        INSERT INTO asset_master_facts (
          fact_id, master_id, file_id, sniffed_mime, sniffed_ext,
          declared_mime, spoof_detected, format_family,
          width_px, height_px, bit_depth, channels, color_space,
          icc_profile_name, icc_profile_hash, has_alpha, is_animated, pixel_density_dpi,
          total_pixels, estimated_decode_mb, format_class,
          decode_safe, decode_error, exif_json,
          analyze_status, analyzed_at, analyze_error, error_code, analyzer_version,
          created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(master_id) DO UPDATE SET
          file_id = excluded.file_id,
          sniffed_mime = excluded.sniffed_mime,
          sniffed_ext = excluded.sniffed_ext,
          declared_mime = excluded.declared_mime,
          spoof_detected = excluded.spoof_detected,
          format_family = excluded.format_family,
          width_px = excluded.width_px,
          height_px = excluded.height_px,
          bit_depth = excluded.bit_depth,
          channels = excluded.channels,
          color_space = excluded.color_space,
          icc_profile_name = excluded.icc_profile_name,
          icc_profile_hash = excluded.icc_profile_hash,
          has_alpha = excluded.has_alpha,
          is_animated = excluded.is_animated,
          pixel_density_dpi = excluded.pixel_density_dpi,
          total_pixels = excluded.total_pixels,
          estimated_decode_mb = excluded.estimated_decode_mb,
          format_class = excluded.format_class,
          decode_safe = excluded.decode_safe,
          decode_error = excluded.decode_error,
          exif_json = excluded.exif_json,
          analyze_status = excluded.analyze_status,
          analyzed_at = excluded.analyzed_at,
          analyze_error = excluded.analyze_error,
          error_code = excluded.error_code,
          analyzer_version = excluded.analyzer_version,
          updated_at = excluded.updated_at
      `).run(
        facts.fact_id, facts.master_id, facts.file_id,
        facts.sniffed_mime, facts.sniffed_ext,
        facts.declared_mime, facts.spoof_detected, facts.format_family,
        facts.width_px, facts.height_px, facts.bit_depth, facts.channels, facts.color_space,
        facts.icc_profile_name, facts.icc_profile_hash, facts.has_alpha, facts.is_animated, facts.pixel_density_dpi,
        facts.total_pixels, facts.estimated_decode_mb, facts.format_class,
        facts.decode_safe, facts.decode_error, facts.exif_json,
        facts.analyze_status, facts.analyzed_at, facts.analyze_error, facts.error_code, facts.analyzer_version,
        facts.created_at, facts.updated_at,
      );
    } catch (err: any) {
      this.logger.error?.({ error: err.message, master_id: facts.master_id }, 'Failed to upsert asset_master_facts');
      throw err;
    }
  }
}
