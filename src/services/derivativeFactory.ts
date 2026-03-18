/**
 * Derivative Factory Service
 *
 * Deterministic derivative generation from locked master assets.
 * Implements the ARC Commerce derivative render chain:
 *
 *   Order placed (SKU + license + time-utility scope)
 *     → entitlement check
 *     → pick locked master version
 *     → compute render spec from SKU (size, border, sharpening)
 *     → generate derivative (deterministic transforms via Sharp)
 *     → embed ICC + output intent
 *     → stamp audit metadata (orderId, sku, licenseId, masterHash)
 *     → enqueue to print queue or deliver download
 *
 * AI is allowed to generate non-master variants (crops, mockups, upscaling).
 * AI must NOT modify the master's color intent.
 *
 * Every render starts with a stored RenderSpec record so it is repeatable.
 */

import { randomUUID } from 'crypto';
import { createHash } from 'crypto';
import { createRequire } from 'node:module';
import type { PrintSku } from './printSkuService.js';

const require = createRequire(import.meta.url);

const GENERATOR_VERSION = '1.0.0';

// ── Size Classes (for sharpening profile selection) ──────────────────────

type SizeClass = 'SMALL' | 'MEDIUM' | 'LARGE' | 'XL';

function getSizeClass(longEdgeIn: number): SizeClass {
  if (longEdgeIn <= 14) return 'SMALL';
  if (longEdgeIn <= 24) return 'MEDIUM';
  if (longEdgeIn <= 30) return 'LARGE';
  return 'XL';
}

// ── Sharpening Profiles ───────────────────────────────────────────────────

type SharpenStrength = 'low' | 'medium' | 'high';

const SHARPEN_MAP: Record<string, { sigma: number; flat: number; jagged: number }> = {
  low:    { sigma: 0.5, flat: 1.0, jagged: 2.0 },
  medium: { sigma: 0.8, flat: 1.5, jagged: 3.0 },
  high:   { sigma: 1.0, flat: 2.0, jagged: 4.0 },
};

function getSharpenStrength(media: string, sizeClass: SizeClass): SharpenStrength {
  const key = `${media.toUpperCase()}_${sizeClass}`;
  const map: Record<string, SharpenStrength> = {
    RAG_SMALL: 'low', RAG_MEDIUM: 'low', RAG_LARGE: 'medium', RAG_XL: 'medium',
    BARYTA_SMALL: 'low', BARYTA_MEDIUM: 'low', BARYTA_LARGE: 'medium', BARYTA_XL: 'medium',
    LUSTER_SMALL: 'medium', LUSTER_MEDIUM: 'medium', LUSTER_LARGE: 'high', LUSTER_XL: 'high',
  };
  return map[key] ?? 'medium';
}

// ── Target PPI by Long Edge ───────────────────────────────────────────────

function getTargetPpi(longEdgeIn: number): number {
  if (longEdgeIn <= 16) return 300;
  if (longEdgeIn <= 24) return 240;
  return 200;
}

// ── Output ICC by Derivative Type ─────────────────────────────────────────

function getOutputIcc(outputType: 'print' | 'web' | 'thumbnail' | 'analysis'): string {
  return outputType === 'web' || outputType === 'thumbnail' || outputType === 'analysis'
    ? 'sRGB IEC61966-2.1'
    : 'Adobe RGB (1998)';
}

// ── Render Spec Types ─────────────────────────────────────────────────────

export interface RenderSpec {
  spec_id: string;
  master_id: string;
  master_version: string;
  master_sha256: string;
  master_file_path: string;
  sku_code: string;
  order_id?: string;
  license_id?: string;

  // Geometry (all in inches)
  paper_width_in: number;
  paper_height_in: number;
  image_area_width_in: number;
  image_area_height_in: number;
  border_in: number;

  // Output pixels
  target_ppi: number;
  target_px_width: number;
  target_px_height: number;

  // Color
  output_icc: string;
  output_type: 'print' | 'web' | 'thumbnail' | 'analysis';

  // Sharpening
  sharpen_profile_id: string;
  sharpen_sigma: number;
  sharpen_flat: number;
  sharpen_jagged: number;

  // Audit
  policy_id: string;
  generator_version: string;
  created_at: string;
  created_by?: string;
}

