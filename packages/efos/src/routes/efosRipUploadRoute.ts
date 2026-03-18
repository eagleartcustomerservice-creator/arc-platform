/**
 * EFOS RIP Upload Route — POST /efos/rip/upload
 *
 * Accepts a multipart TIFF upload, saves to uploads/rip/, and returns
 * the server path + SHA-256 hash for use with the RIP job creation endpoint.
 */
import type { FastifyPluginAsync } from 'fastify';
import multipart from '@fastify/multipart';
import { createWriteStream } from 'node:fs';
import { mkdir, stat, unlink } from 'node:fs/promises';
import { pipeline } from 'node:stream/promises';
import { createHash } from 'node:crypto';
import { join, extname } from 'node:path';
import { Transform } from 'node:stream';
import { sendOk, sendBadRequest } from '@arc/shared/utils/response';

const UPLOAD_DIR = join(process.cwd(), 'uploads', 'rip');
const MAX_FILE_SIZE = 500 * 1024 * 1024; // 500 MB
const ALLOWED_EXTENSIONS = new Set(['.tif', '.tiff']);
const ALLOWED_MIMETYPES = new Set([
  'image/tiff',
  'image/x-tiff',
  'application/octet-stream', // some clients send TIFF as octet-stream
]);

function sanitizeFilename(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 200);
}

const efosRipUploadRoute: FastifyPluginAsync = async (fastify) => {
  await fastify.register(multipart, {
    limits: {
      fileSize: MAX_FILE_SIZE,
      files: 1,
      fields: 5,
      headerPairs: 200,
    },
  });

  fastify.post('/efos/rip/upload', async (request, reply) => {
    await mkdir(UPLOAD_DIR, { recursive: true });

    const uploaded = await request.file({
      limits: { fileSize: MAX_FILE_SIZE, files: 1 },
    });

    if (!uploaded) {
      return sendBadRequest(reply, 'No file uploaded. Send a multipart form with a TIFF file.');
    }

    // Validate extension
    const ext = extname(uploaded.filename).toLowerCase();
    if (!ALLOWED_EXTENSIONS.has(ext)) {
      return sendBadRequest(reply, `Invalid file type: ${ext}. Only .tif and .tiff files are accepted.`);
    }

    // Validate mimetype (lenient — allow octet-stream since some clients don't set TIFF mime)
    if (!ALLOWED_MIMETYPES.has(uploaded.mimetype)) {
      return sendBadRequest(reply, `Invalid mimetype: ${uploaded.mimetype}. Expected image/tiff.`);
    }

    const timestamp = Date.now();
    const safeName = sanitizeFilename(uploaded.filename);
    const destFilename = `${timestamp}_${safeName}`;
    const destPath = join(UPLOAD_DIR, destFilename);

    // Stream file to disk while computing SHA-256
    const hash = createHash('sha256');
    const hashTransform = new Transform({
      transform(chunk, _encoding, callback) {
        hash.update(chunk);
        callback(null, chunk);
      },
    });

    const writeStream = createWriteStream(destPath);

    try {
      await pipeline(uploaded.file, hashTransform, writeStream);
    } catch (err: any) {
      // Clean up partial file on error
      try { await unlink(destPath); } catch { /* ignore */ }
      request.log.error({ err }, 'TIFF upload stream failed');
      return sendBadRequest(reply, `Upload failed: ${err.message}`);
    }

    // Check if file was truncated (exceeded size limit)
    if (uploaded.file.truncated) {
      try { await unlink(destPath); } catch { /* ignore */ }
      return sendBadRequest(reply, `File exceeds maximum size of ${MAX_FILE_SIZE / 1024 / 1024} MB.`);
    }

    const sha256 = hash.digest('hex');
    const fileStats = await stat(destPath);

    request.log.info(
      { fileName: uploaded.filename, sizeBytes: fileStats.size, sha256: sha256.slice(0, 16) + '...' },
      'TIFF uploaded for RIP',
    );

    return sendOk(reply, {
      filePath: destPath,
      fileName: uploaded.filename,
      sha256,
      sizeBytes: fileStats.size,
    });
  });
};

export default efosRipUploadRoute;
