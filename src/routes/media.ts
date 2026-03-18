import { FastifyPluginAsync } from 'fastify';
import { createHash, randomUUID } from 'crypto';
import multipart from '@fastify/multipart';
import path from 'path';
import { createRequire } from 'module';
import ObjectStorageService, { computeBufferHashes } from '../services/objectStorage.js';
import MediaSigningService, { SignedMediaDisposition } from '../services/mediaSigning.js';
import { CdnService, applyCdnCacheHeaders, computeMediaEtag } from '../services/cdnService.js';
import { Actor } from '../auth/token.js';
import { attachMediaSchema } from '../schemas/media.js';

const require = createRequire(import.meta.url);

const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/tiff']);
const DERIVATIVE_PROFILES = ['thumbnail', 'web', 'analysis', 'print'] as const;
type DerivativeProfile = (typeof DERIVATIVE_PROFILES)[number];

type MediaFileRow = {
  file_id: string;
  original_filename: string;
  stored_filename: string;
  mime_type: string;
  file_size_bytes: number;
  file_path: string | null;
  storage_provider?: string | null;
  bucket_name?: string | null;
  object_key?: string | null;
  storage_etag?: string | null;
  content_hash_sha256?: string | null;
  content_hash_sha512?: string | null;
  source_file_id?: string | null;
  derivative_kind?: string | null;
  is_immutable?: number | null;
  retention_mode?: string | null;
  is_deprecated?: number | null;
  deprecated_at?: string | null;
  deprecated_by_file_id?: string | null;
  deprecation_reason?: string | null;
  last_verified_at?: string | null;
  uploaded_at: string;
};

function readActor(request: any): Actor | null {
  const actor = request.actor as Actor | undefined;
  return actor || null;
}

function sanitizeFilename(input: string): string {
  const base = path.basename(input || 'upload.bin').trim();
  const normalized = base.replace(/[\r\n\t]/g, '_').replace(/[^a-zA-Z0-9._-]/g, '_');
  return normalized.length > 0 ? normalized.slice(0, 255) : 'upload.bin';
}

function toBoolean(value: unknown): boolean {
  return value === 1 || value === true || value === '1';
}

function readBody(request: any): Record<string, any> {
  if (!request.body || typeof request.body !== 'object' || Array.isArray(request.body)) {
    return {};
  }
  return request.body as Record<string, any>;
}

function normalizeDerivativeProfiles(raw: unknown): DerivativeProfile[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    return ['thumbnail', 'web', 'analysis'];
  }

  const allowed = new Set(DERIVATIVE_PROFILES);
  const unique = new Set<DerivativeProfile>();

  for (const entry of raw) {
    if (typeof entry !== 'string') continue;
    const normalized = entry.trim().toLowerCase() as DerivativeProfile;
    if (allowed.has(normalized)) {
      unique.add(normalized);
    }
  }

  return unique.size > 0 ? Array.from(unique) : ['thumbnail', 'web', 'analysis'];
}

function publicObjectClaim(file: MediaFileRow): string {
  if (typeof file.object_key === 'string' && file.object_key.length > 0) {
    return file.object_key;
  }
  return `legacy:${file.file_id}`;
}

function claimMatchesFile(file: MediaFileRow, claim: string): boolean {
  if (typeof file.object_key === 'string' && file.object_key.length > 0) {
    return file.object_key === claim;
  }
  return claim === `legacy:${file.file_id}`;
}

function normalizeDisposition(value: unknown): SignedMediaDisposition {
  if (typeof value === 'string' && value.toLowerCase() === 'attachment') {
    return 'attachment';
  }
  return 'inline';
}

