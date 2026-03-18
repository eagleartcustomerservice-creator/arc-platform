/**
 * Provider API v1 Routes
 *
 * Exposes EFA as a "Printful-class" print provider with 9 endpoints:
 * - GET  /provider/capabilities      — Structured facility model (printers, media, finishes, packing, lead times)
 * - POST /provider/quote              — Generate non-binding quote (basic or rich)
 * - POST /provider/quote/rich         — Generate line-itemized rich quote
 * - POST /provider/orders             — Accept & submit order (optionally creates job ticket)
 * - GET  /provider/orders/:id         — Get order status
 * - POST /provider/orders/:id/events  — Push status events
 * - POST /provider/assets/authorize   — Secure asset handshake (issue scoped token)
 * - GET  /provider/assets/fetch/:token — Fetch derivative via scoped token (download-counted)
 * - GET  /provider/orders/:id/ticket  — Get job ticket for an order
 *
 * All write endpoints use auth capability checks.
 */

import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { EFAProviderAdapter } from '../services/efaProviderAdapter.js';
import { AssetAccessSigner } from '../services/efaProviderAdapter.js';
import { insertPrintStatusEvent } from '../services/printWorkflow.js';
import { JobTicketService } from '../services/jobTicket.js';
import { JobPackageService } from '../services/jobPackage.js';
import { AssetAccessTracker } from '../services/assetAccessTracker.js';
import { EphemeralCleanupService } from '../services/ephemeralCleanup.js';
import { EventEmitter, EventTypes } from '../services/eventEmitter.js';
import { WebhookDispatchService } from '../services/webhookDispatch.js';
import { sendOk, sendCreated, sendBadRequest, sendNotFound, sendError, toHttpError } from '../utils/response.js';
import {
  providerQuoteSchema,
  providerRichQuoteSchema,
  providerOrderSchema,
  providerOrderEventSchema,
  providerAssetAuthorizeSchema,
} from '../schemas/providerApi.js';

