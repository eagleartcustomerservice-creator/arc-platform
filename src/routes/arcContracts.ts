/**
 * ARC Contracts — Route Plugin
 *
 * Endpoints:
 *   POST /licensing/templates                           — create template
 *   GET  /licensing/templates                           — list templates
 *   GET  /licensing/templates/:template_id              — get template
 *   POST /licensing/templates/:template_id/activate     — activate template
 *   POST /licensing/templates/:template_id/deactivate   — deactivate template
 *   GET  /licensing/metrics                             — dashboard aggregates
 *   GET  /licensing/deals/:deal_id/contract-snapshot    — full contracts workspace snapshot
 *   POST /licensing/deals/:deal_id/documents/generate   — generate doc from template
 *   POST /licensing/deals/:deal_id/documents/upload     — upload redlined doc
 *   GET  /licensing/deals/:deal_id/documents            — list documents
 *   GET  /licensing/documents/:doc_id                   — get document
 *   GET  /licensing/documents/:doc_id/timeline          — document-level timeline
 *   GET  /licensing/documents/:doc_id/download          — download document artifact
 *   POST /licensing/documents/:doc_id/signed-url        — issue tokenized public URL
 *   GET  /public/licensing/documents/:doc_id            — tokenized public download
 *   PATCH /licensing/documents/:doc_id/status           — transition status
 *   POST /licensing/documents/:doc_id/void              — void document
 *   GET  /licensing/deals/:deal_id/approvals            — list approvals for a deal
 *   GET  /licensing/approvals                            — global approval queue
 *   POST /licensing/deals/:deal_id/approvals            — request approval
 *   PATCH /licensing/approvals/:approval_id             — decide approval
 */

import { FastifyPluginAsync } from 'fastify';
import ObjectStorageService from '../services/objectStorage.js';
import MediaSigningService, { type SignedMediaDisposition } from '../services/mediaSigning.js';
import { sendError, sendOk, toHttpError } from '../utils/response.js';
import {
  createTemplateBody,
  generateDocumentBody,
  uploadDocumentBody,
  contractDocumentSignedUrlBody,
  listDocumentTimelineQuery,
  updateDocumentStatusBody,
  voidDocumentBody,
  requestApprovalBody,
  decideApprovalBody,
  listApprovalsQuery,
  listDealApprovalsQuery,
  contractMetricsQuery,
  contractDealSnapshotQuery,
} from '../schemas/licensingDealRoom.js';
import type {
  CreateTemplateInput,
  GenerateDocumentInput,
  UploadDocumentInput,
  UpdateDocumentStatusInput,
  VoidDocumentInput,
  RequestApprovalInput,
  DecideApprovalInput,
  ApprovalStatus,
} from '../types/licensingDealRoom.js';

