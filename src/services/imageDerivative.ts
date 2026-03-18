import { randomUUID } from 'crypto';
import { createRequire } from 'node:module';
import fs from 'fs/promises';
import path from 'path';

const require = createRequire(import.meta.url);

function requireSharp(): any {
  try {
    return require('sharp');
  } catch (err: any) {
    const detail = err?.message ? ` (${err.message})` : '';
    throw new Error(
      `ImageDerivativeService requires optional dependency 'sharp'. Install it to enable derivative generation${detail}`,
    );
  }
}

/**
 * Image Derivative Service
 *
 * Generates optimized image derivatives for different use cases:
 * - thumbnail: 400x400px (gallery view)
 * - web: 2048px longest edge (detail view)
 * - print: Full resolution 300dpi (print-ready)
 * - analysis: 1024px (AI vision input)
 */

export type DerivativeType = 'thumbnail' | 'web' | 'print' | 'analysis';

export interface DerivativeConfig {
  maxWidth?: number;
  maxHeight?: number;
  quality: number;
  format: 'jpeg' | 'png' | 'tiff';
  fit?: 'cover' | 'contain' | 'fill' | 'inside' | 'outside';
}

export interface DerivativeResult {
  derivative_id: string;
  file_id: string;
  width: number;
  height: number;
  file_size_bytes: number;
  file_path: string;
}

export class ImageDerivativeService {
  private db: any;
  private logger: any;
  private storageDir: string;

  // Derivative configurations
  private static readonly CONFIGS: Record<DerivativeType, DerivativeConfig> = {
    thumbnail: {
      maxWidth: 400,
      maxHeight: 400,
      quality: 85,
      format: 'jpeg',
      fit: 'cover',
    },
    web: {
      maxWidth: 2048,
      maxHeight: 2048,
      quality: 90,
      format: 'jpeg',
      fit: 'inside',
    },
    print: {
      // Full resolution, high quality
      quality: 95,
      format: 'tiff',
      fit: 'inside',
    },
    analysis: {
      maxWidth: 1024,
      maxHeight: 1024,
      quality: 85,
      format: 'jpeg',
      fit: 'inside',
    },
  };

  constructor(db: any, storageDir: string, logger?: any) {
    this.db = db;
    this.storageDir = storageDir;
    this.logger = logger || console;
  }

