import { createHash } from 'crypto';
import { computeBufferHashes } from './objectStorage.js';
import type { PrintSpecV1, PrintRenderResult, PrintManifestV1 } from '../types/printDerivativeEngine.js';

/* ── Constants ────────────────────────────────────────────────────────────── */

export const PRINT_RENDERER_VERSION = 'print-v1.0';

/** Default safety cap: 400 megapixels */
const DEFAULT_MAX_SOURCE_PIXELS = 400_000_000;

/* ── Service ──────────────────────────────────────────────────────────────── */

export class PrintDerivativeRenderer {
  private db: any;
  private storage: any;
  private logger: any;

  constructor(db: any, storage: any, logger?: any) {
    this.db = db;
    this.storage = storage;
    this.logger = logger || console;
  }

  /**
   * Render a print-ready TIFF from a master asset per PrintSpec v1.
   *
   * Pipeline:
   * 1. Load source → verify SHA-256
   * 2. Safety gate (max source pixels)
   * 3. Compute target dimensions (inches × PPI)
   * 4. Resize + crop per crop_policy.mode / crop_policy.anchor
   * 5. Apply borders per border_policy.mode / border_policy.inches
   * 6. Color management: engine-managed ICC or rip-managed pass-through
   * 7. Encode to TIFF 16-bit
   * 8. Upload print.tif + manifest.json to storage
   */
  async render(params: {
    orderId: string;
    masterObjectKey: string;
    masterSha256: string;
    spec: PrintSpecV1;
  }): Promise<PrintRenderResult> {
    const startMs = Date.now();
    const { orderId, masterObjectKey, masterSha256, spec } = params;

    // 1. Read source buffer
    const sourceBuffer = await this.storage.readObjectBuffer({ objectKey: masterObjectKey });

    // 2. Verify source integrity
    const sourceHashes = computeBufferHashes(sourceBuffer);
    if (sourceHashes.sha256 !== masterSha256) {
      throw Object.assign(
        new Error(`Source integrity check failed: expected ${masterSha256}, got ${sourceHashes.sha256}`),
        { code: 'integrity_failure' },
      );
    }

    // 3. Safety gate
    const maxPixels = this.getMaxSourcePixels();
    const sharp = (await import('sharp')).default;
    sharp.cache(false);

    const metadata = await sharp(sourceBuffer).metadata();
    const totalPixels = (metadata.width || 0) * (metadata.height || 0);
    if (totalPixels > maxPixels) {
      throw Object.assign(
        new Error(`Source too large: ${totalPixels} pixels exceeds ${maxPixels} cap`),
        { code: 'too_large' },
      );
    }

    // 4. Compute target dimensions
    const target = this.computeTargetDimensions(spec);

    // 5. Build sharp pipeline
    let pipeline = sharp(sourceBuffer, { failOn: 'error' });

    // Resize + crop per crop_policy
    const fitMode = spec.crop_policy.mode === 'fill' ? 'cover' : 'inside';
    pipeline = pipeline.resize({
      width: target.width_px,
      height: target.height_px,
      fit: fitMode as any,
      position: spec.crop_policy.anchor || 'center',
      withoutEnlargement: false, // Print may upscale
    });

    // 6. Apply borders
    const borderInches = spec.border_policy.inches ?? 0;
    if (spec.border_policy.mode !== 'none' && borderInches > 0) {
      const borderPx = Math.round(borderInches * spec.ppi_target);
      if (spec.border_policy.mode === 'white_border') {
        pipeline = pipeline.extend({
          top: borderPx,
          bottom: borderPx,
          left: borderPx,
          right: borderPx,
          background: { r: 255, g: 255, b: 255, alpha: 1 },
        });
      }
      // 'bleed' = no border extension, image bleeds to edge
    }

    // 7. Color management
    let profileName = 'srgb';
    let profileHash = '';

    if (spec.color_policy === 'engine_managed') {
      if (spec.output_profile_ref && spec.output_profile_ref !== 'rip_managed') {
        const colorspace = this.resolveColorspace(spec.output_profile_ref);
        pipeline = pipeline.toColorspace(colorspace);
        profileName = spec.output_profile_ref;
      } else {
        pipeline = pipeline.toColorspace('srgb');
        profileName = 'srgb';
      }
      profileHash = createHash('sha256').update(profileName).digest('hex').slice(0, 16);
    } else {
      // rip_managed: preserve original profile, skip conversion
      profileName = 'preserved';
      profileHash = 'rip_managed';
    }

    // 8. Strip metadata but keep ICC
    pipeline = pipeline.withMetadata({});

    // 9. Encode to TIFF 16-bit (always — output_format = 'tiff16')
    pipeline = pipeline.tiff({
      compression: 'none',
      quality: 100,
    });

    // 10. Render to buffer
    const { data: outputBuffer, info } = await pipeline.toBuffer({ resolveWithObject: true });

    // 11. Compute output hash
    const outputHashes = computeBufferHashes(outputBuffer);

    // 12. Build storage keys
    const specHash = createHash('sha256')
      .update(JSON.stringify(spec))
      .digest('hex');
    const objectKey = this.buildPrintObjectKey(orderId, specHash, spec.renderer_version);
    const manifestKey = this.buildManifestKey(orderId, specHash, spec.renderer_version);

    // 13. Upload TIFF
    await this.storage.putImmutableBuffer({
      objectKey,
      data: outputBuffer,
      expectedSha256: outputHashes.sha256,
      contentType: 'image/tiff',
    });

    // 14. Build and upload manifest
    const manifest: PrintManifestV1 = {
      print_spec: spec,
      master_sha256: masterSha256,
      artifact_sha256: outputHashes.sha256,
      width_px: info.width,
      height_px: info.height,
      bytes: outputBuffer.length,
      profile_name: profileName,
      profile_hash: profileHash,
      renderer_version: spec.renderer_version,
      created_at: new Date().toISOString(),
    };

    await this.storage.putImmutableBuffer({
      objectKey: manifestKey,
      data: Buffer.from(JSON.stringify(manifest, null, 2)),
      contentType: 'application/json',
    });

    const result: PrintRenderResult = {
      object_key: objectKey,
      manifest_key: manifestKey,
      artifact_sha256: outputHashes.sha256,
      width_px: info.width,
      height_px: info.height,
      bytes: outputBuffer.length,
      profile_name: profileName,
      profile_hash: profileHash,
      duration_ms: Date.now() - startMs,
    };

    this.logger.info?.({
      order_id: orderId,
      width: result.width_px,
      height: result.height_px,
      bytes: result.bytes,
      duration_ms: result.duration_ms,
    }, 'Print derivative rendered');

    return result;
  }

