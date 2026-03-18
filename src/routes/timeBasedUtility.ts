/**
 * Time-Based Utility API Routes
 *
 * Purpose: API endpoints for managing time-based utility unlocks
 * Time replaces hype as the unlock mechanism.
 *
 * Endpoints:
 * - POST   /ops/time/hold/start             Start tracking token hold duration
 * - POST   /ops/time/hold/update/:id        Update hold duration (called by cron)
 * - POST   /ops/time/transfer/:id           Record token transfer
 * - GET    /ops/time/hold/:token_id         Get hold tracking by token
 * - GET    /ops/time/utilities/:token_id    Get unlocked utilities for token
 * - GET    /ops/time/summary/:token_id      Get token hold summary
 * - GET    /ops/time/states                 Get all time states
 * - GET    /ops/time/distribution           Get time state distribution
 */

import { FastifyPluginAsync, FastifyRequest, FastifyReply } from 'fastify';
import TimeBasedUtilityService from '../services/timeBasedUtility.js';
import { startHoldTrackingSchema, recordTransferSchema } from '../schemas/timeUtility.js';

interface StartHoldTrackingBody {
  token_id: string;
  token_type: 'physical' | 'digital';
  master_id: string;
  edition_class_id: string;
  holder_id: string;
  wallet_address?: string;
}

interface RecordTransferBody {
  from_holder_id: string;
  to_holder_id: string;
  from_wallet_address?: string;
  to_wallet_address?: string;
  transaction_hash?: string;
  blockchain_network?: string;
  transfer_price_cents?: number;
  is_sale: boolean;
}

interface TrackingIdParams {
  id: string;
}

interface TokenIdParams {
  token_id: string;
}

const timeBasedUtilityRoutes: FastifyPluginAsync = async (fastify) => {
  const service = new TimeBasedUtilityService((fastify as any).db);

  // ===========================================================================
  // ENDPOINT: Start Hold Tracking
  // ===========================================================================

  fastify.post<{ Body: StartHoldTrackingBody }>(
    '/ops/time/hold/start',
    { schema: { body: startHoldTrackingSchema } },
    async (request: FastifyRequest<{ Body: StartHoldTrackingBody }>, reply: FastifyReply) => {
      try {
        const trackingId = service.startHoldTracking(request.body);

        const tracking = service.getHoldTracking(trackingId);

        reply.code(201).send({
          success: true,
          data: {
            tracking_id: trackingId,
            tracking,
          },
        });
      } catch (error: any) {
        fastify.log.error(error);
        reply.code(400).send({
          success: false,
          error: error.message,
        });
      }
    },
  );

  // ===========================================================================
  // ENDPOINT: Update Hold Duration
  // ===========================================================================

  fastify.post<{ Params: TrackingIdParams }>(
    '/ops/time/hold/update/:id',
    async (request: FastifyRequest<{ Params: TrackingIdParams }>, reply: FastifyReply) => {
      try {
        const { id } = request.params;

        service.updateHoldDuration(id);

        const tracking = service.getHoldTracking(id);

        reply.code(200).send({
          success: true,
          data: tracking,
        });
      } catch (error: any) {
        fastify.log.error(error);
        reply.code(400).send({
          success: false,
          error: error.message,
        });
      }
    },
  );

  // ===========================================================================
  // ENDPOINT: Record Transfer
  // ===========================================================================

  fastify.post<{ Params: TrackingIdParams; Body: RecordTransferBody }>(
    '/ops/time/transfer/:id',
    { schema: { body: recordTransferSchema } },
    async (request: FastifyRequest<{ Params: TrackingIdParams; Body: RecordTransferBody }>, reply: FastifyReply) => {
      try {
        const { id } = request.params;

        const transferId = service.recordTransfer({
          tracking_id: id,
          ...request.body,
        });

        const tracking = service.getHoldTracking(id);

        reply.code(200).send({
          success: true,
          data: {
            transfer_id: transferId,
            tracking,
          },
        });
      } catch (error: any) {
        fastify.log.error(error);
        reply.code(400).send({
          success: false,
          error: error.message,
        });
      }
    },
  );

  // ===========================================================================
  // ENDPOINT: Get Hold Tracking by Token
  // ===========================================================================

  fastify.get<{ Params: TokenIdParams }>(
    '/ops/time/hold/:token_id',
    async (request: FastifyRequest<{ Params: TokenIdParams }>, reply: FastifyReply) => {
      try {
        const { token_id } = request.params;

        const tracking = service.getHoldTrackingByToken(token_id);

        if (!tracking) {
          return reply.code(404).send({
            success: false,
            error: 'Hold tracking not found for token',
          });
        }

        reply.code(200).send({
          success: true,
          data: tracking,
        });
      } catch (error: any) {
        fastify.log.error(error);
        reply.code(500).send({
          success: false,
          error: error.message,
        });
      }
    },
  );

  // ===========================================================================
  // ENDPOINT: Get Unlocked Utilities
  // ===========================================================================

  fastify.get<{ Params: TokenIdParams }>(
    '/ops/time/utilities/:token_id',
    async (request: FastifyRequest<{ Params: TokenIdParams }>, reply: FastifyReply) => {
      try {
        const { token_id } = request.params;

        const tracking = service.getHoldTrackingByToken(token_id);
        if (!tracking) {
          return reply.code(404).send({
            success: false,
            error: 'Hold tracking not found for token',
          });
        }

        const utilities = service.getUnlockedUtilities(tracking.tracking_id);

        reply.code(200).send({
          success: true,
          count: utilities.length,
          data: utilities,
        });
      } catch (error: any) {
        fastify.log.error(error);
        reply.code(500).send({
          success: false,
          error: error.message,
        });
      }
    },
  );

  // ===========================================================================
  // ENDPOINT: Get Token Hold Summary
  // ===========================================================================

  fastify.get<{ Params: TokenIdParams }>(
    '/ops/time/summary/:token_id',
    async (request: FastifyRequest<{ Params: TokenIdParams }>, reply: FastifyReply) => {
      try {
        const { token_id } = request.params;

        const summary = service.getTokenHoldSummary(token_id);

        if (!summary) {
          return reply.code(404).send({
            success: false,
            error: 'Token not found',
          });
        }

        const inventory = service.getTokenUtilityInventory(token_id);

        reply.code(200).send({
          success: true,
          data: {
            summary,
            inventory,
          },
        });
      } catch (error: any) {
        fastify.log.error(error);
        reply.code(500).send({
          success: false,
          error: error.message,
        });
      }
    },
  );

  // ===========================================================================
  // ENDPOINT: Get All Time States
  // ===========================================================================

  fastify.get('/ops/time/states', async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      const states = service.getAllTimeStates();

      reply.code(200).send({
        success: true,
        count: states.length,
        data: states,
      });
    } catch (error: any) {
      fastify.log.error(error);
      reply.code(500).send({
        success: false,
        error: error.message,
      });
    }
  });

  // ===========================================================================
  // ENDPOINT: Get Time State Distribution
  // ===========================================================================

  fastify.get('/ops/time/distribution', async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      const distribution = service.getTimeStateDistribution();

      reply.code(200).send({
        success: true,
        count: distribution.length,
        data: distribution,
      });
    } catch (error: any) {
      fastify.log.error(error);
      reply.code(500).send({
        success: false,
        error: error.message,
      });
    }
  });
};

export default timeBasedUtilityRoutes;
