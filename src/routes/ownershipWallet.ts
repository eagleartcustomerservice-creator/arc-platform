/**
 * Ownership Wallet Routes — Wallet User + Admin API
 *
 * POST   /wallet                          — Create wallet
 * GET    /wallet/me                       — Get my wallet
 * GET    /wallet/:walletId                — Get wallet by ID (admin)
 * PATCH  /wallet/:walletId                — Update wallet (admin)
 * GET    /wallet/:walletId/holdings       — List holdings
 * POST   /wallet/:walletId/holdings/sync  — Sync holdings from source tables
 * GET    /wallet/:walletId/transactions   — Transaction history
 * POST   /wallet/transfer                 — Transfer ownership
 * GET    /wallet/:walletId/stats          — Wallet stats
 */

import { FastifyPluginAsync } from 'fastify';
import { sendOk, sendError, toHttpError } from '../utils/response.js';
import { requireCapability } from '../auth/guard.js';
import { CAPABILITIES } from '../auth/capabilities.js';
import { OwnershipWalletService } from '../services/ownershipWallet.js';

const ownershipWalletRoutes: FastifyPluginAsync = async (fastify) => {
  const db = (fastify as any).db;
  const walletService = new OwnershipWalletService(db, fastify.log);

  // ── POST /wallet ──────────────────────────────────────────────────────────
  fastify.post(
    '/wallet',
    { preHandler: [requireCapability(CAPABILITIES.WALLET_CREATE)] },
    async (request, reply) => {
      try {
        const body = request.body as any;
        const actor = (request as any).actor;
        const personId = body?.personId ?? actor?.sub;
        if (!personId) {
          return sendError(reply, 400, 'INVALID_INPUT', 'personId is required');
        }

        const wallet = walletService.createWallet(personId, {
          walletType: body?.walletType,
          externalAddress: body?.externalAddress,
          metadata: body?.metadata,
        });
        return sendOk(reply, wallet, 201);
      } catch (err: any) {
        throw toHttpError(err);
      }
    },
  );

  // ── GET /wallet/me ────────────────────────────────────────────────────────
  fastify.get(
    '/wallet/me',
    { preHandler: [requireCapability(CAPABILITIES.WALLET_READ)] },
    async (request, reply) => {
      try {
        const actor = (request as any).actor;
        if (!actor?.sub) {
          return sendError(reply, 401, 'AUTH_REQUIRED', 'Authentication required');
        }

        const wallet = walletService.getWallet(actor.sub);
        if (!wallet) return sendError(reply, 404, 'NOT_FOUND', 'No wallet found for current user');
        return sendOk(reply, wallet);
      } catch (err: any) {
        throw toHttpError(err);
      }
    },
  );

  // ── GET /wallet/:walletId ─────────────────────────────────────────────────
  fastify.get(
    '/wallet/:walletId',
    { preHandler: [requireCapability(CAPABILITIES.WALLET_ADMIN)] },
    async (request, reply) => {
      try {
        const { walletId } = request.params as any;
        const wallet = walletService.getWalletById(walletId);
        if (!wallet) return sendError(reply, 404, 'NOT_FOUND', 'Wallet not found');
        return sendOk(reply, wallet);
      } catch (err: any) {
        throw toHttpError(err);
      }
    },
  );

  // ── PATCH /wallet/:walletId ───────────────────────────────────────────────
  fastify.patch(
    '/wallet/:walletId',
    { preHandler: [requireCapability(CAPABILITIES.WALLET_ADMIN)] },
    async (request, reply) => {
      try {
        const { walletId } = request.params as any;
        const body = request.body as any;

        const wallet = walletService.updateWallet(walletId, {
          externalAddress: body?.externalAddress,
          verificationStatus: body?.verificationStatus,
          metadata: body?.metadata,
        });
        return sendOk(reply, wallet);
      } catch (err: any) {
        throw toHttpError(err);
      }
    },
  );

  // ── GET /wallet/:walletId/holdings ────────────────────────────────────────
  fastify.get(
    '/wallet/:walletId/holdings',
    { preHandler: [requireCapability(CAPABILITIES.WALLET_READ)] },
    async (request, reply) => {
      try {
        const { walletId } = request.params as any;
        const query = request.query as any;
        const holdings = walletService.getHoldings(walletId, {
          holdingType: query.holdingType,
        });
        return sendOk(reply, { holdings });
      } catch (err: any) {
        throw toHttpError(err);
      }
    },
  );

  // ── POST /wallet/:walletId/holdings/sync ──────────────────────────────────
  fastify.post(
    '/wallet/:walletId/holdings/sync',
    { preHandler: [requireCapability(CAPABILITIES.WALLET_ADMIN)] },
    async (request, reply) => {
      try {
        const { walletId } = request.params as any;
        const result = walletService.syncHoldings(walletId);
        return sendOk(reply, result);
      } catch (err: any) {
        throw toHttpError(err);
      }
    },
  );

  // ── GET /wallet/:walletId/transactions ────────────────────────────────────
  fastify.get(
    '/wallet/:walletId/transactions',
    { preHandler: [requireCapability(CAPABILITIES.WALLET_READ)] },
    async (request, reply) => {
      try {
        const { walletId } = request.params as any;
        const query = request.query as any;
        const transactions = walletService.getTransactionHistory(walletId, {
          transactionType: query.transactionType,
          limit: query.limit ? parseInt(query.limit, 10) : undefined,
          offset: query.offset ? parseInt(query.offset, 10) : undefined,
        });
        return sendOk(reply, { transactions });
      } catch (err: any) {
        throw toHttpError(err);
      }
    },
  );

  // ── POST /wallet/transfer ─────────────────────────────────────────────────
  fastify.post(
    '/wallet/transfer',
    { preHandler: [requireCapability(CAPABILITIES.WALLET_ADMIN)] },
    async (request, reply) => {
      try {
        const body = request.body as any;
        if (!body?.fromWalletId || !body?.toWalletId || !body?.masterId) {
          return sendError(reply, 400, 'INVALID_INPUT', 'fromWalletId, toWalletId, and masterId are required');
        }

        const result = walletService.transferOwnership(
          body.fromWalletId,
          body.toWalletId,
          body.masterId,
          {
            holdingType: body.holdingType,
            amountUsd: body.amountUsd,
            quantity: body.quantity,
          },
        );
        return sendOk(reply, result, 201);
      } catch (err: any) {
        throw toHttpError(err);
      }
    },
  );

  // ── GET /wallet/:walletId/stats ───────────────────────────────────────────
  fastify.get(
    '/wallet/:walletId/stats',
    { preHandler: [requireCapability(CAPABILITIES.WALLET_READ)] },
    async (request, reply) => {
      try {
        const { walletId } = request.params as any;
        const stats = walletService.getWalletStats(walletId);
        return sendOk(reply, stats);
      } catch (err: any) {
        throw toHttpError(err);
      }
    },
  );
};

export default ownershipWalletRoutes;