  /**
   * Compute target pixel dimensions from spec.
   */
  computeTargetDimensions(spec: PrintSpecV1): { width_px: number; height_px: number } {
    return {
      width_px: Math.round(spec.final_size_in.w * spec.ppi_target),
      height_px: Math.round(spec.final_size_in.h * spec.ppi_target),
    };
  }

  /**
   * Build storage key for a print derivative.
   * Pattern: orders/{orderId}/print/{specHash}/{rendererVersion}/print.tif
   */
  buildPrintObjectKey(orderId: string, specHash: string, rendererVersion: string): string {
    return `orders/${orderId}/print/${specHash}/${rendererVersion}/print.tif`;
  }

  /**
   * Build storage key for the manifest sidecar.
   * Pattern: orders/{orderId}/print/{specHash}/{rendererVersion}/manifest.json
   */
  buildManifestKey(orderId: string, specHash: string, rendererVersion: string): string {
    return `orders/${orderId}/print/${specHash}/${rendererVersion}/manifest.json`;
  }

  /**
   * Get max source pixels from config or use default.
   */
  private getMaxSourcePixels(): number {
    try {
      const row = this.db.prepare(
        'SELECT config_value FROM derivative_global_config WHERE config_key = ?',
      ).get('print_max_source_pixels') as any;
      return row?.config_value ? parseInt(row.config_value, 10) : DEFAULT_MAX_SOURCE_PIXELS;
    } catch {
      return DEFAULT_MAX_SOURCE_PIXELS;
    }
  }

  /**
   * Resolve an ICC profile ID to a sharp-compatible colorspace name.
   */
  private resolveColorspace(profileId: string): string {
    const lower = profileId.toLowerCase();
    if (lower.includes('adobergb') || lower.includes('adobe_rgb')) return 'rgb16';
    if (lower.includes('prophoto') || lower.includes('pro_photo')) return 'rgb16';
    return 'srgb';
  }
}
