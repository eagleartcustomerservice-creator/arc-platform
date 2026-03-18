import { randomUUID, createHash } from 'crypto';
import { computeBufferHashes } from './objectStorage.js';
import type { RenderJobPayload, RenderResult, RenderParams } from '../../packages/efos/src/types/derivativeEngine.js';

/* ── Service ───────────────────────────────────────────────────────────────── */

export class DerivativeRenderer {
  private db: any;
  private storage: any;
  private logger: any;

  constructor(db: any, storage: any, logger?: any) {
    this.db = db;
    this.storage = storage;
    this.logger = logger || console;
  }

  /**
   * Execute a single derivative render per spec.
   * Returns the stored derivative metadata.
   */
  async render(payload: RenderJobPayload): Promise<RenderResult> {
    const {
      master_id,
      file_id,
      object_key,
      content_hash_sha256,
      spec_key,
      spec_version,
      render_params,
    } = payload;

    const now = new Date().toISOString();

    // 1. Read source buffer
    const sourceBuffer = await this.storage.readObjectBuffer({ objectKey: object_key });

    // 2. Verify source integrity
    const sourceHashes = computeBufferHashes(sourceBuffer);
    if (sourceHashes.sha256 !== content_hash_sha256) {
      throw new Error(
        `Source integrity check failed: expected ${content_hash_sha256}, got ${sourceHashes.sha256}`,
      );
    }

    // 3. Build Sharp pipeline
    const sharp = (await import('sharp')).default;
    sharp.cache(false); // Prevent LRU memory accumulation in worker context

    let pipeline = sharp(sourceBuffer, { failOn: 'error' });

    // Resize
    pipeline = pipeline.resize({
      width: render_params.max_width,
      height: render_params.max_height,
      fit: render_params.fit as any,
      withoutEnlargement: true,
    });

    // Sharpen
    if (render_params.sharpen) {
      pipeline = pipeline.sharpen(
        render_params.sharpen.sigma,
        render_params.sharpen.m1,
        render_params.sharpen.m2,
      );
    }

    // ICC profile / color space
    if (render_params.icc_profile === 'srgb') {
      pipeline = pipeline.toColorspace('srgb');
    }

    // Strip metadata
    if (render_params.strip_metadata) {
      pipeline = pipeline.withMetadata({}); // Keep orientation, strip rest
    }

    // 4. Apply watermark if specified
    if (render_params.watermark) {
      pipeline = await this.applyWatermark(pipeline, render_params.watermark, render_params);
    }

    // 5. Format output
    pipeline = this.applyFormat(pipeline, render_params);

    // 6. Render to buffer
    const { data: outputBuffer, info } = await pipeline.toBuffer({ resolveWithObject: true });

    // 7. Compute output hash
    const outputHashes = computeBufferHashes(outputBuffer);

    // 8. Build content-addressed key and store
    const formatExt = render_params.format === 'jpeg' ? 'jpg' : render_params.format;
    const derivativeObjectKey = this.storage.buildContentAddressedKey(
      outputHashes.sha256,
      `${spec_key}.${formatExt}`,
      `image/${render_params.format}`,
      'derivatives',
    );

    const storedRef = await this.storage.putImmutableBuffer({
      objectKey: derivativeObjectKey,
      data: outputBuffer,
      expectedSha256: outputHashes.sha256,
      contentType: `image/${render_params.format}`,
    });

    // 9. Insert media_files record for the derivative
    const derivativeFileId = randomUUID();
    const storedFilename = derivativeObjectKey.split('/').pop() || `${spec_key}.${formatExt}`;
    const mimeType = `image/${render_params.format}`;

    this.db.prepare(`
      INSERT INTO media_files (
        file_id, original_filename, stored_filename, mime_type,
        file_size_bytes, file_path, uploaded_at,
        storage_provider, bucket_name, object_key, storage_etag,
        content_hash_sha256, content_hash_sha512,
        source_file_id, derivative_kind,
        is_immutable, retention_mode,
        is_deprecated, deprecated_at, deprecated_by_file_id, deprecation_reason,
        last_verified_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      derivativeFileId,
      `${spec_key}.${formatExt}`,
      storedFilename,
      mimeType,
      outputBuffer.length,
      storedRef.filePath || null,
      now,
      storedRef.provider,
      storedRef.bucketName,
      storedRef.objectKey,
      storedRef.etag,
      outputHashes.sha256,
      outputHashes.sha512,
      file_id,         // source_file_id — points back to master file
      spec_key,        // derivative_kind
      1,               // is_immutable
      'immutable',
      0,               // is_deprecated
      null,
      null,
      null,
      now,             // last_verified_at
    );

    // 10. Upsert image_derivative record
    const generationParams = JSON.stringify({
      spec_key,
      spec_version,
      render_params,
      source_hash: content_hash_sha256,
      output_hash: outputHashes.sha256,
    });

    // Use REPLACE to handle UNIQUE(master_id, derivative_type) — if re-rendering same spec
    this.db.prepare(`
      INSERT INTO image_derivative (
        derivative_id, master_id, source_file_id, derivative_type,
        file_id, width, height, file_size_bytes,
        generated_at, generator, generation_params
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(master_id, derivative_type) DO UPDATE SET
        source_file_id = excluded.source_file_id,
        file_id = excluded.file_id,
        width = excluded.width,
        height = excluded.height,
        file_size_bytes = excluded.file_size_bytes,
        generated_at = excluded.generated_at,
        generator = excluded.generator,
        generation_params = excluded.generation_params
    `).run(
      randomUUID(),
      master_id,
      file_id,
      spec_key,
      derivativeFileId,
      info.width,
      info.height,
      outputBuffer.length,
      now,
      'sharp',
      generationParams,
    );

    // 11. Link via master_asset_media
    // Check if a link already exists for this derivative type
    const existingLink = this.db.prepare(`
      SELECT attachment_id FROM master_asset_media
      WHERE master_id = ? AND media_role = 'derivative'
      AND file_id IN (
        SELECT file_id FROM image_derivative WHERE master_id = ? AND derivative_type = ?
      )
    `).get(master_id, master_id, spec_key);

    if (!existingLink) {
      this.db.prepare(`
        INSERT INTO master_asset_media (attachment_id, master_id, file_id, media_role, created_at)
        VALUES (?, ?, ?, ?, ?)
      `).run(randomUUID(), master_id, derivativeFileId, 'derivative', now);
    }

    this.logger.info?.(
      {
        master_id,
        spec_key,
        width: info.width,
        height: info.height,
        size_bytes: outputBuffer.length,
        output_sha256: outputHashes.sha256,
      },
      `Derivative rendered: ${spec_key}`,
    );

    return {
      derivative_file_id: derivativeFileId,
      object_key: derivativeObjectKey,
      output_sha256: outputHashes.sha256,
      width: info.width,
      height: info.height,
      file_size_bytes: outputBuffer.length,
    };
  }

  /* ── Private Helpers ─────────────────────────────────────────────────────── */

  /**
   * Apply watermark text overlay using Sharp composite with SVG.
   */
  private async applyWatermark(
    pipeline: any,
    watermark: { text: string; opacity: number; position: string },
    params: RenderParams,
  ): Promise<any> {
    // Generate an SVG text overlay sized to the output dimensions
    const w = params.max_width;
    const h = params.max_height;
    const fontSize = Math.max(Math.floor(Math.min(w, h) * 0.08), 24);
    const opacity = Math.max(0, Math.min(1, watermark.opacity));

    const svgText = `
      <svg width="${w}" height="${h}" xmlns="http://www.w3.org/2000/svg">
        <style>
          .wm { fill: rgba(255,255,255,${opacity}); font-size: ${fontSize}px; font-family: sans-serif; font-weight: bold; }
        </style>
        <text x="50%" y="50%" text-anchor="middle" dominant-baseline="central" class="wm"
              transform="rotate(-30, ${w / 2}, ${h / 2})">${watermark.text}</text>
      </svg>
    `;

    const svgBuffer = Buffer.from(svgText);

    return pipeline.composite([
      {
        input: svgBuffer,
        gravity: 'centre',
      },
    ]);
  }

  /**
   * Apply output format conversion.
   */
  private applyFormat(pipeline: any, params: RenderParams): any {
    switch (params.format) {
      case 'jpeg':
        return pipeline.jpeg({ quality: params.quality, mozjpeg: true });
      case 'png':
        return pipeline.png({ quality: params.quality });
      case 'webp':
        return pipeline.webp({ quality: params.quality });
      case 'tiff':
        return pipeline.tiff({ quality: params.quality });
      default:
        return pipeline.jpeg({ quality: params.quality, mozjpeg: true });
    }
  }
}
