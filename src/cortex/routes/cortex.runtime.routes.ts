/**
 * PTT Runtime API Routes
 *
 * All routes live under /api/runtime/* and /api/checkpoints/*.
 * They expose the live PTT regime state, routing weights, checkpoint store,
 * and rollback/restore operations to the Cortex shell frontend.
 *
 * Route map:
 *   GET  /api/runtime/payload            → full RuntimePayload (root poll endpoint)
 *   GET  /api/runtime/mode               → current ModeState
 *   GET  /api/runtime/routing            → current RoutingState
 *   GET  /api/runtime/threshold          → current ThresholdState
 *   POST /api/runtime/rollback           → rollback to checkpoint
 *   GET  /api/checkpoints                → list checkpoints for a session
 *   POST /api/checkpoints                → create a checkpoint
 *   GET  /api/checkpoints/:id            → get checkpoint detail
 *   POST /api/checkpoints/:id/restore    → restore a checkpoint
 *   POST /api/commands                   → command dispatcher (stub)
 *   GET  /api/events                     → SSE event stream (wired to existing bus)
 */

import type { FastifyPluginAsync } from 'fastify';
import { requireCapability } from '../../auth/guard.js';
import { CAPABILITIES } from '../../auth/capabilities.js';
import { RuntimePayloadService } from '../services/runtimePayloadService.js';
import { CheckpointService, type ImmutabilityGrade } from '../services/checkpointService.js';
import { RegimeService, DEFAULT_LAMBDA_EV } from '../services/regimeService.js';

const IMMUTABILITY_GRADES: ImmutabilityGrade[] = [
  'lightweight', 'medium', 'high', 'threshold_grade', 'canonical_immutable',
];

