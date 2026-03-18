/**
 * ARC Trust Gate — Route Plugin
 *
 * Endpoints:
 *   POST /assets/:asset_id/provenance/assign
 *   GET  /assets/:asset_id/provenance
 *   POST /chroma/capture-sessions
 *   POST /chroma/capture-sessions/:id/attach-master
 *   POST /artists/:artist_id/verify
 */

import { FastifyPluginAsync } from 'fastify';
import { sendOk, sendError, toHttpError } from '../utils/response.js';
import {
  assignProvenanceBody,
  createChromaCaptureSessionBody,
  attachMasterBody,
  verifyArtistBody,
} from '../schemas/trustGate.js';
import type {
  AssignProvenanceInput,
  CreateChromaCaptureSessionInput,
  VerifyArtistInput,
} from '../types/trustGate.js';

const arcTrustGateRoutes: FastifyPluginAsync = async (fastify) => {
  const svc = () => (fastify as any).trustGateService;

  // ── POST /assets/:asset_id/provenance/assign ─────────────────
  fastify.post('/assets/:asset_id/provenance/assign', {
    schema: { body: assignProvenanceBody },
  }, async (request, reply) => {
    try {
      const { asset_id } = request.params as { asset_id: string };
      const body = request.body as AssignProvenanceInput;
      const actor = (request as any).actor?.sub ?? 'system';

      const provenance = svc().assignProvenance(asset_id, body, actor);
      return sendOk(reply, { provenance }, 201);
    } catch (err) {
      throw toHttpError(err);
    }
  });

  // ── GET /assets/:asset_id/provenance ─────────────────────────
  fastify.get('/assets/:asset_id/provenance', async (request, reply) => {
    try {
      const { asset_id } = request.params as { asset_id: string };
      const provenance = svc().getProvenance(asset_id);
      if (!provenance) {
        return sendError(reply, 404, 'NOT_FOUND', `No provenance record for asset ${asset_id}`);
      }
      return sendOk(reply, { provenance });
    } catch (err) {
      throw toHttpError(err);
    }
  });

  // ── POST /chroma/capture-sessions ────────────────────────────
  fastify.post('/chroma/capture-sessions', {
    schema: { body: createChromaCaptureSessionBody },
  }, async (request, reply) => {
    try {
      const body = request.body as CreateChromaCaptureSessionInput;
      const session = svc().createChromaCaptureSession(body);
      return sendOk(reply, { session }, 201);
    } catch (err) {
      throw toHttpError(err);
    }
  });

  // ── POST /chroma/capture-sessions/:id/attach-master ──────────
  fastify.post('/chroma/capture-sessions/:id/attach-master', {
    schema: { body: attachMasterBody },
  }, async (request, reply) => {
    try {
      const { id } = request.params as { id: string };
      const { master_asset_id } = request.body as { master_asset_id: string };
      const actor = (request as any).actor?.sub ?? 'system';

      const session = svc().attachMasterToCaptureSession(id, master_asset_id, actor);
      return sendOk(reply, { session });
    } catch (err) {
      throw toHttpError(err);
    }
  });

  // ── POST /artists/:artist_id/verify ──────────────────────────
  fastify.post('/artists/:artist_id/verify', {
    schema: { body: verifyArtistBody },
  }, async (request, reply) => {
    try {
      const { artist_id } = request.params as { artist_id: string };
      const body = request.body as VerifyArtistInput;
      const actor = (request as any).actor?.sub ?? 'system';

      const verification = svc().verifyArtist(artist_id, body, actor);
      return sendOk(reply, { verification }, 201);
    } catch (err) {
      throw toHttpError(err);
    }
  });
};

export default arcTrustGateRoutes;
