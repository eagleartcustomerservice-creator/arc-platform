import { FastifyPluginAsync } from 'fastify';
import { createHash, randomUUID } from 'crypto';
import ObjectStorageService, { computeBufferHashes } from '../services/objectStorage.js';
import { Actor } from '../auth/token.js';

function readActor(request: any): Actor | null {
  const actor = request.actor as Actor | undefined;
  return actor || null;
}

function readHeaderValue(headers: Record<string, unknown>, name: string): string | null {
  const raw = headers[name.toLowerCase()] ?? headers[name];
  if (typeof raw === 'string' && raw.trim().length > 0) return raw.trim();
  if (Array.isArray(raw) && typeof raw[0] === 'string' && raw[0].trim().length > 0) return raw[0].trim();
  return null;
}

function writeAuditEvent(params: {
  db: any;
  logger: any;
  actorPersonId: string;
  action: 'update' | 'archive';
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
        event_id, timestamp, actor_person_id, action,
        object_type, object_id, reason_code, note,
        before_snapshot_json, after_snapshot_json,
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
    params.logger.error({ error: error.message }, 'Failed to write archive audit event');
  }
}

function readBody(request: any): Record<string, any> {
  if (!request.body || typeof request.body !== 'object' || Array.isArray(request.body)) {
    return {};
  }
  return request.body as Record<string, any>;
}