  /**
   * Generate a single derivative
   */
  async generateDerivative(
    masterId: string,
    sourceFileId: string,
    sourceFilePath: string,
    derivativeType: DerivativeType,
  ): Promise<DerivativeResult> {
    const config = ImageDerivativeService.CONFIGS[derivativeType];
    const sharp = requireSharp();

    try {
      // Get source file info
      const sourceFile: any = this.db
        .prepare(
          `
        SELECT * FROM media_files WHERE file_id = ?
      `,
        )
        .get(sourceFileId);

      if (!sourceFile) {
        throw new Error(`Source file ${sourceFileId} not found`);
      }

      // Check if derivative already exists
      const existing: any = this.db
        .prepare(
          `
        SELECT * FROM image_derivative
        WHERE master_id = ? AND derivative_type = ?
      `,
        )
        .get(masterId, derivativeType);

      if (existing) {
        this.logger.info(
          {
            master_id: masterId,
            derivative_type: derivativeType,
            derivative_id: existing.derivative_id,
          },
          'Derivative already exists, skipping generation',
        );

        return {
          derivative_id: existing.derivative_id,
          file_id: existing.file_id,
          width: existing.width,
          height: existing.height,
          file_size_bytes: existing.file_size_bytes,
          file_path: this.getDerivativePath(masterId, derivativeType, config.format),
        };
      }

      // Generate derivative
      const derivativePath = this.getDerivativePath(masterId, derivativeType, config.format);
      await this.ensureDirectory(path.dirname(derivativePath));

      let pipeline = sharp(sourceFilePath);

      // Apply resize if specified
      if (config.maxWidth || config.maxHeight) {
        pipeline = pipeline.resize({
          width: config.maxWidth,
          height: config.maxHeight,
          fit: config.fit || 'inside',
          withoutEnlargement: true,
        });
      }

      // Apply format conversion
      switch (config.format) {
        case 'jpeg':
          pipeline = pipeline.jpeg({
            quality: config.quality,
            mozjpeg: true,
          });
          break;
        case 'png':
          pipeline = pipeline.png({
            quality: config.quality,
            compressionLevel: 9,
          });
          break;
        case 'tiff':
          pipeline = pipeline.tiff({
            quality: config.quality,
            compression: 'lzw',
          });
          break;
      }

      // Write file
      await pipeline.toFile(derivativePath);

      // Get metadata
      const metadata = await sharp(derivativePath).metadata();
      const stats = await fs.stat(derivativePath);

      // Create media_files entry for derivative
      const derivativeFileId = randomUUID();
      const derivativeFilename = path.basename(derivativePath);

      this.db
        .prepare(
          `
        INSERT INTO media_files (
          file_id, filename, mime_type, file_size_bytes,
          file_path, width, height, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'))
      `,
        )
        .run(
          derivativeFileId,
          derivativeFilename,
          `image/${config.format}`,
          stats.size,
          derivativePath,
          metadata.width || 0,
          metadata.height || 0,
        );

      // Create derivative record
      const derivativeId = randomUUID();

      this.db
        .prepare(
          `
        INSERT INTO image_derivative (
          derivative_id, master_id, source_file_id, derivative_type,
          file_id, width, height, file_size_bytes,
          generated_at, generator, generation_params
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, datetime('now'), ?, ?)
      `,
        )
        .run(
          derivativeId,
          masterId,
          sourceFileId,
          derivativeType,
          derivativeFileId,
          metadata.width || 0,
          metadata.height || 0,
          stats.size,
          'sharp',
          JSON.stringify(config),
        );

      this.logger.info(
        {
          derivative_id: derivativeId,
          master_id: masterId,
          derivative_type: derivativeType,
          width: metadata.width,
          height: metadata.height,
          file_size: stats.size,
        },
        'Derivative generated',
      );

      return {
        derivative_id: derivativeId,
        file_id: derivativeFileId,
        width: metadata.width || 0,
        height: metadata.height || 0,
        file_size_bytes: stats.size,
        file_path: derivativePath,
      };
    } catch (err: any) {
      this.logger.error(
        {
          error: err.message,
          master_id: masterId,
          derivative_type: derivativeType,
        },
        'Failed to generate derivative',
      );
      throw err;
    }
  }

  /**
   * Generate all derivatives for an asset
   */
  async generateAllDerivatives(
    masterId: string,
    sourceFileId: string,
    sourceFilePath: string,
  ): Promise<Record<DerivativeType, DerivativeResult>> {
    const results: Partial<Record<DerivativeType, DerivativeResult>> = {};

    const types: DerivativeType[] = ['thumbnail', 'web', 'print', 'analysis'];

    for (const type of types) {
      try {
        results[type] = await this.generateDerivative(masterId, sourceFileId, sourceFilePath, type);
      } catch (err: any) {
        this.logger.error(
          {
            error: err.message,
            master_id: masterId,
            derivative_type: type,
          },
          'Failed to generate derivative, continuing with others',
        );
      }
    }

    return results as Record<DerivativeType, DerivativeResult>;
  }

  /**
   * Get derivative by type
   */
  getDerivative(masterId: string, derivativeType: DerivativeType): any {
    const derivative: any = this.db
      .prepare(
        `
      SELECT
        d.*,
        mf.file_path,
        mf.mime_type
      FROM image_derivative d
      INNER JOIN media_files mf ON d.file_id = mf.file_id
      WHERE d.master_id = ? AND d.derivative_type = ?
    `,
      )
      .get(masterId, derivativeType);

    return derivative;
  }

