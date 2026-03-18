/**
 * Fingerprint Stack Routes — Multi-Layer Fingerprint Admin API
 *
 * POST   /ops/fingerprint/stack/layers                    — Register a layer
 * GET    /ops/fingerprint/stack/:fingerprintId             — Get full stack
 * GET    /ops/fingerprint/stack/:fingerprintId/layers      — Get layers
 * POST   /ops/fingerprint/stack/:fingerprintId/composite   — Compute composite sig
 * POST   /ops/fingerprint/stack/match                      — Multi-layer match
 * GET    /ops/fingerprint/stack/stats                      — Layer stats
 */

import { FastifyPluginAsync } from 'fastify';
import { sendOk, sendError, toHttpError } from '../utils/response.js';
import { requireCapability } from '../auth/guard.js';
import { CAPABILITIES } from '../auth/capabilities.js';
import { FingerprintStackService } from '../services/fingerprintStack.js';
import { FingerprintService } from '../services/fingerprintService.js';

const fingerprintStackRoutes: FastifyPluginAsync = async (fastify) => {
  const db = (fastify as any).db;
  const fpService = new FingerprintService(db, fastify.log);
  const stackService = new FingerprintStackService(db, fpService, fastify.log);

  // ── POST /ops/fingerprint/stack/layers ────────────────────────────────────
  fastify.post(
    '/ops/fingerprint/stack/layers',
    { preHandler: [requireCapability(CAPABILITIES.FINGERPRINT_STACK_ADMIN)] },
    async (request, reply) => {
      try {
        const body = request.body as any;
        if (!body?.fingerprintId || !body?.layerType) {
          return sendError(reply, 400, 'INVALID_INPUT', 'fingerprintId and layerType are required');
        }

        const layer = stackService.registerLayer({
          fingerprintId: body.fingerprintId,
          layerType: body.layerType,
          modelName: body.modelName,
          modelVersion: body.modelVersion,
          hashValue: body.hashValue,
          vector: body.vector,
          confidence: body.confidence,
          metadata: body.metadata,
        });

        return sendOk(reply, layer, 201);
      } catch (err: any) {
        throw toHttpError(err);
      }
    },
  );

  // ── GET /ops/fingerprint/stack/stats ──────────────────────────────────────
  // Must be registered BEFORE :fingerprintId to avoid parameter conflict
  fastify.get(
    '/ops/fingerprint/stack/stats',
    { preHandler: [requireCapability(CAPABILITIES.FINGERPRINT_STACK_READ)] },
    async (_request, reply) => {
      try {
        const stats = stackService.getStats();
        return sendOk(reply, stats);
      } catch (err: any) {
        throw toHttpError(err);
      }
    },
  );

  // ── POST /ops/fingerprint/stack/match ─────────────────────────────────────
  fastify.post(
    '/ops/fingerprint/stack/match',
    { preHandler: [requireCapability(CAPABILITIES.FINGERPRINT_STACK_READ)] },
    async (request, reply) => {
      try {
        const body = request.body as any;
        if (!body?.layers || !Array.isArray(body.layers) || body.layers.length === 0) {
          return sendError(reply, 400, 'INVALID_INPUT', 'layers array is required');
        }

        const results = stackService.matchMultiLayer(body.layers, {
          threshold: body.threshold,
          limit: body.limit,
          weights: body.weights,
        });

        return sendOk(reply, { matches: results, count: results.length });
      } catch (err: any) {
        throw toHttpError(err);
      }
    },
  );

  // ── GET /ops/fingerprint/stack/:fingerprintId ─────────────────────────────
  fastify.get(
    '/ops/fingerprint/stack/:fingerprintId',
    { preHandler: [requireCapability(CAPABILITIES.FINGERPRINT_STACK_READ)] },
    async (request, reply) => {
      try {
        const { fingerprintId } = request.params as any;
        const fp = fpService.getById(fingerprintId);
        if (!fp) return sendError(reply, 404, 'NOT_FOUND', 'Fingerprint not found');

        const layers = stackService.getLayers(fingerprintId);
        return sendOk(reply, { fingerprint: fp, layers });
      } catch (err: any) {
        throw toHttpError(err);
      }
    },
  );

  // ── GET /ops/fingerprint/stack/:fingerprintId/layers ──────────────────────
  fastify.get(
    '/ops/fingerprint/stack/:fingerprintId/layers',
    { preHandler: [requireCapability(CAPABILITIES.FINGERPRINT_STACK_READ)] },
    async (request, reply) => {
      try {
        const { fingerprintId } = request.params as any;
        const layers = stackService.getLayers(fingerprintId);
        return sendOk(reply, { layers });
      } catch (err: any) {
        throw toHttpError(err);
      }
    },
  );

  // ── POST /ops/fingerprint/stack/:fingerprintId/composite ──────────────────
  fastify.post(
    '/ops/fingerprint/stack/:fingerprintId/composite',
    { preHandler: [requireCapability(CAPABILITIES.FINGERPRINT_STACK_ADMIN)] },
    async (request, reply) => {
      try {
        const { fingerprintId } = request.params as any;
        const fp = fpService.getById(fingerprintId);
        if (!fp) return sendError(reply, 404, 'NOT_FOUND', 'Fingerprint not found');

        const compositeSig = stackService.computeCompositeSig(fingerprintId);
        return sendOk(reply, { fingerprint_id: fingerprintId, composite_sig: compositeSig });
      } catch (err: any) {
        throw toHttpError(err);
      }
    },
  );
};

export default fingerprintStackRoutes;
