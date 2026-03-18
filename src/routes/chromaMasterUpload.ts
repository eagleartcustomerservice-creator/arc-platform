import { FastifyPluginAsync } from 'fastify';
import { randomUUID, createHash } from 'crypto';
import multipart from '@fastify/multipart';
import path from 'path';
import ObjectStorageService, { computeBufferHashes } from '../services/objectStorage.js';
import SearchService from '../services/search.js';
import { EventEmitter, EventTypes } from '../services/eventEmitter.js';
import { emitArtworkCreated } from '../services/eventEmissionHelper.js';
import { Actor } from '../auth/token.js';

/* ── Helpers ──────────────────────────────────────────────────── */

const ALLOWED_MIME_TYPES = new Set([
  'image/tiff',
  'image/png',
  'image/jpeg',
  'image/vnd.adobe.photoshop',
  'image/x-adobe-dng',
]);

const ALLOWED_EXTENSIONS = new Set([
  'tiff', 'tif', 'png', 'jpg', 'jpeg',
  'psd', 'dng', 'cr2', 'nef', 'arw',
]);

function sanitizeFilename(input: string): string {
  const base = path.basename(input || 'upload.bin').trim();
  const normalized = base.replace(/[\r\n\t]/g, '_').replace(/[^a-zA-Z0-9._-]/g, '_');
  return normalized.length > 0 ? normalized.slice(0, 255) : 'upload.bin';
}

function getExtension(filename: string): string {
  return path.extname(filename || '').replace('.', '').trim().toLowerCase();
}

function isAllowedFile(mimeType: string, filename: string): boolean {
  if (ALLOWED_MIME_TYPES.has(mimeType)) return true;
  // Browsers may not set correct MIME for PSD/RAW — fall back to extension
  const ext = getExtension(filename);
  return ALLOWED_EXTENSIONS.has(ext);
}