  /**
   * Get all derivatives for a master
   */
  getAllDerivatives(masterId: string): any[] {
    const derivatives: any[] = this.db
      .prepare(
        `
      SELECT
        d.*,
        mf.file_path,
        mf.mime_type
      FROM image_derivative d
      INNER JOIN media_files mf ON d.file_id = mf.file_id
      WHERE d.master_id = ?
      ORDER BY d.derivative_type
    `,
      )
      .all(masterId);

    return derivatives;
  }

  /**
   * Delete derivative
   */
  async deleteDerivative(derivativeId: string): Promise<void> {
    const derivative: any = this.db
      .prepare(
        `
      SELECT
        d.*,
        mf.file_path
      FROM image_derivative d
      INNER JOIN media_files mf ON d.file_id = mf.file_id
      WHERE d.derivative_id = ?
    `,
      )
      .get(derivativeId);

    if (!derivative) {
      throw new Error(`Derivative ${derivativeId} not found`);
    }

    // Delete file
    try {
      await fs.unlink(derivative.file_path);
    } catch (err: any) {
      this.logger.warn(
        {
          error: err.message,
          file_path: derivative.file_path,
        },
        'Failed to delete derivative file',
      );
    }

    // Delete media_files entry
    this.db
      .prepare(
        `
      DELETE FROM media_files WHERE file_id = ?
    `,
      )
      .run(derivative.file_id);

    // Delete derivative entry
    this.db
      .prepare(
        `
      DELETE FROM image_derivative WHERE derivative_id = ?
    `,
      )
      .run(derivativeId);

    this.logger.info(
      {
        derivative_id: derivativeId,
        master_id: derivative.master_id,
        derivative_type: derivative.derivative_type,
      },
      'Derivative deleted',
    );
  }

  /**
   * Regenerate derivative (delete + recreate)
   */
  async regenerateDerivative(masterId: string, derivativeType: DerivativeType): Promise<DerivativeResult> {
    // Get existing derivative
    const existing = this.getDerivative(masterId, derivativeType);

    if (existing) {
      await this.deleteDerivative(existing.derivative_id);
    }

    // Get source file
    const sourceFile: any = this.db
      .prepare(
        `
      SELECT mf.*
      FROM media_files mf
      INNER JOIN media_attachment ma ON mf.file_id = ma.file_id
      WHERE ma.master_id = ?
        AND ma.attachment_type = 'master_file'
      LIMIT 1
    `,
      )
      .get(masterId);

    if (!sourceFile) {
      throw new Error(`No source file found for master ${masterId}`);
    }

    return this.generateDerivative(masterId, sourceFile.file_id, sourceFile.file_path, derivativeType);
  }

  /**
   * Get derivative path
   */
  private getDerivativePath(masterId: string, derivativeType: DerivativeType, format: string): string {
    return path.join(this.storageDir, 'derivatives', derivativeType, `${masterId}.${format}`);
  }

  /**
   * Ensure directory exists
   */
  private async ensureDirectory(dir: string): Promise<void> {
    try {
      await fs.mkdir(dir, { recursive: true, mode: 0o750 });
    } catch (err: any) {
      if (err.code !== 'EEXIST') {
        throw err;
      }
    }
  }

  /**
   * Get derivative statistics
   */
  getDerivativeStats(): {
    total: number;
    by_type: Record<DerivativeType, number>;
    total_size_bytes: number;
  } {
    const stats: any = this.db
      .prepare(
        `
      SELECT
        derivative_type,
        COUNT(*) as count,
        SUM(file_size_bytes) as total_size
      FROM image_derivative
      GROUP BY derivative_type
    `,
      )
      .all();

    const byType: Partial<Record<DerivativeType, number>> = {};
    let total = 0;
    let totalSize = 0;

    for (const row of stats) {
      byType[row.derivative_type as DerivativeType] = row.count;
      total += row.count;
      totalSize += row.total_size || 0;
    }

    return {
      total,
      by_type: byType as Record<DerivativeType, number>,
      total_size_bytes: totalSize,
    };
  }
}

export default ImageDerivativeService;
