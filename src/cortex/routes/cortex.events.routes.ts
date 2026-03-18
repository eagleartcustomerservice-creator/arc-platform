// cortex.events.routes.ts
// SSE endpoint for real-time Cortex intelligence events.
// Dashboard clients connect via EventSource and receive typed events.
//
// Two event sources feed the stream:
//   1. CortexEventBus — colon-format events (task:completed, goal:progress, etc.)
//   2. domain_event table poller — dot-format events (exchange.order_placed, etc.)
// Both formats are understood by BrainEventBridge for 3D pulse visualization.

import type { FastifyPluginAsync } from 'fastify';
import type { CortexEventBus } from '../runtime/CortexEventBus.js';

const cortexEventsRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get('/cortex/events/stream', async (request, reply) => {
    const bus: CortexEventBus | undefined = (fastify as any).cortexEventBus;
    if (!bus) {
      return reply.code(503).send({ ok: false, error: 'Event bus not available' });
    }

    const db = (fastify as any).db;
    const raw = reply.raw;
    // Include CORS headers manually — writeHead() bypasses Fastify's CORS plugin.
    const origin = request.headers.origin;
    raw.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive',
      'X-Accel-Buffering': 'no',
      ...(origin ? {
        'Access-Control-Allow-Origin': origin,
        'Access-Control-Allow-Credentials': 'true',
      } : {}),
    });

    // Send initial ping
    raw.write(`data: ${JSON.stringify({ type: 'connected', timestamp: new Date().toISOString() })}\n\n`);

    // ── Source 1: CortexEventBus (colon-format: task:completed, goal:progress) ──
    const unsubscribe = bus.subscribe((event) => {
      try {
        raw.write(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`);
      } catch {
        // Client disconnected — cleanup happens below
      }
    });

    // ── Source 2: domain_event poller (dot-format: exchange.order_placed, etc.) ──
    // Polls the domain_event table every 5s for new events and forwards them
    // as SSE events. This bridges hub events into the brain visualization.
    let lastEventCheck = new Date().toISOString();
    const domainPoller = db ? setInterval(() => {
      try {
        const rows: any[] = db.prepare(`
          SELECT event_id, event_type, occurred_at, aggregate_type, aggregate_id,
                 actor_id, event_data
          FROM domain_event
          WHERE occurred_at > ?
          ORDER BY occurred_at ASC
          LIMIT 20
        `).all(lastEventCheck);

        if (rows.length > 0) {
          lastEventCheck = rows[rows.length - 1].occurred_at;
          for (const row of rows) {
            const sseEvent = {
              type: row.event_type,
              timestamp: row.occurred_at,
              data: {
                event_id: row.event_id,
                aggregate_type: row.aggregate_type,
                aggregate_id: row.aggregate_id,
                actor_id: row.actor_id,
                ...(typeof row.event_data === 'string' ? JSON.parse(row.event_data) : {}),
              },
            };
            // Send as unnamed SSE event so onmessage catches it (EventSource
            // requires exact addEventListener for named events, and we have 80+ types)
            raw.write(`data: ${JSON.stringify(sseEvent)}\n\n`);
          }
        }
      } catch {
        // DB busy or client disconnected — skip this tick
      }
    }, 5_000) : null;

    // Heartbeat every 30s to keep connection alive
    const heartbeat = setInterval(() => {
      try {
        raw.write(`: heartbeat\n\n`);
      } catch {
        clearInterval(heartbeat);
      }
    }, 30_000);

    // Cleanup on disconnect
    request.raw.on('close', () => {
      unsubscribe();
      clearInterval(heartbeat);
      if (domainPoller) clearInterval(domainPoller);
    });

    return reply;
  });
};

export default cortexEventsRoutes;
