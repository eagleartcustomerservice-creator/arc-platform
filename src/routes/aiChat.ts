/**
 * AI Chat Routes
 *
 * Endpoints for the LLM-backed AI assistant:
 *   POST /ai/chat            — Send message, get full response
 *   POST /ai/chat/stream     — Send message, get SSE streaming response
 *   GET  /ai/chat/conversations       — List user's conversations
 *   POST /ai/chat/conversations       — Create new conversation
 *   GET  /ai/chat/conversations/:id   — Get conversation + messages
 *   DELETE /ai/chat/conversations/:id — Delete conversation
 *
 * All routes require JWT auth.
 */

import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { sendOk, sendCreated, sendNotFound, sendBadRequest, sendError, ERROR_CODES } from '../utils/response.js';

export default async function aiChatRoutes(fastify: FastifyInstance) {
  const db = (fastify as any).db;
  const aiChatService = (fastify as any).aiChatService;

  // ── POST /ai/chat — Full response ──────────────────────────────

  fastify.post(
    '/ai/chat',
    async (
      request: FastifyRequest<{
        Body: { message: string; conversation_id?: string };
      }>,
      reply: FastifyReply,
    ) => {
      const actor = (request as any).actor;
      if (!actor?.personId) {
        return sendError(reply, 401, ERROR_CODES.AUTH_REQUIRED, 'Authentication required');
      }

      const { message, conversation_id } = request.body || {};
      if (!message || typeof message !== 'string' || message.trim().length === 0) {
        return sendBadRequest(reply, 'Message is required');
      }

      if (message.length > 5000) {
        return sendBadRequest(reply, 'Message too long (max 5000 characters)');
      }

      try {
        const result = await aiChatService.chat(
          actor.personId,
          conversation_id || null,
          message.trim(),
        );
        return sendOk(reply, result);
      } catch (err: any) {
        request.log.error({ error: err.message }, 'AI chat error');
        return sendError(reply, 500, ERROR_CODES.INTERNAL_ERROR, 'AI processing failed');
      }
    },
  );

  // ── POST /ai/chat/stream — SSE streaming response ─────────────

  fastify.post(
    '/ai/chat/stream',
    async (
      request: FastifyRequest<{
        Body: { message: string; conversation_id?: string };
      }>,
      reply: FastifyReply,
    ) => {
      const actor = (request as any).actor;
      if (!actor?.personId) {
        return sendError(reply, 401, ERROR_CODES.AUTH_REQUIRED, 'Authentication required');
      }

      const { message, conversation_id } = request.body || {};
      if (!message || typeof message !== 'string' || message.trim().length === 0) {
        return sendBadRequest(reply, 'Message is required');
      }

      if (message.length > 5000) {
        return sendBadRequest(reply, 'Message too long (max 5000 characters)');
      }

      // SSE: bypass Fastify response buffering
      const raw = reply.raw;
      raw.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no', // nginx
      });

      try {
        const stream = aiChatService.chatStream(
          actor.personId,
          conversation_id || null,
          message.trim(),
        );

        for await (const chunk of stream) {
          raw.write(`data: ${chunk}\n\n`);
        }

        raw.write('data: [DONE]\n\n');
        raw.end();
      } catch (err: any) {
        request.log.error({ error: err.message }, 'AI chat stream error');
        raw.write(`data: ${JSON.stringify({ type: 'error', content: 'AI processing failed' })}\n\n`);
        raw.end();
      }

      // Prevent Fastify from trying to send a response (we already handled it)
      return reply;
    },
  );

  // ── GET /ai/chat/conversations — List conversations ────────────

  fastify.get(
    '/ai/chat/conversations',
    async (
      request: FastifyRequest<{
        Querystring: { limit?: string; offset?: string };
      }>,
      reply: FastifyReply,
    ) => {
      const actor = (request as any).actor;
      if (!actor?.personId) {
        return sendError(reply, 401, ERROR_CODES.AUTH_REQUIRED, 'Authentication required');
      }

      const limit = Math.min(parseInt((request.query as any).limit || '20'), 50);
      const offset = parseInt((request.query as any).offset || '0');

      const conversations = aiChatService.listConversations(actor.personId, limit, offset);
      return sendOk(reply, { conversations, count: conversations.length });
    },
  );

  // ── POST /ai/chat/conversations — Create conversation ──────────

  fastify.post(
    '/ai/chat/conversations',
    async (
      request: FastifyRequest<{
        Body: { title?: string };
      }>,
      reply: FastifyReply,
    ) => {
      const actor = (request as any).actor;
      if (!actor?.personId) {
        return sendError(reply, 401, ERROR_CODES.AUTH_REQUIRED, 'Authentication required');
      }

      const { title } = request.body || {};
      const conversationId = aiChatService.createConversation(
        actor.personId,
        title || 'New conversation',
      );
      const conversation = aiChatService.getConversation(conversationId);

      return sendCreated(reply, { conversation });
    },
  );

  // ── GET /ai/chat/conversations/:id — Get conversation + messages

  fastify.get(
    '/ai/chat/conversations/:id',
    async (
      request: FastifyRequest<{
        Params: { id: string };
      }>,
      reply: FastifyReply,
    ) => {
      const actor = (request as any).actor;
      if (!actor?.personId) {
        return sendError(reply, 401, ERROR_CODES.AUTH_REQUIRED, 'Authentication required');
      }

      const conversationId = (request.params as any).id;
      const conversation = aiChatService.getConversation(conversationId);

      if (!conversation || conversation.person_id !== actor.personId) {
        return sendNotFound(reply, 'Conversation not found');
      }

      const messages = aiChatService.getConversationMessages(conversationId);
      return sendOk(reply, { conversation, messages });
    },
  );

  // ── DELETE /ai/chat/conversations/:id — Delete conversation ────

  fastify.delete(
    '/ai/chat/conversations/:id',
    async (
      request: FastifyRequest<{
        Params: { id: string };
      }>,
      reply: FastifyReply,
    ) => {
      const actor = (request as any).actor;
      if (!actor?.personId) {
        return sendError(reply, 401, ERROR_CODES.AUTH_REQUIRED, 'Authentication required');
      }

      const conversationId = (request.params as any).id;
      const deleted = aiChatService.deleteConversation(conversationId, actor.personId);

      if (!deleted) {
        return sendNotFound(reply, 'Conversation not found');
      }

      return sendOk(reply, { deleted: true });
    },
  );
}
