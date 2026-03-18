/* ── Tile Export Service ────────────────────────────────────────────────── */
/* Sharp-based tile writer for QC inspection and archival.                  */
/* Segments a full raster buffer into tiles and writes each as TIFF/PNG.   */

import sharp from 'sharp';
import { mkdirSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

export interface TileManifestEntry {
  tileIndex: number;
  fileName: string;
  filePath: string;
  sizeBytes: number;
}

export class TileExportService {
  private logger: any;

  constructor(logger?: any) {
    this.logger = logger || console;
  }

  /**
   * Export a single tile buffer to disk as TIFF (default) or PNG.
   * Uses Sharp raw input → tiff/png output.
   */
  async exportTile(
    buffer: Buffer,
    width: number,
    height: number,
    outputPath: string,
    format: 'tiff' | 'png' = 'tiff',
  ): Promise<string> {
    const img = sharp(buffer, { raw: { width, height, channels: 3 } });

    if (format === 'png') {
      await img.png().toFile(outputPath);
    } else {
      await img.tiff().toFile(outputPath);
    }

    this.logger.info?.({ path: outputPath, width, height, format }, 'Tile exported');
    return outputPath;
  }

  /**
   * Segment a full raster buffer into tiles and export each.
   * Tiles are square (tileSize x tileSize) except edge tiles which may be smaller.
   * Returns array of written file paths.
   */
  async exportAllTiles(
    buffer: Buffer,
    fullWidth: number,
    fullHeight: number,
    tileSize: number,
    outputDir: string,
    jobId: string,
    format: 'tiff' | 'png' = 'tiff',
  ): Promise<string[]> {
    const dir = join(outputDir, jobId);
    mkdirSync(dir, { recursive: true });

    const tilesX = Math.ceil(fullWidth / tileSize);
    const tilesY = Math.ceil(fullHeight / tileSize);
    const channels = 3;
    const paths: string[] = [];
    let tileIndex = 0;

    for (let ty = 0; ty < tilesY; ty++) {
      for (let tx = 0; tx < tilesX; tx++) {
        const startX = tx * tileSize;
        const startY = ty * tileSize;
        const tw = Math.min(tileSize, fullWidth - startX);
        const th = Math.min(tileSize, fullHeight - startY);

        // Extract tile pixels from the full buffer
        const tileBuf = Buffer.alloc(tw * th * channels);
        for (let row = 0; row < th; row++) {
          const srcOffset = ((startY + row) * fullWidth + startX) * channels;
          const dstOffset = row * tw * channels;
          buffer.copy(tileBuf, dstOffset, srcOffset, srcOffset + tw * channels);
        }

        const ext = format === 'png' ? 'png' : 'tiff';
        const fileName = `tile_${String(tileIndex).padStart(4, '0')}.${ext}`;
        const filePath = join(dir, fileName);

        await this.exportTile(tileBuf, tw, th, filePath, format);
        paths.push(filePath);
        tileIndex++;
      }
    }

    this.logger.info?.({
      job_id: jobId,
      total_tiles: tileIndex,
      tile_size: tileSize,
    }, 'All tiles exported');

    return paths;
  }

  /**
   * List exported tile paths + sizes for a given job.
   */
  getTileManifest(jobId: string, outputDir: string): TileManifestEntry[] {
    const dir = join(outputDir, jobId);
    const entries: TileManifestEntry[] = [];

    let files: string[];
    try {
      files = readdirSync(dir).filter(f => f.startsWith('tile_')).sort();
    } catch {
      return entries; // directory doesn't exist
    }

    for (let i = 0; i < files.length; i++) {
      const filePath = join(dir, files[i]);
      const stat = statSync(filePath);
      entries.push({
        tileIndex: i,
        fileName: files[i],
        filePath,
        sizeBytes: stat.size,
      });
    }

    return entries;
  }
}