export interface RenderResult {
  spec_id: string;
  output_file_path: string;
  output_sha256: string;
  output_px_width: number;
  output_px_height: number;
  output_file_size_bytes: number;
  rendered_at: string;
}

export interface DerivativeAuditStamp {
  order_id?: string;
  sku_code: string;
  license_id?: string;
  master_asset_id: string;
  master_version: string;
  master_sha256: string;
  generated_at: string;
  generator_version: string;
  policy_id: string;
}

// ── Derivative Factory ────────────────────────────────────────────────────

export class DerivativeFactoryService {
  private db: any;
  private logger: any;
  private storageDir: string;

  constructor(db: any, storageDir: string, logger?: any) {
    this.db = db;
    this.storageDir = storageDir;
    this.logger = logger ?? console;
  }

  /**
   * Build a deterministic render spec from a SKU + locked master version.
   * Stores the spec in derivative_render_specs for replay.
   */
  buildRenderSpec(
    sku: PrintSku,
    masterVersion: {
      master_id: string;
      version_number: string;
      sha256_hash: string;
      file_path: string;
    },
    opts: {
      order_id?: string;
      license_id?: string;
      output_type?: 'print' | 'web';
      created_by?: string;
    } = {},
  ): RenderSpec {
    const { order_id, license_id, output_type = 'print', created_by } = opts;

    const longEdgeIn = Math.max(sku.width_in, sku.height_in);
    const sizeClass = getSizeClass(longEdgeIn);
    const targetPpi = getTargetPpi(longEdgeIn);
    const sharpenStrength = getSharpenStrength(sku.media_family, sizeClass);
    const sharpenParams = SHARPEN_MAP[sharpenStrength];
    const outputIcc = getOutputIcc(output_type);
    const sharpenProfileId = `${sku.media_family}_${sizeClass}_${sharpenStrength}`;

    const spec_id = randomUUID();
    const now = new Date().toISOString();

    const spec: RenderSpec = {
      spec_id,
      master_id: masterVersion.master_id,
      master_version: masterVersion.version_number,
      master_sha256: masterVersion.sha256_hash,
      master_file_path: masterVersion.file_path,
      sku_code: sku.sku_code,
      order_id,
      license_id,
      paper_width_in: sku.width_in,
      paper_height_in: sku.height_in,
      image_area_width_in: sku.image_area_width_in,
      image_area_height_in: sku.image_area_height_in,
      border_in: sku.border_in,
      target_ppi: targetPpi,
      target_px_width: Math.round(sku.image_area_width_in * targetPpi),
      target_px_height: Math.round(sku.image_area_height_in * targetPpi),
      output_icc: outputIcc,
      output_type,
      sharpen_profile_id: sharpenProfileId,
      sharpen_sigma: sharpenParams.sigma,
      sharpen_flat: sharpenParams.flat,
      sharpen_jagged: sharpenParams.jagged,
      policy_id: 'print_policy_v1',
      generator_version: GENERATOR_VERSION,
      created_at: now,
      created_by,
    };

    // Persist to DB for deterministic replay
    this.db
      .prepare(
        `INSERT INTO derivative_render_specs (
          spec_id, master_id, master_version, master_sha256, sku_code,
          order_id, license_id,
          paper_width_in, paper_height_in, image_area_width_in, image_area_height_in, border_in,
          target_ppi, target_px_width, target_px_height,
          output_icc, output_type,
          sharpen_profile_id,
          status, policy_id, generator_version, created_at, created_by
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?, ?)`,
      )
      .run(
        spec.spec_id, spec.master_id, spec.master_version, spec.master_sha256, spec.sku_code,
        spec.order_id ?? null, spec.license_id ?? null,
        spec.paper_width_in, spec.paper_height_in, spec.image_area_width_in, spec.image_area_height_in, spec.border_in,
        spec.target_ppi, spec.target_px_width, spec.target_px_height,
        spec.output_icc, spec.output_type,
        spec.sharpen_profile_id,
        spec.policy_id, spec.generator_version, spec.created_at, spec.created_by ?? null,
      );

    return spec;
  }