function formatMediaFile(file: MediaFileRow) {
  return {
    file_id: file.file_id,
    original_filename: file.original_filename,
    stored_filename: file.stored_filename,
    mime_type: file.mime_type,
    file_size_bytes: file.file_size_bytes,
    uploaded_at: file.uploaded_at,
    storage: {
      provider: file.storage_provider || 'filesystem',
      bucket: file.bucket_name || 'local',
      object_key: file.object_key || null,
      etag: file.storage_etag || null,
      legacy_path: file.file_path || null,
    },
    hashes: {
      sha256: file.content_hash_sha256 || null,
      sha512: file.content_hash_sha512 || null,
    },
    immutability: {
      is_immutable: toBoolean(file.is_immutable),
      retention_mode: file.retention_mode || 'mutable',
    },
    derivative: {
      source_file_id: file.source_file_id || null,
      derivative_kind: file.derivative_kind || null,
      is_deprecated: toBoolean(file.is_deprecated),
      deprecated_at: file.deprecated_at || null,
      deprecated_by_file_id: file.deprecated_by_file_id || null,
      deprecation_reason: file.deprecation_reason || null,
    },
  };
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
  beforeSnapshot?: unknown;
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
          before: params.beforeSnapshot,
          after: params.afterSnapshot,
        }),
      )
      .digest('hex');

    params.db
      .prepare(
        `
      INSERT INTO audit_events (
        event_id, timestamp, actor_person_id, action, object_type, object_id,
        reason_code, note, before_snapshot_json, after_snapshot_json,
        ip_ref, device_ref, signature_hash
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `,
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
        params.beforeSnapshot === undefined ? null : JSON.stringify(params.beforeSnapshot),
        params.afterSnapshot === undefined ? null : JSON.stringify(params.afterSnapshot),
        params.ipRef || null,
        params.deviceRef || null,
        signatureHash,
      );
  } catch (error: any) {
    params.logger.error({ error: error.message }, 'Failed to write media audit event');
  }
}

function readHeaderValue(headers: Record<string, unknown>, name: string): string | null {
  const raw = headers[name.toLowerCase()] ?? headers[name];
  if (typeof raw === 'string' && raw.trim().length > 0) return raw.trim();
  if (Array.isArray(raw) && typeof raw[0] === 'string' && raw[0].trim().length > 0) return raw[0].trim();
  return null;
}

function loadSharp(): any | null {
  try {
    return require('sharp');
  } catch {
    return null;
  }
}

async function generateDerivativeBuffer(params: {
  sourceBuffer: Buffer;
  sourceMimeType: string;
  profile: DerivativeProfile;
  sharpLib: any | null;
}): Promise<{ buffer: Buffer; mimeType: string; extension: string; usedSharp: boolean }> {
  const { sourceBuffer, sourceMimeType, profile, sharpLib } = params;

  if (!sharpLib) {
    const fallbackExt = sourceMimeType === 'image/png' ? 'png' : sourceMimeType === 'image/tiff' ? 'tiff' : 'jpg';
    return {
      buffer: sourceBuffer,
      mimeType: sourceMimeType,
      extension: fallbackExt,
      usedSharp: false,
    };
  }

  const pipeline = sharpLib(sourceBuffer).rotate();

  switch (profile) {
    case 'thumbnail': {
      const output = await pipeline
        .resize({ width: 400, height: 400, fit: 'cover', withoutEnlargement: true })
        .jpeg({ quality: 85, mozjpeg: true })
        .toBuffer();
      return { buffer: output, mimeType: 'image/jpeg', extension: 'jpg', usedSharp: true };
    }
    case 'web': {
      const output = await pipeline
        .resize({ width: 2048, height: 2048, fit: 'inside', withoutEnlargement: true })
        .jpeg({ quality: 90, mozjpeg: true })
        .toBuffer();
      return { buffer: output, mimeType: 'image/jpeg', extension: 'jpg', usedSharp: true };
    }
    case 'analysis': {
      const output = await pipeline
        .resize({ width: 1024, height: 1024, fit: 'inside', withoutEnlargement: true })
        .jpeg({ quality: 85, mozjpeg: true })
        .toBuffer();
      return { buffer: output, mimeType: 'image/jpeg', extension: 'jpg', usedSharp: true };
    }
    case 'print': {
      const output = await pipeline.tiff({ quality: 95, compression: 'lzw' }).toBuffer();
      return { buffer: output, mimeType: 'image/tiff', extension: 'tiff', usedSharp: true };
    }
    default:
      return {
        buffer: sourceBuffer,
        mimeType: sourceMimeType,
        extension: sourceMimeType === 'image/png' ? 'png' : sourceMimeType === 'image/tiff' ? 'tiff' : 'jpg',
        usedSharp: false,
      };
  }
}