const arcContractsRoutes: FastifyPluginAsync = async (fastify) => {
  const svc = () => (fastify as any).contractManagementService;
  const dealSvc = () => (fastify as any).licensingDealRoomService;
  const storage = ObjectStorageService.fromEnv();
  const signing = MediaSigningService.fromEnv();
  const parseOptionalInt = (v: unknown): number | undefined => {
    if (v === undefined || v === null || v === '') return undefined;
    const n = typeof v === 'number' ? v : Number.parseInt(String(v), 10);
    return Number.isFinite(n) ? n : undefined;
  };
  const parseStorageUriToObjectKey = (storageUri: string): string | null => {
    const v = storageUri.trim();
    if (!v) return null;
    if (/^s3:\/\/[^/]+\/.+$/i.test(v) || /^r2:\/\/[^/]+\/.+$/i.test(v)) {
      const slash = v.indexOf('/', v.indexOf('://') + 3);
      return slash >= 0 ? v.slice(slash + 1) : null;
    }
    if (v.includes('://')) return null;
    if (v.startsWith('/')) return null;
    return v;
  };
  const mimeForDocFormat = (docFormat: string): string => {
    if (docFormat === 'PDF') return 'application/pdf';
    return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  };
  const normalizeDisposition = (value: unknown): SignedMediaDisposition => {
    if (value === 'attachment') return 'attachment';
    return 'inline';
  };
  const safeFilename = (docId: string, docFormat: string): string =>
    `contract-${docId}.${docFormat.toLowerCase()}`;

  // ── POST /licensing/templates ───────────────────────────────────
  fastify.post('/licensing/templates', {
    schema: { body: createTemplateBody },
  }, async (request, reply) => {
    try {
      const body = request.body as CreateTemplateInput;
      const actor = (request as any).actor?.sub ?? 'system';
      const template = svc().createTemplate(body, actor);
      return sendOk(reply, { template }, 201);
    } catch (err) {
      throw toHttpError(err);
    }
  });

  // ── GET /licensing/templates ────────────────────────────────────
  fastify.get('/licensing/templates', async (request, reply) => {
    try {
      const query = request.query as { active_only?: string; limit?: string; offset?: string };
      const result = svc().listTemplates({
        active_only: query.active_only !== 'false',
        limit: query.limit ? parseInt(query.limit, 10) : undefined,
        offset: query.offset ? parseInt(query.offset, 10) : undefined,
      });
      return sendOk(reply, result);
    } catch (err) {
      throw toHttpError(err);
    }
  });

  // ── GET /licensing/templates/:template_id ──────────────────────
  fastify.get('/licensing/templates/:template_id', async (request, reply) => {
    try {
      const { template_id } = request.params as { template_id: string };
      const template = svc().getTemplate(template_id);
      if (!template) {
        throw new Error(`Template not found: ${template_id}`);
      }
      return sendOk(reply, { template });
    } catch (err) {
      throw toHttpError(err);
    }
  });

  // ── POST /licensing/templates/:template_id/activate ───────────
  fastify.post('/licensing/templates/:template_id/activate', async (request, reply) => {
    try {
      const { template_id } = request.params as { template_id: string };
      const actor = (request as any).actor?.sub ?? 'system';
      const template = svc().setTemplateActive(template_id, true, actor);
      return sendOk(reply, { template });
    } catch (err) {
      throw toHttpError(err);
    }
  });

  // ── POST /licensing/templates/:template_id/deactivate ─────────
  fastify.post('/licensing/templates/:template_id/deactivate', async (request, reply) => {
    try {
      const { template_id } = request.params as { template_id: string };
      const actor = (request as any).actor?.sub ?? 'system';
      const template = svc().setTemplateActive(template_id, false, actor);
      return sendOk(reply, { template });
    } catch (err) {
      throw toHttpError(err);
    }
  });

  // ── GET /licensing/metrics ─────────────────────────────────────
  fastify.get('/licensing/metrics', {
    schema: { querystring: contractMetricsQuery },
  }, async (request, reply) => {
    try {
      const query = request.query as { deal_id?: string };
      const metrics = svc().getMetrics({ deal_id: query.deal_id });
      return sendOk(reply, { metrics });
    } catch (err) {
      throw toHttpError(err);
    }
  });

  // ── GET /licensing/deals/:deal_id/contract-snapshot ──────────
  fastify.get('/licensing/deals/:deal_id/contract-snapshot', {
    schema: { querystring: contractDealSnapshotQuery },
  }, async (request, reply) => {
    try {
      const { deal_id } = request.params as { deal_id: string };
      const q = request.query as {
        event_type?: string;
        events_limit?: number | string;
        events_offset?: number | string;
        approvals_limit?: number | string;
        approvals_offset?: number | string;
      };

      const room = dealSvc().getDeal(deal_id);
      if (!room) {
        return sendError(reply, 404, 'NOT_FOUND', `Deal not found: ${deal_id}`);
      }

      const contracts = svc().getDealContractSnapshot(deal_id, {
        event_type: q.event_type,
        events_limit: parseOptionalInt(q.events_limit),
        events_offset: parseOptionalInt(q.events_offset),
        approvals_limit: parseOptionalInt(q.approvals_limit),
        approvals_offset: parseOptionalInt(q.approvals_offset),
      });

      return sendOk(reply, { room, contracts });
    } catch (err) {
      throw toHttpError(err);
    }
  });

  // ── POST /licensing/deals/:deal_id/documents/generate ──────────
  fastify.post('/licensing/deals/:deal_id/documents/generate', {
    schema: { body: generateDocumentBody },
  }, async (request, reply) => {
    try {
      const { deal_id } = request.params as { deal_id: string };
      const body = request.body as GenerateDocumentInput;
      const actor = (request as any).actor?.sub ?? 'system';
      const document = svc().generateFromTemplate(deal_id, body, actor);
      return sendOk(reply, { document }, 201);
    } catch (err) {
      throw toHttpError(err);
    }
  });

  // ── POST /licensing/deals/:deal_id/documents/upload ────────────
  fastify.post('/licensing/deals/:deal_id/documents/upload', {
    schema: { body: uploadDocumentBody },
  }, async (request, reply) => {
    try {
      const { deal_id } = request.params as { deal_id: string };
      const body = request.body as UploadDocumentInput;
      const actor = (request as any).actor?.sub ?? 'system';
      const document = svc().uploadDocument(deal_id, body, actor);
      return sendOk(reply, { document }, 201);
    } catch (err) {
      throw toHttpError(err);
    }
  });

  // ── GET /licensing/deals/:deal_id/documents ────────────────────
  fastify.get('/licensing/deals/:deal_id/documents', async (request, reply) => {
    try {
      const { deal_id } = request.params as { deal_id: string };
      const documents = svc().listDocuments(deal_id);
      return sendOk(reply, { documents });
    } catch (err) {
      throw toHttpError(err);
    }
  });

  // ── GET /licensing/documents/:doc_id ───────────────────────────
  fastify.get('/licensing/documents/:doc_id', async (request, reply) => {
    try {
      const { doc_id } = request.params as { doc_id: string };
      const document = svc().getDocument(doc_id);
      if (!document) {
        throw new Error(`Document not found: ${doc_id}`);
      }
      return sendOk(reply, { document });
    } catch (err) {
      throw toHttpError(err);
    }
  });

  // ── GET /licensing/documents/:doc_id/timeline ──────────────────
  fastify.get('/licensing/documents/:doc_id/timeline', {
    schema: { querystring: listDocumentTimelineQuery },
  }, async (request, reply) => {
    try {
      const { doc_id } = request.params as { doc_id: string };
      const q = request.query as { event_type?: string; limit?: number | string; offset?: number | string };
      const limit = parseOptionalInt(q.limit);
      const offset = parseOptionalInt(q.offset);

      const result = svc().getDocumentTimeline(doc_id, {
        event_type: q.event_type,
        limit,
        offset,
      });

      return sendOk(reply, {
        ...result,
        pagination: {
          limit: limit ?? 50,
          offset: offset ?? 0,
          count: result.events.length,
          total: result.total_events,
        },
      });
    } catch (err) {
      throw toHttpError(err);
    }
  });

  // ── GET /licensing/documents/:doc_id/download ──────────────────
  fastify.get('/licensing/documents/:doc_id/download', async (request, reply) => {
    try {
      const { doc_id } = request.params as { doc_id: string };
      const document = svc().getDocument(doc_id);
      if (!document) {
        throw new Error(`Document not found: ${doc_id}`);
      }

      const objectKey = parseStorageUriToObjectKey(document.storage_uri);
      if (!objectKey) {
        return sendError(
          reply,
          409,
          'CONTRACT_ARTIFACT_UNSUPPORTED_URI',
          `Unsupported storage URI for document artifact: ${doc_id}`,
          { storage_uri: document.storage_uri },
        );
      }

      try {
        const file = await storage.readObjectStream({
          objectKey,
          legacyFilePath: null,
        });

        reply.type(mimeForDocFormat(document.doc_format));
        reply.header('Content-Length', String(file.sizeBytes));
        reply.header('Content-Disposition', `attachment; filename="${safeFilename(document.doc_id, document.doc_format)}"`);
        reply.header('X-Contract-Document-Sha256', document.sha256);
        return reply.send(file.stream);
      } catch {
        return sendError(
          reply,
          404,
          'CONTRACT_ARTIFACT_NOT_FOUND',
          `Contract artifact not found for document: ${doc_id}`,
          { object_key: objectKey },
        );
      }
    } catch (err) {
      throw toHttpError(err);
    }
  });

  // ── POST /licensing/documents/:doc_id/signed-url ──────────────
  fastify.post('/licensing/documents/:doc_id/signed-url', {
    schema: { body: contractDocumentSignedUrlBody },
  }, async (request, reply) => {
    try {
      const { doc_id } = request.params as { doc_id: string };
      const body = (request.body ?? {}) as {
        expires_in_seconds?: number | string;
        disposition?: 'inline' | 'attachment';
      };

      const document = svc().getDocument(doc_id);
      if (!document) {
        throw new Error(`Document not found: ${doc_id}`);
      }

      const objectKey = parseStorageUriToObjectKey(document.storage_uri);
      if (!objectKey) {
        return sendError(
          reply,
          409,
          'CONTRACT_ARTIFACT_UNSUPPORTED_URI',
          `Unsupported storage URI for document artifact: ${doc_id}`,
          { storage_uri: document.storage_uri },
        );
      }

      const requestedExpiry = typeof body.expires_in_seconds === 'string'
        ? Number.parseInt(body.expires_in_seconds, 10)
        : body.expires_in_seconds;

      const signed = signing.issueToken({
        fileId: document.doc_id,
        objectKey,
        disposition: normalizeDisposition(body.disposition),
        expiresInSeconds: Number.isFinite(requestedExpiry) ? requestedExpiry : 300,
      });

      const signedUrl = `/v1/arc/public/licensing/documents/${encodeURIComponent(document.doc_id)}?token=${encodeURIComponent(signed.token)}`;

      return sendOk(reply, {
        doc_id: document.doc_id,
        signed_url: signedUrl,
        disposition: normalizeDisposition(body.disposition),
        expires_at: signed.expiresAt,
        expires_in_seconds: signed.expiresInSeconds,
      });
    } catch (err) {
      throw toHttpError(err);
    }
  });

  // ── GET /public/licensing/documents/:doc_id ───────────────────
  fastify.get('/public/licensing/documents/:doc_id', async (request, reply) => {
    try {
      const { doc_id } = request.params as { doc_id: string };
      const query = request.query as { token?: string };

      const token = query?.token;
      if (!token || typeof token !== 'string') {
        return sendError(reply, 401, 'TOKEN_REQUIRED', 'Signed document token is required');
      }

      const verified = signing.verifyToken(token);
      if (!verified) {
        return sendError(reply, 401, 'INVALID_TOKEN', 'Signed document token is invalid or expired');
      }

      if (verified.file_id !== doc_id) {
        return sendError(reply, 403, 'TOKEN_SCOPE_MISMATCH', 'Signed token does not match requested document');
      }

      const document = svc().getDocument(doc_id);
      if (!document) {
        return sendError(reply, 404, 'NOT_FOUND', `Document not found: ${doc_id}`);
      }

      const objectKey = parseStorageUriToObjectKey(document.storage_uri);
      if (!objectKey) {
        return sendError(
          reply,
          409,
          'CONTRACT_ARTIFACT_UNSUPPORTED_URI',
          `Unsupported storage URI for document artifact: ${doc_id}`,
          { storage_uri: document.storage_uri },
        );
      }

      if (verified.object_key !== objectKey) {
        return sendError(reply, 403, 'TOKEN_OBJECT_MISMATCH', 'Signed token object key does not match document');
      }

      try {
        const file = await storage.readObjectStream({
          objectKey,
          legacyFilePath: null,
        });

        reply.type(mimeForDocFormat(document.doc_format));
        reply.header('Content-Length', String(file.sizeBytes));
        reply.header('X-Contract-Document-Sha256', document.sha256);
        reply.header('Content-Disposition', `${verified.disposition}; filename="${safeFilename(document.doc_id, document.doc_format)}"`);
        return reply.send(file.stream);
      } catch {
        return sendError(
          reply,
          404,
          'CONTRACT_ARTIFACT_NOT_FOUND',
          `Contract artifact not found for document: ${doc_id}`,
          { object_key: objectKey },
        );
      }
    } catch (err) {
      throw toHttpError(err);
    }
  });

  // ── PATCH /licensing/documents/:doc_id/status ──────────────────
  fastify.patch('/licensing/documents/:doc_id/status', {
    schema: { body: updateDocumentStatusBody },
  }, async (request, reply) => {
    try {
      const { doc_id } = request.params as { doc_id: string };
      const body = request.body as UpdateDocumentStatusInput;
      const actor = (request as any).actor?.sub ?? 'system';
      const document = svc().updateDocStatus(doc_id, body.status, actor, { reason: body.reason });
      return sendOk(reply, { document });
    } catch (err) {
      throw toHttpError(err);
    }
  });

  // ── POST /licensing/documents/:doc_id/void ─────────────────────
  fastify.post('/licensing/documents/:doc_id/void', {
    schema: { body: voidDocumentBody },
  }, async (request, reply) => {
    try {
      const { doc_id } = request.params as { doc_id: string };
      const body = ((request.body ?? {}) as VoidDocumentInput);
      const actor = (request as any).actor?.sub ?? 'system';
      const document = svc().voidDocument(doc_id, actor, body.reason);
      return sendOk(reply, { document });
    } catch (err) {
      throw toHttpError(err);
    }
  });

  // ── GET /licensing/deals/:deal_id/approvals ────────────────────
  fastify.get('/licensing/deals/:deal_id/approvals', {
    schema: { querystring: listDealApprovalsQuery },
  }, async (request, reply) => {
    try {
      const { deal_id } = request.params as { deal_id: string };
      const q = request.query as {
        status?: ApprovalStatus;
        doc_id?: string;
        approver_user_id?: string;
        limit?: number | string;
        offset?: number | string;
      };

      const result = svc().listApprovalsForDeal(deal_id, {
        status: q.status,
        doc_id: q.doc_id,
        approver_user_id: q.approver_user_id,
        limit: parseOptionalInt(q.limit),
        offset: parseOptionalInt(q.offset),
      });
      return sendOk(reply, result);
    } catch (err) {
      throw toHttpError(err);
    }
  });

  // ── GET /licensing/approvals ────────────────────────────────────
  fastify.get('/licensing/approvals', {
    schema: { querystring: listApprovalsQuery },
  }, async (request, reply) => {
    try {
      const q = request.query as {
        status?: ApprovalStatus;
        deal_id?: string;
        doc_id?: string;
        approver_user_id?: string;
        limit?: number | string;
        offset?: number | string;
      };

      const result = svc().listApprovalQueue({
        status: q.status,
        deal_id: q.deal_id,
        doc_id: q.doc_id,
        approver_user_id: q.approver_user_id,
        limit: parseOptionalInt(q.limit),
        offset: parseOptionalInt(q.offset),
      });
      return sendOk(reply, result);
    } catch (err) {
      throw toHttpError(err);
    }
  });

  // ── POST /licensing/deals/:deal_id/approvals ───────────────────
  fastify.post('/licensing/deals/:deal_id/approvals', {
    schema: { body: requestApprovalBody },
  }, async (request, reply) => {
    try {
      const { deal_id } = request.params as { deal_id: string };
      const body = request.body as RequestApprovalInput;
      const actor = (request as any).actor?.sub ?? 'system';
      const approval = svc().requestApproval(deal_id, body, actor);
      return sendOk(reply, { approval }, 201);
    } catch (err) {
      throw toHttpError(err);
    }
  });

  // ── PATCH /licensing/approvals/:approval_id ────────────────────
  fastify.patch('/licensing/approvals/:approval_id', {
    schema: { body: decideApprovalBody },
  }, async (request, reply) => {
    try {
      const { approval_id } = request.params as { approval_id: string };
      const body = request.body as DecideApprovalInput;
      const actor = (request as any).actor?.sub ?? 'system';
      const approval = svc().decideApproval(approval_id, body, actor);
      return sendOk(reply, { approval });
    } catch (err) {
      throw toHttpError(err);
    }
  });
};

export default arcContractsRoutes;