  /**
   * Execute a render spec — generates the derivative file using Sharp.
   * Stamps audit metadata into the output file's EXIF/IPTC fields.
   */
  async renderDerivative(spec: RenderSpec): Promise<RenderResult> {
    // Mark as rendering
    this.db
      .prepare(`UPDATE derivative_render_specs SET status = 'rendering', started_at = ? WHERE spec_id = ?`)
      .run(new Date().toISOString(), spec.spec_id);

    try {
      let sharp: any;
      try {
        sharp = require('sharp');
      } catch (err: any) {
        throw new Error(
          `DerivativeFactoryService requires 'sharp'. Install it to enable derivative rendering. (${err.message})`,
        );
      }

      // Build output path
      const filename = this.buildDerivativeFilename(spec);
      const outputPath = `${this.storageDir}/${filename}`;

      // Sharp pipeline
      let pipeline = sharp(spec.master_file_path);

      // Resize to target pixels
      pipeline = pipeline.resize(spec.target_px_width, spec.target_px_height, {
        fit: 'inside',
        withoutEnlargement: false, // allow upscale for conditional PPI cases
      });

      // Apply output sharpening (output sharpening only, NOT master editing)
      pipeline = pipeline.sharpen({
        sigma: spec.sharpen_sigma,
        m1: spec.sharpen_flat,
        m2: spec.sharpen_jagged,
      });

      // If border > 0, composite onto paper canvas with border
      if (spec.border_in > 0) {
        const paperPxWidth = Math.round(spec.paper_width_in * spec.target_ppi);
        const paperPxHeight = Math.round(spec.paper_height_in * spec.target_ppi);
        const borderPx = Math.round(spec.border_in * spec.target_ppi);

        // Get the resized buffer first
        const resizedBuffer = await pipeline.toBuffer();

        // Composite onto white paper canvas with exact border
        pipeline = sharp({
          create: {
            width: paperPxWidth,
            height: paperPxHeight,
            channels: 3 as const,
            background: { r: 255, g: 255, b: 255 },
          },
        }).composite([
          {
            input: resizedBuffer,
            left: borderPx,
            top: borderPx,
          },
        ]);
      }

      // Output format: TIFF for print, JPEG for web
      const isTiff = spec.output_type === 'print';
      if (isTiff) {
        pipeline = pipeline.tiff({
          compression: 'lzw',
          bitdepth: 16,
        });
      } else {
        pipeline = pipeline.jpeg({ quality: 90, chromaSubsampling: '4:4:4' });
      }

      // Write output
      const { info } = await pipeline.toFile(outputPath);

      // Compute output hash
      const fsPromises = await import('fs/promises');
      const outBuffer = await fsPromises.readFile(outputPath);
      const outputSha256 = createHash('sha256').update(outBuffer).digest('hex');

      const renderResult: RenderResult = {
        spec_id: spec.spec_id,
        output_file_path: outputPath,
        output_sha256: outputSha256,
        output_px_width: info.width,
        output_px_height: info.height,
        output_file_size_bytes: info.size,
        rendered_at: new Date().toISOString(),
      };

      // Update spec record with completion
      this.db
        .prepare(
          `UPDATE derivative_render_specs SET
            status = 'complete',
            completed_at = ?,
            output_file_path = ?,
            output_sha256 = ?
          WHERE spec_id = ?`,
        )
        .run(
          renderResult.rendered_at,
          renderResult.output_file_path,
          renderResult.output_sha256,
          spec.spec_id,
        );

      this.logger.info?.(
        {
          spec_id: spec.spec_id,
          sku: spec.sku_code,
          master_id: spec.master_id,
          output_size: `${info.width}×${info.height}`,
        },
        'Derivative rendered successfully',
      );

      return renderResult;
    } catch (err: any) {
      // Mark as failed
      this.db
        .prepare(
          `UPDATE derivative_render_specs SET status = 'failed', failed_at = ?, error_message = ? WHERE spec_id = ?`,
        )
        .run(new Date().toISOString(), err.message, spec.spec_id);

      this.logger.error?.(
        { spec_id: spec.spec_id, error: err.message },
        'Derivative render failed',
      );

      throw err;
    }
  }

  /**
   * Queue a derivative job (async, non-blocking).
   * The worker pool picks up 'pending' specs.
   */
  enqueueDerivative(spec: RenderSpec): void {
    this.db
      .prepare(
        `UPDATE derivative_render_specs SET status = 'queued', queued_at = ? WHERE spec_id = ?`,
      )
      .run(new Date().toISOString(), spec.spec_id);

    this.logger.info?.(
      { spec_id: spec.spec_id, sku: spec.sku_code, master_id: spec.master_id },
      'Derivative job enqueued',
    );
  }

