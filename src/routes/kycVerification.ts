/**
 * KYC Verification API Routes
 *
 * Endpoints for identity verification, compliance checks, and transaction limits
 */

import type { FastifyPluginAsync } from 'fastify';
import type { FastifyRequest } from 'fastify';
import type { Database } from 'better-sqlite3';
import { PassThrough } from 'node:stream';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { getMutationContext } from '../services/mutationGate.js';
import { sendOk, sendError } from '../utils/response.js';
import { KycVerificationService } from '../services/kycVerificationService.js';
import { CAPABILITIES } from '../auth/capabilities.js';
import { requireCapability } from '../auth/guard.js';

function captureRawBody(request: FastifyRequest, payload: any, done: (err: Error | null, payload?: any) => void) {
  const chunks: Buffer[] = [];
  const stream = new PassThrough();
  payload.on('data', (chunk: any) => {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    chunks.push(buffer);
    stream.write(buffer);
  });
  payload.on('end', () => {
    (request as any).rawBody = Buffer.concat(chunks);
    stream.end();
    done(null, stream);
  });
  payload.on('error', (err: any) => done(err));
}

function verifyPersonaSignature(rawBody: Buffer, signatureHeader: string | undefined, secret: string | undefined): boolean {
  if (!secret || !signatureHeader || !rawBody.length) return false;
  // Persona header format: "t=<epoch>,v1=<hex_hmac>"
  const tMatch = signatureHeader.match(/t=(\d+)/);
  const v1Match = signatureHeader.match(/v1=([0-9a-f]+)/i);
  if (!tMatch || !v1Match) return false;
  const timestamp = tMatch[1];
  const receivedHmac = v1Match[1];
  // Reject replay attacks: timestamp must be within 5 minutes
  const ageSec = Math.floor(Date.now() / 1000) - parseInt(timestamp, 10);
  if (ageSec > 300 || ageSec < -60) return false;
  const signedPayload = `${timestamp}.${rawBody.toString('utf8')}`;
  const expectedHmac = createHmac('sha256', secret).update(signedPayload).digest('hex');
  const a = Buffer.from(receivedHmac.toLowerCase());
  const b = Buffer.from(expectedHmac);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

const routes: FastifyPluginAsync = async (fastify) => {
  const db = (fastify as any).db as Database;
  const logger = fastify.log;
  const kycService = new KycVerificationService(db, logger);

  /**
   * POST /ops/kyc/verifications
   * Initiate a new KYC verification for the authenticated user
   */
  fastify.post('/ops/kyc/verifications', async (request, reply) => {
    const ctx = getMutationContext(request, reply);

    const { verification_type, verification_level } = request.body as {
      verification_type?: 'identity' | 'address' | 'document' | 'selfie' | 'full_kyc';
      verification_level?: 'basic' | 'standard' | 'enhanced';
    };

    try {
      const verification = await kycService.initiateVerification({
        person_id: ctx.actor.actor_person_id,
        verification_type,
        verification_level,
        ip_address: request.ip,
        user_agent: request.headers['user-agent'],
      });

      return sendOk(reply, {
        verification_id: verification.verification_id,
        status: verification.status,
        verification_level: verification.verification_level,
        provider: verification.provider,
      });
    } catch (error) {
      if (error instanceof Error && error.message.includes('already has valid')) {
        return sendError(reply, 409, 'VERIFICATION_EXISTS', error.message);
      }
      throw error;
    }
  });

  /**
   * GET /ops/kyc/verifications/me
   * Get current user's latest KYC verification status
   */
  fastify.get('/ops/kyc/verifications/me', async (request, reply) => {
    const ctx = getMutationContext(request, reply);

    const verification = kycService.getLatestVerification(ctx.actor.actor_person_id);

    if (!verification) {
      return sendOk(reply, {
        has_verification: false,
        verification_required: true,
      });
    }

    return sendOk(reply, {
      has_verification: true,
      verification_id: verification.verification_id,
      status: verification.status,
      verification_level: verification.verification_level,
      risk_level: verification.risk_level,
      identity_verified: (verification as any).identity_verified === 1,
      address_verified: (verification as any).address_verified === 1,
      expires_at: (verification as any).expires_at,
    });
  });

  /**
   * GET /ops/kyc/limits/me
   * Get current user's transaction limits based on KYC level
   */
  fastify.get('/ops/kyc/limits/me', async (request, reply) => {
    const ctx = getMutationContext(request, reply);

    const limits = kycService.getTransactionLimits(ctx.actor.actor_person_id);

    return sendOk(reply, {
      limits: {
        max_single_purchase: limits.max_single_purchase_usd,
        max_daily_purchase: limits.max_daily_purchase_usd,
        max_monthly_purchase: limits.max_monthly_purchase_usd,
        can_trade_marketplace: limits.can_trade_marketplace,
        can_purchase_fractional: limits.can_purchase_fractional,
        can_withdraw_funds: limits.can_withdraw_funds,
      },
    });
  });

  /**
   * POST /ops/kyc/check-transaction
   * Check if a proposed transaction is allowed based on KYC limits
   */
  fastify.post('/ops/kyc/check-transaction', async (request, reply) => {
    const ctx = getMutationContext(request, reply);

    const { transaction_type, amount_usd } = request.body as {
      transaction_type: 'purchase' | 'sale' | 'withdrawal';
      amount_usd: number;
    };

    if (!transaction_type || !amount_usd) {
      return sendError(reply, 400, 'MISSING_REQUIRED_FIELDS', 'transaction_type and amount_usd are required');
    }

    const result = await kycService.checkTransactionAllowed({
      person_id: ctx.actor.actor_person_id,
      transaction_type,
      amount_usd,
    });

    return sendOk(reply, {
      allowed: result.allowed,
      reason: result.reason,
    });
  });

  /**
   * POST /ops/kyc/webhooks/persona
   * Webhook endpoint for Persona verification events
   */
  fastify.post('/ops/kyc/webhooks/persona', {
    preParsing: (request, _reply, payload, done) => {
      captureRawBody(request, payload, done);
    },
  }, async (request, reply) => {
    const payload = request.body as Record<string, any>;
    const signature = request.headers['persona-signature'] as string | undefined;
    const rawBody = (request as any).rawBody as Buffer | undefined;

    const signature_verified = rawBody
      ? verifyPersonaSignature(rawBody, signature, process.env.PERSONA_WEBHOOK_SECRET)
      : false;

    // Store webhook for processing
    const webhook_id = kycService.storeWebhook({
      provider: 'persona',
      provider_event_type: payload.type || 'unknown',
      provider_event_id: payload.data?.id,
      raw_payload: payload,
      signature,
      signature_verified,
      ip_address: request.ip,
    });

    try {
      // Process webhook based on event type
      if (payload.type === 'inquiry.completed' || payload.type === 'inquiry.approved') {
        const inquiry_id = payload.data?.id;
        const status = payload.data?.attributes?.status;

        // Find verification by provider_inquiry_id
        const verification: any = db
          .prepare('SELECT verification_id FROM kyc_verifications WHERE provider_inquiry_id = ?')
          .get(inquiry_id);

        if (verification) {
          kycService.updateVerificationStatus({
            verification_id: verification.verification_id,
            status: status === 'approved' ? 'approved' : status === 'declined' ? 'rejected' : 'in_progress',
            identity_verified: status === 'approved',
            document_verified: status === 'approved',
            extracted_data: payload.data?.attributes?.fields || {},
          });

          kycService.markWebhookProcessed(webhook_id);
        }
      }

      return sendOk(reply, { received: true });
    } catch (error) {
      logger.error(`Error processing Persona webhook ${webhook_id}: ${error}`);
      kycService.markWebhookProcessed(webhook_id, error instanceof Error ? error.message : 'Unknown error');
      return sendOk(reply, { received: true }); // Still return 200 to prevent retries
    }
  });

  /**
   * GET /ops/kyc/admin/pending-reviews
   * Get list of KYC verifications requiring manual review (admin only)
   */
  fastify.get('/ops/kyc/admin/pending-reviews', {
    preHandler: [requireCapability(CAPABILITIES.OPS_KYC_ADMIN)],
  }, async (request, reply) => {
    const ctx = getMutationContext(request, reply);

    const pending = db
      .prepare(
        `SELECT * FROM v_pending_kyc_reviews
         ORDER BY days_pending DESC
         LIMIT 50`
      )
      .all();

    return sendOk(reply, { pending_reviews: pending });
  });

  /**
   * POST /ops/kyc/admin/verifications/:id/approve
   * Manually approve a KYC verification (admin only)
   */
  fastify.post('/ops/kyc/admin/verifications/:id/approve', {
    preHandler: [requireCapability(CAPABILITIES.OPS_KYC_ADMIN)],
  }, async (request, reply) => {
    const ctx = getMutationContext(request, reply);

    const { id } = request.params as { id: string };
    const { notes } = request.body as { notes?: string };

    kycService.updateVerificationStatus({
      verification_id: id,
      status: 'approved',
      identity_verified: true,
      document_verified: true,
    });

    // Record reviewer
    db.prepare(
      'UPDATE kyc_verifications SET reviewed_by = ?, reviewed_at = datetime(\'now\'), reviewer_notes = ? WHERE verification_id = ?'
    ).run(ctx.actor.actor_person_id, notes, id);

    return sendOk(reply, { approved: true });
  });

  /**
   * POST /ops/kyc/admin/verifications/:id/reject
   * Manually reject a KYC verification (admin only)
   */
  fastify.post('/ops/kyc/admin/verifications/:id/reject', {
    preHandler: [requireCapability(CAPABILITIES.OPS_KYC_ADMIN)],
  }, async (request, reply) => {
    const ctx = getMutationContext(request, reply);

    const { id } = request.params as { id: string };
    const { reason, notes } = request.body as { reason: string; notes?: string };

    if (!reason) {
      return sendError(reply, 400, 'MISSING_REASON', 'Rejection reason is required');
    }

    kycService.updateVerificationStatus({
      verification_id: id,
      status: 'rejected',
      status_reason: reason,
    });

    // Record reviewer
    db.prepare(
      'UPDATE kyc_verifications SET reviewed_by = ?, reviewed_at = datetime(\'now\'), reviewer_notes = ? WHERE verification_id = ?'
    ).run(ctx.actor.actor_person_id, notes, id);

    return sendOk(reply, { rejected: true, reason });
  });

  /**
   * GET /ops/kyc/admin/stats
   * Get KYC verification statistics (admin only)
   */
  fastify.get('/ops/kyc/admin/stats', {
    preHandler: [requireCapability(CAPABILITIES.OPS_KYC_ADMIN)],
  }, async (request, reply) => {
    const ctx = getMutationContext(request, reply);

    const stats = {
      total_verifications: db.prepare('SELECT COUNT(*) as count FROM kyc_verifications').get() as { count: number },
      approved: db.prepare('SELECT COUNT(*) as count FROM kyc_verifications WHERE status = \'approved\'').get() as { count: number },
      pending: db.prepare('SELECT COUNT(*) as count FROM kyc_verifications WHERE status IN (\'pending\', \'in_progress\')').get() as { count: number },
      rejected: db.prepare('SELECT COUNT(*) as count FROM kyc_verifications WHERE status = \'rejected\'').get() as { count: number },
      by_level: db.prepare('SELECT verification_level, COUNT(*) as count FROM kyc_verifications WHERE status = \'approved\' GROUP BY verification_level').all(),
      by_risk: db.prepare('SELECT risk_level, COUNT(*) as count FROM kyc_verifications WHERE status = \'approved\' AND risk_level IS NOT NULL GROUP BY risk_level').all(),
    };

    return sendOk(reply, { stats });
  });
};

export default routes;
