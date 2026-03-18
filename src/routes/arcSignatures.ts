/**
 * ARC Signatures — Route Plugin
 *
 * Endpoints:
 *   POST /licensing/deals/:deal_id/signatures/send  — send for signature
 *   GET  /licensing/deals/:deal_id/signatures        — list envelopes
 *   POST /licensing/signatures/webhook               — provider webhook (public)
 */

import { FastifyPluginAsync } from 'fastify';
import { createHash } from 'node:crypto';
import { PassThrough } from 'node:stream';
import { sendOk, sendError, toHttpError } from '../utils/response.js';
import {
  sendForSignatureBody,
  signatureWebhookBody,
  listSignatureWebhookEventsQuery,
} from '../schemas/licensingDealRoom.js';
import {
  strictHeadersEnabled,
  getHeaderValue,
  parseProvider,
  getProviderAdapter,
} from '../services/signatureWebhookAuth.js';
import type {
  SendForSignatureInput,
  WebhookPayload,
} from '../types/licensingDealRoom.js';

function captureRawBody(request: any, payload: any, done: (err: Error | null, payload?: any) => void) {
  const chunks: Buffer[] = [];
  const stream = new PassThrough();

  payload.on('data', (chunk: any) => {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    chunks.push(buffer);
    stream.write(buffer);
  });

  payload.on('end', () => {
    request.rawBody = Buffer.concat(chunks);
    stream.end();
    done(null, stream);
  });

  payload.on('error', (err: any) => done(err));
}

function sha256Hex(buf: Buffer): string {
  return createHash('sha256').update(buf).digest('hex');
}

