import { FastifyPluginAsync } from 'fastify';
import { randomUUID } from 'crypto';
import { executeMutation, getMutationContext } from '../services/mutationGate.js';
import ARCMetaService from '../services/arcMeta.js';
import SearchService from '../services/search.js';
import { createMetadataSchema, createProvenanceEventSchema } from '../schemas/index.js';

const metadataRoutes: FastifyPluginAsync = async (fastify) => {
  // POST /ops/metadata/:master_id - Add metadata to master asset
  fastify.post('/ops/metadata/:master_id', { schema: { body: createMetadataSchema } }, async (request, reply) => {
    const ctx = getMutationContext(request, reply);
    const { master_id } = request.params as { master_id: string };

    return executeMutation(
      ctx,
      {
        requiredScopes: ['metadata:write', 'admin'],
        schema: createMetadataSchema,
        objectType: 'asset_metadata',
      },
      async (validatedData: any) => {
        const db = ctx.db;
        const now = new Date().toISOString();

        // Verify master asset exists
        const masterAsset = db.prepare('SELECT * FROM master_assets WHERE master_id = ?').get(master_id);
        if (!masterAsset) {
          throw new Error(`Master asset '${master_id}' not found`);
        }

        const metadataId = randomUUID();

        const metadataData = {
          metadata_id: metadataId,
          master_id,
          metadata_type: validatedData.metadata_type,
          key: validatedData.key,
          value:
            typeof validatedData.value === 'object' ? JSON.stringify(validatedData.value) : String(validatedData.value),
          value_type: validatedData.value_type || 'string',
          source: validatedData.source || ctx.actor.actor_person_id,
          confidence: validatedData.confidence || null,
          created_at: now,
        };

        db.prepare(
          `
          INSERT INTO asset_metadata (
            metadata_id, master_id, metadata_type, key, value,
            value_type, source, confidence, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        `,
        ).run(
          metadataData.metadata_id,
          metadataData.master_id,
          metadataData.metadata_type,
          metadataData.key,
          metadataData.value,
          metadataData.value_type,
          metadataData.source,
          metadataData.confidence,
          metadataData.created_at,
        );

        // Best-effort: update public search index when descriptive fields change
        if (
          metadataData.metadata_type === 'descriptive' &&
          (metadataData.key === 'keywords' || metadataData.key === 'description')
        ) {
          try {
            const searchService = new SearchService(db);
            searchService.indexMasterAsset(master_id);
          } catch (error: any) {
            ctx.logger.warn(
              { master_id, error: error?.message ?? String(error) },
              'Failed to update search index after metadata write',
            );
          }
        }

        ctx.logger.info(
          {
            metadata_id: metadataId,
            master_id,
            key: metadataData.key,
            type: metadataData.metadata_type,
          },
          'Metadata added',
        );

        return {
          objectId: metadataId,
          action: 'create',
          afterSnapshot: metadataData,
        };
      },
    );
  });

  // GET /ops/metadata/:master_id - Get all metadata for master asset
  fastify.get('/ops/metadata/:master_id', async (request, reply) => {
    const { master_id } = request.params as { master_id: string };
    const query = request.query as any;
    const db = (fastify as any).db;

    const metadataType = query.metadata_type;

    let sql = 'SELECT * FROM asset_metadata WHERE master_id = ?';
    const params: any[] = [master_id];

    if (metadataType) {
      sql += ' AND metadata_type = ?';
      params.push(metadataType);
    }

    sql += ' ORDER BY created_at DESC';

    const metadata = db.prepare(sql).all(...params);

    // Parse values back to their original types
    const parsedMetadata = metadata.map((meta: any) => ({
      ...meta,
      value:
        meta.value_type === 'json'
          ? JSON.parse(meta.value)
          : meta.value_type === 'number'
            ? parseFloat(meta.value)
            : meta.value,
    }));

    return reply.send({
      ok: true,
      data: parsedMetadata,
    });
  });

  // POST /ops/arc-meta/:master_id/generate - Generate ARC-META document
  fastify.post('/ops/arc-meta/:master_id/generate', async (request, reply) => {
    const ctx = getMutationContext(request, reply);
    const { master_id } = request.params as { master_id: string };

    return executeMutation(
      ctx,
      {
        requiredScopes: ['metadata:write', 'admin'],
        objectType: 'arc_meta_document',
      },
      async () => {
        const db = ctx.db;
        const arcMetaService = new ARCMetaService(db);

        // Generate ARC-META document
        const arcMetaDoc = await arcMetaService.generateARCMeta(master_id);

        // Store document
        const documentId = await arcMetaService.storeARCMeta(master_id, arcMetaDoc);

        ctx.logger.info(
          {
            document_id: documentId,
            master_id,
            content_digest: arcMetaDoc.integrity.content_digest,
          },
          'ARC-META document generated',
        );

        return {
          objectId: documentId,
          action: 'create',
          afterSnapshot: arcMetaDoc,
        };
      },
    );
  });

  // GET /ops/arc-meta/:master_id - Retrieve ARC-META document
  fastify.get('/ops/arc-meta/:master_id', async (request, reply) => {
    const { master_id } = request.params as { master_id: string };
    const db = (fastify as any).db;

    const arcMetaService = new ARCMetaService(db);
    const arcMetaDoc = arcMetaService.getARCMeta(master_id);

    if (!arcMetaDoc) {
      return reply.code(404).send({
        ok: false,
        error: 'NOT_FOUND',
        reason: `ARC-META document not found for master asset '${master_id}'`,
      });
    }

    // Verify integrity
    const verification = arcMetaService.verifyARCMeta(arcMetaDoc);

    return reply.send({
      ok: true,
      data: arcMetaDoc,
      verification,
    });
  });

  // POST /ops/provenance/:master_id/events - Add provenance event
  fastify.post(
    '/ops/provenance/:master_id/events',
    { schema: { body: createProvenanceEventSchema } },
    async (request, reply) => {
      const ctx = getMutationContext(request, reply);
      const { master_id } = request.params as { master_id: string };

      return executeMutation(
        ctx,
        {
          requiredScopes: ['metadata:write', 'admin'],
          schema: createProvenanceEventSchema,
          objectType: 'provenance_event',
        },
        async (validatedData: any) => {
          const db = ctx.db;
          const now = new Date().toISOString();

          // Verify master asset exists
          const masterAsset = db.prepare('SELECT * FROM master_assets WHERE master_id = ?').get(master_id);
          if (!masterAsset) {
            throw new Error(`Master asset '${master_id}' not found`);
          }

          const eventId = randomUUID();

          const eventData = {
            event_id: eventId,
            master_id,
            event_type: validatedData.event_type,
            event_date: validatedData.event_date,
            location: validatedData.location || null,
            parties_involved: validatedData.parties_involved ? JSON.stringify(validatedData.parties_involved) : null,
            documentation: validatedData.documentation || null,
            recorded_at: now,
            recorded_by: ctx.actor.actor_person_id,
          };

          db.prepare(
            `
          INSERT INTO provenance_events (
            event_id, master_id, event_type, event_date, location,
            parties_involved, documentation, recorded_at, recorded_by
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        `,
          ).run(
            eventData.event_id,
            eventData.master_id,
            eventData.event_type,
            eventData.event_date,
            eventData.location,
            eventData.parties_involved,
            eventData.documentation,
            eventData.recorded_at,
            eventData.recorded_by,
          );

          ctx.logger.info(
            {
              event_id: eventId,
              master_id,
              event_type: eventData.event_type,
              event_date: eventData.event_date,
            },
            'Provenance event recorded',
          );

          return {
            objectId: eventId,
            action: 'create',
            afterSnapshot: eventData,
          };
        },
      );
    },
  );

  // GET /ops/provenance/:master_id - Get provenance chain
  fastify.get('/ops/provenance/:master_id', async (request, reply) => {
    const { master_id } = request.params as { master_id: string };
    const db = (fastify as any).db;

    const events = db
      .prepare(
        `
      SELECT
        pe.*,
        p.full_name as recorded_by_name
      FROM provenance_events pe
      LEFT JOIN people p ON pe.recorded_by = p.person_id
      WHERE pe.master_id = ?
      ORDER BY pe.event_date ASC
    `,
      )
      .all(master_id);

    // Parse parties_involved back to arrays
    const parsedEvents = events.map((event: any) => ({
      ...event,
      parties_involved: event.parties_involved ? JSON.parse(event.parties_involved) : [],
    }));

    return reply.send({
      ok: true,
      data: parsedEvents,
    });
  });
};

export default metadataRoutes;
