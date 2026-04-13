// cortex.chat.routes.ts
// Runtime API surface for Cortex conversational intelligence.
// Exposes the processUserRequest() entry point as HTTP endpoints
// with multi-turn session management.

import type { FastifyPluginAsync } from 'fastify';
import { requireCapability } from '../../auth/guard.js';
import { CAPABILITIES } from '../../auth/capabilities.js';
import { SessionManager } from '../runtime/SessionManager.js';

const sessionManager = new SessionManager();

const cortexChatRoutes: FastifyPluginAsync = async (fastify) => {
  const engine = () => fastify.cortexEngine;

  // ═══════════════════ Chat — main conversation endpoint ═══════════════════

  fastify.post(
    '/cortex/chat',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_WRITE) },
    async (request, reply) => {
      const body = request.body as {
        text: string;
        session_id?: string;
        person_id?: string;
        confirmed?: boolean;
        pendingAction?: unknown;
      };

      if (!body.text || typeof body.text !== 'string' || body.text.trim().length === 0) {
        return reply.status(400).send({ ok: false, error: 'MISSING_TEXT' });
      }

      // Get or create session
      const session = sessionManager.getOrCreate(body.session_id, body.person_id);

      // Record user turn
      sessionManager.addTurn(session.session_id, 'user', body.text);

      // Process through the full intelligence spine (with conversation history)
      const history = sessionManager.getHistoryForLLM(session.session_id, 10);
      const result = await engine().processUserRequest(body.text, {
        person_id: body.person_id,
        session_id: session.session_id,
        conversation_history: history,
        confirmed: body.confirmed,
        pendingAction: body.pendingAction,
      });

      // Record assistant turn
      sessionManager.addTurn(session.session_id, 'assistant', result.summary);

      return reply.send({
        ok: true,
        session_id: session.session_id,
        response: result.summary,
        agent: result.agent,
        success: result.success,
        actions: result.actions,
        data: result.data,
      });
    },
  );

  // ═══════════════════ Streaming Chat — SSE endpoint ═══════════════════

  fastify.post(
    '/cortex/chat/stream',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_WRITE) },
    async (request, reply) => {
      const body = request.body as {
        text: string;
        session_id?: string;
        person_id?: string;
      };

      if (!body.text || typeof body.text !== 'string' || body.text.trim().length === 0) {
        return reply.status(400).send({ ok: false, error: 'MISSING_TEXT' });
      }

      const session = sessionManager.getOrCreate(body.session_id, body.person_id);
      sessionManager.addTurn(session.session_id, 'user', body.text);

      // Set up SSE response — must include CORS headers manually since
      // reply.raw.writeHead() bypasses Fastify's CORS plugin pipeline.
      const origin = request.headers.origin;
      reply.raw.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
        ...(origin ? {
          'Access-Control-Allow-Origin': origin,
          'Access-Control-Allow-Credentials': 'true',
        } : {}),
      });

      // Send session ID first
      reply.raw.write(`event: session\ndata: ${JSON.stringify({ session_id: session.session_id })}\n\n`);

      const llm = (engine() as any).llmClient;

      if (llm?.isEnabled && llm.chatStream) {
        try {
          const messages = sessionManager.getHistoryForLLM(session.session_id, 20);

          const gen = llm.chatStream(messages);
          let finalResult: any = null;

          while (true) {
            const { value, done } = await gen.next();
            if (done) {
              finalResult = value;
              break;
            }
            reply.raw.write(`event: token\ndata: ${JSON.stringify({ text: value })}\n\n`);
          }

          const summary = finalResult?.content ?? '';
          sessionManager.addTurn(session.session_id, 'assistant', summary);

          reply.raw.write(`event: done\ndata: ${JSON.stringify({
            ok: true,
            session_id: session.session_id,
            response: summary,
            agent: 'conversation',
            success: true,
            tokens_used: finalResult?.tokens_used,
          })}\n\n`);
        } catch (err: unknown) {
          reply.raw.write(`event: error\ndata: ${JSON.stringify({ error: (err as Error).message })}\n\n`);
        }
      } else {
        // Non-streaming fallback — process through engine and send as single event
        const fallbackHistory = sessionManager.getHistoryForLLM(session.session_id, 10);
        const result = await engine().processUserRequest(body.text, {
          person_id: body.person_id,
          session_id: session.session_id,
          conversation_history: fallbackHistory,
        });

        sessionManager.addTurn(session.session_id, 'assistant', result.summary);

        reply.raw.write(`event: token\ndata: ${JSON.stringify({ text: result.summary })}\n\n`);
        reply.raw.write(`event: done\ndata: ${JSON.stringify({
          ok: true,
          session_id: session.session_id,
          response: result.summary,
          agent: result.agent,
          success: result.success,
          actions: result.actions,
          data: result.data,
        })}\n\n`);
      }

      reply.raw.end();
    },
  );

  // ═══════════════════ Session management ═══════════════════

  fastify.get(
    '/cortex/chat/session',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_READ) },
    async (request, reply) => {
      const q = request.query as { session_id: string };
      if (!q.session_id) {
        return reply.status(400).send({ ok: false, error: 'MISSING_SESSION_ID' });
      }

      const session = sessionManager.get(q.session_id);
      if (!session) {
        return reply.status(404).send({ ok: false, error: 'SESSION_NOT_FOUND' });
      }

      return reply.send({
        ok: true,
        session_id: session.session_id,
        person_id: session.person_id,
        turn_count: session.history.length,
        created_at: session.created_at,
        last_active: session.last_active,
        history: session.history,
      });
    },
  );

  fastify.delete(
    '/cortex/chat/session',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_WRITE) },
    async (request, reply) => {
      const body = request.body as { session_id: string };
      if (!body.session_id) {
        return reply.status(400).send({ ok: false, error: 'MISSING_SESSION_ID' });
      }

      const destroyed = sessionManager.destroy(body.session_id);
      return reply.send({ ok: true, destroyed });
    },
  );

  // ═══════════════════ Session list ═══════════════════

  fastify.get(
    '/cortex/chat/sessions',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_READ) },
    async (_request, reply) => {
      const sessions = sessionManager.listAll();
      return reply.send({ ok: true, count: sessions.length, sessions });
    },
  );

  // ═══════════════════ Commands — list available commands ═══════════════════

  fastify.get(
    '/cortex/commands',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_READ) },
    async (_request, reply) => {
      // Access command agent's listCommands if available
      const commandAgent = (engine() as any).agents?.command;
      const commands = commandAgent?.listCommands?.() ?? [];
      return reply.send({ ok: true, count: commands.length, commands });
    },
  );

  // ═══════════════════ Health — runtime stats ═══════════════════

  fastify.get(
    '/cortex/runtime/stats',
    { preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_READ) },
    async (_request, reply) => {
      return reply.send({
        ok: true,
        engine_running: engine().isRunning,
        active_sessions: sessionManager.activeCount,
      });
    },
  );

  // Cleanup on server close
  fastify.addHook('onClose', () => {
    sessionManager.stop();
  });
};

export default cortexChatRoutes;
