/**
 * ARC Licensing Deal Room — Route Plugin
 *
 * Endpoints:
 *   POST   /licensing/deals                          — create deal
 *   GET    /licensing/deals                          — list deals
 *   GET    /licensing/deals/:deal_id                 — get deal room
 *   GET    /licensing/deals/:deal_id/events          — list deal timeline events
 *   PATCH  /licensing/deals/:deal_id                 — update deal / stage transition
 *   POST   /licensing/deals/:deal_id/assets          — attach assets
 *   DELETE /licensing/deals/:deal_id/assets/:asset_id — detach asset
 *   POST   /licensing/deals/:deal_id/terms           — set/update terms
 *   POST   /licensing/contacts                       — create contact
 *   GET    /licensing/contacts                       — list contacts
 */

import { FastifyPluginAsync } from 'fastify';
import { sendOk, sendError, toHttpError } from '../utils/response.js';
import {
  createDealBody,
  updateDealBody,
  attachDealAssetsBody,
  setTermsBody,
  createContactBody,
  listDealEventsQuery,
} from '../schemas/licensingDealRoom.js';
import type {
  CreateDealInput,
  UpdateDealInput,
  AttachDealAssetsInput,
  SetTermsInput,
  CreateContactInput,
  DealStage,
} from '../types/licensingDealRoom.js';

const arcLicensingDealsRoutes: FastifyPluginAsync = async (fastify) => {
  const svc = () => (fastify as any).licensingDealRoomService;
  const hubEvents = (fastify as any).hubEvents;
  const parseOptionalInt = (v: unknown): number | undefined => {
    if (v === undefined || v === null || v === '') return undefined;
    const n = typeof v === 'number' ? v : Number.parseInt(String(v), 10);
    return Number.isFinite(n) ? n : undefined;
  };

  // ── POST /licensing/deals ─────────────────────────────────────
  fastify.post('/licensing/deals', {
    schema: { body: createDealBody },
  }, async (request, reply) => {
    try {
      const body = request.body as CreateDealInput;
      const actor = (request as any).actor?.sub ?? 'system';
      const deal = svc().createDeal(body, actor);
      if (hubEvents && deal) {
        hubEvents.emitLicensingDealCreated({
          dealId: deal.deal_id, masterId: '', licensorId: actor,
          licenseeId: body.client_id ?? '', dealType: 'standard', termMonths: 12,
        }).catch(() => {});
      }
      return sendOk(reply, { deal }, 201);
    } catch (err) {
      throw toHttpError(err);
    }
  });

  // ── GET /licensing/deals ──────────────────────────────────────
  fastify.get('/licensing/deals', async (request, reply) => {
    try {
      const query = request.query as {
        stage?: DealStage;
        owner_user_id?: string;
        client_id?: string;
        limit?: string;
        offset?: string;
      };
      const result = svc().listDeals({
        stage: query.stage,
        owner_user_id: query.owner_user_id,
        client_id: query.client_id,
        limit: query.limit ? parseInt(query.limit, 10) : undefined,
        offset: query.offset ? parseInt(query.offset, 10) : undefined,
      });
      return sendOk(reply, result);
    } catch (err) {
      throw toHttpError(err);
    }
  });

  // ── GET /licensing/deals/:deal_id ─────────────────────────────
  fastify.get('/licensing/deals/:deal_id', async (request, reply) => {
    try {
      const { deal_id } = request.params as { deal_id: string };
      const room = svc().getDeal(deal_id);
      if (!room) {
        return sendError(reply, 404, 'NOT_FOUND', `Deal not found: ${deal_id}`);
      }
      return sendOk(reply, { room });
    } catch (err) {
      throw toHttpError(err);
    }
  });

  // ── GET /licensing/deals/:deal_id/events ──────────────────────
  fastify.get('/licensing/deals/:deal_id/events', {
    schema: { querystring: listDealEventsQuery },
  }, async (request, reply) => {
    try {
      const { deal_id } = request.params as { deal_id: string };
      const q = request.query as {
        event_type?: string;
        limit?: number | string;
        offset?: number | string;
      };
      const result = svc().listEvents(deal_id, {
        event_type: q.event_type,
        limit: parseOptionalInt(q.limit),
        offset: parseOptionalInt(q.offset),
      });
      return sendOk(reply, result);
    } catch (err) {
      throw toHttpError(err);
    }
  });

  // ── PATCH /licensing/deals/:deal_id ───────────────────────────
  fastify.patch('/licensing/deals/:deal_id', {
    schema: { body: updateDealBody },
  }, async (request, reply) => {
    try {
      const { deal_id } = request.params as { deal_id: string };
      const body = request.body as UpdateDealInput;
      const actor = (request as any).actor?.sub ?? 'system';
      const deal = svc().updateDeal(deal_id, body, actor);
      if (hubEvents && deal && body.stage === 'SIGNING') {
        hubEvents.emitLicensingDealSigned({ dealId: deal_id, masterId: '', signedBy: actor }).catch(() => {});
      }
      return sendOk(reply, { deal });
    } catch (err) {
      throw toHttpError(err);
    }
  });

  // ── POST /licensing/deals/:deal_id/assets ─────────────────────
  fastify.post('/licensing/deals/:deal_id/assets', {
    schema: { body: attachDealAssetsBody },
  }, async (request, reply) => {
    try {
      const { deal_id } = request.params as { deal_id: string };
      const body = request.body as AttachDealAssetsInput;
      const actor = (request as any).actor?.sub ?? 'system';
      const assets = svc().attachAssets(deal_id, body, actor);
      return sendOk(reply, { assets });
    } catch (err) {
      throw toHttpError(err);
    }
  });

  // ── DELETE /licensing/deals/:deal_id/assets/:asset_id ─────────
  fastify.delete('/licensing/deals/:deal_id/assets/:asset_id', async (request, reply) => {
    try {
      const { deal_id, asset_id } = request.params as { deal_id: string; asset_id: string };
      const actor = (request as any).actor?.sub ?? 'system';
      svc().detachAsset(deal_id, asset_id, actor);
      return sendOk(reply, { detached: true });
    } catch (err) {
      throw toHttpError(err);
    }
  });

  // ── POST /licensing/deals/:deal_id/terms ──────────────────────
  fastify.post('/licensing/deals/:deal_id/terms', {
    schema: { body: setTermsBody },
  }, async (request, reply) => {
    try {
      const { deal_id } = request.params as { deal_id: string };
      const body = request.body as SetTermsInput;
      const actor = (request as any).actor?.sub ?? 'system';
      const terms = svc().setTerms(deal_id, body, actor);
      return sendOk(reply, { terms });
    } catch (err) {
      throw toHttpError(err);
    }
  });

  // ── POST /licensing/contacts ──────────────────────────────────
  fastify.post('/licensing/contacts', {
    schema: { body: createContactBody },
  }, async (request, reply) => {
    try {
      const body = request.body as CreateContactInput;
      const contact = svc().createContact(body);
      return sendOk(reply, { contact }, 201);
    } catch (err) {
      throw toHttpError(err);
    }
  });

  // ── GET /licensing/contacts ───────────────────────────────────
  fastify.get('/licensing/contacts', async (request, reply) => {
    try {
      const { client_id } = request.query as { client_id?: string };
      if (!client_id) {
        return sendError(reply, 400, 'MISSING_PARAM', 'client_id query parameter is required');
      }
      const contacts = svc().listContacts(client_id);
      return sendOk(reply, { contacts });
    } catch (err) {
      throw toHttpError(err);
    }
  });
};

export default arcLicensingDealsRoutes;