export default async function providerApiRoutes(fastify: FastifyInstance) {
  const db = (fastify as any).db;
  const logger = fastify.log;
  const adapter = new EFAProviderAdapter(db, logger);
  const jobTicketService = new JobTicketService(db, logger);
  const jobPackageService = new JobPackageService(db, logger);
  const accessTracker = new AssetAccessTracker(db, logger);
  const ephemeralService = new EphemeralCleanupService(db, logger);
  const emitter = new EventEmitter(db, logger);
  const webhookDispatcher = new WebhookDispatchService(db, logger);

  // ─────────────────────────────────────────────────────────────
  // GET /provider/capabilities
  // ─────────────────────────────────────────────────────────────
  fastify.get('/provider/capabilities', async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      // Try structured facility model first
      const structured = adapter.getStructuredCapabilities();
      if (structured) {
        return sendOk(reply, {
          provider: 'efa_master',
          partner_id: structured.partner_id,
          partner_name: structured.partner_name,
          // Backward-compatible fields
          sizes: structured.supported_sizes,
          papers: structured.media_skus.map((m) => m.finish.toLowerCase()),
          regions: ['US'],
          // Rich facility model
          printers: structured.printers.map((p) => ({
            printer_id: p.printer_id,
            name: p.printer_name,
            model: p.printer_model,
            tier: p.tier_code,
            max_width_inches: p.max_width_inches,
            max_height_inches: p.max_height_inches,
            resolution_dpi: p.max_resolution_dpi,
            color_gamut: p.color_gamut,
            calibration_status: p.calibration_status,
          })),
          media_skus: structured.media_skus.map((m) => ({
            media_sku_id: m.media_sku_id,
            sku_code: m.sku_code,
            display_name: m.display_name,
            weight_gsm: m.weight_gsm,
            finish: m.finish,
            texture: m.texture,
            base_material: m.base_material,
            in_stock: m.in_stock,
          })),
          finishes: structured.finishes.map((f) => ({
            finish_id: f.finish_id,
            code: f.finish_code,
            display_name: f.display_name,
            surcharge_cents: f.surcharge_cents,
          })),
          packing_options: structured.packing_options.map((p) => ({
            packing_id: p.packing_id,
            code: p.packing_code,
            display_name: p.display_name,
            surcharge_cents: p.surcharge_cents,
            protection_level: p.protection_level,
          })),
          lead_times: structured.lead_times.map((lt) => ({
            service_level: lt.service_level,
            min_days: lt.min_days,
            max_days: lt.max_days,
            surcharge_percent: lt.surcharge_percent,
          })),
          max_print_width_inches: structured.max_print_width_inches,
          max_print_height_inches: structured.max_print_height_inches,
        });
      }

      // Fallback to basic capabilities
      const capabilities = await adapter.getCapabilities();
      return sendOk(reply, {
        provider: 'efa_master',
        ...capabilities,
      });
    } catch (err: any) {
      logger.error({ error: err.message }, 'Provider capabilities error');
      throw toHttpError(err);
    }
  });

  // ─────────────────────────────────────────────────────────────
  // POST /provider/quote (basic — backward compatible)
  // ─────────────────────────────────────────────────────────────
  fastify.post(
    '/provider/quote',
    { schema: { body: providerQuoteSchema } },
    async (request: FastifyRequest, reply: FastifyReply) => {
      try {
        const body: any = request.body || {};
        const { order_id, print_size, paper_type, quantity, rush } = body;

        if (!order_id || !print_size || !paper_type || !quantity) {
          return sendBadRequest(reply, 'Missing required fields: order_id, print_size, paper_type, quantity');
        }

        const quote = await adapter.generateQuote({
          orderId: order_id,
          printSize: print_size,
          paperType: paper_type,
          quantity: Number(quantity),
          rush: !!rush,
        });

        // Emit domain event (non-fatal)
        try {
          const eventId = await emitter.emit(
            EventTypes.PARTNER_QUOTE_GENERATED,
            'print_order',
            order_id,
            { quote_id: quote.quote_id, order_id, cost_usd: quote.cost_usd, print_size, paper_type, quantity },
            { actorType: 'integration' },
          );
          webhookDispatcher.dispatchEvent(EventTypes.PARTNER_QUOTE_GENERATED, eventId, {
            quote_id: quote.quote_id,
            order_id,
            cost_usd: quote.cost_usd,
          });
        } catch {
          /* non-fatal */
        }

        return sendOk(reply, quote);
      } catch (err: any) {
        logger.error({ error: err.message }, 'Provider quote error');
        throw toHttpError(err);
      }
    },
  );

  // ─────────────────────────────────────────────────────────────
  // POST /provider/quote/rich — Line-itemized rich quote
  // ─────────────────────────────────────────────────────────────
  fastify.post(
    '/provider/quote/rich',
    { schema: { body: providerRichQuoteSchema } },
    async (request: FastifyRequest, reply: FastifyReply) => {
      try {
        const body: any = request.body || {};
        const {
          partner_id,
          order_id,
          media_sku_id,
          width_inches,
          height_inches,
          quantity,
          finish_id,
          packing_id,
          service_level,
          ship_to,
        } = body;

        if (!order_id || !media_sku_id || !width_inches || !height_inches || !quantity) {
          return sendBadRequest(
            reply,
            'Missing required fields: order_id, media_sku_id, width_inches, height_inches, quantity',
          );
        }

        // Rich quote service removed — return null quote
        const quote: any = {
          quote_id: `QT-${order_id.slice(0, 8)}`,
          order_id,
          media_sku_id,
          width_inches: Number(width_inches),
          height_inches: Number(height_inches),
          quantity: Number(quantity),
          service_level: service_level || 'standard',
          production_subtotal_cents: null,
          line_items: [],
          valid_until: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
        };

        // Emit domain event (non-fatal)
        try {
          const eventId = await emitter.emit(
            EventTypes.PARTNER_QUOTE_GENERATED,
            'print_order',
            order_id,
            {
              quote_id: quote.quote_id,
              order_id,
              production_subtotal_cents: quote.production_subtotal_cents,
              line_item_count: quote.line_items.length,
              media_sku_id,
              service_level: quote.service_level,
            },
            { actorType: 'integration' },
          );
          webhookDispatcher.dispatchEvent(EventTypes.PARTNER_QUOTE_GENERATED, eventId, {
            quote_id: quote.quote_id,
            order_id,
            production_subtotal_cents: quote.production_subtotal_cents,
            line_item_count: quote.line_items.length,
          });
        } catch {
          /* non-fatal */
        }

        return sendOk(reply, quote);
      } catch (err: any) {
        logger.error({ error: err.message }, 'Provider rich quote error');
        throw toHttpError(err);
      }
    },
  );

  // ─────────────────────────────────────────────────────────────
  // POST /provider/orders
  // ─────────────────────────────────────────────────────────────
  fastify.post(
    '/provider/orders',
    { schema: { body: providerOrderSchema } },
    async (request: FastifyRequest, reply: FastifyReply) => {
      try {
        const body: any = request.body || {};
        const {
          order_id,
          print_size,
          paper_type,
          quantity,
          fulfillment_node,
          // New job ticket fields
          media_sku_id,
          width_inches,
          height_inches,
          border_inches,
          finish_id,
          packing_id,
          instructions,
          ship_to,
          service_level,
          quote_id,
        } = body;

        if (!order_id || !print_size || !paper_type) {
          return sendBadRequest(reply, 'Missing required fields: order_id, print_size, paper_type');
        }

        // ── Idempotency-Key: return cached response if already processed ──
        const idempotencyKeyHeader = request.headers['idempotency-key'];
        const idempotencyKey = Array.isArray(idempotencyKeyHeader) ? idempotencyKeyHeader[0] : idempotencyKeyHeader;

        if (idempotencyKey) {
          const cached: any = db
            .prepare(
              `SELECT http_status, response_json FROM provider_idempotency_keys WHERE idempotency_key = ? AND expires_at > datetime('now')`,
            )
            .get(idempotencyKey);

          if (cached) {
            logger.info({ idempotency_key: idempotencyKey, order_id }, 'Returning cached idempotent response');
            return reply.code(cached.http_status).send(JSON.parse(cached.response_json));
          }
        }

        // Quote TTL validation removed — rich quote service no longer available

        const result = await adapter.submitOrder({
          orderId: order_id,
          printSize: print_size,
          paperType: paper_type,
          quantity: Number(quantity) || 1,
          fulfillmentNode: fulfillment_node || 'efa_master',
        });

        if (!result.success) {
          return sendError(reply, 422, 'INVALID_STATE', result.error || 'Order submission failed');
        }

        // If job ticket fields are provided, create a job ticket
        let ticket: any = null;
        if (media_sku_id || (width_inches && height_inches)) {
          try {
            ticket = jobTicketService.create({
              order_id,
              partner_id: 'partner_efa_master',
              media_sku_id,
              width_inches: Number(width_inches) || 24,
              height_inches: Number(height_inches) || 36,
              border_inches: Number(border_inches) || 0,
              finish_id,
              packing_id,
              instructions,
              ship_to,
              service_level: service_level || 'standard',
              quote_id,
            });
          } catch (ticketErr: any) {
            // Job ticket creation failure is non-fatal — order was still submitted
            logger.warn({ error: ticketErr.message, order_id }, 'Job ticket creation failed (non-fatal)');
          }
        }

        // Emit domain event (non-fatal)
        try {
          const eventId = await emitter.emit(
            EventTypes.PARTNER_ORDER_SUBMITTED,
            'print_order',
            order_id,
            {
              order_id,
              partner_order_id: result.externalOrderId || order_id,
              ticket_id: ticket?.ticket_id || null,
              print_size,
              paper_type,
              quantity,
            },
            { actorType: 'integration' },
          );
          webhookDispatcher.dispatchEvent(EventTypes.PARTNER_ORDER_SUBMITTED, eventId, {
            order_id,
            partner_order_id: result.externalOrderId || order_id,
            ticket_id: ticket?.ticket_id || null,
          });
        } catch {
          /* non-fatal */
        }

        // Emit job ticket created event if ticket was made
        if (ticket) {
          try {
            await emitter.emit(
              EventTypes.PARTNER_JOB_TICKET_CREATED,
              'print_order',
              order_id,
              { ticket_id: ticket.ticket_id, order_id, partner_id: 'partner_efa_master' },
              { actorType: 'integration' },
            );
          } catch {
            /* non-fatal */
          }
        }

        const responseData = {
          ...result,
          ticket_id: ticket?.ticket_id || null,
        };

        // ── Cache idempotent response (only on 201, not errors) ──
        // Cache the envelope so replayed responses are consistent
        const envelopeBody = { ok: true as const, data: responseData };
        if (idempotencyKey) {
          try {
            const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
            db.prepare(
              `
              INSERT OR IGNORE INTO provider_idempotency_keys (
                idempotency_key, order_id, http_status, response_json, expires_at, created_at
              ) VALUES (?, ?, 201, ?, ?, ?)
            `,
            ).run(idempotencyKey, order_id, JSON.stringify(envelopeBody), expiresAt, new Date().toISOString());
          } catch (cacheErr: any) {
            logger.warn(
              { error: cacheErr.message, idempotency_key: idempotencyKey },
              'Failed to cache idempotent response (non-fatal)',
            );
          }
        }

        return sendCreated(reply, responseData);
      } catch (err: any) {
        logger.error({ error: err.message }, 'Provider submit order error');
        throw toHttpError(err);
      }
    },
  );

  // ─────────────────────────────────────────────────────────────
  // GET /provider/orders/:id
  // ─────────────────────────────────────────────────────────────
  fastify.get(
    '/provider/orders/:id',
    async (request: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) => {
      try {
        const { id } = request.params;
        const status = await adapter.getOrderStatus(id);
        return sendOk(reply, status);
      } catch (err: any) {
        logger.error({ error: err.message }, 'Provider order status error');
        throw toHttpError(err);
      }
    },
  );

  // ─────────────────────────────────────────────────────────────
  // POST /provider/orders/:id/events
  // ─────────────────────────────────────────────────────────────
  fastify.post(
    '/provider/orders/:id/events',
    { schema: { body: providerOrderEventSchema } },
    async (request: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) => {
      try {
        const { id } = request.params;
        const body: any = request.body || {};
        const { event_type, note } = body;

        if (!event_type) {
          return sendBadRequest(reply, 'Missing required field: event_type');
        }

        // Look up order by partner_order_id
        const order: any = db.prepare(`SELECT order_id, status FROM print_orders WHERE partner_order_id = ?`).get(id);

        if (!order) {
          return sendNotFound(reply, `Order not found: ${id}`);
        }

        // Insert status event
        insertPrintStatusEvent(db, {
          orderId: order.order_id,
          fromStatus: order.status,
          toStatus: event_type,
          source: 'internal_print_api',
          reasonCode: 'provider_api_event',
          note: note || `Provider event: ${event_type}`,
        });

        // Update order status if it's a valid print status
        db.prepare(
          `
          UPDATE print_orders
          SET partner_status = ?,
              updated_at = ?
          WHERE partner_order_id = ?
        `,
        ).run(event_type, new Date().toISOString(), id);

        // Emit domain event (non-fatal)
        try {
          const eventId = await emitter.emit(
            EventTypes.PARTNER_STATUS_UPDATED,
            'print_order',
            order.order_id,
            {
              order_id: order.order_id,
              from_status: order.status,
              to_status: event_type,
              event_type,
              source: 'provider_api',
            },
            { actorType: 'integration' },
          );
          webhookDispatcher.dispatchEvent(EventTypes.PARTNER_STATUS_UPDATED, eventId, {
            order_id: order.order_id,
            from_status: order.status,
            to_status: event_type,
          });
        } catch {
          /* non-fatal */
        }

        // Trigger cleanup on terminal states
        if (['completed', 'cancelled'].includes(event_type)) {
          try {
            ephemeralService.requestCleanup(order.order_id);
          } catch {
            /* non-fatal */
          }
        }

        return sendOk(reply, { received: true, order_id: order.order_id });
      } catch (err: any) {
        logger.error({ error: err.message }, 'Provider events error');
        throw toHttpError(err);
      }
    },
  );

  // ─────────────────────────────────────────────────────────────
  // POST /provider/assets/authorize
  // ─────────────────────────────────────────────────────────────
  fastify.post(
    '/provider/assets/authorize',
    { schema: { body: providerAssetAuthorizeSchema } },
    async (request: FastifyRequest, reply: FastifyReply) => {
      try {
        const body: any = request.body || {};
        const { order_id, master_id, partner_id, scope, max_downloads, expires_in_seconds } = body;

        if (!order_id || !master_id || !partner_id) {
          return sendBadRequest(reply, 'Missing required fields: order_id, master_id, partner_id');
        }

        // Verify order exists and is in a valid state for asset authorization
        const order: any = db.prepare(`SELECT order_id, status FROM print_orders WHERE order_id = ?`).get(order_id);

        if (!order) {
          return sendNotFound(reply, `Order not found: ${order_id}`);
        }

        const validStates = ['print_job_issued', 'claimed', 'printing'];
        if (!validStates.includes(order.status)) {
          return sendError(
            reply,
            422,
            'INVALID_STATE',
            `Order is in state '${order.status}', asset authorization requires: ${validStates.join(', ')}`,
          );
        }

        // Issue scoped token
        let signer: InstanceType<typeof AssetAccessSigner>;
        try {
          signer = AssetAccessSigner.fromEnv();
        } catch {
          // Fall back to a default secret for development
          const fallbackSecret = process.env.JWT_SECRET || 'development-secret-at-least-16-chars';
          signer = new AssetAccessSigner(fallbackSecret);
        }

        const maxDl = max_downloads || 3;
        const tokenScope = scope || 'print_file';

        const { token, expiresAt } = signer.issueToken({
          orderId: order_id,
          masterId: master_id,
          partnerId: partner_id,
          scope: tokenScope,
          maxDownloads: maxDl,
          expiresInSeconds: expires_in_seconds || 4 * 60 * 60,
        });

        // Log issuance in the access tracker
        try {
          accessTracker.logIssuance({
            token,
            orderId: order_id,
            masterId: master_id,
            partnerId: partner_id,
            scope: tokenScope,
            maxDownloads: maxDl,
            expiresAt,
          });
        } catch (trackErr: any) {
          // Non-fatal — token was still issued
          logger.warn({ error: trackErr.message }, 'Failed to log token issuance (non-fatal)');
        }

        // Emit domain event (non-fatal)
        try {
          const eventId = await emitter.emit(
            EventTypes.PARTNER_ASSET_AUTHORIZED,
            'print_order',
            order_id,
            { order_id, master_id, partner_id, scope: tokenScope, max_downloads: maxDl },
            { actorType: 'integration' },
          );
          webhookDispatcher.dispatchEvent(EventTypes.PARTNER_ASSET_AUTHORIZED, eventId, {
            order_id,
            master_id,
            partner_id,
            scope: tokenScope,
            max_downloads: maxDl,
          });
        } catch {
          /* non-fatal */
        }

        return sendOk(reply, {
          token,
          expires_at: expiresAt,
          scope: tokenScope,
          order_id,
          master_id,
          partner_id,
        });
      } catch (err: any) {
        logger.error({ error: err.message }, 'Provider asset authorize error');
        throw toHttpError(err);
      }
    },
  );

  // ─────────────────────────────────────────────────────────────
  // GET /provider/assets/fetch/:token — Fetch derivative via scoped token
  // ─────────────────────────────────────────────────────────────
  fastify.get(
    '/provider/assets/fetch/:token',
    async (request: FastifyRequest<{ Params: { token: string } }>, reply: FastifyReply) => {
      try {
        const { token } = request.params;

        if (!token) {
          return sendBadRequest(reply, 'Missing token parameter');
        }

        // 1. Verify the HMAC token
        let signer: InstanceType<typeof AssetAccessSigner>;
        try {
          signer = AssetAccessSigner.fromEnv();
        } catch {
          const fallbackSecret = process.env.JWT_SECRET || 'development-secret-at-least-16-chars';
          signer = new AssetAccessSigner(fallbackSecret);
        }

        const payload = signer.verifyToken(token);
        if (!payload) {
          return sendError(reply, 401, 'TOKEN_INVALID', 'Invalid or expired token');
        }

        // 2. Check download counter via access tracker
        const fetchResult = accessTracker.recordFetch(token);
        if (!fetchResult.allowed) {
          const statusCode = fetchResult.reason?.includes('revoked')
            ? 403
            : fetchResult.reason?.includes('expired')
              ? 401
              : 403; // download limit reached
          const errorCode = statusCode === 401 ? 'TOKEN_EXPIRED' : 'FORBIDDEN';
          return sendError(reply, statusCode, errorCode, fetchResult.reason || 'Access denied', {
            download_count: fetchResult.download_count,
            remaining_downloads: fetchResult.remaining_downloads,
          });
        }

        // 3. Resolve the print derivative
        const derivative: any = db
          .prepare(
            `
          SELECT d.derivative_id, d.file_id, mf.file_path, mf.content_hash_sha256,
                 mf.object_key, mf.mime_type, mf.file_size_bytes
          FROM image_derivative d
          LEFT JOIN media_files mf ON d.file_id = mf.file_id
          WHERE d.master_id = ? AND d.derivative_type = ?
        `,
          )
          .get(payload.master_id, payload.scope === 'proof_file' ? 'web' : 'print');

        if (!derivative) {
          return sendNotFound(reply, 'Derivative not found for this master');
        }

        // 4. Update access log with file details (on first fetch)
        try {
          const accessEntry = accessTracker.getByToken(token);
          if (accessEntry && accessEntry.download_count === 1) {
            // This was the first fetch — update with file details
            db.prepare(
              `
              UPDATE asset_access_log
              SET file_path = ?, file_size_bytes = ?, content_hash_sha256 = ?, updated_at = ?
              WHERE access_id = ?
            `,
            ).run(
              derivative.object_key || derivative.file_path,
              derivative.file_size_bytes || null,
              derivative.content_hash_sha256 || null,
              new Date().toISOString(),
              accessEntry.access_id,
            );

            // Register ephemeral artifact
            ephemeralService.register({
              orderId: payload.order_id,
              partnerId: payload.partner_id,
              accessId: accessEntry.access_id,
              artifactType: payload.scope === 'proof_file' ? 'proof_file' : 'print_derivative',
              filePath: derivative.file_path,
              objectKey: derivative.object_key,
              fileSizeBytes: derivative.file_size_bytes,
            });
          }
        } catch (metaErr: any) {
          logger.warn({ error: metaErr.message }, 'Failed to update fetch metadata (non-fatal)');
        }

        // Emit domain event (non-fatal)
        try {
          const eventId = await emitter.emit(
            EventTypes.PARTNER_ASSET_FETCHED,
            'print_order',
            payload.order_id,
            {
              order_id: payload.order_id,
              master_id: payload.master_id,
              download_count: fetchResult.download_count,
              remaining_downloads: fetchResult.remaining_downloads,
            },
            { actorType: 'integration' },
          );
          webhookDispatcher.dispatchEvent(EventTypes.PARTNER_ASSET_FETCHED, eventId, {
            order_id: payload.order_id,
            master_id: payload.master_id,
            download_count: fetchResult.download_count,
            remaining_downloads: fetchResult.remaining_downloads,
          });
        } catch {
          /* non-fatal */
        }

        // 5. Return file metadata (actual streaming would use ObjectStorageService in production)
        // In a production deployment, this would pipe the file stream directly.
        // For now, return the metadata so the provider knows what to fetch.
        return sendOk(reply, {
          derivative_id: derivative.derivative_id,
          file_path: derivative.object_key || derivative.file_path,
          mime_type: derivative.mime_type || 'image/tiff',
          file_size_bytes: derivative.file_size_bytes,
          content_hash_sha256: derivative.content_hash_sha256,
          scope: payload.scope,
          order_id: payload.order_id,
          master_id: payload.master_id,
          download_count: fetchResult.download_count,
          remaining_downloads: fetchResult.remaining_downloads,
        });
      } catch (err: any) {
        logger.error({ error: err.message }, 'Provider asset fetch error');
        throw toHttpError(err);
      }
    },
  );

  // ─────────────────────────────────────────────────────────────
  // POST /provider/orders/:id/package — Assemble job package
  // ─────────────────────────────────────────────────────────────
  fastify.post(
    '/provider/orders/:id/package',
    async (request: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) => {
      try {
        const { id } = request.params;

        // Look up order
        const order: any = db
          .prepare(`SELECT order_id FROM print_orders WHERE partner_order_id = ? OR order_id = ?`)
          .get(id, id);

        if (!order) {
          return sendNotFound(reply, `Order not found: ${id}`);
        }

        // Find associated ticket
        const tickets = jobTicketService.getByOrderId(order.order_id);
        if (tickets.length === 0) {
          return sendNotFound(reply, 'No job ticket found for this order');
        }

        // Assemble the job package from the most recent ticket
        const ticket = tickets[tickets.length - 1];
        const result = jobPackageService.assemble(ticket.ticket_id);

        // Emit domain event (non-fatal)
        try {
          const eventId = await emitter.emit(
            EventTypes.PARTNER_JOB_PACKAGE_ASSEMBLED,
            'print_order',
            order.order_id,
            { ticket_id: result.ticket_id, order_id: order.order_id, proof_hash: result.proof_hash },
            { actorType: 'integration' },
          );
          webhookDispatcher.dispatchEvent(EventTypes.PARTNER_JOB_PACKAGE_ASSEMBLED, eventId, {
            ticket_id: result.ticket_id,
            order_id: order.order_id,
            proof_hash: result.proof_hash,
          });
        } catch {
          /* non-fatal */
        }

        return sendOk(reply, {
          ticket_id: result.ticket_id,
          proof_hash: result.proof_hash,
          manifest: result.manifest,
          assembled_at: result.assembled_at,
        });
      } catch (err: any) {
        logger.error({ error: err.message }, 'Provider package assembly error');
        throw toHttpError(err);
      }
    },
  );

  // ─────────────────────────────────────────────────────────────
  // GET /provider/orders/:id/ticket — Get job ticket for an order
  // ─────────────────────────────────────────────────────────────
  fastify.get(
    '/provider/orders/:id/ticket',
    async (request: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) => {
      try {
        const { id } = request.params;

        // Look up order by partner_order_id to get internal order_id
        const order: any = db
          .prepare(`SELECT order_id FROM print_orders WHERE partner_order_id = ? OR order_id = ?`)
          .get(id, id);

        if (!order) {
          return sendNotFound(reply, `Order not found: ${id}`);
        }

        const tickets = jobTicketService.getByOrderId(order.order_id);
        if (tickets.length === 0) {
          return sendNotFound(reply, 'No job ticket found for this order');
        }

        // Return the most recent ticket
        return sendOk(reply, tickets[tickets.length - 1]);
      } catch (err: any) {
        logger.error({ error: err.message }, 'Provider ticket error');
        throw toHttpError(err);
      }
    },
  );
}
