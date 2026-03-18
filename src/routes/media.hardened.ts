import { FastifyPluginAsync } from 'fastify';
import { randomUUID } from 'crypto';
import fs from 'fs';
import path from 'path';
import { pipeline } from 'stream/promises';
import { validators } from '../middleware/security.js';
import crypto from 'crypto';
import { attachMediaHardenedSchema } from '../schemas/media.js';

/**
 * Media Upload Routes (Hardened)
 *
 * Handles image uploads for master assets with comprehensive security:
 * - Multipart form data uploads
 * - File validation (magic numbers + MIME type + extension)
 * - Path traversal prevention
 * - Size limits enforced
 * - Storage management
 * - SQL injection protection (parameterized queries)
 */

// Magic number signatures for file type validation
const FILE_SIGNATURES: Record<string, Buffer[]> = {
  'image/jpeg': [
    Buffer.from([0xff, 0xd8, 0xff]), // JPEG SOI marker
  ],
  'image/png': [
    Buffer.from([0x89, 0x50, 0x4e, 0x47]), // PNG signature
  ],
  'image/tiff': [
    Buffer.from([0x49, 0x49, 0x2a, 0x00]), // TIFF little-endian
    Buffer.from([0x4d, 0x4d, 0x00, 0x2a]), // TIFF big-endian
  ],
};

/**
 * Validate file type by magic numbers (first bytes of file)
 */
async function validateFileType(filePath: string, declaredMimeType: string): Promise<boolean> {
  try {
    const signatures = FILE_SIGNATURES[declaredMimeType];
    if (!signatures) return false;

    const buffer = Buffer.alloc(16);
    const fd = fs.openSync(filePath, 'r');
    fs.readSync(fd, buffer, 0, 16, 0);
    fs.closeSync(fd);

    // Check if file starts with any of the expected signatures
    for (const signature of signatures) {
      if (buffer.subarray(0, signature.length).equals(signature)) {
        return true;
      }
    }

    return false;
  } catch (err) {
    return false;
  }
}

/**
 * Calculate SHA-256 hash of file
 */
async function calculateFileHash(filePath: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(filePath);

    stream.on('data', (data) => hash.update(data));
    stream.on('end', () => resolve(hash.digest('hex')));
    stream.on('error', reject);
  });
}