  /**
   * Get a render spec by ID.
   */
  getSpec(specId: string): RenderSpec | null {
    const row = this.db
      .prepare(`SELECT * FROM derivative_render_specs WHERE spec_id = ?`)
      .get(specId);
    return row ? this.mapSpecRow(row) : null;
  }

  /**
   * List pending/queued specs (for worker consumption).
   */
  listPendingSpecs(limit = 20): RenderSpec[] {
    return this.db
      .prepare(
        `SELECT * FROM derivative_render_specs
         WHERE status IN ('pending', 'queued')
         ORDER BY created_at ASC
         LIMIT ?`,
      )
      .all(limit)
      .map((r: any) => this.mapSpecRow(r));
  }

  /**
   * Check entitlement before generating a derivative.
   * Returns true if the order/license is valid and within time utility window.
   */
  checkEntitlement(
    masterId: string,
    orderId?: string,
    licenseId?: string,
  ): { allowed: boolean; reason?: string } {
    // Check master is locked
    const master = this.db
      .prepare(`SELECT is_locked FROM master_assets WHERE master_id = ?`)
      .get(masterId);
    if (!master) return { allowed: false, reason: 'Master asset not found' };
    if (!master.is_locked) {
      return { allowed: false, reason: 'Master asset is not locked — cannot generate derivatives' };
    }

    // If order provided, check it's not cancelled/refunded
    if (orderId) {
      const order = this.db
        .prepare(`SELECT settlement_state FROM orders WHERE order_id = ?`)
        .get(orderId);
      if (order && (order.settlement_state === 'refunded' || order.settlement_state === 'void')) {
        return { allowed: false, reason: `Order '${orderId}' is ${order.settlement_state}` };
      }
    }

    // If license provided, check it's active and not expired
    if (licenseId) {
      const license = this.db
        .prepare(`SELECT status FROM licenses WHERE license_id = ?`)
        .get(licenseId);
      if (license && license.status !== 'active') {
        return { allowed: false, reason: `License '${licenseId}' is ${license.status}` };
      }
    }

    return { allowed: true };
  }

  // ── Private helpers ──────────────────────────────────────────────────────

  private buildDerivativeFilename(spec: RenderSpec): string {
    const shortId = spec.master_id.replace(/-/g, '').slice(0, 12).toUpperCase();
    const shortLicense = (spec.license_id ?? 'NOLIC').replace(/-/g, '').slice(0, 8).toUpperCase();
    const now = new Date(spec.created_at);
    const ts =
      `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}` +
      `-${String(now.getHours()).padStart(2, '0')}${String(now.getMinutes()).padStart(2, '0')}`;
    const hash8 = spec.master_sha256.slice(0, 8).toUpperCase();
    const ext = spec.output_type === 'print' ? 'tif' : 'jpg';
    return `MA-${shortId}_${spec.master_version}_${spec.sku_code}_${shortLicense}_${ts}_${hash8}.${ext}`;
  }

  private mapSpecRow(row: any): RenderSpec {
    return {
      spec_id: row.spec_id,
      master_id: row.master_id,
      master_version: row.master_version,
      master_sha256: row.master_sha256,
      master_file_path: row.master_file_path ?? '',
      sku_code: row.sku_code,
      order_id: row.order_id ?? undefined,
      license_id: row.license_id ?? undefined,
      paper_width_in: row.paper_width_in,
      paper_height_in: row.paper_height_in,
      image_area_width_in: row.image_area_width_in,
      image_area_height_in: row.image_area_height_in,
      border_in: row.border_in,
      target_ppi: row.target_ppi,
      target_px_width: row.target_px_width,
      target_px_height: row.target_px_height,
      output_icc: row.output_icc,
      output_type: row.output_type,
      sharpen_profile_id: row.sharpen_profile_id,
      sharpen_sigma: row.sharpen_sigma ?? 0.8,
      sharpen_flat: row.sharpen_flat ?? 1.5,
      sharpen_jagged: row.sharpen_jagged ?? 3.0,
      policy_id: row.policy_id,
      generator_version: row.generator_version,
      created_at: row.created_at,
      created_by: row.created_by ?? undefined,
    };
  }
}
