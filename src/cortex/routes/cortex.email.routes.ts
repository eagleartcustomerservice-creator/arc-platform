import type { FastifyPluginAsync } from 'fastify';
import { requireCapability } from '../../auth/guard.js';
import { CAPABILITIES } from '../../auth/capabilities.js';

const cortexEmailRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    '/cortex/email/queue',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_READ) },
    async (request, reply) => {
      const query = (request.query ?? {}) as {
        limit?: string;
        provider?: 'gmail' | 'mail' | 'apple_mail';
        refresh?: string | boolean;
      };

      const limit = query.limit ? Number(query.limit) : 50;
      const refresh = query.refresh === true || query.refresh === 'true';
      const items = await fastify.cortexOrchestrator.listEmailQueue({
        limit: Number.isFinite(limit) ? limit : 50,
        provider: query.provider === 'apple_mail' ? 'mail' : query.provider,
        refresh,
      });
      const normalizedItems = items.map((item) => ({
        ...item,
        provider: item.provider === 'mail' ? 'apple_mail' : item.provider,
        suggestedActions: ['summarize', 'draft_reply'],
      }));
      return reply.send({ ok: true, items: normalizedItems });
    },
  );

  fastify.post(
    '/cortex/gmail/refresh',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_WRITE) },
    async (request, reply) => {
      const body = (request.body ?? {}) as {
        limit?: number;
      };
      const limit = typeof body.limit === 'number' && Number.isFinite(body.limit)
        ? Math.max(1, Math.min(Math.floor(body.limit), 50))
        : 20;

      if (!fastify.cortexGmailAdapter) {
        return reply.code(400).send({
          ok: false,
          error: 'GMAIL_DISABLED',
        });
      }

      const status = fastify.cortexGmailAdapter.getConfigStatus();
      if (!status.configured) {
        return reply.code(400).send({
          ok: false,
          error: 'GMAIL_OAUTH_NOT_CONFIGURED',
          missing: status.missing,
        });
      }

      const refreshed = await fastify.cortexGmailAdapter.refreshUnreadQueue(limit, 'is:unread');
      fastify.cortexRepo.upsertEmailItems(refreshed.items);

      return reply.send({
        ok: true,
        count: refreshed.items.length,
        simulated: refreshed.simulated,
        reason: refreshed.reason,
      });
    },
  );

  fastify.post(
    '/cortex/email/draft',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_WRITE) },
    async (request, reply) => {
      const body = (request.body ?? {}) as {
        provider?: 'gmail' | 'mail' | 'apple_mail';
        thread_id?: string;
        threadId?: string;
        message_id?: string;
        messageId?: string;
        subject?: string;
        body?: string;
        tone_profile?: string;
        toneProfile?: string;
        constraints?: Record<string, unknown>;
        dry_run?: boolean;
      };

      const provider = body.provider === 'apple_mail' ? 'mail' : body.provider;
      if (provider !== 'gmail' && provider !== 'mail') {
        return reply.code(400).send({
          ok: false,
          error: 'VALIDATION_ERROR',
          reason: 'provider must be gmail or apple_mail',
        });
      }

      if (!body.body || typeof body.body !== 'string') {
        return reply.code(400).send({
          ok: false,
          error: 'VALIDATION_ERROR',
          reason: 'body is required',
        });
      }

      const result = await fastify.cortexOrchestrator.createEmailDraft({
        provider,
        threadId: body.threadId ?? body.thread_id,
        messageId: body.messageId ?? body.message_id,
        subject: body.subject,
        body: body.body,
        toneProfile: body.toneProfile ?? body.tone_profile,
        constraints: body.constraints,
        dryRun: body.dry_run === true,
      });

      return reply.code(201).send({ ok: true, ...result });
    },
  );

  fastify.get(
    '/cortex/email/drafts',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_READ) },
    async (request, reply) => {
      const query = (request.query ?? {}) as { limit?: string; provider?: 'gmail' | 'mail' | 'apple_mail' };
      const limit = query.limit ? Number(query.limit) : 100;
      const drafts = fastify.cortexOrchestrator.listDrafts({
        limit: Number.isFinite(limit) ? limit : 100,
        provider: query.provider === 'apple_mail' ? 'mail' : query.provider,
      });
      return reply.send({
        ok: true,
        drafts: drafts.map((draft) => ({
          ...draft,
          provider: draft.provider === 'mail' ? 'apple_mail' : draft.provider,
        })),
      });
    },
  );
};

export default cortexEmailRoutes;