const mediaRoutes: FastifyPluginAsync = async (fastify) => {
  const db = (fastify as any).db;

  // Ensure upload directory exists with restrictive permissions
  const UPLOAD_DIR = process.env.UPLOAD_DIR || path.join(process.cwd(), 'uploads');
  const MEDIA_DIR = path.join(UPLOAD_DIR, 'media');

  if (!fs.existsSync(MEDIA_DIR)) {
    fs.mkdirSync(MEDIA_DIR, { recursive: true, mode: 0o750 });
  }

  /**
   * POST /ops/media/upload
   * Upload media file for master asset
   *
   * Supports: image/jpeg, image/png, image/tiff
   * Max size: 100MB (configurable)
   *
   * Security:
   * - File type validation via magic numbers
   * - Path traversal prevention
   * - Unique UUID filenames
   * - File hash calculation
   */
  fastify.post('/ops/media/upload', async (request, reply) => {
    let tempFilePath: string | null = null;

    try {
      const data = await request.file({
        limits: {
          fileSize: 100 * 1024 * 1024, // 100MB
          files: 1,
          fieldNameSize: 100,
          fieldSize: 100,
          fields: 0,
          headerPairs: 100,
        },
      });

      if (!data) {
        return reply.code(400).send({
          ok: false,
          error: 'NO_FILE',
          reason: 'No file uploaded',
        });
      }

      // Validate filename for path traversal
      if (!validators.isValidFilename(data.filename)) {
        return reply.code(400).send({
          ok: false,
          error: 'INVALID_FILENAME',
          reason: 'Invalid filename detected',
        });
      }

      // Validate file type (MIME)
      const allowedMimes = ['image/jpeg', 'image/png', 'image/tiff'];
      if (!allowedMimes.includes(data.mimetype)) {
        return reply.code(400).send({
          ok: false,
          error: 'INVALID_FILE_TYPE',
          reason: `Only JPEG, PNG, and TIFF images allowed. Got: ${data.mimetype}`,
        });
      }

      // Validate file extension
      const allowedExtensions = ['jpg', 'jpeg', 'png', 'tif', 'tiff'];
      if (!validators.isValidExtension(data.filename, allowedExtensions)) {
        return reply.code(400).send({
          ok: false,
          error: 'INVALID_EXTENSION',
          reason: 'File extension not allowed',
        });
      }

      // Generate secure file ID and path
      const fileId = randomUUID();
      const ext = path.extname(data.filename).toLowerCase();
      const storedFilename = `${fileId}${ext}`;
      const filePath = path.join(MEDIA_DIR, storedFilename);
      tempFilePath = filePath;

      // Save file to disk
      await pipeline(data.file, fs.createWriteStream(filePath, { mode: 0o640 }));

      // Validate file type by magic numbers (prevent MIME type spoofing)
      const isValidType = await validateFileType(filePath, data.mimetype);
      if (!isValidType) {
        // Delete invalid file
        fs.unlinkSync(filePath);
        return reply.code(400).send({
          ok: false,
          error: 'FILE_TYPE_MISMATCH',
          reason: 'File content does not match declared type',
        });
      }

      // Get file stats
      const stats = fs.statSync(filePath);

      // Validate file size (double-check after upload)
      if (stats.size === 0) {
        fs.unlinkSync(filePath);
        return reply.code(400).send({
          ok: false,
          error: 'EMPTY_FILE',
          reason: 'File is empty',
        });
      }

      if (stats.size > 100 * 1024 * 1024) {
        fs.unlinkSync(filePath);
        return reply.code(400).send({
          ok: false,
          error: 'FILE_TOO_LARGE',
          reason: 'File exceeds 100MB limit',
        });
      }

      // Calculate file hash for integrity verification
      const fileHash = await calculateFileHash(filePath);

      // Sanitize original filename for storage
      const sanitizedFilename = validators.sanitizeString(data.filename);

      // Record in database (parameterized query prevents SQL injection)
      const now = new Date().toISOString();
      db.prepare(
        `
        INSERT INTO media_files (
          file_id, original_filename, stored_filename, mime_type,
          file_size_bytes, file_path, uploaded_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?)
      `,
      ).run(fileId, sanitizedFilename, storedFilename, data.mimetype, stats.size, filePath, now);

      fastify.log.info(
        {
          file_id: fileId,
          filename: sanitizedFilename,
          size: stats.size,
          mime_type: data.mimetype,
          sha256: fileHash,
        },
        'Media file uploaded',
      );

      tempFilePath = null; // Clear temp path on success

      return reply.send({
        ok: true,
        message: 'File uploaded successfully',
        data: {
          file_id: fileId,
          original_filename: sanitizedFilename,
          stored_filename: storedFilename,
          mime_type: data.mimetype,
          file_size_bytes: stats.size,
          sha256_hash: fileHash,
          uploaded_at: now,
        },
      });
    } catch (err: any) {
      // Clean up temp file on error
      if (tempFilePath && fs.existsSync(tempFilePath)) {
        try {
          fs.unlinkSync(tempFilePath);
        } catch (cleanupErr) {
          fastify.log.error({ error: cleanupErr }, 'Failed to clean up temp file');
        }
      }

      // Don't leak internal error details to client
      fastify.log.error({ error: err.message, stack: err.stack }, 'Media upload failed');

      if (err.code === 'LIMIT_FILE_SIZE') {
        return reply.code(413).send({
          ok: false,
          error: 'FILE_TOO_LARGE',
          reason: 'File size exceeds limit',
        });
      }

      return reply.code(500).send({
        ok: false,
        error: 'UPLOAD_FAILED',
        reason: 'File upload failed',
      });
    }
  });

  /**
   * POST /ops/master-assets/:master_id/attach-media
   * Attach uploaded media to master asset
   *
   * Security:
   * - UUID validation
   * - Role validation
   * - SQL injection protection
   */
  fastify.post(
    '/ops/master-assets/:master_id/attach-media',
    { schema: { body: attachMediaHardenedSchema } },
    async (request, reply) => {
      try {
        const { master_id } = request.params as { master_id: string };
        const { file_id, role } = request.body as { file_id: string; role: string };

        // Validate UUIDs
        if (!validators.isValidUUID(master_id)) {
          return reply.code(400).send({
            ok: false,
            error: 'INVALID_MASTER_ID',
            reason: 'Invalid master asset ID format',
          });
        }

        if (!validators.isValidUUID(file_id)) {
          return reply.code(400).send({
            ok: false,
            error: 'INVALID_FILE_ID',
            reason: 'Invalid file ID format',
          });
        }

        // Validate role
        const validRoles = ['primary', 'thumbnail', 'derivative', 'proof'];
        const sanitizedRole = (role || 'primary').toLowerCase();
        if (!validRoles.includes(sanitizedRole)) {
          return reply.code(400).send({
            ok: false,
            error: 'INVALID_ROLE',
            reason: `Role must be one of: ${validRoles.join(', ')}`,
          });
        }

        // Validate master asset exists (parameterized query)
        const master: any = db.prepare('SELECT master_id FROM master_assets WHERE master_id = ?').get(master_id);
        if (!master) {
          return reply.code(404).send({
            ok: false,
            error: 'NOT_FOUND',
            reason: 'Master asset not found',
          });
        }

        // Validate media file exists (parameterized query)
        const mediaFile: any = db.prepare('SELECT file_id FROM media_files WHERE file_id = ?').get(file_id);
        if (!mediaFile) {
          return reply.code(404).send({
            ok: false,
            error: 'NOT_FOUND',
            reason: 'Media file not found',
          });
        }

        // Check if attachment already exists
        const existing: any = db
          .prepare('SELECT attachment_id FROM master_asset_media WHERE master_id = ? AND file_id = ?')
          .get(master_id, file_id);

        if (existing) {
          return reply.code(409).send({
            ok: false,
            error: 'ALREADY_ATTACHED',
            reason: 'This media file is already attached to this master asset',
          });
        }

        // Attach media to master (parameterized query)
        const now = new Date().toISOString();
        const attachmentId = randomUUID();

        db.prepare(
          `
        INSERT INTO master_asset_media (
          attachment_id, master_id, file_id, media_role, created_at
        ) VALUES (?, ?, ?, ?, ?)
      `,
        ).run(attachmentId, master_id, file_id, sanitizedRole, now);

        fastify.log.info(
          {
            master_id,
            file_id,
            attachment_id: attachmentId,
            role: sanitizedRole,
          },
          'Media attached to master asset',
        );

        return reply.send({
          ok: true,
          message: 'Media attached to master asset',
          data: {
            attachment_id: attachmentId,
            master_id,
            file_id,
            media_role: sanitizedRole,
          },
        });
      } catch (err: any) {
        fastify.log.error({ error: err.message }, 'Media attachment failed');
        return reply.code(500).send({
          ok: false,
          error: 'ATTACHMENT_FAILED',
          reason: 'Failed to attach media to master asset',
        });
      }
    },
  );

  /**
   * GET /ops/media/:file_id
   * Retrieve media file metadata
   *
   * Security:
   * - UUID validation
   * - No sensitive path disclosure
   */
  fastify.get('/ops/media/:file_id', async (request, reply) => {
    try {
      const { file_id } = request.params as { file_id: string };

      // Validate UUID
      if (!validators.isValidUUID(file_id)) {
        return reply.code(400).send({
          ok: false,
          error: 'INVALID_FILE_ID',
          reason: 'Invalid file ID format',
        });
      }

      const mediaFile: any = db
        .prepare(
          'SELECT file_id, original_filename, mime_type, file_size_bytes, uploaded_at FROM media_files WHERE file_id = ?',
        )
        .get(file_id);

      if (!mediaFile) {
        return reply.code(404).send({
          ok: false,
          error: 'NOT_FOUND',
          reason: 'Media file not found',
        });
      }

      // Don't return full file path (security)
      return reply.send({
        ok: true,
        data: mediaFile,
      });
    } catch (err: any) {
      fastify.log.error({ error: err.message }, 'Media metadata retrieval failed');
      return reply.code(500).send({
        ok: false,
        error: 'RETRIEVAL_FAILED',
        reason: 'Failed to retrieve media metadata',
      });
    }
  });

  /**
   * GET /ops/media/:file_id/download
   * Download actual media file
   *
   * Security:
   * - UUID validation
   * - Path traversal prevention
   * - Stream-based delivery (memory safe)
   * - Content-Type validation
   */
  fastify.get('/ops/media/:file_id/download', async (request, reply) => {
    try {
      const { file_id } = request.params as { file_id: string };

      // Validate UUID
      if (!validators.isValidUUID(file_id)) {
        return reply.code(400).send({
          ok: false,
          error: 'INVALID_FILE_ID',
          reason: 'Invalid file ID format',
        });
      }

      const mediaFile: any = db
        .prepare('SELECT file_path, mime_type, original_filename FROM media_files WHERE file_id = ?')
        .get(file_id);

      if (!mediaFile) {
        return reply.code(404).send({
          ok: false,
          error: 'NOT_FOUND',
          reason: 'Media file not found',
        });
      }

      // Verify file exists and is within allowed directory (path traversal prevention)
      const resolvedPath = path.resolve(mediaFile.file_path);
      const resolvedMediaDir = path.resolve(MEDIA_DIR);

      if (!resolvedPath.startsWith(resolvedMediaDir)) {
        fastify.log.error(
          {
            file_path: mediaFile.file_path,
            media_dir: MEDIA_DIR,
          },
          'Path traversal attempt detected',
        );

        return reply.code(403).send({
          ok: false,
          error: 'FORBIDDEN',
          reason: 'Access denied',
        });
      }

      if (!fs.existsSync(resolvedPath)) {
        return reply.code(404).send({
          ok: false,
          error: 'FILE_NOT_FOUND',
          reason: 'Media file not found on disk',
        });
      }

      // Stream file with secure headers
      const stream = fs.createReadStream(resolvedPath);

      reply.type(mediaFile.mime_type);
      reply.header('Content-Disposition', `attachment; filename="${mediaFile.original_filename}"`);
      reply.header('X-Content-Type-Options', 'nosniff');
      reply.header('Cache-Control', 'private, max-age=3600');

      return reply.send(stream);
    } catch (err: any) {
      fastify.log.error({ error: err.message }, 'Media download failed');
      return reply.code(500).send({
        ok: false,
        error: 'DOWNLOAD_FAILED',
        reason: 'Failed to download media file',
      });
    }
  });
};

export default mediaRoutes;
