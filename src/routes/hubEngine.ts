import { FastifyPluginAsync } from 'fastify';
import { HubProvenanceService } from '../services/hubProvenanceService.js';
import { HubCulturalIntelligenceService } from '../services/hubCulturalIntelligenceService.js';
import { HubNegotiationService } from '../services/hubNegotiationService.js';
import { HubDeveloperEcosystemService } from '../services/hubDeveloperEcosystemService.js';
import { HubEfosArchiveService } from '../services/hubEfosArchiveService.js';

const hubEngineRoutes: FastifyPluginAsync = async (fastify) => {
  const db = (fastify as any).db;
  const provenance = new HubProvenanceService(db);
  const intelligence = new HubCulturalIntelligenceService(db);
  const negotiation = new HubNegotiationService(db);
  const developer = new HubDeveloperEcosystemService(db);
  const archive = new HubEfosArchiveService(db);

  const ts = () => new Date().toISOString();
  const getPersonId = (request: any) => request.actor?.sub ?? request.actor?.person_id;

  // ══════════════════════════════════════════════
  // PROVENANCE ENGINE
  // ══════════════════════════════════════════════

  fastify.get('/hub/provenance/:masterId/lineage', async (request, reply) => {
    const { masterId } = request.params as { masterId: string };
    const data = provenance.getLineage(masterId);
    if (!data) return reply.status(404).send({ ok: false, error: 'Asset not found' });
    return reply.send({ ok: true, data, timestamp: ts() });
  });

  fastify.get('/hub/provenance/:masterId/disputes', async (request, reply) => {
    const { masterId } = request.params as { masterId: string };
    const data = provenance.getDisputes(masterId);
    return reply.send({ ok: true, data, timestamp: ts() });
  });

  fastify.get('/hub/provenance/disputes/:disputeId', async (request, reply) => {
    const { disputeId } = request.params as { disputeId: string };
    const data = provenance.getDisputeDetail(disputeId);
    if (!data) return reply.status(404).send({ ok: false, error: 'Dispute not found' });
    return reply.send({ ok: true, data, timestamp: ts() });
  });

  fastify.post('/hub/provenance/:masterId/report', async (request, reply) => {
    const personId = getPersonId(request);
    if (!personId) return reply.status(401).send({ ok: false, error: 'Not authenticated' });
    const { masterId } = request.params as { masterId: string };
    const { report_type } = request.body as { report_type?: string };
    const data = provenance.generateReport(masterId, personId, (report_type ?? 'full') as any);
    if (!data) return reply.status(404).send({ ok: false, error: 'Asset not found' });
    return reply.status(201).send({ ok: true, data, timestamp: ts() });
  });

  fastify.get('/hub/provenance/:masterId/reports', async (request, reply) => {
    const { masterId } = request.params as { masterId: string };
    const data = provenance.listReports(masterId);
    return reply.send({ ok: true, data, timestamp: ts() });
  });

  fastify.post('/hub/provenance/:masterId/bookmark', async (request, reply) => {
    const personId = getPersonId(request);
    if (!personId) return reply.status(401).send({ ok: false, error: 'Not authenticated' });
    const { masterId } = request.params as { masterId: string };
    const { label } = request.body as { label?: string };
    const data = provenance.toggleBookmark(personId, masterId, label);
    return reply.send({ ok: true, data, timestamp: ts() });
  });

  fastify.get('/hub/provenance/bookmarks', async (request, reply) => {
    const personId = getPersonId(request);
    if (!personId) return reply.status(401).send({ ok: false, error: 'Not authenticated' });
    const data = provenance.getBookmarks(personId);
    return reply.send({ ok: true, data, timestamp: ts() });
  });

  fastify.get('/hub/provenance/stats', async (_request, reply) => {
    const data = provenance.getProvenanceStats();
    return reply.send({ ok: true, data, timestamp: ts() });
  });

  // ══════════════════════════════════════════════
  // CULTURAL INTELLIGENCE
  // ══════════════════════════════════════════════

  fastify.get('/hub/intelligence/trends', async (request, reply) => {
    const { dimension, period, limit } = request.query as { dimension?: string; period?: string; limit?: string };
    const data = intelligence.getTrends(
      (dimension ?? 'overall') as any,
      (period ?? 'daily') as any,
      limit ? parseInt(limit) : 30
    );
    return reply.send({ ok: true, data, timestamp: ts() });
  });

  fastify.post('/hub/intelligence/trends/snapshot', async (request, reply) => {
    const { dimension, period, period_start } = request.body as { dimension?: string; period?: string; period_start?: string };
    if (!dimension || !period || !period_start) {
      return reply.status(400).send({ ok: false, error: 'dimension, period, period_start required' });
    }
    const data = intelligence.recordTrend(dimension as any, period as any, period_start);
    return reply.status(201).send({ ok: true, data, timestamp: ts() });
  });

  fastify.get('/hub/intelligence/insights', async (request, reply) => {
    const { limit } = request.query as { limit?: string };
    const data = intelligence.getInsights(limit ? parseInt(limit) : 20);
    return reply.send({ ok: true, data, timestamp: ts() });
  });

  fastify.post('/hub/intelligence/insights/generate', async (_request, reply) => {
    const data = intelligence.generateInsights();
    return reply.status(201).send({ ok: true, data, timestamp: ts() });
  });

  fastify.get('/hub/intelligence/:masterId/insights', async (request, reply) => {
    const { masterId } = request.params as { masterId: string };
    const data = intelligence.getInsightsForAsset(masterId);
    return reply.send({ ok: true, data, timestamp: ts() });
  });

  fastify.post('/hub/intelligence/compare', async (request, reply) => {
    const { master_ids } = request.body as { master_ids?: string[] };
    if (!master_ids || master_ids.length === 0) {
      return reply.status(400).send({ ok: false, error: 'master_ids required' });
    }
    const data = intelligence.compareAssets(master_ids);
    return reply.send({ ok: true, data, timestamp: ts() });
  });

  fastify.get('/hub/intelligence/stats', async (_request, reply) => {
    const data = intelligence.getIntelligenceStats();
    return reply.send({ ok: true, data, timestamp: ts() });
  });

  // ══════════════════════════════════════════════
  // NEGOTIATION ENGINE
  // ══════════════════════════════════════════════

  fastify.post('/hub/negotiations/offers', async (request, reply) => {
    const personId = getPersonId(request);
    if (!personId) return reply.status(401).send({ ok: false, error: 'Not authenticated' });
    const body = request.body as any;
    const result = negotiation.createOffer({
      dealId: body.deal_id,
      proposerPersonId: personId,
      offerType: body.offer_type ?? 'initial',
      terms: body.terms ?? {},
      amountUsd: body.amount_usd,
      message: body.message,
      parentOfferId: body.parent_offer_id,
      expiresInHours: body.expires_in_hours,
    });
    if (!result.ok) return reply.status(400).send({ ok: false, error: result.error });
    return reply.status(201).send({ ok: true, data: result.offer, timestamp: ts() });
  });

  fastify.post('/hub/negotiations/offers/:offerId/respond', async (request, reply) => {
    const personId = getPersonId(request);
    if (!personId) return reply.status(401).send({ ok: false, error: 'Not authenticated' });
    const { offerId } = request.params as { offerId: string };
    const { action } = request.body as { action?: string };
    if (action !== 'accept' && action !== 'reject') {
      return reply.status(400).send({ ok: false, error: 'action must be accept or reject' });
    }
    const result = negotiation.respondToOffer(offerId, action, personId);
    if (!result.ok) return reply.status(400).send({ ok: false, error: result.error });
    return reply.send({ ok: true, data: result, timestamp: ts() });
  });

  fastify.delete('/hub/negotiations/offers/:offerId', async (request, reply) => {
    const personId = getPersonId(request);
    if (!personId) return reply.status(401).send({ ok: false, error: 'Not authenticated' });
    const { offerId } = request.params as { offerId: string };
    const result = negotiation.withdrawOffer(offerId, personId);
    if (!result.ok) return reply.status(400).send({ ok: false, error: result.error });
    return reply.send({ ok: true, data: result, timestamp: ts() });
  });

  fastify.get('/hub/negotiations/deals/:dealId/offers', async (request, reply) => {
    const { dealId } = request.params as { dealId: string };
    const data = negotiation.getOffersForDeal(dealId);
    return reply.send({ ok: true, data, timestamp: ts() });
  });

  fastify.get('/hub/negotiations/offers/:offerId/thread', async (request, reply) => {
    const { offerId } = request.params as { offerId: string };
    const data = negotiation.getOfferThread(offerId);
    return reply.send({ ok: true, data, timestamp: ts() });
  });

  fastify.get('/hub/negotiations/my-offers', async (request, reply) => {
    const personId = getPersonId(request);
    if (!personId) return reply.status(401).send({ ok: false, error: 'Not authenticated' });
    const { limit } = request.query as { limit?: string };
    const data = negotiation.getMyOffers(personId, limit ? parseInt(limit) : 20);
    return reply.send({ ok: true, data, timestamp: ts() });
  });

  fastify.get('/hub/negotiations/stats', async (_request, reply) => {
    const data = negotiation.getNegotiationStats();
    return reply.send({ ok: true, data, timestamp: ts() });
  });

  // ══════════════════════════════════════════════
  // DEVELOPER ECOSYSTEM
  // ══════════════════════════════════════════════

  fastify.get('/hub/developers/stats', async (_request, reply) => {
    const data = developer.getDeveloperStats();
    return reply.send({ ok: true, data, timestamp: ts() });
  });

  fastify.get('/hub/developers/activity', async (request, reply) => {
    const { limit } = request.query as { limit?: string };
    const data = developer.getRecentActivity(limit ? parseInt(limit) : 50);
    return reply.send({ ok: true, data, timestamp: ts() });
  });

  fastify.get('/hub/developers/usage', async (_request, reply) => {
    const data = developer.getUsageSummary();
    return reply.send({ ok: true, data, timestamp: ts() });
  });

  fastify.get('/hub/developers/top', async (request, reply) => {
    const { limit } = request.query as { limit?: string };
    const data = developer.getTopDevelopers(limit ? parseInt(limit) : 10);
    return reply.send({ ok: true, data, timestamp: ts() });
  });

  fastify.get('/hub/developers/webhooks', async (_request, reply) => {
    const data = developer.getWebhookHealth();
    return reply.send({ ok: true, data, timestamp: ts() });
  });

  fastify.get('/hub/developers/events', async (_request, reply) => {
    const data = developer.getEventTypes();
    return reply.send({ ok: true, data, timestamp: ts() });
  });

  fastify.get('/hub/developers/sdk-downloads', async (request, reply) => {
    const { limit } = request.query as { limit?: string };
    const data = developer.getSdkDownloads(limit ? parseInt(limit) : 20);
    return reply.send({ ok: true, data, timestamp: ts() });
  });

  // ══════════════════════════════════════════════
  // EFOS ARCHIVE
  // ══════════════════════════════════════════════

  fastify.get('/hub/archive/assets', async (request, reply) => {
    const { limit, offset } = request.query as { limit?: string; offset?: string };
    const data = archive.getArchivedAssets(
      limit ? parseInt(limit) : 50,
      offset ? parseInt(offset) : 0
    );
    return reply.send({ ok: true, data, timestamp: ts() });
  });

  fastify.get('/hub/archive/print-jobs', async (request, reply) => {
    const { limit } = request.query as { limit?: string };
    const data = archive.getRecentPrintJobs(limit ? parseInt(limit) : 50);
    return reply.send({ ok: true, data, timestamp: ts() });
  });

  fastify.get('/hub/archive/print-jobs/:jobId', async (request, reply) => {
    const { jobId } = request.params as { jobId: string };
    const data = archive.getPrintJobDetail(jobId);
    if (!data) return reply.status(404).send({ ok: false, error: 'Job not found' });
    return reply.send({ ok: true, data, timestamp: ts() });
  });

  fastify.get('/hub/archive/:masterId/manifests', async (request, reply) => {
    const { masterId } = request.params as { masterId: string };
    const data = archive.getManifests(masterId);
    return reply.send({ ok: true, data, timestamp: ts() });
  });

  fastify.get('/hub/archive/:masterId/attestations', async (request, reply) => {
    const { masterId } = request.params as { masterId: string };
    const data = archive.getAttestations(masterId);
    return reply.send({ ok: true, data, timestamp: ts() });
  });

  fastify.get('/hub/archive/stats', async (_request, reply) => {
    const data = archive.getArchiveStats();
    return reply.send({ ok: true, data, timestamp: ts() });
  });

  fastify.get('/hub/archive/incidents', async (request, reply) => {
    const { limit } = request.query as { limit?: string };
    const data = archive.getRecentIncidents(limit ? parseInt(limit) : 20);
    return reply.send({ ok: true, data, timestamp: ts() });
  });
};

export default hubEngineRoutes;