const mediaRoutes: FastifyPluginAsync = async (fastify) => {
  const db = (fastify as any).db;
  const storage = ObjectStorageService.fromEnv();
  const signing = MediaSigningService.fromEnv();
  const cdn = CdnService.fromEnv();

  await fastify.register(multipart, {
    limits: {
      fileSize: 100 * 1024 * 1024,
      files: 1,
      fields: 20,
      headerPairs: 200,
    },
  });

  fastify.post('/ops/media/upload', async (request, reply) => {
    const actor = readActor(request);

    try {
      const uploaded = await request.file({
        limits: {
          fileSize: 100 * 1024 * 1024,
          files: 1,
        },
      });

      if (!uploaded) {
        return reply.code(400).send({
          ok: false,
          error: 'NO_FILE',
          reason: 'No file uploaded',
        });
      }

      if (!ALLOWED_MIME_TYPES.has(uploaded.mimetype)) {
        return reply.code(400).send({
          ok: false,
          error: 'INVALID_FILE_TYPE',
          reason: `Unsupported MIME type: ${uploaded.mimetype}`,
        });
      }

      const originalFilename = sanitizeFilename(uploaded.filename || 'upload.bin');
      const fileBuffer = await uploaded.toBuffer();

      if (fileBuffer.length === 0) {
        return reply.code(400).send({
          ok: false,
          error: 'EMPTY_FILE',
          reason: 'Uploaded file is empty',
        });
      }

      const hashes = computeBufferHashes(fileBuffer);
      const existing = db
        .prepare(
          `
        SELECT *
        FROM media_files
        WHERE content_hash_sha256 = ?
          AND mime_type = ?
          AND COALESCE(is_deprecated, 0) = 0
        LIMIT 1
      `,
        )
        .get(hashes.sha256, uploaded.mimetype) as MediaFileRow | undefined;

      if (existing) {
        writeAuditEvent({
          db,
          logger: fastify.log,
          actorPersonId: actor?.actor_person_id || 'system',
          action: 'enforce',
          objectType: 'media_file',
          objectId: existing.file_id,
          reasonCode: 'MEDIA_DEDUP_REUSE',
          note: 'Upload reused existing content-addressed media object',
          afterSnapshot: { file_id: existing.file_id, content_hash_sha256: existing.content_hash_sha256 },
          ipRef: actor?.ip_ref || request.ip,
          deviceRef:
            actor?.device_ref || readHeaderValue(request.headers as Record<string, unknown>, 'user-agent') || undefined,
        });

        return reply.send({
          ok: true,
          message: 'File already exists (deduplicated)',
          deduplicated: true,
          data: formatMediaFile(existing),
        });
      }

      const objectKey = storage.buildContentAddressedKey(hashes.sha256, originalFilename, uploaded.mimetype, 'media');

      const storedObject = await storage.putImmutableBuffer({
        objectKey,
        data: fileBuffer,
        expectedSha256: hashes.sha256,
      });

      const now = new Date().toISOString();
      const fileId = randomUUID();
      const storedFilename = path.basename(objectKey);

      db.prepare(
        `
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
      `,
      ).run(
        fileId,
        originalFilename,
        storedFilename,
        uploaded.mimetype,
        fileBuffer.length,
        storedObject.filePath || null,
        now,
        storedObject.provider,
        storedObject.bucketName,
        storedObject.objectKey,
        storedObject.etag,
        hashes.sha256,
        hashes.sha512,
        null,
        null,
        0,
        'mutable',
        0,
        null,
        null,
        null,
        now,
      );

      const created = db.prepare('SELECT * FROM media_files WHERE file_id = ?').get(fileId) as MediaFileRow;

      writeAuditEvent({
        db,
        logger: fastify.log,
        actorPersonId: actor?.actor_person_id || 'system',
        action: 'create',
        objectType: 'media_file',
        objectId: fileId,
        reasonCode: 'MEDIA_UPLOAD',
        afterSnapshot: {
          file_id: fileId,
          object_key: storedObject.objectKey,
          content_hash_sha256: hashes.sha256,
          file_size_bytes: fileBuffer.length,
        },
        ipRef: actor?.ip_ref || request.ip,
        deviceRef:
          actor?.device_ref || readHeaderValue(request.headers as Record<string, unknown>, 'user-agent') || undefined,
      });

      return reply.send({
        ok: true,
        message: 'File uploaded successfully',
        deduplicated: false,
        data: formatMediaFile(created),
      });
    } catch (error: any) {
      const message = typeof error?.message === 'string' ? error.message : 'Upload failed';
      const code = typeof error?.code === 'string' ? error.code : '';
      const isMultipartRequestError =
        message.toLowerCase().includes('not multipart') || code === 'FST_INVALID_MULTIPART_CONTENT_TYPE';

      if (isMultipartRequestError) {
        return reply.code(400).send({
          ok: false,
          error: 'INVALID_MULTIPART_REQUEST',
          reason: 'Upload requires multipart/form-data with a file field',
        });
      }

      fastify.log.error({ error: error.message }, 'Media upload failed');
      return reply.code(500).send({
        ok: false,
        error: 'UPLOAD_FAILED',
        reason: message,
      });
    }
  });

  fastify.post(
    '/ops/master-assets/:master_id/attach-media',
    { schema: { body: attachMediaSchema } },
    async (request, reply) => {
      const actor = readActor(request);
      const { master_id } = request.params as { master_id: string };
      const body = readBody(request);

      const fileId = typeof body.file_id === 'string' ? body.file_id.trim() : '';
      const roleRaw = typeof body.role === 'string' ? body.role.trim().toLowerCase() : 'primary';
      const sourceFileId = typeof body.source_file_id === 'string' ? body.source_file_id.trim() : null;
      const derivativeKindRaw =
        typeof body.derivative_kind === 'string' ? body.derivative_kind.trim().toLowerCase() : null;

      const validRoles = new Set(['primary', 'thumbnail', 'derivative', 'proof']);

      if (!fileId || !validRoles.has(roleRaw)) {
        return reply.code(400).send({
          ok: false,
          error: 'INVALID_REQUEST',
          reason: 'file_id and valid role are required',
        });
      }

      if (derivativeKindRaw && !DERIVATIVE_PROFILES.includes(derivativeKindRaw as DerivativeProfile)) {
        return reply.code(400).send({
          ok: false,
          error: 'INVALID_DERIVATIVE_KIND',
          reason: `derivative_kind must be one of: ${DERIVATIVE_PROFILES.join(', ')}`,
        });
      }

      const archiveState = db
        .prepare(
          `
      SELECT is_archived
      FROM master_asset_archive_state
      WHERE master_id = ?
      LIMIT 1
    `,
        )
        .get(master_id) as { is_archived?: number } | undefined;

      if (archiveState?.is_archived === 1) {
        return reply.code(409).send({
          ok: false,
          error: 'MASTER_ARCHIVED',
          reason: 'Archived masters are immutable; media cannot be modified',
        });
      }

      const master = db.prepare('SELECT master_id FROM master_assets WHERE master_id = ?').get(master_id);
      if (!master) {
        return reply.code(404).send({
          ok: false,
          error: 'NOT_FOUND',
          reason: `Master asset '${master_id}' not found`,
        });
      }

      const mediaFile = db.prepare('SELECT * FROM media_files WHERE file_id = ?').get(fileId) as
        | MediaFileRow
        | undefined;
      if (!mediaFile) {
        return reply.code(404).send({
          ok: false,
          error: 'NOT_FOUND',
          reason: `Media file '${fileId}' not found`,
        });
      }

      if (sourceFileId) {
        const sourceFile = db.prepare('SELECT file_id FROM media_files WHERE file_id = ?').get(sourceFileId);
        if (!sourceFile) {
          return reply.code(404).send({
            ok: false,
            error: 'SOURCE_NOT_FOUND',
            reason: `Source file '${sourceFileId}' not found`,
          });
        }
      }

      const alreadyAttached = db
        .prepare(
          `
      SELECT attachment_id
      FROM master_asset_media
      WHERE master_id = ?
        AND file_id = ?
        AND media_role = ?
      LIMIT 1
    `,
        )
        .get(master_id, fileId, roleRaw);

      if (alreadyAttached) {
        return reply.code(409).send({
          ok: false,
          error: 'ALREADY_ATTACHED',
          reason: 'This file is already attached to the master for the given role',
        });
      }

      const now = new Date().toISOString();
      const attachmentId = randomUUID();

      db.prepare(
        `
      INSERT INTO master_asset_media (
        attachment_id, master_id, file_id, media_role, created_at
      ) VALUES (?, ?, ?, ?, ?)
    `,
      ).run(attachmentId, master_id, fileId, roleRaw, now);

      if (roleRaw === 'primary' || roleRaw === 'proof') {
        db.prepare(
          `
        UPDATE media_files
        SET is_immutable = 1,
            retention_mode = 'immutable'
        WHERE file_id = ?
      `,
        ).run(fileId);
      } else if (roleRaw === 'derivative') {
        db.prepare(
          `
        UPDATE media_files
        SET retention_mode = 'regenerable',
            derivative_kind = COALESCE(?, derivative_kind),
            source_file_id = COALESCE(source_file_id, ?)
        WHERE file_id = ?
      `,
        ).run(derivativeKindRaw, sourceFileId, fileId);
      }

      const updatedFile = db.prepare('SELECT * FROM media_files WHERE file_id = ?').get(fileId) as MediaFileRow;

      writeAuditEvent({
        db,
        logger: fastify.log,
        actorPersonId: actor?.actor_person_id || 'system',
        action: 'update',
        objectType: 'master_asset_media',
        objectId: attachmentId,
        reasonCode: 'MEDIA_ATTACHED',
        afterSnapshot: {
          attachment_id: attachmentId,
          master_id,
          file_id: fileId,
          role: roleRaw,
          derivative_kind: derivativeKindRaw,
          source_file_id: sourceFileId,
        },
        ipRef: actor?.ip_ref || request.ip,
        deviceRef:
          actor?.device_ref || readHeaderValue(request.headers as Record<string, unknown>, 'user-agent') || undefined,
      });

      return reply.send({
        ok: true,
        message: 'Media attached to master asset',
        data: {
          attachment_id: attachmentId,
          master_id,
          file_id: fileId,
          media_role: roleRaw,
          media_file: formatMediaFile(updatedFile),
        },
      });
    },
  );

  fastify.post('/ops/master-assets/:master_id/regenerate-derivatives', async (request, reply) => {
    const actor = readActor(request);
    const { master_id } = request.params as { master_id: string };
    const body = readBody(request);

    const requestedProfiles = normalizeDerivativeProfiles(body.profiles);

    const master = db.prepare('SELECT master_id FROM master_assets WHERE master_id = ?').get(master_id);
    if (!master) {
      return reply.code(404).send({
        ok: false,
        error: 'NOT_FOUND',
        reason: `Master asset '${master_id}' not found`,
      });
    }

    const archiveState = db
      .prepare(
        `
      SELECT is_archived
      FROM master_asset_archive_state
      WHERE master_id = ?
      LIMIT 1
    `,
      )
      .get(master_id) as { is_archived?: number } | undefined;

    if (archiveState?.is_archived === 1) {
      return reply.code(409).send({
        ok: false,
        error: 'MASTER_ARCHIVED',
        reason: 'Archived masters cannot regenerate derivatives',
      });
    }

    const primary = db
      .prepare(
        `
      SELECT mf.*
      FROM master_asset_media mam
      JOIN media_files mf ON mf.file_id = mam.file_id
      WHERE mam.master_id = ?
        AND mam.media_role = 'primary'
        AND COALESCE(mf.is_deprecated, 0) = 0
      ORDER BY mam.created_at DESC
      LIMIT 1
    `,
      )
      .get(master_id) as MediaFileRow | undefined;

    if (!primary) {
      return reply.code(400).send({
        ok: false,
        error: 'NO_PRIMARY_MEDIA',
        reason: 'Primary media is required to regenerate derivatives',
      });
    }

    try {
      const sourceBuffer = await storage.readObjectBuffer({
        objectKey: primary.object_key || null,
        legacyFilePath: primary.file_path || null,
      });

      const sharpLib = loadSharp();
      let usedSharp = false;

      const generatedEntries: Array<{
        file_id: string;
        derivative_kind: DerivativeProfile;
        mime_type: string;
        file_size_bytes: number;
        object_key: string;
        content_hash_sha256: string;
        content_hash_sha512: string;
        file_path: string | null;
        storage_provider: string;
        bucket_name: string;
        storage_etag: string;
        uploaded_at: string;
      }> = [];

      const now = new Date().toISOString();

      for (const profile of requestedProfiles) {
        const generated = await generateDerivativeBuffer({
          sourceBuffer,
          sourceMimeType: primary.mime_type,
          profile,
          sharpLib,
        });

        usedSharp = usedSharp || generated.usedSharp;

        const hashes = computeBufferHashes(generated.buffer);
        const objectKey = storage.buildContentAddressedKey(
          hashes.sha256,
          `${primary.file_id}-${profile}.${generated.extension}`,
          generated.mimeType,
          'derivatives',
        );

        const stored = await storage.putImmutableBuffer({
          objectKey,
          data: generated.buffer,
          expectedSha256: hashes.sha256,
        });

        generatedEntries.push({
          file_id: randomUUID(),
          derivative_kind: profile,
          mime_type: generated.mimeType,
          file_size_bytes: generated.buffer.length,
          object_key: stored.objectKey,
          content_hash_sha256: hashes.sha256,
          content_hash_sha512: hashes.sha512,
          file_path: stored.filePath || null,
          storage_provider: stored.provider,
          bucket_name: stored.bucketName,
          storage_etag: stored.etag,
          uploaded_at: now,
        });
      }

      const applyRegeneration = db.transaction(() => {
        const previousDerivatives = db
          .prepare(
            `
          SELECT mf.file_id, COALESCE(mf.derivative_kind, 'custom') as derivative_kind
          FROM master_asset_media mam
          JOIN media_files mf ON mf.file_id = mam.file_id
          WHERE mam.master_id = ?
            AND mam.media_role = 'derivative'
            AND COALESCE(mf.is_deprecated, 0) = 0
        `,
          )
          .all(master_id) as Array<{ file_id: string; derivative_kind: string }>;

        const replacementByKind = new Map<string, string>();

        for (const entry of generatedEntries) {
          db.prepare(
            `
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
          `,
          ).run(
            entry.file_id,
            `${master_id}-${entry.derivative_kind}.${path.extname(entry.object_key).replace('.', '') || 'bin'}`,
            path.basename(entry.object_key),
            entry.mime_type,
            entry.file_size_bytes,
            entry.file_path,
            entry.uploaded_at,
            entry.storage_provider,
            entry.bucket_name,
            entry.object_key,
            entry.storage_etag,
            entry.content_hash_sha256,
            entry.content_hash_sha512,
            primary.file_id,
            entry.derivative_kind,
            0,
            'regenerable',
            0,
            null,
            null,
            null,
            entry.uploaded_at,
          );

          const attachmentId = randomUUID();
          db.prepare(
            `
            INSERT INTO master_asset_media (
              attachment_id, master_id, file_id, media_role, created_at
            ) VALUES (?, ?, ?, 'derivative', ?)
          `,
          ).run(attachmentId, master_id, entry.file_id, entry.uploaded_at);

          replacementByKind.set(entry.derivative_kind, entry.file_id);
        }

        for (const oldDerivative of previousDerivatives) {
          const replacementFileId = replacementByKind.get(oldDerivative.derivative_kind) || null;
          db.prepare(
            `
            UPDATE media_files
            SET is_deprecated = 1,
                deprecated_at = ?,
                deprecated_by_file_id = ?,
                deprecation_reason = 'regenerated',
                retention_mode = 'regenerable'
            WHERE file_id = ?
          `,
          ).run(now, replacementFileId, oldDerivative.file_id);
        }

        return {
          deprecated_count: previousDerivatives.length,
          generated_count: generatedEntries.length,
        };
      });

      const result = applyRegeneration();

      writeAuditEvent({
        db,
        logger: fastify.log,
        actorPersonId: actor?.actor_person_id || 'system',
        action: 'update',
        objectType: 'master_asset',
        objectId: master_id,
        reasonCode: 'MEDIA_DERIVATIVES_REGENERATED',
        afterSnapshot: {
          master_id,
          source_file_id: primary.file_id,
          profiles: requestedProfiles,
          generated_count: result.generated_count,
          deprecated_count: result.deprecated_count,
          used_sharp: usedSharp,
        },
        ipRef: actor?.ip_ref || request.ip,
        deviceRef:
          actor?.device_ref || readHeaderValue(request.headers as Record<string, unknown>, 'user-agent') || undefined,
      });

      return reply.send({
        ok: true,
        message: 'Derivative regeneration complete',
        data: {
          master_id,
          source_file_id: primary.file_id,
          profiles: requestedProfiles,
          used_sharp: usedSharp,
          generated_count: result.generated_count,
          deprecated_count: result.deprecated_count,
          generated_files: generatedEntries.map((entry) => ({
            file_id: entry.file_id,
            derivative_kind: entry.derivative_kind,
            mime_type: entry.mime_type,
            file_size_bytes: entry.file_size_bytes,
            object_key: entry.object_key,
            content_hash_sha256: entry.content_hash_sha256,
          })),
        },
      });
    } catch (error: any) {
      fastify.log.error({ error: error.message, master_id }, 'Derivative regeneration failed');
      return reply.code(500).send({
        ok: false,
        error: 'DERIVATIVE_REGEN_FAILED',
        reason: 'Failed to regenerate derivatives',
      });
    }
  });

  fastify.get('/ops/media/:file_id', async (request, reply) => {
    const { file_id } = request.params as { file_id: string };

    const mediaFile = db.prepare('SELECT * FROM media_files WHERE file_id = ?').get(file_id) as
      | MediaFileRow
      | undefined;
    if (!mediaFile) {
      return reply.code(404).send({
        ok: false,
        error: 'NOT_FOUND',
        reason: `Media file '${file_id}' not found`,
      });
    }

    // Include CDN info if enabled
    const cdnInfo =
      cdn.isEnabled() && mediaFile.object_key
        ? {
            cdn_enabled: true,
            cdn_provider: cdn.config.provider,
            cdn_domain: cdn.getDomain(),
            cache_category: cdn.categorize({
              objectKey: mediaFile.object_key,
              isImmutable: toBoolean(mediaFile.is_immutable),
              isDerivative: !!mediaFile.derivative_kind,
              mimeType: mediaFile.mime_type,
            }),
          }
        : { cdn_enabled: false, cdn_provider: null, cdn_domain: null, cache_category: null };

    return reply.send({
      ok: true,
      data: {
        ...formatMediaFile(mediaFile),
        cdn: cdnInfo,
      },
    });
  });

  fastify.get('/ops/media/:file_id/download', async (request, reply) => {
    const actor = readActor(request);
    const { file_id } = request.params as { file_id: string };

    const mediaFile = db.prepare('SELECT * FROM media_files WHERE file_id = ?').get(file_id) as
      | MediaFileRow
      | undefined;

    if (!mediaFile) {
      return reply.code(404).send({
        ok: false,
        error: 'NOT_FOUND',
        reason: `Media file '${file_id}' not found`,
      });
    }

    try {
      const file = await storage.readObjectStream({
        objectKey: mediaFile.object_key || null,
        legacyFilePath: mediaFile.file_path || null,
      });

      writeAuditEvent({
        db,
        logger: fastify.log,
        actorPersonId: actor?.actor_person_id || 'system',
        action: 'enforce',
        objectType: 'media_file',
        objectId: mediaFile.file_id,
        reasonCode: 'MEDIA_OPS_DOWNLOAD',
        note: 'Authenticated media download',
        afterSnapshot: {
          file_id: mediaFile.file_id,
          object_key: mediaFile.object_key || null,
          content_hash_sha256: mediaFile.content_hash_sha256 || null,
        },
        ipRef: actor?.ip_ref || request.ip,
        deviceRef:
          actor?.device_ref || readHeaderValue(request.headers as Record<string, unknown>, 'user-agent') || undefined,
      });

      reply.type(mediaFile.mime_type);
      reply.header('Content-Length', String(file.sizeBytes));
      applyCdnCacheHeaders(reply, 'uncacheable');
      reply.header('Content-Disposition', `attachment; filename="${sanitizeFilename(mediaFile.original_filename)}"`);
      return reply.send(file.stream);
    } catch (error: any) {
      fastify.log.warn({ error: error.message, file_id }, 'Media file not found');
      return reply.code(404).send({
        ok: false,
        error: 'FILE_NOT_FOUND',
        reason: 'Media file not found or inaccessible',
      });
    }
  });

  fastify.post('/ops/media/:file_id/signed-url', async (request, reply) => {
    const actor = readActor(request);
    const { file_id } = request.params as { file_id: string };
    const body = readBody(request);

    const mediaFile = db.prepare('SELECT * FROM media_files WHERE file_id = ?').get(file_id) as
      | MediaFileRow
      | undefined;
    if (!mediaFile) {
      return reply.code(404).send({
        ok: false,
        error: 'NOT_FOUND',
        reason: `Media file '${file_id}' not found`,
      });
    }

    if (toBoolean(mediaFile.is_deprecated)) {
      return reply.code(410).send({
        ok: false,
        error: 'MEDIA_DEPRECATED',
        reason: 'Media file is deprecated and cannot receive new signed URLs',
      });
    }

    const requestedExpiry =
      typeof body.expires_in_seconds === 'number'
        ? body.expires_in_seconds
        : typeof body.expires_in_seconds === 'string'
          ? Number(body.expires_in_seconds)
          : 300;

    const disposition = normalizeDisposition(body.disposition);

    const signed = signing.issueToken({
      fileId: mediaFile.file_id,
      objectKey: publicObjectClaim(mediaFile),
      disposition,
      expiresInSeconds: Number.isFinite(requestedExpiry) ? requestedExpiry : 300,
    });

    const url = `/v1/public/media/${encodeURIComponent(mediaFile.file_id)}?token=${encodeURIComponent(signed.token)}`;

    // Generate CDN URL if CDN is enabled and object key exists
    let cdnUrl: string | null = null;
    let cdnExpiresAt: string | undefined;
    if (cdn.isEnabled() && mediaFile.object_key) {
      const cdnResult = cdn.buildUrl({
        objectKey: mediaFile.object_key,
        isImmutable: toBoolean(mediaFile.is_immutable),
        disposition,
        filename: mediaFile.original_filename,
        expiresInSeconds: Number.isFinite(requestedExpiry) ? requestedExpiry : 300,
      });
      cdnUrl = cdnResult.url;
      cdnExpiresAt = cdnResult.expiresAt;
    }

    writeAuditEvent({
      db,
      logger: fastify.log,
      actorPersonId: actor?.actor_person_id || 'system',
      action: 'issue',
      objectType: 'media_file',
      objectId: mediaFile.file_id,
      reasonCode: 'MEDIA_SIGNED_URL_ISSUED',
      afterSnapshot: {
        file_id: mediaFile.file_id,
        expires_at: signed.expiresAt,
        disposition,
        object_key: mediaFile.object_key || null,
        cdn_url: cdnUrl || undefined,
      },
      ipRef: actor?.ip_ref || request.ip,
      deviceRef:
        actor?.device_ref || readHeaderValue(request.headers as Record<string, unknown>, 'user-agent') || undefined,
    });

    return reply.send({
      ok: true,
      data: {
        file_id: mediaFile.file_id,
        signed_url: url,
        cdn_url: cdnUrl,
        cdn_provider: cdn.isEnabled() ? cdn.config.provider : null,
        disposition,
        expires_at: signed.expiresAt,
        cdn_expires_at: cdnExpiresAt || null,
        expires_in_seconds: signed.expiresInSeconds,
      },
    });
  });

  fastify.get('/public/media/:file_id', async (request, reply) => {
    const { file_id } = request.params as { file_id: string };
    const { token } = request.query as { token?: string };

    if (!token || typeof token !== 'string') {
      return reply.code(401).send({
        ok: false,
        error: 'TOKEN_REQUIRED',
        reason: 'Signed media token is required',
      });
    }

    const verified = signing.verifyToken(token);
    if (!verified) {
      return reply.code(401).send({
        ok: false,
        error: 'INVALID_TOKEN',
        reason: 'Signed media token is invalid or expired',
      });
    }

    if (verified.file_id !== file_id) {
      return reply.code(403).send({
        ok: false,
        error: 'TOKEN_SCOPE_MISMATCH',
        reason: 'Signed token does not match requested file',
      });
    }

    const mediaFile = db.prepare('SELECT * FROM media_files WHERE file_id = ?').get(file_id) as
      | MediaFileRow
      | undefined;
    if (!mediaFile) {
      return reply.code(404).send({
        ok: false,
        error: 'NOT_FOUND',
        reason: 'Media file not found',
      });
    }

    if (toBoolean(mediaFile.is_deprecated)) {
      return reply.code(410).send({
        ok: false,
        error: 'MEDIA_DEPRECATED',
        reason: 'Media file has been deprecated',
      });
    }

    if (!claimMatchesFile(mediaFile, verified.object_key)) {
      return reply.code(403).send({
        ok: false,
        error: 'TOKEN_OBJECT_MISMATCH',
        reason: 'Signed token object key does not match file record',
      });
    }

    try {
      const file = await storage.readObjectStream({
        objectKey: mediaFile.object_key || null,
        legacyFilePath: mediaFile.file_path || null,
      });

      writeAuditEvent({
        db,
        logger: fastify.log,
        actorPersonId: 'system',
        action: 'enforce',
        objectType: 'media_file',
        objectId: mediaFile.file_id,
        reasonCode: 'MEDIA_SIGNED_ACCESS',
        note: 'Signed URL media access',
        afterSnapshot: {
          file_id: mediaFile.file_id,
          object_key: mediaFile.object_key || null,
          content_hash_sha256: mediaFile.content_hash_sha256 || null,
        },
        ipRef: request.ip,
        deviceRef: readHeaderValue(request.headers as Record<string, unknown>, 'user-agent') || undefined,
      });

      const disposition = verified.disposition === 'attachment' ? 'attachment' : 'inline';

      // Determine cache category based on file properties
      const cacheCategory = cdn.categorize({
        objectKey: mediaFile.object_key,
        isImmutable: toBoolean(mediaFile.is_immutable),
        isDerivative: !!mediaFile.derivative_kind,
        isSigned: true,
        mimeType: mediaFile.mime_type,
      });

      const etag = computeMediaEtag({
        sha256: mediaFile.content_hash_sha256,
        objectKey: mediaFile.object_key,
        sizeBytes: file.sizeBytes,
      });

      reply.type(mediaFile.mime_type);
      reply.header('Content-Length', String(file.sizeBytes));
      applyCdnCacheHeaders(reply, cacheCategory, etag);
      reply.header(
        'Content-Disposition',
        `${disposition}; filename="${sanitizeFilename(mediaFile.original_filename)}"`,
      );
      return reply.send(file.stream);
    } catch (error: any) {
      fastify.log.warn({ error: error.message }, 'Public media file not found');
      return reply.code(404).send({
        ok: false,
        error: 'FILE_NOT_FOUND',
        reason: 'Media file not found or inaccessible',
      });
    }
  });
};

export default mediaRoutes;
