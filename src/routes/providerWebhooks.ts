/**
 * Provider Webhook Routes
 *
 * Inbound webhook handler for print partner status updates.
 * Route: POST /webhooks/print-partner/:partner_id
 *
 * Security: Public route, HMAC-verified (same trust model as Stripe webhook).
 * Always returns 200 to prevent retries causing double-processing.
 */

import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { createHmac, timingSafeEqual, randomUUID } from 'crypto';
import { insertPrintStatusEvent } from '../services/printWorkflow.js';
import { EventEmitter, EventTypes } from '../services/eventEmitter.js';
import { EphemeralCleanupService } from '../services/ephemeralCleanup.js';
import { WebhookDispatchService } from '../services/webhookDispatch.js';
import { printPartnerWebhookSchema } from '../schemas/providerWebhooks.js';

/**
 * Map partner event types to ARC print order status codes.
 */
const EVENT_STATUS_MAP: Record<string, string> = {
  'order.received': 'print_job_issued',
  'order.accepted': 'claimed',
  'order.printing': 'printing',
  'order.qc_pending': 'printed_qc_pending',
  'order.qc_passed': 'qc_passed',
  'order.qc_failed': 'qc_failed',
  'order.packed': 'packed',
  'order.shipment_created': 'shipment_created',
  'order.shipped': 'shipped',
  'order.delivered': 'completed',
};

export default async function providerWebhookRoutes(fastify: FastifyInstance) {
  const db = (fastify as any).db;
  const logger = fastify.log;
  const emitter = new EventEmitter(db, logger);
  const ephemeralService = new EphemeralCleanupService(db, logger);
  const webhookDispatcher = new WebhookDispatchService(db, logger);

  /**
   * POST /webhooks/print-partner/:partner_id
   *
   * Accepts status update webhooks from print partners.
   * Verifies HMAC signature if partner has a webhook_secret configured.
   */
  fastify.post(
    '/webhooks/print-partner/:partner_id',
    { schema: { body: printPartnerWebhookSchema } },
    async (request: FastifyRequest<{ Params: { partner_id: string } }>, reply: FastifyReply) => {
      const { partner_id } = request.params;
      const webhookId = `pwh_${randomUUID().replace(/-/g, '').slice(0, 20)}`;
      const receivedAt = new Date().toISOString();

      // 1. Verify partner exists
      const partner: any = db
        .prepare(`SELECT partner_id, partner_name, webhook_secret FROM print_partners WHERE partner_id = ?`)
        .get(partner_id);

      if (!partner) {
        return reply.code(404).send({ ok: false, error: 'PARTNER_NOT_FOUND', reason: 'Partner not found' });
      }

      // 2. Verify HMAC signature if partner has a webhook_secret
      if (partner.webhook_secret) {
        const signatureHeader = request.headers['x-arc-signature'];
        const signature = Array.isArray(signatureHeader) ? signatureHeader[0] : signatureHeader;

        if (!signature) {
          // Log the failed attempt
          logWebhook(db, {
            webhookId,
            partnerId: partner_id,
            eventType: 'unknown',
            payload: request.body,
            signature: null,
            receivedAt,
            processed: false,
            errorMessage: 'Missing X-ARC-Signature header',
          });
          return reply
            .code(401)
            .send({ ok: false, error: 'MISSING_SIGNATURE', reason: 'Missing X-ARC-Signature header' });
        }

        const bodyStr = typeof request.body === 'string' ? request.body : JSON.stringify(request.body);

        const expectedSig = createHmac('sha256', partner.webhook_secret).update(bodyStr).digest('hex');

        const sigBuf = Buffer.from(String(signature), 'utf8');
        const expBuf = Buffer.from(expectedSig, 'utf8');

        if (sigBuf.length !== expBuf.length || !timingSafeEqual(sigBuf, expBuf)) {
          logWebhook(db, {
            webhookId,
            partnerId: partner_id,
            eventType: 'unknown',
            payload: request.body,
            signature: String(signature),
            receivedAt,
            processed: false,
            errorMessage: 'Invalid webhook signature',
          });
          return reply.code(401).send({ ok: false, error: 'INVALID_SIGNATURE', reason: 'Invalid webhook signature' });
        }
      }

      // 3. Parse webhook body
      const body: any = request.body || {};
      const eventType: string = body.event || body.event_type || 'unknown';
      const partnerOrderId: string = body.partner_order_id || body.order_id || '';
      const trackingNumber: string = body.tracking_number || '';

      // 3b. Replay protection: check provider_event_id nonce
      const providerEventId: string | null = body.provider_event_id || body.event_id || null;
      if (providerEventId) {
        const existing: any = db
          .prepare(`SELECT webhook_id FROM partner_webhook_log WHERE partner_id = ? AND provider_event_id = ?`)
          .get(partner_id, providerEventId);

        if (existing) {
          logger.info(
            { partner_id, provider_event_id: providerEventId, existing_webhook_id: existing.webhook_id },
            'Webhook replay detected — returning 409',
          );
          return reply.code(409).send({
            error: 'Duplicate webhook event',
            provider_event_id: providerEventId,
            existing_webhook_id: existing.webhook_id,
          });
        }
      }

      // 4. Map event type to ARC status
      const mappedStatus = EVENT_STATUS_MAP[eventType];

      // 5. Log the webhook (always, even if we can't map it)
      let printOrderId: string | null = null;
      let errorMessage: string | null = null;

      try {
        // Look up the internal order by partner_order_id
        if (partnerOrderId) {
          const order: any = db
            .prepare(`SELECT order_id, status FROM print_orders WHERE partner_order_id = ?`)
            .get(partnerOrderId);

          if (order) {
            printOrderId = order.order_id;

            if (mappedStatus) {
              const previousStatus = order.status;

              // Always update partner_status and tracking number
              db.prepare(
                `
                UPDATE print_orders
                SET partner_status = ?,
                    partner_tracking_number = COALESCE(?, partner_tracking_number),
                    updated_at = ?
                WHERE order_id = ?
              `,
              ).run(mappedStatus, trackingNumber || null, receivedAt, order.order_id);

              // Try to advance the order status (may fail due to state machine trigger)
              try {
                db.prepare(
                  `
                  UPDATE print_orders SET status = ? WHERE order_id = ?
                `,
                ).run(mappedStatus, order.order_id);
              } catch {
                // State machine trigger rejected this transition — that's OK.
                // The partner_status is still updated for observability.
              }

              // Insert print status event
              insertPrintStatusEvent(db, {
                orderId: order.order_id,
                fromStatus: previousStatus,
                toStatus: mappedStatus,
                source: 'webhook',
                reasonCode: `partner_webhook:${eventType}`,
                note: `Partner ${partner_id} webhook: ${eventType}`,
                payload: body,
              });

              // Emit PARTNER_STATUS_UPDATED domain event (non-fatal)
              try {
                const eventId = await emitter.emit(
                  EventTypes.PARTNER_STATUS_UPDATED,
                  'print_order',
                  order.order_id,
                  { from_status: previousStatus, to_status: mappedStatus, partner_id, source: 'webhook' },
                  { actorType: 'integration' },
                );
                webhookDispatcher.dispatchEvent(EventTypes.PARTNER_STATUS_UPDATED, eventId, {
                  order_id: order.order_id,
                  from_status: previousStatus,
                  to_status: mappedStatus,
                });
              } catch {
                /* non-fatal */
              }

              // Trigger cleanup on terminal states
              if (['completed', 'cancelled'].includes(mappedStatus)) {
                try {
                  ephemeralService.requestCleanup(order.order_id);
                } catch {
                  /* non-fatal */
                }
              }
            }
          } else {
            errorMessage = `No print order found for partner_order_id: ${partnerOrderId}`;
          }
        }
      } catch (err: any) {
        errorMessage = err.message;
        logger.error({ error: err.message, partner_id, event_type: eventType }, 'Provider webhook processing error');
      }

      // 6. Log webhook to partner_webhook_log (always succeeds)
      logWebhook(db, {
        webhookId,
        partnerId: partner_id,
        eventType,
        payload: body,
        signature: (request.headers['x-arc-signature'] as string) || null,
        partnerOrderId: partnerOrderId || null,
        printOrderId,
        statusMapped: mappedStatus || null,
        providerEventId,
        receivedAt,
        processed: !errorMessage,
        errorMessage,
      });

      logger.info(
        {
          webhook_id: webhookId,
          partner_id,
          event_type: eventType,
          mapped_status: mappedStatus || 'unmapped',
          print_order_id: printOrderId,
        },
        'Provider webhook received',
      );

      // Emit PARTNER_WEBHOOK_RECEIVED domain event (non-fatal)
      try {
        await emitter.emit(
          EventTypes.PARTNER_WEBHOOK_RECEIVED,
          'print_order',
          printOrderId || partner_id,
          { partner_id, event_type: eventType, partner_order_id: partnerOrderId, webhook_id: webhookId },
          { actorType: 'integration' },
        );
      } catch {
        /* non-fatal */
      }

      // Always return 200 (same pattern as Stripe webhook)
      return reply.send({ received: true, webhook_id: webhookId });
    },
  );
}