function writeAuditEvent(params: {
  db: any;
  logger: any;
  actorPersonId: string;
  action: 'create' | 'update' | 'issue' | 'enforce';
  objectType: string;
  objectId: string;
  reasonCode: string;
  note?: string;
  afterSnapshot?: unknown;
  ipRef?: string;
  deviceRef?: string;
}) {
  try {
    const timestamp = new Date().toISOString();
    const eventId = randomUUID();
    const signatureHash = createHash('sha256')
      .update(
        JSON.stringify({
          event_id: eventId,
          timestamp,
          actor_person_id: params.actorPersonId,
          action: params.action,
          object_type: params.objectType,
          object_id: params.objectId,
          reason_code: params.reasonCode,
          after: params.afterSnapshot,
        }),
      )
      .digest('hex');

    params.db
      .prepare(
        `INSERT INTO audit_events (
          event_id, timestamp, actor_person_id, action, object_type, object_id,
          reason_code, note, before_snapshot_json, after_snapshot_json,
          ip_ref, device_ref, signature_hash
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        eventId,
        timestamp,
        params.actorPersonId,
        params.action,
        params.objectType,
        params.objectId,
        params.reasonCode,
        params.note || null,
        null,
        params.afterSnapshot === undefined ? null : JSON.stringify(params.afterSnapshot),
        params.ipRef || null,
        params.deviceRef || null,
        signatureHash,
      );
  } catch (error: any) {
    params.logger.error({ error: error.message }, 'Failed to write audit event');
  }
}

/* ── Route Plugin ─────────────────────────────────────────────── */

const chromaMasterUploadRoutes: FastifyPluginAsync = async (fastify) => {
  const db = (fastify as any).db;
  const storage = ObjectStorageService.fromEnv();

  await fastify.register(multipart, {
    limits: {
      fileSize: 500 * 1024 * 1024, // 500 MB
      files: 1,
      fields: 10,
    },
  });

  /**
   * POST /upload
   * Upload a file and create a new master asset in one step.
   * Multipart: file (required) + title (required) + asset_kind (optional)
   */
  fastify.post('/upload', async (request, reply) => {
    const actor = (request as any).actor as Actor | undefined;
    if (!actor?.actor_person_id) {
      return reply.code(401).send({ ok: false, error: 'AUTH_REQUIRED', reason: 'Authentication required' });
    }

    // ── Parse multipart ───────────────────────────────────────
    let fileBuffer: Buffer | null = null;
    let originalFilename = '';
    let mimeType = '';
    const fields: Record<string, string> = {};

    try {
      const parts = request.parts();
      for await (const part of parts) {
        if (part.type === 'file') {
          if (part.fieldname !== 'file') continue;
          originalFilename = part.filename || 'upload.bin';
          mimeType = part.mimetype || 'application/octet-stream';
          fileBuffer = await part.toBuffer();
        } else {
          // Text field
          fields[part.fieldname] = (part as any).value as string;
        }
      }
    } catch (err: any) {
      return reply.code(400).send({ ok: false, error: 'PARSE_ERROR', reason: err.message || 'Failed to parse upload' });
    }

    // ── Validate file ─────────────────────────────────────────
    if (!fileBuffer) {
      return reply.code(400).send({ ok: false, error: 'NO_FILE', reason: 'No file uploaded — attach a file with field name "file"' });
    }

    if (fileBuffer.length === 0) {
      return reply.code(400).send({ ok: false, error: 'EMPTY_FILE', reason: 'Uploaded file is empty' });
    }

    if (!isAllowedFile(mimeType, originalFilename)) {
      return reply.code(400).send({
        ok: false,
        error: 'INVALID_FILE_TYPE',
        reason: `Unsupported file type: ${mimeType} (${originalFilename}). Accepted: TIFF, PNG, JPEG, PSD, DNG, CR2, NEF, ARW`,
      });
    }

    // ── Validate title ────────────────────────────────────────
    const title = (fields.title || '').trim();
    if (!title) {
      return reply.code(400).send({ ok: false, error: 'MISSING_TITLE', reason: 'Title is required' });
    }

    const assetKind = (fields.asset_kind || 'master_capture').trim();
    const artistName = (fields.artist_name || '').trim() || null;
    const captureDate = (fields.capture_date || '').trim() || null;
    const originalWidthIn = fields.original_width_in ? parseFloat(fields.original_width_in) : null;
    const originalHeightIn = fields.original_height_in ? parseFloat(fields.original_height_in) : null;
    const safeName = sanitizeFilename(originalFilename);

    // ── Hash + store ──────────────────────────────────────────
    const hashes = computeBufferHashes(fileBuffer);

    const objectKey = storage.buildContentAddressedKey(
      hashes.sha256,
      safeName,
      mimeType,
      'masters',
    );

    const storedObject = await storage.putImmutableBuffer({
      objectKey,
      data: fileBuffer,
      expectedSha256: hashes.sha256,
      contentType: mimeType,
    });

    // ── Check for existing media_files with same hash (dedup) ──
    const existingMedia = db
      .prepare(
        `SELECT file_id, object_key, file_size_bytes, mime_type, content_hash_sha256
         FROM media_files
         WHERE content_hash_sha256 = ? AND mime_type = ? AND COALESCE(is_deprecated, 0) = 0
         LIMIT 1`,
      )
      .get(hashes.sha256, mimeType) as { file_id: string; object_key: string; file_size_bytes: number; mime_type: string; content_hash_sha256: string } | undefined;

    // ── DB transaction: master_assets + media_files + link ────
    const now = new Date().toISOString();
    const masterId = randomUUID();
    const fileId = existingMedia ? existingMedia.file_id : randomUUID();
    const storedFilename = path.basename(objectKey);
    const creatorPersonId = actor.actor_person_id;

    const fingerprint = createHash('sha256')
      .update(JSON.stringify({ title, creator_person_id: creatorPersonId, asset_kind: assetKind, file_hash: hashes.sha256, created_at: now }))
      .digest('hex');

    const insertTx = db.transaction(() => {
      // 1. Insert master_assets
      db.prepare(
        `INSERT INTO master_assets (
          master_id, asset_id, title, creator_person_id, era_id, asset_kind,
          resolution, capture_date, state, lifecycle_phase, fingerprint_hash,
          asset_digest, certification_id, color_managed, is_certified,
          optical_precision_level, artist_name, original_width_in, original_height_in,
          created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        masterId,
        null,           // asset_id
        title,
        creatorPersonId,
        'era1',         // default era
        assetKind,
        null,           // resolution
        captureDate || now, // capture_date — user-provided or fallback to now
        'captured',
        'active_circulation',
        fingerprint,
        null,           // asset_digest
        null,           // certification_id
        0,              // color_managed
        0,              // is_certified
        null,           // optical_precision_level
        artistName,
        originalWidthIn,
        originalHeightIn,
        now,
        now,
      );

      // 2. Insert media_files (skip if deduplicated — same content already stored)
      if (!existingMedia) {
        db.prepare(
          `INSERT INTO media_files (
            file_id, original_filename, stored_filename, mime_type,
            file_size_bytes, file_path, uploaded_at,
            storage_provider, bucket_name, object_key, storage_etag,
            content_hash_sha256, content_hash_sha512,
            source_file_id, derivative_kind,
            is_immutable, retention_mode,
            is_deprecated, deprecated_at, deprecated_by_file_id, deprecation_reason,
            last_verified_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        ).run(
          fileId,
          safeName,
          storedFilename,
          mimeType,
          fileBuffer!.length,
          storedObject.filePath || null,
          now,
          storedObject.provider,
          storedObject.bucketName,
          storedObject.objectKey,
          storedObject.etag,
          hashes.sha256,
          hashes.sha512,
          null,   // source_file_id
          null,   // derivative_kind
          1,      // is_immutable
          'immutable',
          0,      // is_deprecated
          null,
          null,
          null,
          now,    // last_verified_at
        );
      }

      // 3. Link: master_asset_media
      db.prepare(
        `INSERT INTO master_asset_media (attachment_id, master_id, file_id, media_role, created_at)
         VALUES (?, ?, ?, ?, ?)`,
      ).run(randomUUID(), masterId, fileId, 'primary', now);
    });

    insertTx();

    // ── Best-effort: search index ─────────────────────────────
    try {
      const searchService = new SearchService(db);
      searchService.indexMasterAsset(masterId);
    } catch (err: any) {
      fastify.log.warn({ master_id: masterId, error: err?.message }, 'Failed to update search index');
    }

    // ── Best-effort: domain event ─────────────────────────────
    try {
      const emitter = new EventEmitter(db, fastify.log);
      await emitter.emit(
        EventTypes.ASSET_CREATED,
        'master_asset',
        masterId,
        { title, asset_kind: assetKind, state: 'captured' },
        { actorId: creatorPersonId, actorType: 'person' },
      );
    } catch (_) { /* best-effort */ }

    // ── Best-effort: data lake event ──────────────────────────
    try {
      await emitArtworkCreated(fastify, request, {
        artwork_id: masterId,
        artist_person_id: creatorPersonId,
        title,
        medium: assetKind || 'digital',
        price_usd: 0,
        visibility: 'private',
      });
    } catch (err: any) {
      fastify.log.warn({ error: err.message }, 'Failed to emit artwork created event');
    }

    // ── Best-effort: enqueue derivative analysis ─────────────
    try {
      const engine = (fastify as any).derivativeEngine;
      if (engine) {
        engine.enqueueAnalyze({
          masterId,
          fileId,
          objectKey: storedObject.objectKey,
          contentHashSha256: hashes.sha256,
          mimeType,
          originalFilename: safeName,
          triggeredBy: 'upload',
        });
      }
    } catch (_) { /* best-effort, non-blocking */ }

    // ── Best-effort: audit event ──────────────────────────────
    writeAuditEvent({
      db,
      logger: fastify.log,
      actorPersonId: creatorPersonId,
      action: 'create',
      objectType: 'master_asset',
      objectId: masterId,
      reasonCode: 'MASTER_ASSET_UPLOAD',
      note: `Uploaded ${safeName} (${(fileBuffer.length / 1024 / 1024).toFixed(1)} MB)`,
      afterSnapshot: {
        master_id: masterId,
        file_id: fileId,
        object_key: storedObject.objectKey,
        content_hash_sha256: hashes.sha256,
        file_size_bytes: fileBuffer.length,
      },
      ipRef: request.ip,
      deviceRef: (request.headers['user-agent'] as string) || undefined,
    });

    fastify.log.info(
      { master_id: masterId, file_id: fileId, file_size: fileBuffer.length },
      'Master asset created via file upload',
    );

    return reply.send({
      ok: true,
      data: {
        master_id: masterId,
        title,
        creator_person_id: creatorPersonId,
        era_id: 'era1',
        asset_kind: assetKind,
        artist_name: artistName,
        capture_date: captureDate || now,
        original_width_in: originalWidthIn,
        original_height_in: originalHeightIn,
        state: 'captured',
        lifecycle_phase: 'active_circulation',
        fingerprint_hash: fingerprint,
        file: {
          file_id: fileId,
          object_key: storedObject.objectKey,
          file_size_bytes: fileBuffer.length,
          content_hash_sha256: hashes.sha256,
          mime_type: mimeType,
          original_filename: safeName,
        },
      },
    });
  });
};

export default chromaMasterUploadRoutes;
