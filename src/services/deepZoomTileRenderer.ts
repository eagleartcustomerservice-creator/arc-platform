import { randomUUID, createHash } from 'crypto';
import { computeBufferHashes } from './objectStorage.js';
import type { ObjectStorageService } from './objectStorage.js';
import type {
  TileJobPayload,
  TileRenderParams,
  TileRenderResult,
  TileManifest,
  TileLevel,
} from '../../packages/efos/src/types/tileEngine.js';

/* ── Constants ─────────────────────────────────────────────────────────────── */

export const TILE_RENDERER_VERSION = 'tile-v1.0';

/** Default safety cap — 400 megapixels */
const DEFAULT_MAX_SOURCE_PIXELS = 400_000_000;

/* ── Service ───────────────────────────────────────────────────────────────── */

export class DeepZoomTileRenderer {
  private db: any;
  private storage: ObjectStorageService;
  private logger: any;

  constructor(db: any, storage: ObjectStorageService, logger?: any) {
    this.db = db;
    this.storage = storage;
    this.logger = logger || console;
  }

  /* ── Pyramid Computation ─────────────────────────────────────────────────── */

  /**
   * Compute the tile pyramid levels for a given source image.
   *
   * max_zoom = ceil(log2(max(W, H) / tile_size))
   * For each level z (0 = smallest, max_zoom = full resolution):
   *   scale = 2^(max_zoom - z)
   *   level_w = ceil(W / scale), level_h = ceil(H / scale)
   *   cols = ceil(level_w / tile_size), rows = ceil(level_h / tile_size)
   */
  computePyramid(
    srcW: number,
    srcH: number,
    tileSize: number,
    maxZoomOverride?: number,
  ): { maxZoom: number; levels: TileLevel[] } {
    const maxDim = Math.max(srcW, srcH);
    const computedMaxZoom = Math.ceil(Math.log2(maxDim / tileSize));
    const maxZoom = maxZoomOverride !== undefined
      ? Math.min(maxZoomOverride, computedMaxZoom)
      : computedMaxZoom;

    const levels: TileLevel[] = [];

    for (let z = 0; z <= maxZoom; z++) {
      const scale = Math.pow(2, maxZoom - z);
      const levelW = Math.ceil(srcW / scale);
      const levelH = Math.ceil(srcH / scale);
      const cols = Math.ceil(levelW / tileSize);
      const rows = Math.ceil(levelH / tileSize);

      levels.push({
        z,
        width: levelW,
        height: levelH,
        cols,
        rows,
        tile_count: cols * rows,
      });
    }

    return { maxZoom, levels };
  }

  /* ── Storage Key Helpers ─────────────────────────────────────────────────── */

  /**
   * Build the tile storage prefix based on identity hash and spec key.
   * Pattern: derivatives/v2/tiles/{hash[:12]}/{specKey}/
   */
  buildTilePrefix(identityHash: string, specKey: string): string {
    return `derivatives/v2/tiles/${identityHash.slice(0, 12)}/${specKey}/`;
  }

  /**
   * Build the object key for a single tile.
   * Pattern: {prefix}{z}/{x}_{y}.{format}
   */
  buildTileKey(prefix: string, z: number, x: number, y: number, format: string): string {
    return `${prefix}${z}/${x}_${y}.${format}`;
  }

  /**
   * Build the manifest key.
   * Pattern: {prefix}manifest.json
   */
  buildManifestKey(prefix: string): string {
    return `${prefix}manifest.json`;
  }

  /* ── Render ──────────────────────────────────────────────────────────────── */

