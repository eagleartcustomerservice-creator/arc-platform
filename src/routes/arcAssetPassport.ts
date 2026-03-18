/**
 * ARC Asset Passport + Utility Schedule — Route Plugin
 *
 * Endpoints:
 *   GET  /assets/:asset_id/passport         — internal view (auth required)
 *   GET  /assets/:asset_id/passport/public   — public verification (no auth)
 *   GET  /assets/:asset_id/utility           — utility timeline (public-safe)
 *   POST /utility/schedules                  — create schedule (admin)
 *   PATCH /utility/schedules/:schedule_id    — update schedule (admin)
 *   DELETE /utility/schedules/:schedule_id   — delete schedule (admin)
 */

import { FastifyPluginAsync } from 'fastify';
import { sendOk, sendError, toHttpError } from '../utils/response.js';
import {
  createUtilityScheduleBody,
  updateUtilityScheduleBody,
} from '../schemas/assetPassport.js';
import type { CreateUtilityScheduleInput, UpdateUtilityScheduleInput } from '../types/assetPassport.js';

const arcAssetPassportRoutes: FastifyPluginAsync = async (fastify) => {
  const passportSvc = () => (fastify as any).assetPassportService;
  const utilitySvc = () => (fastify as any).utilityScheduleService;

  // ── GET /assets/:asset_id/passport ─────────────────────────────
  // Internal view — requires ARC_PASSPORT_READ
  fastify.get('/assets/:asset_id/passport', async (request, reply) => {
    try {
      const { asset_id } = request.params as { asset_id: string };
      const passport = passportSvc().compose(asset_id, 'internal');
      return sendOk(reply, { passport });
    } catch (err) {
      throw toHttpError(err);
    }
  });

  // ── GET /assets/:asset_id/passport/public ─────────────────────
  // Public verification — no auth required, redacted view
  fastify.get('/assets/:asset_id/passport/public', async (request, reply) => {
    try {
      const { asset_id } = request.params as { asset_id: string };
      const passport = passportSvc().compose(asset_id, 'public');
      return sendOk(reply, { passport });
    } catch (err) {
      throw toHttpError(err);
    }
  });

  // ── GET /assets/:asset_id/utility ─────────────────────────────
  // Utility timeline for an asset (public-safe)
  fastify.get('/assets/:asset_id/utility', async (request, reply) => {
    try {
      const { asset_id } = request.params as { asset_id: string };
      const schedules = utilitySvc().getSchedules(asset_id);
      return sendOk(reply, { schedules });
    } catch (err) {
      throw toHttpError(err);
    }
  });

  // ── POST /utility/schedules ───────────────────────────────────
  // Create a utility schedule — requires ARC_UTILITY_ADMIN
  fastify.post('/utility/schedules', {
    schema: { body: createUtilityScheduleBody },
  }, async (request, reply) => {
    try {
      const body = request.body as CreateUtilityScheduleInput;
      const schedule = utilitySvc().createSchedule(body);
      return sendOk(reply, { schedule }, 201);
    } catch (err) {
      throw toHttpError(err);
    }
  });

  // ── PATCH /utility/schedules/:schedule_id ─────────────────────
  // Update a utility schedule — requires ARC_UTILITY_ADMIN
  fastify.patch('/utility/schedules/:schedule_id', {
    schema: { body: updateUtilityScheduleBody },
  }, async (request, reply) => {
    try {
      const { schedule_id } = request.params as { schedule_id: string };
      const body = request.body as UpdateUtilityScheduleInput;
      const schedule = utilitySvc().updateSchedule(schedule_id, body);
      return sendOk(reply, { schedule });
    } catch (err) {
      throw toHttpError(err);
    }
  });

  // ── DELETE /utility/schedules/:schedule_id ────────────────────
  // Delete a utility schedule — requires ARC_UTILITY_ADMIN
  fastify.delete('/utility/schedules/:schedule_id', async (request, reply) => {
    try {
      const { schedule_id } = request.params as { schedule_id: string };
      utilitySvc().deleteSchedule(schedule_id);
      return sendOk(reply, { deleted: true });
    } catch (err) {
      throw toHttpError(err);
    }
  });
};

export default arcAssetPassportRoutes;