const runtimeRoutes: FastifyPluginAsync = async (fastify) => {
  const db = (fastify as any).db;
  const payloadService = new RuntimePayloadService(db);
  const checkpointService = new CheckpointService(db);
  const regimeService = new RegimeService(db);

  // ─── GET /api/runtime/payload ───────────────────────────────────────────────

  fastify.get(
    '/api/runtime/payload',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_READ) },
    async (request, reply) => {
      const query = request.query as { sessionId?: string; workspaceId?: string; lambdaEV?: string };
      const lambdaEV = query.lambdaEV ? parseFloat(query.lambdaEV) : DEFAULT_LAMBDA_EV;
      const payload = payloadService.getPayload(query.sessionId, query.workspaceId, lambdaEV);
      return reply.send({ ok: true, payload });
    },
  );

  // ─── GET /api/runtime/mode ──────────────────────────────────────────────────

  fastify.get(
    '/api/runtime/mode',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_READ) },
    async (request, reply) => {
      const query = request.query as { sessionId?: string; lambdaEV?: string };
      const lambdaEV = query.lambdaEV ? parseFloat(query.lambdaEV) : DEFAULT_LAMBDA_EV;
      const sessId = query.sessionId ?? 'sess-default';
      const rs = regimeService.getRegimeState(sessId, lambdaEV);
      const modeId = regimeService.getModeId(rs.regime);

      const modeState = {
        modeId,
        modeName: regimeService.getModeName(rs.regime),
        primaryObjective: '',
        dominantChannels: [rs.routeOrdering[0]],
        trigger: '',
        hysteresisActive: rs.regime === 'C' || rs.regime === 'X',
        regime: rs.regime,
      };
      return reply.send({ ok: true, modeState });
    },
  );

  // ─── GET /api/runtime/routing ───────────────────────────────────────────────

  fastify.get(
    '/api/runtime/routing',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_READ) },
    async (request, reply) => {
      const query = request.query as { sessionId?: string; lambdaEV?: string };
      const lambdaEV = query.lambdaEV ? parseFloat(query.lambdaEV) : DEFAULT_LAMBDA_EV;
      const rs = regimeService.computeRegime(lambdaEV);

      const routingState = {
        W_Q: rs.f_Q, W_EM: rs.f_EM, W_D_op: rs.f_D, W_QD: rs.f_QD, W_ED: rs.f_ED,
        f_Q: rs.f_Q, f_EM: rs.f_EM, f_D: rs.f_D, f_QD: rs.f_QD, f_ED: rs.f_ED,
        routeOrdering: rs.routeOrdering,
        dominanceGap: rs.dominanceGap,
      };
      return reply.send({ ok: true, routingState });
    },
  );

  // ─── GET /api/runtime/threshold ─────────────────────────────────────────────

  fastify.get(
    '/api/runtime/threshold',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_READ) },
    async (request, reply) => {
      const query = request.query as { lambdaEV?: string };
      const lambdaEV = query.lambdaEV ? parseFloat(query.lambdaEV) : DEFAULT_LAMBDA_EV;
      const rs = regimeService.computeRegime(lambdaEV);

      const thresholdState = {
        planckTrigger: rs.planckTrigger,
        detGNearZero: rs.mu < 0.001,
        equalCouplingStatus: rs.planckTrigger,
        handoffReady: rs.handoffReady,
        readinessScore: rs.readinessScore,
      };
      return reply.send({ ok: true, thresholdState });
    },
  );

  // ─── POST /api/runtime/rollback ─────────────────────────────────────────────

  fastify.post(
    '/api/runtime/rollback',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_WRITE) },
    async (request, reply) => {
      const body = (request.body ?? {}) as { sessionId?: string; checkpointId?: string };

      if (!body.sessionId) {
        return reply.code(400).send({ ok: false, error: 'VALIDATION_ERROR', reason: 'sessionId required' });
      }

      let checkpoint = null;

      if (body.checkpointId) {
        // Restore to specific checkpoint
        const result = checkpointService.restoreCheckpoint(body.checkpointId);
        if (!result.restored || !result.checkpoint) {
          return reply.code(404).send({ ok: false, error: 'NOT_FOUND', reason: 'checkpoint not found' });
        }
        checkpoint = result.checkpoint;
      } else {
        // Restore to most recent checkpoint for this session
        const checkpoints = checkpointService.listCheckpoints(body.sessionId);
        if (checkpoints.length === 0) {
          return reply.code(404).send({ ok: false, error: 'NOT_FOUND', reason: 'no checkpoints for session' });
        }
        checkpoint = checkpoints[0];
      }

      // Re-assemble mode state from checkpoint's modeId
      const rs = regimeService.computeRegime(DEFAULT_LAMBDA_EV);
      const modeState = {
        modeId: checkpoint.modeId,
        modeName: regimeService.getModeName(rs.regime),
        primaryObjective: '',
        dominantChannels: [rs.routeOrdering[0]],
        trigger: '',
        hysteresisActive: false,
        regime: rs.regime,
      };

      return reply.send({ ok: true, rolledBack: true, modeState, checkpoint });
    },
  );

  // ─── GET /api/checkpoints ───────────────────────────────────────────────────

  fastify.get(
    '/api/checkpoints',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_READ) },
    async (request, reply) => {
      const query = request.query as { sessionId?: string };
      if (!query.sessionId) {
        return reply.code(400).send({ ok: false, error: 'VALIDATION_ERROR', reason: 'sessionId required' });
      }
      const checkpoints = checkpointService.listCheckpoints(query.sessionId);
      return reply.send({ ok: true, checkpoints });
    },
  );

  // ─── POST /api/checkpoints ──────────────────────────────────────────────────

  fastify.post(
    '/api/checkpoints',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_WRITE) },
    async (request, reply) => {
      const body = (request.body ?? {}) as {
        sessionId?: string;
        reason?: string;
        immutability?: string;
        lambdaEV?: number;
      };

      if (!body.sessionId || !body.reason) {
        return reply.code(400).send({
          ok: false, error: 'VALIDATION_ERROR', reason: 'sessionId and reason required',
        });
      }

      const immutability: ImmutabilityGrade =
        IMMUTABILITY_GRADES.includes(body.immutability as ImmutabilityGrade)
          ? (body.immutability as ImmutabilityGrade)
          : 'lightweight';

      const lambdaEV = typeof body.lambdaEV === 'number' ? body.lambdaEV : DEFAULT_LAMBDA_EV;
      const rs = regimeService.computeRegime(lambdaEV);
      const modeId = regimeService.getModeId(rs.regime);

      const payload: Record<string, unknown> = {
        lambdaEV,
        lambdaGeV: lambdaEV / 1e9,
        alphaQ: rs.alphaQ,
        alphaEM: rs.alphaEM,
        alphaDMetric: rs.alphaD,
        rhoD: 0,
        routing: {
          W_Q: rs.f_Q, W_EM: rs.f_EM, W_D_op: rs.f_D, W_QD: rs.f_QD, W_ED: rs.f_ED,
          f_Q: rs.f_Q, f_EM: rs.f_EM, f_D: rs.f_D, f_QD: rs.f_QD, f_ED: rs.f_ED,
          routeOrdering: rs.routeOrdering,
          dominanceGap: rs.dominanceGap,
        },
        planckTrigger: rs.planckTrigger,
        detGNearZero: rs.mu < 0.001,
      };

      const checkpoint = checkpointService.createCheckpoint(
        body.sessionId, modeId, body.reason, immutability, payload,
      );

      return reply.code(201).send({ ok: true, checkpoint });
    },
  );

  // ─── GET /api/checkpoints/:id ───────────────────────────────────────────────

  fastify.get(
    '/api/checkpoints/:id',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_READ) },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const checkpoint = checkpointService.getCheckpoint(id);
      if (!checkpoint) {
        return reply.code(404).send({ ok: false, error: 'NOT_FOUND' });
      }
      return reply.send({ ok: true, checkpoint });
    },
  );

  // ─── POST /api/checkpoints/:id/restore ──────────────────────────────────────

  fastify.post(
    '/api/checkpoints/:id/restore',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_WRITE) },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const result = checkpointService.restoreCheckpoint(id);
      if (!result.restored) {
        return reply.code(404).send({ ok: false, error: 'NOT_FOUND', reason: 'checkpoint not found' });
      }

      const rs = regimeService.computeRegime(DEFAULT_LAMBDA_EV);
      const session = {
        id: result.checkpoint!.sessionId,
        workspaceId: 'ws-default',
        modeId: result.checkpoint!.modeId,
        activeTaskIds: [],
        createdAt: new Date().toISOString(),
      };

      return reply.send({ ok: true, restored: true, session, checkpoint: result.checkpoint });
    },
  );

  // ─── POST /api/commands ─────────────────────────────────────────────────────

  fastify.post(
    '/api/commands',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_WRITE) },
    async (request, reply) => {
      const body = (request.body ?? {}) as {
        command?: string;
        sessionId?: string;
        workspaceId?: string;
      };

      if (!body.command) {
        return reply.code(400).send({ ok: false, error: 'VALIDATION_ERROR', reason: 'command required' });
      }

      // Stub: echo the command back with a refresh signal.
      // Full command dispatch will be wired in a subsequent task.
      return reply.send({
        ok: true,
        message: `Command received: ${body.command}`,
        action: body.command,
        payloadRefreshRequired: true,
      });
    },
  );

  // ─── GET /api/events ────────────────────────────────────────────────────────
  // Wire to the existing CortexEventBus SSE infrastructure.

  fastify.get(
    '/api/events',
    async (request, reply) => {
      const bus = (fastify as any).cortexEventBus;

      const raw = reply.raw;
      const origin = request.headers.origin;
      raw.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        'Connection': 'keep-alive',
        'X-Accel-Buffering': 'no',
        ...(origin
          ? { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Credentials': 'true' }
          : {}),
      });

      // Initial handshake
      raw.write(`data: ${JSON.stringify({ type: 'connected', timestamp: new Date().toISOString() })}\n\n`);

      let unsubscribe: (() => void) | undefined;

      if (bus) {
        unsubscribe = bus.subscribe((event: unknown) => {
          try {
            raw.write(`data: ${JSON.stringify(event)}\n\n`);
          } catch {
            // Client disconnected — will be cleaned up below
          }
        });
      }

      // Keep-alive ping every 25 seconds
      const pingTimer = setInterval(() => {
        try {
          raw.write(`: ping\n\n`);
        } catch {
          clearInterval(pingTimer);
          unsubscribe?.();
        }
      }, 25_000);

      request.raw.on('close', () => {
        clearInterval(pingTimer);
        unsubscribe?.();
      });

      // Do not call reply.send() — we own the raw stream
      await new Promise<void>((resolve) => {
        request.raw.once('close', resolve);
      });
    },
  );
};

export default runtimeRoutes;