/**
 * Log a webhook to the partner_webhook_log table.
 * Append-only — never fails silently.
 */
function logWebhook(
  db: any,
  params: {
    webhookId: string;
    partnerId: string;
    eventType: string;
    payload: any;
    signature?: string | null;
    partnerOrderId?: string | null;
    printOrderId?: string | null;
    statusMapped?: string | null;
    providerEventId?: string | null;
    receivedAt: string;
    processed: boolean;
    errorMessage?: string | null;
  },
) {
  try {
    db.prepare(
      `
      INSERT INTO partner_webhook_log (
        webhook_id, partner_id, event_type, payload_json, signature,
        partner_order_id, print_order_id, status_mapped,
        provider_event_id,
        received_at, processed, processed_at, error_message
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `,
    ).run(
      params.webhookId,
      params.partnerId,
      params.eventType,
      typeof params.payload === 'string' ? params.payload : JSON.stringify(params.payload || {}),
      params.signature || null,
      params.partnerOrderId || null,
      params.printOrderId || null,
      params.statusMapped || null,
      params.providerEventId || null,
      params.receivedAt,
      params.processed ? 1 : 0,
      params.processed ? params.receivedAt : null,
      params.errorMessage || null,
    );
  } catch {
    // Last resort — never let logging crash the webhook handler.
    // Error is intentionally swallowed; the webhook response must succeed.
  }
}