const archiveRoutes: FastifyPluginAsync = async (fastify) => {
  const db = (fastify as any).db;
  const storage = ObjectStorageService.fromEnv();

  fastify.post('/ops/master-assets/:master_id/calculate-fingerprint', async (request, reply) => {
    const actor = readActor(request);
    const { master_id } = request.params as { master_id: string };

    const master = db.prepare('SELECT * FROM master_assets WHERE master_id = ?').get(master_id);
    if (!master) {
      return reply.code(404).send({
        ok: false,
        error: 'NOT_FOUND',
        reason: `Master asset '${master_id}' not found`,
      });
    }

    if (!master.is_certified) {
      return reply.code(400).send({
        ok: false,
        error: 'NOT_CERTIFIED',
        reason: 'Master asset must be certified before fingerprinting',
      });
    }

    const archiveState = db
      .prepare(
        `
      SELECT *
      FROM master_asset_archive_state
      WHERE master_id = ?
      LIMIT 1
    `,
      )
      .get(master_id) as any;

    if (archiveState && archiveState.is_archived === 1) {
      return reply.code(409).send({
        ok: false,
        error: 'ALREADY_ARCHIVED',
        reason: 'Archived master fingerprint is immutable',
      });
    }

    const fingerprintSource = db
      .prepare(
        `
      SELECT mf.*, mam.media_role
      FROM master_asset_media mam
      JOIN media_files mf ON mam.file_id = mf.file_id
      WHERE mam.master_id = ?
        AND mam.media_role IN ('primary', 'proof')
        AND COALESCE(mf.is_deprecated, 0) = 0
      ORDER BY CASE mam.media_role WHEN 'primary' THEN 0 ELSE 1 END, mam.created_at DESC
      LIMIT 1
    `,
      )
      .get(master_id) as any;

    if (!fingerprintSource) {
      return reply.code(400).send({
        ok: false,
        error: 'NO_MEDIA',
        reason: 'No primary/proof media attached to master asset',
      });
    }

    const previousSha256 =
      typeof fingerprintSource.content_hash_sha256 === 'string' ? fingerprintSource.content_hash_sha256 : '';

    let contentHashSha256 = '';
    let contentHashSha512 = '';

    try {
      const buffer = await storage.readObjectBuffer({
        objectKey: fingerprintSource.object_key || null,
        legacyFilePath: fingerprintSource.file_path || null,
      });
      const hashes = computeBufferHashes(buffer);
      contentHashSha256 = hashes.sha256;
      contentHashSha512 = hashes.sha512;
    } catch (error: any) {
      return reply.code(500).send({
        ok: false,
        error: 'FINGERPRINT_SOURCE_UNREADABLE',
        reason: 'Unable to read fingerprint source file',
      });
    }

    if (previousSha256 && previousSha256 !== contentHashSha256) {
      return reply.code(409).send({
        ok: false,
        error: 'MEDIA_INTEGRITY_MISMATCH',
        reason: 'Stored media hash does not match source content',
      });
    }

    db.prepare(
      `
      UPDATE media_files
      SET content_hash_sha256 = ?,
          content_hash_sha512 = ?,
          is_immutable = 1,
          retention_mode = 'immutable',
          last_verified_at = ?
      WHERE file_id = ?
    `,
    ).run(contentHashSha256, contentHashSha512, new Date().toISOString(), fingerprintSource.file_id);

    const now = new Date().toISOString();

    db.prepare(
      `
      INSERT INTO master_asset_archive_state (
        master_id, content_fingerprint, fingerprint_calculated_at,
        fingerprint_source_file_id, is_archived, archived_at, archive_notes, updated_at
      ) VALUES (?, ?, ?, ?, 0, NULL, NULL, ?)
      ON CONFLICT(master_id) DO UPDATE SET
        content_fingerprint = excluded.content_fingerprint,
        fingerprint_calculated_at = excluded.fingerprint_calculated_at,
        fingerprint_source_file_id = excluded.fingerprint_source_file_id,
        updated_at = excluded.updated_at
    `,
    ).run(master_id, contentHashSha256, now, fingerprintSource.file_id, now);

    writeAuditEvent({
      db,
      logger: fastify.log,
      actorPersonId: actor?.actor_person_id || 'system',
      action: 'update',
      objectType: 'master_asset',
      objectId: master_id,
      reasonCode: 'ARCHIVE_FINGERPRINT_CALCULATED',
      afterSnapshot: {
        master_id,
        fingerprint_source_file_id: fingerprintSource.file_id,
        content_fingerprint: contentHashSha256,
      },
      ipRef: actor?.ip_ref || request.ip,
      deviceRef:
        actor?.device_ref || readHeaderValue(request.headers as Record<string, unknown>, 'user-agent') || undefined,
    });

    fastify.log.info(
      {
        master_id,
        content_fingerprint: contentHashSha256,
        source_file_id: fingerprintSource.file_id,
      },
      'Content fingerprint calculated from immutable media source',
    );

    return reply.send({
      ok: true,
      message: 'Content fingerprint calculated',
      data: {
        master_id,
        content_fingerprint: contentHashSha256,
        source_file_id: fingerprintSource.file_id,
        calculated_at: now,
      },
    });
  });

  fastify.post('/ops/master-assets/:master_id/archive', async (request, reply) => {
    const actor = readActor(request);
    const { master_id } = request.params as { master_id: string };
    const body = readBody(request);
    const notes = typeof body.notes === 'string' ? body.notes.trim() : '';

    const master = db.prepare('SELECT * FROM master_assets WHERE master_id = ?').get(master_id);
    if (!master) {
      return reply.code(404).send({
        ok: false,
        error: 'NOT_FOUND',
        reason: `Master asset '${master_id}' not found`,
      });
    }

    if (!master.is_certified) {
      return reply.code(400).send({
        ok: false,
        error: 'NOT_CERTIFIED',
        reason: 'Master asset must be certified before archiving',
      });
    }

    const archiveState = db
      .prepare(
        `
      SELECT *
      FROM master_asset_archive_state
      WHERE master_id = ?
      LIMIT 1
    `,
      )
      .get(master_id) as any;

    if (!archiveState || !archiveState.content_fingerprint) {
      return reply.code(400).send({
        ok: false,
        error: 'NO_FINGERPRINT',
        reason: 'Content fingerprint must be calculated before archiving',
      });
    }

    if (archiveState.is_archived === 1) {
      return reply.code(400).send({
        ok: false,
        error: 'ALREADY_ARCHIVED',
        reason: 'Master asset is already archived',
      });
    }

    const now = new Date().toISOString();

    const applyArchive = db.transaction(() => {
      db.prepare(
        `
        UPDATE master_asset_archive_state
        SET is_archived = 1,
            archived_at = ?,
            archive_notes = ?,
            updated_at = ?
        WHERE master_id = ?
      `,
      ).run(now, notes || null, now, master_id);

      db.prepare(
        `
        UPDATE master_assets
        SET archived_at = ?,
            state = CASE WHEN state != 'archived' THEN 'archived' ELSE state END,
            lifecycle_phase = CASE WHEN lifecycle_phase != 'archived' THEN 'archived' ELSE lifecycle_phase END,
            updated_at = ?
        WHERE master_id = ?
      `,
      ).run(now, now, master_id);

      db.prepare(
        `
        UPDATE media_files
        SET is_immutable = 1,
            retention_mode = 'immutable',
            last_verified_at = COALESCE(last_verified_at, ?)
        WHERE file_id IN (
          SELECT file_id
          FROM master_asset_media
          WHERE master_id = ?
            AND media_role IN ('primary', 'proof')
        )
      `,
      ).run(now, master_id);
    });

    applyArchive();

    writeAuditEvent({
      db,
      logger: fastify.log,
      actorPersonId: actor?.actor_person_id || 'system',
      action: 'archive',
      objectType: 'master_asset',
      objectId: master_id,
      reasonCode: 'ARCHIVAL_COMPLETE',
      note: notes || 'Master asset archived and locked',
      beforeSnapshot: {
        is_archived: archiveState.is_archived,
        archived_at: archiveState.archived_at,
        content_fingerprint: archiveState.content_fingerprint,
      },
      afterSnapshot: {
        is_archived: 1,
        archived_at: now,
        content_fingerprint: archiveState.content_fingerprint,
      },
      ipRef: actor?.ip_ref || request.ip,
      deviceRef:
        actor?.device_ref || readHeaderValue(request.headers as Record<string, unknown>, 'user-agent') || undefined,
    });

    fastify.log.info(
      {
        master_id,
        content_fingerprint: archiveState.content_fingerprint,
      },
      'Master asset archived and lock enforced',
    );

    return reply.send({
      ok: true,
      message: 'Master asset archived and locked',
      data: {
        master_id,
        archived_at: now,
        content_fingerprint: archiveState.content_fingerprint,
      },
    });
  });

  fastify.get('/ops/master-assets/:master_id/archive-status', async (request, reply) => {
    const { master_id } = request.params as { master_id: string };

    const row = db
      .prepare(
        `
      SELECT
        m.master_id,
        m.is_certified,
        a.is_archived,
        a.content_fingerprint,
        a.fingerprint_calculated_at,
        a.fingerprint_source_file_id,
        a.archived_at,
        a.archive_notes
      FROM master_assets m
      LEFT JOIN master_asset_archive_state a ON a.master_id = m.master_id
      WHERE m.master_id = ?
    `,
      )
      .get(master_id) as any;

    if (!row) {
      return reply.code(404).send({
        ok: false,
        error: 'NOT_FOUND',
        reason: `Master asset '${master_id}' not found`,
      });
    }

    const provenanceEvents = db
      .prepare(
        `
      SELECT *
      FROM audit_events
      WHERE object_type = 'master_asset'
        AND object_id = ?
        AND action IN ('update', 'archive', 'lock', 'enforce')
      ORDER BY timestamp DESC
      LIMIT 100
    `,
      )
      .all(master_id);

    return reply.send({
      ok: true,
      data: {
        master_id: row.master_id,
        is_certified: row.is_certified === 1,
        is_archived: row.is_archived === 1,
        has_fingerprint: Boolean(row.content_fingerprint),
        content_fingerprint: row.content_fingerprint || null,
        fingerprint_calculated_at: row.fingerprint_calculated_at || null,
        fingerprint_source_file_id: row.fingerprint_source_file_id || null,
        archived_at: row.archived_at || null,
        archive_notes: row.archive_notes || null,
        provenance_events: provenanceEvents,
        locked: row.is_archived === 1,
      },
    });
  });

  fastify.get('/ops/master-assets/archived', async (request, reply) => {
    const query = request.query as any;
    const limitRaw = parseInt(query.limit || '50', 10);
    const offsetRaw = parseInt(query.offset || '0', 10);

    const limit = Math.max(1, Math.min(200, Number.isFinite(limitRaw) ? limitRaw : 50));
    const offset = Math.max(0, Number.isFinite(offsetRaw) ? offsetRaw : 0);

    const archivedMasters = db
      .prepare(
        `
      SELECT
        m.master_id,
        m.title,
        m.creator_person_id,
        p.full_name as creator_name,
        a.content_fingerprint,
        a.archived_at,
        COUNT(DISTINCT t.token_id) as token_count
      FROM master_asset_archive_state a
      JOIN master_assets m ON m.master_id = a.master_id
      LEFT JOIN people p ON m.creator_person_id = p.person_id
      LEFT JOIN tokens t ON m.master_id = t.master_id
      WHERE a.is_archived = 1
      GROUP BY m.master_id
      ORDER BY a.archived_at DESC
      LIMIT ? OFFSET ?
    `,
      )
      .all(limit, offset);

    const totalCount = db
      .prepare(
        `
      SELECT COUNT(*) as total
      FROM master_asset_archive_state
      WHERE is_archived = 1
    `,
      )
      .get() as { total: number };

    return reply.send({
      ok: true,
      data: {
        archived_masters: archivedMasters,
        pagination: {
          limit,
          offset,
          total: totalCount.total,
          has_more: offset + limit < totalCount.total,
        },
      },
    });
  });
};

export default archiveRoutes;
