/**
 * ARC Rights Ledger Lite — Route Plugin
 *
 * Endpoints:
 *   POST /rights/grants               — create a rights grant
 *   GET  /rights/grants?master_asset_id=X — list grants for an asset
 */

import { FastifyPluginAsync } from 'fastify';
import { sendOk, sendError, toHttpError } from '../utils/response.js';
import { createRightsGrantBody } from '../schemas/trustGate.js';
import type { CreateRightsGrantInput, RightType, GranteeType } from '../types/trustGate.js';

const arcRightsLedgerRoutes: FastifyPluginAsync = async (fastify) => {
  const svc = () => (fastify as any).rightsLedger;

  // ── POST /rights/grants ──────────────────────────────────────
  fastify.post('/rights/grants', {
    schema: { body: createRightsGrantBody },
  }, async (request, reply) => {
    try {
      const body = request.body as CreateRightsGrantInput;
      const grant = svc().createGrant(body);
      return sendOk(reply, { grant }, 201);
    } catch (err) {
      throw toHttpError(err);
    }
  });

  // ── GET /rights/grants ───────────────────────────────────────
  fastify.get('/rights/grants', async (request, reply) => {
    try {
      const query = request.query as {
        master_asset_id?: string;
        right_type?: RightType;
        grantee_type?: GranteeType;
        status?: string;
      };

      if (!query.master_asset_id) {
        return sendError(reply, 400, 'BAD_REQUEST', 'master_asset_id query parameter is required');
      }

      const grants = svc().getGrants(query.master_asset_id, {
        right_type: query.right_type,
        grantee_type: query.grantee_type,
        status: query.status,
      });
      return sendOk(reply, { grants });
    } catch (err) {
      throw toHttpError(err);
    }
  });
};

export default arcRightsLedgerRoutes;
