/**
 * Artist Identity Routes — Identity Verification Admin API
 *
 * POST   /ops/artist-identity/verifications                — Initiate verification
 * GET    /ops/artist-identity/verifications/:personId       — List verifications
 * PATCH  /ops/artist-identity/verifications/:verificationId — Update status
 * POST   /ops/artist-identity/credentials                   — Add credential
 * GET    /ops/artist-identity/credentials/:personId         — List credentials
 * PATCH  /ops/artist-identity/credentials/:credentialId/verify — Verify credential
 * POST   /ops/artist-identity/endorsements                  — Submit endorsement
 * GET    /ops/artist-identity/endorsements/:personId        — List endorsements
 * PATCH  /ops/artist-identity/endorsements/:endorsementId/verify — Verify endorsement
 * GET    /ops/artist-identity/score/:personId               — Compute identity score
 * GET    /ops/artist-identity/profile/:personId             — Full identity profile
 * GET    /ops/artist-identity/audit/:personId               — Audit log
 */

import { FastifyPluginAsync } from 'fastify';
import { sendOk, sendError, toHttpError } from '../utils/response.js';
import { requireCapability } from '../auth/guard.js';
import { CAPABILITIES } from '../auth/capabilities.js';
import { ArtistIdentityService } from '../services/artistIdentity.js';