  /**
   * Execute a full tile pyramid render for a master asset.
   *
   * Steps:
   * 1. Load source buffer, verify SHA-256
   * 2. Safety gate: check max source pixels
   * 3. Compute pyramid levels
   * 4. For each level: resize → extract tiles → encode → store
   * 5. Write manifest.json
   * 6. Return result with manifest
   */
  async render(payload: TileJobPayload): Promise<TileRenderResult> {
    const startMs = Date.now();
    const {
      master_id,
      file_id: _fileId,
      object_key,
      content_hash_sha256,
      spec_key,
      spec_version,
      tile_params,
      derivative_id,
    } = payload;

    const tileSize = tile_params.tile_size;
    const format = tile_params.format;
    const quality = tile_params.quality;

    // 1. Read source buffer
    const sourceBuffer = await this.storage.readObjectBuffer({ objectKey: object_key });

    // 2. Verify source integrity
    const sourceHashes = computeBufferHashes(sourceBuffer);
    if (sourceHashes.sha256 !== content_hash_sha256) {
      throw Object.assign(
        new Error(`Source integrity check failed: expected ${content_hash_sha256}, got ${sourceHashes.sha256}`),
        { errorCode: 'integrity_failure' },
      );
    }

    // 3. Get source metadata
    const sharp = (await import('sharp')).default;
    sharp.cache(false); // Prevent LRU memory accumulation in worker context

    const sourceMeta = await sharp(sourceBuffer).metadata();
    const srcW = sourceMeta.width || 0;
    const srcH = sourceMeta.height || 0;

    // 4. Safety gate: max source pixels
    const maxSourcePixels = this.getMaxSourcePixels();
    const totalPixels = srcW * srcH;
    if (totalPixels > maxSourcePixels) {
      throw Object.assign(
        new Error(`Source too large: ${totalPixels} pixels exceeds cap of ${maxSourcePixels}`),
        { errorCode: 'too_large' },
      );
    }

    if (srcW === 0 || srcH === 0) {
      throw Object.assign(
        new Error('Source image has zero dimensions'),
        { errorCode: 'decode_failed' },
      );
    }

    // 5. Compute pyramid
    const maxZoomParam = tile_params.max_zoom === 'auto' ? undefined : tile_params.max_zoom;
    const { maxZoom, levels } = this.computePyramid(srcW, srcH, tileSize, maxZoomParam);

    // 6. Compute identity hash for storage prefix
    const identityHash = createHash('sha256')
      .update(`${content_hash_sha256}:${spec_key}:${spec_version}:${TILE_RENDERER_VERSION}`)
      .digest('hex');

    const prefix = this.buildTilePrefix(identityHash, spec_key);

    // 7. Render tiles level by level (sequential to manage memory)
    let totalTiles = 0;
    let totalSizeBytes = 0;
    const now = new Date().toISOString();

    const insertTileStmt = this.db.prepare(`
      INSERT OR IGNORE INTO derivative_tiles (
        tile_id, derivative_id, master_id, spec_key,
        zoom_level, tile_x, tile_y,
        object_key, sha256, size_bytes, width_px, height_px,
        format, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    for (const level of levels) {
      // Resize source to level dimensions
      const levelBuffer = await sharp(sourceBuffer, { failOn: 'error' })
        .resize({
          width: level.width,
          height: level.height,
          fit: 'fill',
          withoutEnlargement: false,
        })
        .toColorspace(tile_params.icc_profile === 'srgb' ? 'srgb' : 'srgb')
        .toBuffer();

      // Extract and store each tile
      for (let y = 0; y < level.rows; y++) {
        for (let x = 0; x < level.cols; x++) {
          const left = x * tileSize;
          const top = y * tileSize;
          const tileW = Math.min(tileSize, level.width - left);
          const tileH = Math.min(tileSize, level.height - top);

          // Extract tile region from the level buffer
          let tilePipeline = sharp(levelBuffer).extract({
            left,
            top,
            width: tileW,
            height: tileH,
          });

          // Strip metadata if requested
          if (tile_params.strip_metadata) {
            tilePipeline = tilePipeline.withMetadata({});
          }

          // Encode
          let tileBuffer: Buffer;
          if (format === 'webp') {
            tileBuffer = await tilePipeline.webp({ quality }).toBuffer();
          } else {
            tileBuffer = await tilePipeline.png({ quality }).toBuffer();
          }

          // Compute tile hash
          const tileHashes = computeBufferHashes(tileBuffer);
          const tileKey = this.buildTileKey(prefix, level.z, x, y, format);

          // Store tile (content-addressed, idempotent)
          await this.storage.putImmutableBuffer({
            objectKey: tileKey,
            data: tileBuffer,
            expectedSha256: tileHashes.sha256,
            contentType: `image/${format}`,
          });

          // Record tile in DB
          insertTileStmt.run(
            randomUUID(),
            derivative_id,
            master_id,
            spec_key,
            level.z,
            x,
            y,
            tileKey,
            tileHashes.sha256,
            tileBuffer.length,
            tileW,
            tileH,
            format,
            now,
          );

          totalTiles++;
          totalSizeBytes += tileBuffer.length;
        }
      }

      // Release level buffer (help GC between levels)
      // levelBuffer goes out of scope naturally
    }

    // 8. Build manifest
    const manifest: TileManifest = {
      version: '1.0',
      tile_size: tileSize,
      format,
      quality,
      max_zoom: maxZoom,
      width_px: srcW,
      height_px: srcH,
      levels,
      total_tiles: totalTiles,
      total_size_bytes: totalSizeBytes,
      storage_key_prefix: prefix,
      identity_hash: identityHash,
      renderer_version: TILE_RENDERER_VERSION,
      spec_version,
      source_sha256: content_hash_sha256,
      rendered_at: now,
    };

    // 9. Store manifest
    const manifestBuffer = Buffer.from(JSON.stringify(manifest, null, 2));
    const manifestHashes = computeBufferHashes(manifestBuffer);
    const manifestKey = this.buildManifestKey(prefix);

    await this.storage.putImmutableBuffer({
      objectKey: manifestKey,
      data: manifestBuffer,
      expectedSha256: manifestHashes.sha256,
      contentType: 'application/json',
    });

    totalSizeBytes += manifestBuffer.length;

    const durationMs = Date.now() - startMs;

    this.logger.info?.(
      {
        master_id,
        spec_key,
        total_tiles: totalTiles,
        total_size_bytes: totalSizeBytes,
        max_zoom: maxZoom,
        duration_ms: durationMs,
        source_dimensions: `${srcW}x${srcH}`,
      },
      `Tile pyramid rendered: ${spec_key}`,
    );

    return {
      manifest_object_key: manifestKey,
      manifest,
      total_tiles: totalTiles,
      total_size_bytes: totalSizeBytes,
      duration_ms: durationMs,
    };
  }

  /* ── Private Helpers ────────────────────────────────────────────────────── */

  private getMaxSourcePixels(): number {
    try {
      const row = this.db.prepare(
        `SELECT config_value FROM derivative_global_config WHERE config_key = 'tile_max_source_pixels'`,
      ).get() as { config_value: string } | undefined;
      if (row?.config_value) {
        const parsed = parseInt(row.config_value, 10);
        if (!isNaN(parsed) && parsed > 0) return parsed;
      }
    } catch (_) { /* use default */ }
    return DEFAULT_MAX_SOURCE_PIXELS;
  }
}