const arcSignaturesRoutes: FastifyPluginAsync = async (fastify) => {
  const sigSvc = () => (fastify as any).contractSignaturesService;
  const reducer = () => (fastify as any).contractToRightsReducer;
  const parseOptionalInt = (v: unknown): number | undefined => {
    if (v === undefined || v === null || v === '') return undefined;
    const n = typeof v === 'number' ? v : Number.parseInt(String(v), 10);
    return Number.isFinite(n) ? n : undefined;
  };

  // ── POST /licensing/deals/:deal_id/signatures/send ──────────────
  fastify.post('/licensing/deals/:deal_id/signatures/send', {
    schema: { body: sendForSignatureBody },
  }, async (request, reply) => {
    try {
      const { deal_id } = request.params as { deal_id: string };
      const body = request.body as SendForSignatureInput;
      const actor = (request as any).actor?.sub ?? 'system';
      const envelope = sigSvc().send(deal_id, body, actor);
      return sendOk(reply, { envelope }, 201);
    } catch (err) {
      throw toHttpError(err);
    }
  });

  // ── GET /licensing/deals/:deal_id/signatures ────────────────────
  fastify.get('/licensing/deals/:deal_id/signatures', async (request, reply) => {
    try {
      const { deal_id } = request.params as { deal_id: string };
      const envelopes = sigSvc().listEnvelopes(deal_id);
      return sendOk(reply, { envelopes });
    } catch (err) {
      throw toHttpError(err);
    }
  });

  // ── GET /licensing/signatures/:envelope_id/webhook-events ─────
  fastify.get('/licensing/signatures/:envelope_id/webhook-events', {
    schema: { querystring: listSignatureWebhookEventsQuery },
  }, async (request, reply) => {
    try {
      const { envelope_id } = request.params as { envelope_id: string };
      const query = request.query as { limit?: string | number; offset?: string | number };
      const envelope = sigSvc().getEnvelope(envelope_id);
      if (!envelope) {
        throw new Error(`Envelope not found: ${envelope_id}`);
      }

      const limit = parseOptionalInt(query.limit) ?? 50;
      const offset = parseOptionalInt(query.offset) ?? 0;
      const events = sigSvc().listWebhookReceipts({
        envelope_id,
        limit,
        offset,
      });

      return sendOk(reply, {
        envelope,
        events,
        pagination: { limit, offset, count: events.length },
      });
    } catch (err) {
      throw toHttpError(err);
    }
  });

  // ── POST /licensing/signatures/:envelope_id/replay ─────────────
  fastify.post('/licensing/signatures/:envelope_id/replay', async (request, reply) => {
    try {
      const { envelope_id } = request.params as { envelope_id: string };
      const envelope = sigSvc().getEnvelope(envelope_id);
      if (!envelope) {
        throw new Error(`Envelope not found: ${envelope_id}`);
      }

      if (envelope.status !== 'SIGNED' && envelope.status !== 'SIGNED_REDUCED') {
        return sendError(reply, 400, 'ENVELOPE_NOT_REPLAYABLE', 'Envelope must be SIGNED or SIGNED_REDUCED');
      }

      const result = reducer().reduce(envelope_id);
      const updated = sigSvc().getEnvelope(envelope_id);
      return sendOk(reply, { envelope: updated, reducer: result });
    } catch (err) {
      throw toHttpError(err);
    }
  });

  // ── POST /licensing/signatures/webhook ──────────────────────────
  // Public endpoint — e-sign providers POST status updates here
  fastify.post('/licensing/signatures/webhook', {
    schema: { body: signatureWebhookBody },
    preParsing: (request, _reply, payload, done) => {
      captureRawBody(request, payload, done);
    },
  }, async (request, reply) => {
    try {
      const body = request.body as WebhookPayload;
      const rawBody = ((request as any).rawBody as Buffer | undefined) ?? Buffer.from(JSON.stringify(body), 'utf8');
      const strictHeaders = strictHeadersEnabled();

      const providerHeaderRaw = getHeaderValue(request.headers as Record<string, unknown>, 'x-arc-provider');
      const signature = getHeaderValue(request.headers as Record<string, unknown>, 'x-arc-signature');
      const timestamp = getHeaderValue(request.headers as Record<string, unknown>, 'x-arc-timestamp');
      const providerEventHeader = getHeaderValue(request.headers as Record<string, unknown>, 'x-arc-event-id');
      const providerHeader = parseProvider(providerHeaderRaw);
      const providerBody = parseProvider(body.provider);

      if (providerHeaderRaw && !providerHeader) {
        return sendError(reply, 400, 'INVALID_PROVIDER', 'Invalid x-arc-provider header');
      }
      if (body.provider && !providerBody) {
        return sendError(reply, 400, 'INVALID_PROVIDER', 'Invalid provider in webhook payload');
      }
      if (strictHeaders && !providerHeader) {
        return sendError(reply, 400, 'MISSING_PROVIDER', 'Missing x-arc-provider header');
      }
      if (providerHeader && providerBody && providerHeader !== providerBody) {
        return sendError(reply, 400, 'PROVIDER_MISMATCH', 'x-arc-provider does not match payload provider');
      }

      const provider = providerHeader ?? providerBody ?? 'OTHER';

      if (strictHeaders && !providerEventHeader) {
        return sendError(reply, 400, 'MISSING_EVENT_ID', 'Missing x-arc-event-id header');
      }
      if (strictHeaders && (!signature || !timestamp)) {
        return sendError(reply, 401, 'MISSING_SIGNATURE', 'Missing x-arc-signature or x-arc-timestamp header');
      }

      const providerEventId = providerEventHeader
        ?? body.provider_event_id
        ?? body.event_id
        ?? sha256Hex(rawBody);

      if (strictHeaders && body.provider_event_id && body.provider_event_id !== providerEventId) {
        return sendError(reply, 400, 'EVENT_ID_MISMATCH', 'x-arc-event-id does not match payload provider_event_id');
      }
      if (strictHeaders && body.event_id && body.event_id !== providerEventId) {
        return sendError(reply, 400, 'EVENT_ID_MISMATCH', 'x-arc-event-id does not match payload event_id');
      }

      const shouldVerifySignature = strictHeaders || Boolean(signature || timestamp);
      if (shouldVerifySignature) {
        if (!signature || !timestamp) {
          return sendError(reply, 401, 'MISSING_SIGNATURE', 'Missing x-arc-signature or x-arc-timestamp header');
        }

        const verification = getProviderAdapter(provider).verify({
          rawBody,
          timestamp,
          signature,
        });
        if (!verification.ok) {
          return sendError(
            reply,
            verification.statusCode ?? 401,
            verification.code ?? 'INVALID_SIGNATURE',
            verification.reason ?? 'Invalid webhook signature',
          );
        }
      }

      const receipt = sigSvc().claimWebhookReceipt({
        provider,
        provider_event_id: providerEventId,
        envelope_id: body.envelope_id,
        payload_sha256: sha256Hex(rawBody),
        signature: signature ?? null,
      });

      if (receipt.conflict) {
        return sendError(
          reply,
          409,
          receipt.conflict.code,
          receipt.conflict.reason,
          {
            provider_event_id: providerEventId,
            receipt_id: receipt.receipt_id,
          },
        );
      }

      if (!receipt.claimed) {
        return sendOk(reply, {
          duplicate: true,
          provider_event_id: providerEventId,
          receipt_id: receipt.receipt_id,
          envelope: sigSvc().getEnvelope(body.envelope_id),
        });
      }

      const before = sigSvc().getEnvelope(body.envelope_id);
      const payloadForIngest: WebhookPayload = {
        ...body,
        provider,
        provider_event_id: providerEventId,
      };
      const updated = sigSvc().ingestWebhook(payloadForIngest);

      const shouldReduce = Boolean(
        updated
          && updated.status === 'SIGNED'
          && before?.status !== 'SIGNED'
          && before?.status !== 'SIGNED_REDUCED',
      );

      // If the envelope is now SIGNED, trigger the reducer
      if (shouldReduce) {
        const result = reducer().reduce(updated.envelope_id);
        return sendOk(reply, {
          duplicate: false,
          provider_event_id: providerEventId,
          receipt_id: receipt.receipt_id,
          envelope: updated,
          reducer: result,
        });
      }

      return sendOk(reply, {
        duplicate: false,
        provider_event_id: providerEventId,
        receipt_id: receipt.receipt_id,
        envelope: updated,
      });
    } catch (err) {
      throw toHttpError(err);
    }
  });
};

export default arcSignaturesRoutes;
