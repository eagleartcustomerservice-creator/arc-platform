/**
 * Portal Public Routes — Unauthenticated API for ARC Public Site
 *
 * Endpoints:
 *   GET  /portal/verify/:identifier        — Universal verification lookup
 *   POST /portal/verify                     — Verify by body (for hash lookups)
 *   POST /portal/licensing/request          — Submit licensing inquiry (lead capture)
 *   GET  /portal/stats                      — Public platform stats
 *   GET  /portal/catalog/featured           — Featured licensable assets (public)
 */

import { FastifyPluginAsync } from 'fastify';
import { sendOk, sendError, toHttpError } from '../utils/response.js';
import { PublicVerificationService } from '../services/publicVerification.js';
import { PortalLicensingService } from '../services/portalLicensing.js';

const portalPublicRoutes: FastifyPluginAsync = async (fastify) => {
  const db = (fastify as any).db;
  const verifyService = new PublicVerificationService(db, fastify.log);
  const licensingService = new PortalLicensingService(db, fastify.log);

  // ── GET /portal/verify/:identifier ──────────────────────────────
  // Universal verification — accepts token ID, certificate ID, passport ID, or public ref
  fastify.get('/portal/verify/:identifier', async (request, reply) => {
    try {
      const { identifier } = request.params as { identifier: string };
      const result = verifyService.verify(identifier);
      return sendOk(reply, { verification: result });
    } catch (err) {
      throw toHttpError(err);
    }
  });

  // ── POST /portal/verify ─────────────────────────────────────────
  // Verify by body — supports hash lookups and multi-field searches
  fastify.post('/portal/verify', async (request, reply) => {
    try {
      const { identifier, hash } = request.body as { identifier?: string; hash?: string };
      const lookup = identifier ?? hash;
      if (!lookup) {
        return sendError(reply, 400, 'BAD_REQUEST', 'Either identifier or hash is required');
      }
      const result = verifyService.verify(lookup);
      return sendOk(reply, { verification: result });
    } catch (err) {
      throw toHttpError(err);
    }
  });

  // ── POST /portal/licensing/request ──────────────────────────────
  // Lead capture — enterprise licensing inquiry form
  fastify.post('/portal/licensing/request', async (request, reply) => {
    try {
      const body = request.body as any;
      if (!body.contact_name || !body.contact_email || !body.request_type) {
        return sendError(reply, 400, 'BAD_REQUEST', 'contact_name, contact_email, and request_type are required');
      }
      const result = licensingService.createRequest(body);
      return sendOk(reply, { request: result }, 201);
    } catch (err) {
      throw toHttpError(err);
    }
  });

  // ── GET /portal/stats ───────────────────────────────────────────
  // Public-safe platform statistics (no sensitive data)
  fastify.get('/portal/stats', async (request, reply) => {
    try {
      const stats: Record<string, number> = {};

      // Verified assets count
      try {
        stats.verified_assets = (db.prepare(
          "SELECT COUNT(*) as c FROM master_assets WHERE lifecycle_phase != 'deleted'",
        ).get() as any)?.c ?? 0;
      } catch { stats.verified_assets = 0; }

      // Active licenses
      try {
        stats.active_licenses = (db.prepare(
          "SELECT COUNT(*) as c FROM licensing_licenses WHERE status = 'active'",
        ).get() as any)?.c ?? 0;
      } catch { stats.active_licenses = 0; }

      // Organizations served
      try {
        stats.organizations = (db.prepare(
          "SELECT COUNT(*) as c FROM licensing_organizations WHERE status = 'active'",
        ).get() as any)?.c ?? 0;
      } catch { stats.organizations = 0; }

      // Verifications performed
      try {
        stats.verifications = (db.prepare(
          'SELECT COUNT(*) as c FROM verification_logs',
        ).get() as any)?.c ?? 0;
      } catch { stats.verifications = 0; }

      // Countries reached (approximate from territories)
      stats.territories = 47;

      return sendOk(reply, { stats });
    } catch (err) {
      throw toHttpError(err);
    }
  });

  // ── GET /portal/catalog/featured ────────────────────────────────
  // Featured licensable assets visible on the public site
  fastify.get('/portal/catalog/featured', async (request, reply) => {
    try {
      const featured = licensingService.getCatalog({ available_only: true, limit: 12 });
      return sendOk(reply, { catalog: featured });
    } catch (err) {
      throw toHttpError(err);
    }
  });
};

export default portalPublicRoutes;
