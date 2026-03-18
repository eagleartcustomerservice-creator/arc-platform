import { FastifyPluginAsync } from 'fastify';
import { randomUUID } from 'crypto';
import { executeMutation, getMutationContext } from '../services/mutationGate.js';
import FileStorageService from '../services/fileStorage.js';
import { createCaptureSessionSchema, createQCCheckpointSchema } from '../schemas/index.js';
import multipart from '@fastify/multipart';

const captureRoutes: FastifyPluginAsync = async (fastify) => {
  // Register multipart support for file uploads
  await fastify.register(multipart, {
    limits: {
      fileSize: 500 * 1024 * 1024, // 500MB max file size
      files: 10, // Max 10 files per request
    },
  });

  const fileStorage = new FileStorageService(process.env.STORAGE_PATH || '/var/arc/captures');

  // POST /ops/capture/sessions - Create capture session
  fastify.post('/ops/capture/sessions', { schema: { body: createCaptureSessionSchema } }, async (request, reply) => {
    const ctx = getMutationContext(request, reply);

    return executeMutation(
      ctx,
      {
        requiredScopes: ['capture:create', 'admin'],
        schema: createCaptureSessionSchema,
        objectType: 'capture_session',
      },
      async (validatedData: any) => {
        const db = ctx.db;
        const now = new Date().toISOString();

        // Verify master asset exists
        const masterAsset = db.prepare('SELECT * FROM master_assets WHERE master_id = ?').get(validatedData.master_id);

        if (!masterAsset) {
          throw new Error(`Master asset '${validatedData.master_id}' not found`);
        }

        const sessionId = randomUUID();

        const sessionData = {
          session_id: sessionId,
          master_id: validatedData.master_id,
          photographer_person_id: ctx.actor.actor_person_id,
          session_type: validatedData.session_type || 'standard',
          equipment_manifest: validatedData.equipment_manifest
            ? JSON.stringify(validatedData.equipment_manifest)
            : null,
          color_calibration_id: validatedData.color_calibration_id || null,
          status: 'setup',
          started_at: now,
          notes: validatedData.notes || null,
          created_at: now,
        };

        db.prepare(
          `
          INSERT INTO capture_sessions_v2 (
            session_id, master_id, photographer_person_id, session_type,
            equipment_manifest, color_calibration_id, status, started_at, notes, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `,
        ).run(
          sessionData.session_id,
          sessionData.master_id,
          sessionData.photographer_person_id,
          sessionData.session_type,
          sessionData.equipment_manifest,
          sessionData.color_calibration_id,
          sessionData.status,
          sessionData.started_at,
          sessionData.notes,
          sessionData.created_at,
        );

        ctx.logger.info(
          {
            session_id: sessionId,
            master_id: validatedData.master_id,
            session_type: sessionData.session_type,
          },
          'Capture session created',
        );

        return {
          objectId: sessionId,
          action: 'create',
          afterSnapshot: sessionData,
        };
      },
    );
  });

  // PATCH /ops/capture/sessions/:id/upload - Upload files to session
  fastify.patch('/ops/capture/sessions/:id/upload', async (request, reply) => {
    const ctx = getMutationContext(request, reply);
    const { id: sessionId } = request.params as { id: string };

    if (!ctx.actor) {
      return reply.code(401).send({
        ok: false,
        error: 'AUTH_REQUIRED',
        reason: 'Authentication required',
      });
    }

    const isMultipart = (request as any).isMultipart?.() === true;
    if (!isMultipart) {
      return reply.code(400).send({
        ok: false,
        error: 'INVALID_REQUEST',
        reason: 'multipart/form-data required',
      });
    }

    const db = ctx.db;

    // Get session
    const session = db.prepare('SELECT * FROM capture_sessions_v2 WHERE session_id = ?').get(sessionId);

    if (!session) {
      return reply.code(404).send({
        ok: false,
        error: 'NOT_FOUND',
        reason: `Session '${sessionId}' not found`,
      });
    }

    if (session.status === 'approved' || session.status === 'rejected') {
      return reply.code(400).send({
        ok: false,
        error: 'INVALID_STATE',
        reason: `Cannot upload files to ${session.status} session`,
      });
    }

    try {
      const parts = request.parts();
      const uploadedFiles: any[] = [];

      for await (const part of parts) {
        if (part.type === 'file') {
          const fileBuffer = await part.toBuffer();

          const fileMetadata = await fileStorage.uploadFile(
            {
              masterId: session.master_id,
              sessionId: session.session_id,
              fileRole: (part.fieldname as any) || 'raw_source',
              originalFilename: part.filename,
              fileBuffer,
              resolution: (part.fields as any)?.resolution?.value,
              colorProfile: (part.fields as any)?.colorProfile?.value,
            },
            db,
          );

          uploadedFiles.push(fileMetadata);

          ctx.logger.info(
            {
              session_id: sessionId,
              file_id: fileMetadata.fileId,
              file_role: fileMetadata.fileRole,
              file_size: fileMetadata.fileSize,
              hash: fileMetadata.contentHashSha256,
            },
            'File uploaded to session',
          );
        }
      }

      // Update session status to 'capturing' if still in setup
      if (session.status === 'setup') {
        db.prepare('UPDATE capture_sessions_v2 SET status = ? WHERE session_id = ?').run('capturing', sessionId);
      }

      return reply.send({
        ok: true,
        data: {
          session_id: sessionId,
          uploaded_files: uploadedFiles,
        },
      });
    } catch (error: any) {
      ctx.logger.error(
        {
          session_id: sessionId,
          error: error.message,
          stack: error.stack,
        },
        'File upload failed',
      );

      return reply.code(500).send({
        ok: false,
        error: 'UPLOAD_FAILED',
        reason: 'File upload failed. Please try again.',
      });
    }
  });

  // POST /ops/capture/sessions/:id/qc - Add quality control checkpoint
  fastify.post(
    '/ops/capture/sessions/:id/qc',
    { schema: { body: createQCCheckpointSchema } },
    async (request, reply) => {
      const ctx = getMutationContext(request, reply);
      const { id: sessionId } = request.params as { id: string };

      return executeMutation(
        ctx,
        {
          requiredScopes: ['capture:qc', 'admin'],
          schema: createQCCheckpointSchema,
          objectType: 'qc_checkpoint',
        },
        async (validatedData: any) => {
          const db = ctx.db;
          const now = new Date().toISOString();

          // Verify session exists
          const session = db.prepare('SELECT * FROM capture_sessions_v2 WHERE session_id = ?').get(sessionId);

          if (!session) {
            throw new Error(`Session '${sessionId}' not found`);
          }

          const checkpointId = randomUUID();

          const checkpointData = {
            checkpoint_id: checkpointId,
            session_id: sessionId,
            inspector_person_id: ctx.actor.actor_person_id,
            checkpoint_type: validatedData.checkpoint_type,
            passed: validatedData.passed,
            score: validatedData.score || null,
            notes: validatedData.notes || null,
            created_at: now,
          };

          db.prepare(
            `
          INSERT INTO qc_checkpoints (
            checkpoint_id, session_id, inspector_person_id, checkpoint_type,
            passed, score, notes, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        `,
          ).run(
            checkpointData.checkpoint_id,
            checkpointData.session_id,
            checkpointData.inspector_person_id,
            checkpointData.checkpoint_type,
            checkpointData.passed ? 1 : 0,
            checkpointData.score,
            checkpointData.notes,
            checkpointData.created_at,
          );

          // Update session status to 'qc' if not already
          if (session.status === 'capturing' || session.status === 'processing') {
            db.prepare('UPDATE capture_sessions_v2 SET status = ? WHERE session_id = ?').run('qc', sessionId);
          }

          ctx.logger.info(
            {
              checkpoint_id: checkpointId,
              session_id: sessionId,
              checkpoint_type: checkpointData.checkpoint_type,
              passed: checkpointData.passed,
            },
            'QC checkpoint recorded',
          );

          return {
            objectId: checkpointId,
            action: 'create',
            afterSnapshot: checkpointData,
          };
        },
      );
    },
  );

  // POST /ops/capture/sessions/:id/approve - Finalize and approve session
  fastify.post('/ops/capture/sessions/:id/approve', async (request, reply) => {
    const ctx = getMutationContext(request, reply);
    const { id: sessionId } = request.params as { id: string };

    return executeMutation(
      ctx,
      {
        requiredScopes: ['capture:approve', 'admin'],
        objectType: 'capture_session',
      },
      async () => {
        const db = ctx.db;
        const now = new Date().toISOString();

        // Get session
        const sessionBefore = db.prepare('SELECT * FROM capture_sessions_v2 WHERE session_id = ?').get(sessionId);

        if (!sessionBefore) {
          throw new Error(`Session '${sessionId}' not found`);
        }

        // Check QC checkpoints - all must pass
        const failedCheckpoints = db
          .prepare(
            `
          SELECT * FROM qc_checkpoints
          WHERE session_id = ? AND passed = 0
        `,
          )
          .all(sessionId);

        if (failedCheckpoints.length > 0) {
          throw new Error(`Cannot approve session: ${failedCheckpoints.length} QC checkpoint(s) failed`);
        }

        // Verify at least one QC checkpoint exists
        const checkpointCount = db
          .prepare('SELECT COUNT(*) as count FROM qc_checkpoints WHERE session_id = ?')
          .get(sessionId);

        if (checkpointCount.count === 0) {
          throw new Error('Cannot approve session: no QC checkpoints recorded');
        }

        // Update session status
        db.prepare(
          `
          UPDATE capture_sessions_v2
          SET status = ?, completed_at = ?
          WHERE session_id = ?
        `,
        ).run('approved', now, sessionId);

        const sessionAfter = db.prepare('SELECT * FROM capture_sessions_v2 WHERE session_id = ?').get(sessionId);

        ctx.logger.info(
          {
            session_id: sessionId,
            master_id: sessionBefore.master_id,
          },
          'Capture session approved',
        );

        // AUTO-TRIGGER AI PIPELINE (Task 1.3)
        // When session is approved, automatically start AI metadata extraction
        const aiPipelineEnabled = process.env.AI_PIPELINE_AUTO_START !== 'false';
        const aiService = (fastify as any).aiMetadataService;

        if (aiPipelineEnabled && aiService) {
          try {
            // Start AI pipeline asynchronously (don't block approval)
            setImmediate(async () => {
              try {
                await aiService.processFullPipeline(
                  sessionBefore.master_id,
                  ctx.actor.actor_person_id,
                );
                ctx.logger.info(
                  { master_id: sessionBefore.master_id, session_id: sessionId },
                  'AI metadata pipeline started',
                );
              } catch (error: any) {
                ctx.logger.error(
                  { master_id: sessionBefore.master_id, session_id: sessionId, error: error.message },
                  'AI metadata pipeline failed',
                );
              }
            });
          } catch (error: any) {
            // Don't fail approval if AI pipeline fails to start
            ctx.logger.warn(
              { master_id: sessionBefore.master_id, error: error.message },
              'Failed to start AI pipeline',
            );
          }
        }

        return {
          objectId: sessionId,
          action: 'transition',
          beforeSnapshot: sessionBefore,
          afterSnapshot: sessionAfter,
        };
      },
    );
  });

  // GET /ops/capture/sessions - List capture sessions with filters
  fastify.get('/ops/capture/sessions', async (request, reply) => {
    const query = request.query as any;
    const db = (fastify as any).db;

    const limit = Math.min(parseInt(query.limit) || 50, 100);
    const offset = parseInt(query.offset) || 0;
    const masterId = query.master_id;
    const status = query.status;
    const sessionType = query.session_type;

    let sql = `
      SELECT
        cs.*,
        ma.title as master_title,
        p.full_name as photographer_name
      FROM capture_sessions_v2 cs
      LEFT JOIN master_assets ma ON cs.master_id = ma.master_id
      LEFT JOIN people p ON cs.photographer_person_id = p.person_id
      WHERE 1=1
    `;

    const params: any[] = [];

    if (masterId) {
      sql += ' AND cs.master_id = ?';
      params.push(masterId);
    }

    if (status) {
      sql += ' AND cs.status = ?';
      params.push(status);
    }

    if (sessionType) {
      sql += ' AND cs.session_type = ?';
      params.push(sessionType);
    }

    // Get total count
    const countResult = db.prepare(`SELECT COUNT(*) as total FROM (${sql}) AS sub`).get(...params);
    const total = countResult.total;

    // Add pagination
    sql += ' ORDER BY cs.started_at DESC LIMIT ? OFFSET ?';
    params.push(limit, offset);

    const sessions = db.prepare(sql).all(...params);

    return reply.send({
      ok: true,
      data: sessions,
      pagination: {
        total,
        limit,
        offset,
        has_more: offset + sessions.length < total,
      },
    });
  });

  // GET /ops/capture/sessions/:id - Get session details
  fastify.get('/ops/capture/sessions/:id', async (request, reply) => {
    const { id: sessionId } = request.params as { id: string };
    const db = (fastify as any).db;

    const session = db
      .prepare(
        `
      SELECT
        cs.*,
        ma.title as master_title,
        p.full_name as photographer_name
      FROM capture_sessions_v2 cs
      LEFT JOIN master_assets ma ON cs.master_id = ma.master_id
      LEFT JOIN people p ON cs.photographer_person_id = p.person_id
      WHERE cs.session_id = ?
    `,
      )
      .get(sessionId);

    if (!session) {
      return reply.code(404).send({
        ok: false,
        error: 'NOT_FOUND',
        reason: `Session '${sessionId}' not found`,
      });
    }

    // Get QC checkpoints
    const checkpoints = db
      .prepare('SELECT * FROM qc_checkpoints WHERE session_id = ? ORDER BY created_at DESC')
      .all(sessionId);

    // Get files
    const files = db
      .prepare('SELECT * FROM asset_files WHERE session_id = ? AND is_deprecated = 0 ORDER BY uploaded_at DESC')
      .all(sessionId);

    return reply.send({
      ok: true,
      data: {
        ...session,
        checkpoints,
        files,
      },
    });
  });
};

export default captureRoutes;