const artistIdentityRoutes: FastifyPluginAsync = async (fastify) => {
  const db = (fastify as any).db;
  const identityService = new ArtistIdentityService(db, fastify.log);

  // ── Verifications ─────────────────────────────────────────────────────────

  fastify.post(
    '/ops/artist-identity/verifications',
    { preHandler: [requireCapability(CAPABILITIES.ARTIST_IDENTITY_ADMIN)] },
    async (request, reply) => {
      try {
        const body = request.body as any;
        if (!body?.personId || !body?.method) {
          return sendError(reply, 400, 'INVALID_INPUT', 'personId and method are required');
        }

        const verification = identityService.initiateVerification(body.personId, body.method, {
          evidence: body.evidence,
        });
        return sendOk(reply, verification, 201);
      } catch (err: any) {
        throw toHttpError(err);
      }
    },
  );

  fastify.get(
    '/ops/artist-identity/verifications/:personId',
    { preHandler: [requireCapability(CAPABILITIES.ARTIST_IDENTITY_READ)] },
    async (request, reply) => {
      try {
        const { personId } = request.params as any;
        const query = request.query as any;
        const verifications = identityService.getVerifications(personId, {
          status: query.status,
          method: query.method,
        });
        return sendOk(reply, { verifications });
      } catch (err: any) {
        throw toHttpError(err);
      }
    },
  );

  fastify.patch(
    '/ops/artist-identity/verifications/:verificationId',
    { preHandler: [requireCapability(CAPABILITIES.ARTIST_IDENTITY_VERIFY)] },
    async (request, reply) => {
      try {
        const { verificationId } = request.params as any;
        const body = request.body as any;
        if (!body?.status || !body?.verifierId) {
          return sendError(reply, 400, 'INVALID_INPUT', 'status and verifierId are required');
        }

        const verification = identityService.updateVerificationStatus(
          verificationId,
          body.status,
          body.verifierId,
          { notes: body.notes, confidenceScore: body.confidenceScore },
        );
        return sendOk(reply, verification);
      } catch (err: any) {
        throw toHttpError(err);
      }
    },
  );

  // ── Credentials ───────────────────────────────────────────────────────────

  fastify.post(
    '/ops/artist-identity/credentials',
    { preHandler: [requireCapability(CAPABILITIES.ARTIST_IDENTITY_ADMIN)] },
    async (request, reply) => {
      try {
        const body = request.body as any;
        if (!body?.personId || !body?.credentialType || !body?.title) {
          return sendError(reply, 400, 'INVALID_INPUT', 'personId, credentialType, and title are required');
        }

        const credential = identityService.addCredential(body.personId, {
          credentialType: body.credentialType,
          title: body.title,
          institution: body.institution,
          description: body.description,
          dateFrom: body.dateFrom,
          dateTo: body.dateTo,
          evidenceUrl: body.evidenceUrl,
          evidence: body.evidence,
        });
        return sendOk(reply, credential, 201);
      } catch (err: any) {
        throw toHttpError(err);
      }
    },
  );

  fastify.get(
    '/ops/artist-identity/credentials/:personId',
    { preHandler: [requireCapability(CAPABILITIES.ARTIST_IDENTITY_READ)] },
    async (request, reply) => {
      try {
        const { personId } = request.params as any;
        const query = request.query as any;
        const credentials = identityService.getCredentials(personId, {
          type: query.type,
          status: query.status,
        });
        return sendOk(reply, { credentials });
      } catch (err: any) {
        throw toHttpError(err);
      }
    },
  );

  fastify.patch(
    '/ops/artist-identity/credentials/:credentialId/verify',
    { preHandler: [requireCapability(CAPABILITIES.ARTIST_IDENTITY_VERIFY)] },
    async (request, reply) => {
      try {
        const { credentialId } = request.params as any;
        const body = request.body as any;
        if (!body?.verifierId || !body?.status) {
          return sendError(reply, 400, 'INVALID_INPUT', 'verifierId and status are required');
        }

        const credential = identityService.verifyCredential(credentialId, body.verifierId, body.status);
        return sendOk(reply, credential);
      } catch (err: any) {
        throw toHttpError(err);
      }
    },
  );

  // ── Endorsements ──────────────────────────────────────────────────────────

  fastify.post(
    '/ops/artist-identity/endorsements',
    { preHandler: [requireCapability(CAPABILITIES.ARTIST_IDENTITY_ADMIN)] },
    async (request, reply) => {
      try {
        const body = request.body as any;
        if (!body?.personId || !body?.endorserType) {
          return sendError(reply, 400, 'INVALID_INPUT', 'personId and endorserType are required');
        }

        const endorsement = identityService.submitEndorsement(body.personId, {
          endorserPersonId: body.endorserPersonId,
          endorserType: body.endorserType,
          endorserName: body.endorserName,
          endorserInstitution: body.endorserInstitution,
          endorsementText: body.endorsementText,
          weight: body.weight,
        });
        return sendOk(reply, endorsement, 201);
      } catch (err: any) {
        throw toHttpError(err);
      }
    },
  );

  fastify.get(
    '/ops/artist-identity/endorsements/:personId',
    { preHandler: [requireCapability(CAPABILITIES.ARTIST_IDENTITY_READ)] },
    async (request, reply) => {
      try {
        const { personId } = request.params as any;
        const query = request.query as any;
        const endorsements = identityService.getEndorsements(personId, {
          status: query.status,
          endorserType: query.endorserType,
        });
        return sendOk(reply, { endorsements });
      } catch (err: any) {
        throw toHttpError(err);
      }
    },
  );

  fastify.patch(
    '/ops/artist-identity/endorsements/:endorsementId/verify',
    { preHandler: [requireCapability(CAPABILITIES.ARTIST_IDENTITY_VERIFY)] },
    async (request, reply) => {
      try {
        const { endorsementId } = request.params as any;
        const body = request.body as any;
        if (!body?.verifierId || !body?.status) {
          return sendError(reply, 400, 'INVALID_INPUT', 'verifierId and status are required');
        }

        const endorsement = identityService.verifyEndorsement(endorsementId, body.verifierId, body.status);
        return sendOk(reply, endorsement);
      } catch (err: any) {
        throw toHttpError(err);
      }
    },
  );

  // ── Score & Profile ───────────────────────────────────────────────────────

  fastify.get(
    '/ops/artist-identity/score/:personId',
    { preHandler: [requireCapability(CAPABILITIES.ARTIST_IDENTITY_READ)] },
    async (request, reply) => {
      try {
        const { personId } = request.params as any;
        const score = identityService.computeIdentityScore(personId);
        return sendOk(reply, score);
      } catch (err: any) {
        throw toHttpError(err);
      }
    },
  );

  fastify.get(
    '/ops/artist-identity/profile/:personId',
    { preHandler: [requireCapability(CAPABILITIES.ARTIST_IDENTITY_READ)] },
    async (request, reply) => {
      try {
        const { personId } = request.params as any;
        const profile = identityService.getIdentityProfile(personId);
        if (!profile) return sendError(reply, 404, 'NOT_FOUND', 'Person not found');
        return sendOk(reply, profile);
      } catch (err: any) {
        throw toHttpError(err);
      }
    },
  );

  // ── Audit Log ─────────────────────────────────────────────────────────────

  fastify.get(
    '/ops/artist-identity/audit/:personId',
    { preHandler: [requireCapability(CAPABILITIES.ARTIST_IDENTITY_ADMIN)] },
    async (request, reply) => {
      try {
        const { personId } = request.params as any;
        const query = request.query as any;
        const log = identityService.getAuditLog(personId, {
          limit: query.limit ? parseInt(query.limit, 10) : undefined,
          offset: query.offset ? parseInt(query.offset, 10) : undefined,
        });
        return sendOk(reply, { audit_log: log });
      } catch (err: any) {
        throw toHttpError(err);
      }
    },
  );
};

export default artistIdentityRoutes;
