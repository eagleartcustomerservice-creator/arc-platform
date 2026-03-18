import { FastifyPluginAsync } from 'fastify';
import { randomUUID, createHash } from 'crypto';
import { executeMutation, getMutationContext } from '../services/mutationGate.js';
import { createMasterAssetSchema, certifyMasterAssetSchema } from '../schemas/index.js';
import { assertCapturePrereqsForCertification } from '../services/capturePrereqs.js';
import SearchService from '../services/search.js';
import { EventEmitter, EventTypes } from '../services/eventEmitter.js';
import {
  emitArtworkCreated,
  emitArtworkPublished,
  emitCertificationApproved,
} from '../services/eventEmissionHelper.js';
import { SystemEvents } from '../core/events/systemEvents.js';

const masterAssetsRoutes: FastifyPluginAsync = async (fastify) => {
  // POST /ops/master-assets - Create a new master asset
  fastify.post('/ops/master-assets', { schema: { body: createMasterAssetSchema } }, async (request, reply) => {
    const ctx = getMutationContext(request, reply);
    const _body = request.body as any;

    return executeMutation(
      ctx,
      {
        requiredScopes: ['asset:create', 'admin'],
        schema: createMasterAssetSchema,
        objectType: 'master_asset',
      },
      async (validatedData: any) => {
        const db = ctx.db;
        const now = new Date().toISOString();

        // Set defaults
        const masterData = {
          master_id: validatedData.master_id,
          asset_id: validatedData.asset_id || null,
          title: validatedData.title,
          creator_person_id: validatedData.creator_person_id,
          era_id: validatedData.era_id,
          asset_kind: validatedData.asset_kind,
          resolution: validatedData.resolution || null,
          capture_date: validatedData.capture_date || now,
          state: validatedData.state || 'captured',
          lifecycle_phase: validatedData.lifecycle_phase || 'active_circulation',
          fingerprint_hash: createHash('sha256')
            .update(
              JSON.stringify({
                title: validatedData.title,
                creator_person_id: validatedData.creator_person_id,
                asset_kind: validatedData.asset_kind || 'unknown',
                created_at: now,
              }),
            )
            .digest('hex'),
          asset_digest: null,
          certification_id: null,
          color_managed: 0,
          is_certified: 0,
          optical_precision_level: null,
          artist_name: validatedData.artist_name || null,
          original_width_in: validatedData.original_width_in ?? null,
          original_height_in: validatedData.original_height_in ?? null,
          created_at: now,
          updated_at: now,
        };

        // Verify creator exists
        const creator = db
          .prepare('SELECT person_id FROM people WHERE person_id = ?')
          .get(masterData.creator_person_id);

        if (!creator) {
          throw new Error(`Creator person_id '${masterData.creator_person_id}' does not exist`);
        }

        // Verify era exists and is active
        const era = db.prepare('SELECT era_id, status FROM eras WHERE era_id = ?').get(masterData.era_id);

        if (!era) {
          throw new Error(`Era '${masterData.era_id}' does not exist`);
        }

        if (era.status !== 'active') {
          throw new Error(`Era '${masterData.era_id}' is not active (status: ${era.status})`);
        }

        // Insert master asset
        const stmt = db.prepare(`
          INSERT INTO master_assets (
            master_id, asset_id, title, creator_person_id, era_id, asset_kind,
            resolution, capture_date, state, lifecycle_phase, fingerprint_hash,
            asset_digest, certification_id, color_managed, is_certified,
            optical_precision_level, artist_name, original_width_in, original_height_in,
            created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `);

        stmt.run(
          masterData.master_id,
          masterData.asset_id,
          masterData.title,
          masterData.creator_person_id,
          masterData.era_id,
          masterData.asset_kind,
          masterData.resolution,
          masterData.capture_date,
          masterData.state,
          masterData.lifecycle_phase,
          masterData.fingerprint_hash,
          masterData.asset_digest,
          masterData.certification_id,
          masterData.color_managed,
          masterData.is_certified,
          masterData.optical_precision_level,
          masterData.artist_name,
          masterData.original_width_in,
          masterData.original_height_in,
          masterData.created_at,
          masterData.updated_at,
        );

        // Best-effort: keep public search index in sync
        try {
          const searchService = new SearchService(db);
          searchService.indexMasterAsset(masterData.master_id);
        } catch (error: any) {
          ctx.logger.warn(
            { master_id: masterData.master_id, error: error?.message ?? String(error) },
            'Failed to update search index after master asset creation',
          );
        }

        // Emit domain event
        try {
          const emitter = new EventEmitter(db, ctx.logger);
          await emitter.emit(
            EventTypes.ASSET_CREATED,
            'master_asset',
            masterData.master_id,
            { title: masterData.title, asset_kind: masterData.asset_kind, state: masterData.state },
            { actorId: masterData.creator_person_id, actorType: 'person' },
          );
        } catch (_) {
          /* best-effort */
        }

        // Publish to ARC Event Bus (Cortex + subscriber visibility)
        try {
          const bus = (fastify as any).eventBus;
          if (bus) {
            await bus.publish({
              type: SystemEvents.ASSET_UPLOADED,
              payload: {
                masterId: masterData.master_id,
                title: masterData.title,
                assetKind: masterData.asset_kind,
                creatorPersonId: masterData.creator_person_id,
              },
              timestamp: Date.now(),
              source: 'masterAssets',
            });
          }
        } catch (_) {
          /* best-effort — never block asset creation */
        }

        // Emit artwork created event to Data Lake
        try {
          await emitArtworkCreated(fastify, request, {
            artwork_id: masterData.master_id,
            artist_person_id: masterData.creator_person_id,
            title: masterData.title,
            medium: masterData.asset_kind || 'digital',
            price_usd: 0, // Price not set at creation time
            visibility: masterData.state === 'published' ? 'public' : 'private',
          });
        } catch (eventError: any) {
          ctx.logger.warn({ error: eventError.message }, 'Failed to emit artwork created event');
        }

        ctx.logger.info(
          {
            master_id: masterData.master_id,
            creator: masterData.creator_person_id,
            asset_kind: masterData.asset_kind,
          },
          'Master asset created',
        );

        return {
          objectId: masterData.master_id,
          action: 'create',
          afterSnapshot: masterData,
        };
      },
    );
  });

  // PATCH /ops/master-assets/:master_id/certify - Certify a master asset
  fastify.patch(
    '/ops/master-assets/:master_id/certify',
    { schema: { body: certifyMasterAssetSchema } },
    async (request, reply) => {
      const ctx = getMutationContext(request, reply);
      const { master_id } = request.params as { master_id: string };

      return executeMutation(
        ctx,
        {
          requiredScopes: ['asset:certify', 'admin'],
          schema: certifyMasterAssetSchema,
          objectType: 'master_asset',
        },
        async (validatedData: any) => {
          const db = ctx.db;
          const now = new Date().toISOString();

          // Get current state
          const current = db
            .prepare(
              `
          SELECT * FROM master_assets WHERE master_id = ?
        `,
            )
            .get(master_id);

          if (!current) {
            throw new Error(`Master asset '${master_id}' not found`);
          }

          if (current.is_certified) {
            throw new Error(`Master asset '${master_id}' is already certified`);
          }

          // Enforce CAPTURE-01 prerequisites: approved session + QC passed + files exist
          assertCapturePrereqsForCertification(db, master_id);

          // Update certification fields
          const updateStmt = db.prepare(`
          UPDATE master_assets
          SET 
            certification_id = ?,
            asset_digest = ?,
            color_managed = ?,
            optical_precision_level = ?,
            is_certified = 1,
            state = ?,
            fingerprint_hash = ?,
            updated_at = ?
          WHERE master_id = ?
        `);

          updateStmt.run(
            validatedData.certification_id,
            validatedData.asset_digest,
            validatedData.color_managed ? 1 : 0,
            validatedData.optical_precision_level || 3, // Default to level 3
            validatedData.state || 'mastered',
            validatedData.asset_digest, // Use content hash as fingerprint
            now,
            master_id,
          );

          // Get updated state
          const updated = db
            .prepare(
              `
          SELECT * FROM master_assets WHERE master_id = ?
        `,
            )
            .get(master_id);

          // Re-index for search (is_certified changed)
          try {
            const searchService = new SearchService(db);
            searchService.indexMasterAsset(master_id);
          } catch (error: any) {
            ctx.logger.warn(
              { master_id, error: error?.message ?? String(error) },
              'Failed to update search index after certification',
            );
          }

          // Emit domain event
          try {
            const emitter = new EventEmitter(db, ctx.logger);
            await emitter.emit(
              EventTypes.ASSET_CERTIFIED,
              'master_asset',
              master_id,
              {
                certification_id: validatedData.certification_id,
                optical_precision_level: validatedData.optical_precision_level || 3,
                state: validatedData.state || 'mastered',
              },
              { actorId: ctx.actor.actor_person_id, actorType: 'person' },
            );
          } catch (_) {
            /* best-effort */
          }

          ctx.logger.info(
            {
              master_id,
              certification_id: validatedData.certification_id,
              optical_precision_level: validatedData.optical_precision_level,
            },
            'Master asset certified',
          );

          // Emit certification approved event
          try {
            await emitCertificationApproved(fastify, request, {
              certification_id: validatedData.certification_id,
              artwork_id: master_id,
              artist_person_id: current.creator_person_id,
              approved_by: ctx.actor.actor_person_id,
              certificate_url: undefined, // Certificate URL not tracked in current schema
            });
          } catch (eventError: any) {
            ctx.logger.warn({ error: eventError.message }, 'Failed to emit certification approved event');
          }

          return {
            objectId: master_id,
            action: 'update',
            beforeSnapshot: current,
            afterSnapshot: updated,
          };
        },
      );
    },
  );

  // GET /ops/master-assets/:master_id - Get a single master asset
  fastify.get('/ops/master-assets/:master_id', async (request, reply) => {
    const { master_id } = request.params as { master_id: string };
    const db = (fastify as any).db;

    const asset = db
      .prepare(
        `
      SELECT 
        ma.*,
        p.full_name as creator_name,
        p.identity_type as creator_type,
        (
          SELECT mf.object_key
          FROM master_asset_media mam
          JOIN media_files mf ON mf.file_id = mam.file_id
          WHERE mam.master_id = ma.master_id
            AND mam.media_role = 'primary'
            AND COALESCE(mf.is_deprecated, 0) = 0
          ORDER BY mam.created_at DESC
          LIMIT 1
        ) as primary_object_key,
        (
          SELECT mf.content_hash_sha256
          FROM master_asset_media mam
          JOIN media_files mf ON mf.file_id = mam.file_id
          WHERE mam.master_id = ma.master_id
            AND mam.media_role = 'primary'
            AND COALESCE(mf.is_deprecated, 0) = 0
          ORDER BY mam.created_at DESC
          LIMIT 1
        ) as primary_content_hash_sha256,
        (
          SELECT mf.mime_type
          FROM master_asset_media mam
          JOIN media_files mf ON mf.file_id = mam.file_id
          WHERE mam.master_id = ma.master_id
            AND mam.media_role = 'primary'
            AND COALESCE(mf.is_deprecated, 0) = 0
          ORDER BY mam.created_at DESC
          LIMIT 1
        ) as primary_mime_type
      FROM master_assets ma
      LEFT JOIN people p ON ma.creator_person_id = p.person_id
      WHERE ma.master_id = ?
    `,
      )
      .get(master_id);

    if (!asset) {
      return reply.code(404).send({
        ok: false,
        error: 'NOT_FOUND',
        reason: `Master asset '${master_id}' not found`,
      });
    }

    // Get token count for this asset
    const tokenCount = db
      .prepare(
        `
      SELECT COUNT(*) as count FROM tokens WHERE master_id = ?
    `,
      )
      .get(master_id);

    return reply.send({
      ok: true,
      data: {
        ...asset,
        token_count: tokenCount.count,
      },
    });
  });

  // GET /ops/master-assets - List master assets with pagination and filters
  fastify.get('/ops/master-assets', async (request, reply) => {
    const query = request.query as any;
    const db = (fastify as any).db;

    const limit = Math.min(parseInt(query.limit) || 50, 100);
    const offset = parseInt(query.offset) || 0;
    const creator = query.creator_person_id;
    const state = query.state;
    const certified = query.certified;
    const search = query.search;

    let sql = `
      SELECT 
        ma.*,
        p.full_name as creator_name,
        p.identity_type as creator_type,
        (SELECT COUNT(*) FROM tokens t WHERE t.master_id = ma.master_id) as token_count
      FROM master_assets ma
      LEFT JOIN people p ON ma.creator_person_id = p.person_id
      WHERE 1=1
    `;

    const params: any[] = [];

    if (creator) {
      sql += ' AND ma.creator_person_id = ?';
      params.push(creator);
    }

    if (state) {
      sql += ' AND ma.state = ?';
      params.push(state);
    }

    if (certified !== undefined) {
      sql += ' AND ma.is_certified = ?';
      params.push(certified === 'true' ? 1 : 0);
    }

    if (search) {
      sql += ' AND (ma.title LIKE ? OR ma.master_id LIKE ?)';
      params.push(`%${search}%`, `%${search}%`);
    }

    // Get total count
    const countResult = db.prepare(`SELECT COUNT(*) as total FROM (${sql}) AS sub`).get(...params);
    const total = countResult.total;

    // Add pagination
    sql += ' ORDER BY ma.created_at DESC LIMIT ? OFFSET ?';
    params.push(limit, offset);

    const assets = db.prepare(sql).all(...params);

    return reply.send({
      ok: true,
      data: assets,
      pagination: {
        total,
        limit,
        offset,
        has_more: offset + assets.length < total,
      },
    });
  });

  // PATCH /ops/master-assets/:master_id/activate - Activate a master asset
  fastify.patch('/ops/master-assets/:master_id/activate', async (request, reply) => {
    const ctx = getMutationContext(request, reply);
    const { master_id } = request.params as { master_id: string };
    const body = request.body as any;

    return executeMutation(
      ctx,
      {
        requiredScopes: ['asset:activate', 'admin'],
        objectType: 'master_asset',
      },
      async (_validatedData: any) => {
        const db = ctx.db;
        const now = new Date().toISOString();

        // Get current state
        const current = db.prepare('SELECT * FROM master_assets WHERE master_id = ?').get(master_id);

        if (!current) {
          throw new Error(`Master asset '${master_id}' not found`);
        }

        // Validate state transition: mastered -> activated
        if (current.state !== 'mastered') {
          throw new Error(`Cannot activate asset in state '${current.state}'. Must be 'mastered'.`);
        }

        if (!current.is_certified) {
          throw new Error('Asset must be certified before activation');
        }

        // Update state
        const updateStmt = db.prepare(`
          UPDATE master_assets
          SET state = 'activated', 
              activated_at = ?,
              activated_by_person_id = ?,
              updated_at = ?
          WHERE master_id = ?
        `);

        updateStmt.run(now, ctx.actor.actor_person_id, now, master_id);

        // Log lifecycle transition
        const transitionId = randomUUID();
        db.prepare(
          `
          INSERT INTO lifecycle_transitions 
          (transition_id, master_id, from_state, to_state, actor_person_id, transition_reason, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?)
        `,
        ).run(
          transitionId,
          master_id,
          current.state,
          'activated',
          ctx.actor.actor_person_id,
          body.reason || 'activation',
          now,
        );

        const updated = db.prepare('SELECT * FROM master_assets WHERE master_id = ?').get(master_id);

        ctx.logger.info({ master_id, from_state: current.state, to_state: 'activated' }, 'Asset activated');

        return {
          objectId: master_id,
          action: 'transition',
          beforeSnapshot: current,
          afterSnapshot: updated,
        };
      },
    );
  });

  // PATCH /ops/master-assets/:master_id/distribute - Distribute a master asset
  fastify.patch('/ops/master-assets/:master_id/distribute', async (request, reply) => {
    const ctx = getMutationContext(request, reply);
    const { master_id } = request.params as { master_id: string };
    const body = request.body as any;

    return executeMutation(
      ctx,
      {
        requiredScopes: ['asset:distribute', 'admin'],
        objectType: 'master_asset',
      },
      async (_validatedData: any) => {
        const db = ctx.db;
        const now = new Date().toISOString();

        const current = db.prepare('SELECT * FROM master_assets WHERE master_id = ?').get(master_id);

        if (!current) {
          throw new Error(`Master asset '${master_id}' not found`);
        }

        // Validate state transition: activated -> distributed
        if (current.state !== 'activated') {
          throw new Error(`Cannot distribute asset in state '${current.state}'. Must be 'activated'.`);
        }

        // Check that at least one token exists
        const tokenCount = db.prepare('SELECT COUNT(*) as count FROM tokens WHERE master_id = ?').get(master_id);

        if (tokenCount.count === 0) {
          throw new Error('Asset must have at least one token before distribution');
        }

        // Update state
        db.prepare(
          `
          UPDATE master_assets
          SET state = 'distributed',
              distributed_at = ?,
              distributed_by_person_id = ?,
              updated_at = ?
          WHERE master_id = ?
        `,
        ).run(now, ctx.actor.actor_person_id, now, master_id);

        // Log lifecycle transition
        const transitionId = randomUUID();
        db.prepare(
          `
          INSERT INTO lifecycle_transitions 
          (transition_id, master_id, from_state, to_state, actor_person_id, transition_reason, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?)
        `,
        ).run(
          transitionId,
          master_id,
          current.state,
          'distributed',
          ctx.actor.actor_person_id,
          body.reason || 'distribution',
          now,
        );

        const updated = db.prepare('SELECT * FROM master_assets WHERE master_id = ?').get(master_id);

        ctx.logger.info({ master_id, from_state: current.state, to_state: 'distributed' }, 'Asset distributed');

        // Emit artwork published event (distributed = publicly available)
        try {
          await emitArtworkPublished(fastify, request, {
            artwork_id: master_id,
            artist_person_id: current.creator_person_id,
            published_by: ctx.actor.actor_person_id,
            title: current.title,
            visibility: 'public',
          });
        } catch (eventError: any) {
          ctx.logger.warn({ error: eventError.message }, 'Failed to emit artwork published event');
        }

        return {
          objectId: master_id,
          action: 'transition',
          beforeSnapshot: current,
          afterSnapshot: updated,
        };
      },
    );
  });

  // PATCH /ops/master-assets/:master_id/archive - Archive a master asset
  fastify.patch('/ops/master-assets/:master_id/archive', async (request, reply) => {
    const ctx = getMutationContext(request, reply);
    const { master_id } = request.params as { master_id: string };
    const body = request.body as any;

    return executeMutation(
      ctx,
      {
        requiredScopes: ['asset:archive', 'admin'],
        objectType: 'master_asset',
      },
      async (_validatedData: any) => {
        const db = ctx.db;
        const now = new Date().toISOString();

        const current = db.prepare('SELECT * FROM master_assets WHERE master_id = ?').get(master_id);

        if (!current) {
          throw new Error(`Master asset '${master_id}' not found`);
        }

        // Validate: can archive from distributed state
        if (current.state !== 'distributed') {
          throw new Error(`Cannot archive asset in state '${current.state}'. Must be 'distributed'.`);
        }

        // Check all orders are settled
        const openOrders = db
          .prepare(
            `
          SELECT COUNT(*) as count FROM orders 
          WHERE master_id = ? AND settlement_state = 'open'
        `,
          )
          .get(master_id);

        if (openOrders && openOrders.count > 0) {
          throw new Error('Cannot archive asset with open orders. All orders must be settled.');
        }

        // Update state
        db.prepare(
          `
          UPDATE master_assets
          SET state = 'archived',
              archived_at = ?,
              archived_by_person_id = ?,
              archive_reason = ?,
              updated_at = ?
          WHERE master_id = ?
        `,
        ).run(now, ctx.actor.actor_person_id, body.reason || 'archival', now, master_id);

        // Log lifecycle transition
        const transitionId = randomUUID();
        db.prepare(
          `
          INSERT INTO lifecycle_transitions 
          (transition_id, master_id, from_state, to_state, actor_person_id, transition_reason, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?)
        `,
        ).run(
          transitionId,
          master_id,
          current.state,
          'archived',
          ctx.actor.actor_person_id,
          body.reason || 'archival',
          now,
        );

        const updated = db.prepare('SELECT * FROM master_assets WHERE master_id = ?').get(master_id);

        ctx.logger.info(
          { master_id, from_state: current.state, to_state: 'archived', reason: body.reason },
          'Asset archived',
        );

        return {
          objectId: master_id,
          action: 'transition',
          beforeSnapshot: current,
          afterSnapshot: updated,
        };
      },
    );
  });

  // GET /ops/master-assets/:master_id/transitions - Get lifecycle transition history
  fastify.get('/ops/master-assets/:master_id/transitions', async (request, reply) => {
    const { master_id } = request.params as { master_id: string };
    const db = (fastify as any).db;

    const transitions = db
      .prepare(
        `
      SELECT 
        lt.*,
        p.full_name as actor_name
      FROM lifecycle_transitions lt
      LEFT JOIN people p ON lt.actor_person_id = p.person_id
      WHERE lt.master_id = ?
      ORDER BY lt.created_at ASC
    `,
      )
      .all(master_id);

    return reply.send({
      ok: true,
      data: transitions,
    });
  });
};

export default masterAssetsRoutes;
