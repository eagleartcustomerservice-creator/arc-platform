import { FastifyPluginAsync } from 'fastify';
import { HubInvitationService } from '../services/hubInvitationService.js';
import { HubFoundingArtistService } from '../services/hubFoundingArtistService.js';
import { HubLicensingDiscoveryService } from '../services/hubLicensingDiscoveryService.js';
import { HubCulturalSignalService } from '../services/hubCulturalSignalService.js';

const hubGrowthRoutes: FastifyPluginAsync = async (fastify) => {
  const db = (fastify as any).db;
  const invitationService = new HubInvitationService(db);
  const artistService = new HubFoundingArtistService(db);
  const licensingService = new HubLicensingDiscoveryService(db);
  const culturalService = new HubCulturalSignalService(db);

  const ts = () => new Date().toISOString();

  // ── Invitations ──

  fastify.post('/hub/invitations', async (request, reply) => {
    const actor = (request as any).actor;
    const personId = actor?.sub ?? actor?.person_id;
    if (!personId) return reply.status(401).send({ ok: false, error: 'Not authenticated' });
    const { tier, invitee_email, message, expires_in_days } = request.body as any;
    if (!tier) return reply.status(400).send({ ok: false, error: 'tier required' });
    const data = invitationService.createInvitation(personId, tier, invitee_email, message, expires_in_days);
    return reply.status(201).send({ ok: true, data, timestamp: ts() });
  });

  fastify.get('/hub/invitations/sent', async (request, reply) => {
    const actor = (request as any).actor;
    const personId = actor?.sub ?? actor?.person_id;
    if (!personId) return reply.status(401).send({ ok: false, error: 'Not authenticated' });
    const data = invitationService.listSentInvitations(personId);
    return reply.send({ ok: true, data, timestamp: ts() });
  });

  fastify.get('/hub/invitations/received', async (request, reply) => {
    const actor = (request as any).actor;
    const personId = actor?.sub ?? actor?.person_id;
    if (!personId) return reply.status(401).send({ ok: false, error: 'Not authenticated' });
    const data = invitationService.listReceivedInvitations(personId);
    return reply.send({ ok: true, data, timestamp: ts() });
  });

  fastify.get('/hub/invitations/code/:code', async (request, reply) => {
    const { code } = request.params as { code: string };
    const data = invitationService.getInvitationByCode(code);
    if (!data) return reply.status(404).send({ ok: false, error: 'Invitation not found' });
    return reply.send({ ok: true, data, timestamp: ts() });
  });

  fastify.post('/hub/invitations/:id/accept', async (request, reply) => {
    const actor = (request as any).actor;
    const personId = actor?.sub ?? actor?.person_id;
    if (!personId) return reply.status(401).send({ ok: false, error: 'Not authenticated' });
    const { id } = request.params as { id: string };
    const inv = invitationService.getInvitationByCode(id);
    const code = inv ? id : undefined;
    // Accept by code or by invitation_id
    if (code) {
      const result = invitationService.acceptInvitation(code, personId);
      if (!result.ok) return reply.status(400).send({ ok: false, error: result.error });
      return reply.send({ ok: true, data: result.invitation, timestamp: ts() });
    }
    return reply.status(404).send({ ok: false, error: 'Invitation not found' });
  });

  fastify.delete('/hub/invitations/:id', async (request, reply) => {
    const actor = (request as any).actor;
    const personId = actor?.sub ?? actor?.person_id;
    if (!personId) return reply.status(401).send({ ok: false, error: 'Not authenticated' });
    const { id } = request.params as { id: string };
    const result = invitationService.revokeInvitation(id, personId);
    if (!result.ok) return reply.status(400).send({ ok: false, error: result.error });
    return reply.send({ ok: true, timestamp: ts() });
  });

  fastify.get('/hub/invitations/stats', async (request, reply) => {
    const actor = (request as any).actor;
    const personId = actor?.sub ?? actor?.person_id;
    if (!personId) return reply.status(401).send({ ok: false, error: 'Not authenticated' });
    const data = invitationService.getInviteStats(personId);
    return reply.send({ ok: true, data, timestamp: ts() });
  });

  // ── Founding Artist Program ──

  fastify.get('/hub/founding-artists/me', async (request, reply) => {
    const actor = (request as any).actor;
    const personId = actor?.sub ?? actor?.person_id;
    if (!personId) return reply.status(401).send({ ok: false, error: 'Not authenticated' });
    const data = artistService.getArtistTier(personId);
    if (!data) return reply.send({ ok: true, data: null, timestamp: ts() });
    const milestones = artistService.getMilestones(personId);
    return reply.send({ ok: true, data: { ...data, milestones }, timestamp: ts() });
  });

  fastify.post('/hub/founding-artists/enroll', async (request, reply) => {
    const actor = (request as any).actor;
    const personId = actor?.sub ?? actor?.person_id;
    if (!personId) return reply.status(401).send({ ok: false, error: 'Not authenticated' });
    const { tier } = request.body as any;
    const data = artistService.enrollArtist(personId, tier ?? 'emerging');
    return reply.status(201).send({ ok: true, data, timestamp: ts() });
  });

  fastify.get('/hub/founding-artists/roster', async (request, reply) => {
    const q = request.query as any;
    const limit = Math.min(Number(q.limit) || 50, 200);
    const data = artistService.getFoundingRoster(limit);
    return reply.send({ ok: true, data, timestamp: ts() });
  });

  fastify.get('/hub/founding-artists/stats', async (_request, reply) => {
    const data = artistService.getProgramStats();
    return reply.send({ ok: true, data, timestamp: ts() });
  });

  // ── Licensing Discovery ──

  fastify.get('/hub/licensing/discover', async (request, reply) => {
    const q = request.query as any;
    const filters: any = {};
    if (q.right_type) filters.rightType = q.right_type;
    if (q.min_price) filters.minPrice = Number(q.min_price);
    if (q.max_price) filters.maxPrice = Number(q.max_price);
    if (q.territory) filters.territory = q.territory;
    if (q.artist_person_id) filters.artistPersonId = q.artist_person_id;
    if (q.page) filters.page = Number(q.page);
    if (q.limit) filters.limit = Number(q.limit);
    const data = licensingService.discoverRights(filters);
    return reply.send({ ok: true, data, timestamp: ts() });
  });

  fastify.get('/hub/licensing/rights/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const data = licensingService.getRightDetail(id);
    if (!data) return reply.status(404).send({ ok: false, error: 'Right not found' });
    return reply.send({ ok: true, data, timestamp: ts() });
  });

  fastify.get('/hub/licensing/stats', async (_request, reply) => {
    const data = licensingService.getLicensingStats();
    return reply.send({ ok: true, data, timestamp: ts() });
  });

  fastify.get('/hub/licensing/deals/recent', async (request, reply) => {
    const q = request.query as any;
    const limit = Math.min(Number(q.limit) || 10, 50);
    const data = licensingService.getRecentDeals(limit);
    return reply.send({ ok: true, data, timestamp: ts() });
  });

  // ── Cultural Signals ──

  fastify.get('/hub/cultural-signals/leaderboard', async (request, reply) => {
    const q = request.query as any;
    const limit = Math.min(Number(q.limit) || 20, 100);
    const data = culturalService.getLeaderboard(limit);
    return reply.send({ ok: true, data, timestamp: ts() });
  });

  fastify.get('/hub/cultural-signals/:masterId', async (request, reply) => {
    const { masterId } = request.params as { masterId: string };
    const data = culturalService.getScore(masterId);
    if (!data) {
      const computed = culturalService.computeScore(masterId);
      if (!computed) return reply.status(404).send({ ok: false, error: 'Asset not found' });
      return reply.send({ ok: true, data: computed, timestamp: ts() });
    }
    return reply.send({ ok: true, data, timestamp: ts() });
  });

  fastify.get('/hub/cultural-signals/:masterId/history', async (request, reply) => {
    const { masterId } = request.params as { masterId: string };
    const q = request.query as any;
    const limit = Math.min(Number(q.limit) || 50, 200);
    const data = culturalService.getScoreHistory(masterId, limit);
    return reply.send({ ok: true, data, timestamp: ts() });
  });

  fastify.get('/hub/cultural-signals/:masterId/endorsements', async (request, reply) => {
    const { masterId } = request.params as { masterId: string };
    const data = culturalService.getEndorsementsForAsset(masterId);
    return reply.send({ ok: true, data, timestamp: ts() });
  });

  fastify.get('/hub/partners', async (_request, reply) => {
    const data = culturalService.listPartners();
    return reply.send({ ok: true, data, timestamp: ts() });
  });
};

export default hubGrowthRoutes;
