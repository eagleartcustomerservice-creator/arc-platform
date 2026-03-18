/**
 * Security Admin Routes
 *
 * Endpoints for IP blocklist management and abuse event monitoring.
 *
 * Endpoints:
 *   GET    /ops/security/blocklist          — List blocked IPs
 *   POST   /ops/security/blocklist          — Block an IP
 *   DELETE /ops/security/blocklist/:ip      — Unblock an IP
 *   GET    /ops/security/abuse-events       — Query all abuse events
 *   GET    /ops/security/abuse-events/:ip   — Abuse events for specific IP
 */

import { FastifyPluginAsync } from 'fastify';
import { CAPABILITIES } from '../auth/capabilities.js';
import { requireCapability } from '../auth/guard.js';
import { IpBlocklistService } from '../services/ipBlocklist.js';
import { securityBlocklistSchema } from '../schemas/operations.js';

const securityAdminRoutes: FastifyPluginAsync = async (fastify) => {
  // ════════════════════════════════════════════════════════════════
  // POST /ops/security/csp-report — Browser CSP violation reports
  // ════════════════════════════════════════════════════════════════
  // No auth required — browsers send these automatically.
  // Logs violation at warn level for security monitoring.

  fastify.post(
    '/ops/security/csp-report',
    {
      config: { rawBody: true },
    },
    async (request, reply) => {
      try {
        const body = request.body as any;
        const report = body?.['csp-report'] || body || {};

        request.log.warn(
          {
            csp_violation: {
              document_uri: report['document-uri'] || report.documentURI,
              violated_directive: report['violated-directive'] || report.violatedDirective,
              blocked_uri: report['blocked-uri'] || report.blockedURI,
              source_file: report['source-file'] || report.sourceFile,
              line_number: report['line-number'] || report.lineNumber,
              original_policy: report['original-policy'] || report.originalPolicy,
            },
          },
          'CSP violation report received',
        );
      } catch {
        // Non-fatal — never reject a CSP report
      }

      return reply.code(204).send();
    },
  );

  // Use root-scoped IpBlocklistService (decorated in server.ts)
  const blocklist = (fastify as any).ipBlocklist as InstanceType<typeof IpBlocklistService>;

  // ════════════════════════════════════════════════════════════════
  // GET /ops/security/blocklist — List blocked IPs
  // ════════════════════════════════════════════════════════════════

  fastify.get(
    '/ops/security/blocklist',
    { preHandler: requireCapability(CAPABILITIES.OPS_SECURITY_READ) },
    async (request, reply) => {
      const query = request.query as { reason?: string; active?: string };
      const entries = blocklist.list({
        reason: query.reason,
        active: query.active === 'true',
      });

      return reply.send({
        ok: true,
        count: entries.length,
        entries,
      });
    },
  );

  // ════════════════════════════════════════════════════════════════
  // POST /ops/security/blocklist — Block an IP
  // ════════════════════════════════════════════════════════════════

  fastify.post(
    '/ops/security/blocklist',
    { schema: { body: securityBlocklistSchema }, preHandler: requireCapability(CAPABILITIES.OPS_SECURITY_ADMIN) },
    async (request, reply) => {
      const body = request.body as {
        ip_address: string;
        reason: 'manual' | 'rate_limit' | 'abuse' | 'geographic';
        expires_at?: string;
        note?: string;
      };

      if (!body.ip_address) {
        return reply.code(400).send({
          ok: false,
          error: 'VALIDATION_ERROR',
          message: 'ip_address is required',
        });
      }

      if (!body.reason) {
        return reply.code(400).send({
          ok: false,
          error: 'VALIDATION_ERROR',
          message: 'reason is required',
        });
      }

      const actor = (request as any).actor;
      const entry = blocklist.block(body.ip_address, body.reason, actor?.actor_person_id || 'unknown', {
        expiresAt: body.expires_at,
        note: body.note,
      });

      return reply.code(201).send({
        ok: true,
        entry,
      });
    },
  );

  // ════════════════════════════════════════════════════════════════
  // DELETE /ops/security/blocklist/:ip — Unblock an IP
  // ════════════════════════════════════════════════════════════════

  fastify.delete(
    '/ops/security/blocklist/:ip',
    { preHandler: requireCapability(CAPABILITIES.OPS_SECURITY_ADMIN) },
    async (request, reply) => {
      const { ip } = request.params as { ip: string };
      const removed = blocklist.unblock(ip);

      if (!removed) {
        return reply.code(404).send({
          ok: false,
          error: 'NOT_FOUND',
          message: `IP ${ip} is not in the blocklist`,
        });
      }

      return reply.send({ ok: true, message: `IP ${ip} unblocked` });
    },
  );

  // ════════════════════════════════════════════════════════════════
  // GET /ops/security/abuse-events — Query all abuse events
  // ════════════════════════════════════════════════════════════════

  fastify.get(
    '/ops/security/abuse-events',
    { preHandler: requireCapability(CAPABILITIES.OPS_SECURITY_READ) },
    async (request, reply) => {
      const query = request.query as { event_type?: string; since?: string; limit?: string };
      const events = blocklist.listAbuseEvents({
        eventType: query.event_type,
        since: query.since,
        limit: query.limit ? parseInt(query.limit) : 100,
      });

      return reply.send({
        ok: true,
        count: events.length,
        events,
      });
    },
  );

  // ════════════════════════════════════════════════════════════════
  // GET /ops/security/abuse-events/:ip — Abuse events for specific IP
  // ════════════════════════════════════════════════════════════════

  fastify.get(
    '/ops/security/abuse-events/:ip',
    { preHandler: requireCapability(CAPABILITIES.OPS_SECURITY_READ) },
    async (request, reply) => {
      const { ip } = request.params as { ip: string };
      const query = request.query as { since?: string; limit?: string };
      const events = blocklist.getAbuseEvents(ip, {
        since: query.since,
        limit: query.limit ? parseInt(query.limit) : 100,
      });

      return reply.send({
        ok: true,
        ip,
        count: events.length,
        events,
      });
    },
  );
};

export default securityAdminRoutes;
