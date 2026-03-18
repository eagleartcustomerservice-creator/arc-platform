import { FastifyPluginAsync } from 'fastify';
import { HubFeedService } from '../services/hubFeedService.js';
import { HubSearchService } from '../services/hubSearchService.js';
import { HubMarketIntelligenceService } from '../services/hubMarketIntelligenceService.js';
import { HubDiscoveryService } from '../services/hubDiscoveryService.js';
import { HubAssetIntelligenceService } from '../services/hubAssetIntelligenceService.js';
import { HubCollectorIntelligenceService } from '../services/hubCollectorIntelligenceService.js';
import { HubAtlasService } from '../services/hubAtlasService.js';

const hubRoutes: FastifyPluginAsync = async (fastify) => {
  const db = (fastify as any).db;
  const feedService = new HubFeedService(db);
  const searchService = new HubSearchService(db);
  const marketService = new HubMarketIntelligenceService(db);
  const discoveryService = new HubDiscoveryService(db);
  const assetIntelService = new HubAssetIntelligenceService(db);
  const collectorService = new HubCollectorIntelligenceService(db);
  const atlasService = new HubAtlasService(db);

  fastify.get('/hub/feed', async (request, reply) => {
    const q = request.query as any;
    const limit = Math.min(Number(q.limit) || 50, 200);
    const offset = Number(q.offset) || 0;
    const eventType = q.event_type as string | undefined;
    const since = q.since as string | undefined;
    const result = feedService.getFeed({ limit, offset, eventType, since });
    return reply.send({ ok: true, data: result, timestamp: new Date().toISOString() });
  });

  // ── Domain-Specific Feeds ──

  fastify.get('/hub/feed/exchange', async (request, reply) => {
    const q = request.query as any;
    const limit = Math.min(Number(q.limit) || 50, 200);
    const offset = Number(q.offset) || 0;
    const result = feedService.getExchangeFeed(limit, offset);
    return reply.send({ ok: true, data: result, timestamp: new Date().toISOString() });
  });

  fastify.get('/hub/feed/licensing', async (request, reply) => {
    const q = request.query as any;
    const limit = Math.min(Number(q.limit) || 50, 200);
    const offset = Number(q.offset) || 0;
    const result = feedService.getLicensingFeed(limit, offset);
    return reply.send({ ok: true, data: result, timestamp: new Date().toISOString() });
  });

  fastify.get('/hub/feed/community', async (request, reply) => {
    const q = request.query as any;
    const limit = Math.min(Number(q.limit) || 50, 200);
    const offset = Number(q.offset) || 0;
    const result = feedService.getCommunityFeed(limit, offset);
    return reply.send({ ok: true, data: result, timestamp: new Date().toISOString() });
  });

  fastify.get('/hub/feed/creator', async (request, reply) => {
    const q = request.query as any;
    const limit = Math.min(Number(q.limit) || 50, 200);
    const offset = Number(q.offset) || 0;
    const result = feedService.getCreatorFeed(limit, offset);
    return reply.send({ ok: true, data: result, timestamp: new Date().toISOString() });
  });

  fastify.get('/hub/feed/efos', async (request, reply) => {
    const q = request.query as any;
    const limit = Math.min(Number(q.limit) || 50, 200);
    const offset = Number(q.offset) || 0;
    const result = feedService.getEfosFeed(limit, offset);
    return reply.send({ ok: true, data: result, timestamp: new Date().toISOString() });
  });

  fastify.get('/hub/feed/trust', async (request, reply) => {
    const q = request.query as any;
    const limit = Math.min(Number(q.limit) || 50, 200);
    const offset = Number(q.offset) || 0;
    const result = feedService.getTrustFeed(limit, offset);
    return reply.send({ ok: true, data: result, timestamp: new Date().toISOString() });
  });

  fastify.get('/hub/feed/stream', async (request, reply) => {
    reply.raw.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    reply.raw.write('data: {"type":"connected"}\n\n');
    let lastCheck = new Date().toISOString();
    const interval = setInterval(() => {
      try {
        const result = feedService.getFeed({ limit: 10, offset: 0, since: lastCheck });
        lastCheck = new Date().toISOString();
        for (const item of result.items.reverse()) {
          reply.raw.write(`event: feed\ndata: ${JSON.stringify(item)}\n\n`);
        }
      } catch { /* DB busy — skip tick */ }
    }, 5000);
    request.raw.on('close', () => { clearInterval(interval); reply.raw.end(); });
  });

  fastify.get('/hub/atlas', async (_request, reply) => {
    const data = atlasService.getOverview();
    return reply.send({ ok: true, data, timestamp: new Date().toISOString() });
  });

  fastify.get('/hub/atlas/exchange', async (_request, reply) => {
    const data = atlasService.getExchangeStats();
    return reply.send({ ok: true, data, timestamp: new Date().toISOString() });
  });

  fastify.get('/hub/atlas/licensing', async (_request, reply) => {
    const data = atlasService.getLicensingStats();
    return reply.send({ ok: true, data, timestamp: new Date().toISOString() });
  });

  fastify.get('/hub/atlas/community', async (_request, reply) => {
    const data = atlasService.getCommunityStats();
    return reply.send({ ok: true, data, timestamp: new Date().toISOString() });
  });

  fastify.get('/hub/atlas/creator', async (_request, reply) => {
    const data = atlasService.getCreatorStats();
    return reply.send({ ok: true, data, timestamp: new Date().toISOString() });
  });

  fastify.get('/hub/atlas/efos', async (_request, reply) => {
    const data = atlasService.getEfosStats();
    return reply.send({ ok: true, data, timestamp: new Date().toISOString() });
  });

  fastify.get('/hub/atlas/trust', async (_request, reply) => {
    const data = atlasService.getTrustStats();
    return reply.send({ ok: true, data, timestamp: new Date().toISOString() });
  });

  fastify.get('/hub/search', async (request, reply) => {
    const q = request.query as any;
    const query = (q.q || q.query || '') as string;
    const limit = Math.min(Number(q.limit) || 20, 50);
    const results = searchService.search(query, limit);
    return reply.send({ ok: true, data: results, timestamp: new Date().toISOString() });
  });
  // ── Phase 2: Market Intelligence ──

  fastify.get('/hub/market/overview', async (request, reply) => {
    const data = marketService.getOverview();
    return reply.send({ ok: true, data, timestamp: new Date().toISOString() });
  });

  fastify.get('/hub/market/trends', async (request, reply) => {
    const q = request.query as any;
    const days = Math.min(Number(q.days) || 30, 365);
    const data = marketService.getTrends(days);
    return reply.send({ ok: true, data, timestamp: new Date().toISOString() });
  });

  fastify.get('/hub/market/top-artists', async (request, reply) => {
    const q = request.query as any;
    const limit = Math.min(Number(q.limit) || 10, 50);
    const data = marketService.getTopArtists(limit);
    return reply.send({ ok: true, data, timestamp: new Date().toISOString() });
  });

  // ── Phase 2: Discovery ──

  fastify.get('/hub/discover', async (request, reply) => {
    const q = request.query as any;
    const type = (q.type || 'trending') as string;
    const limit = Math.min(Number(q.limit) || 20, 100);
    const era = q.era as string | undefined;

    let data;
    switch (type) {
      case 'new':
        data = discoveryService.getNewlyMinted(limit);
        break;
      case 'certified':
        data = discoveryService.getRecentlyCertified(limit);
        break;
      case 'era':
        data = era ? discoveryService.getByEra(era, limit) : [];
        break;
      case 'exchange':
        data = discoveryService.getExchangeListed(limit);
        break;
      case 'licensable':
        data = discoveryService.getLicensingEligible(limit);
        break;
      default:
        data = discoveryService.getTrending(limit);
    }
    return reply.send({ ok: true, data, timestamp: new Date().toISOString() });
  });

  // ── Phase 2: Asset Intelligence ──

  fastify.get('/hub/asset/:id/intelligence', async (request, reply) => {
    const { id } = request.params as { id: string };
    const profile = assetIntelService.getAssetProfile(id);
    if (!profile) return reply.status(404).send({ ok: false, error: 'Asset not found' });
    const quality = assetIntelService.getQualityHistory(id);
    const provenance = assetIntelService.getProvenance(id);
    const exhibitions = assetIntelService.getExhibitionHistory(id);
    const authenticity = assetIntelService.getAuthenticityStatus(id);
    return reply.send({
      ok: true,
      data: { profile, quality, provenance, exhibitions, authenticity },
      timestamp: new Date().toISOString(),
    });
  });

  // ── Phase 2: Collector Intelligence ──

  fastify.get('/hub/collector/portfolio', async (request, reply) => {
    const actor = (request as any).actor;
    const personId = actor?.sub ?? actor?.person_id;
    if (!personId) return reply.status(401).send({ ok: false, error: 'Not authenticated' });
    const data = collectorService.getPortfolio(personId);
    const composition = collectorService.getComposition(personId);
    const watchlist = collectorService.getWatchlist(personId);
    return reply.send({
      ok: true,
      data: { ...data, composition, watchlist },
      timestamp: new Date().toISOString(),
    });
  });

  fastify.get('/hub/collector/activity', async (request, reply) => {
    const actor = (request as any).actor;
    const personId = actor?.sub ?? actor?.person_id;
    if (!personId) return reply.status(401).send({ ok: false, error: 'Not authenticated' });
    const q = request.query as any;
    const limit = Math.min(Number(q.limit) || 50, 200);
    const data = collectorService.getActivity(personId, limit);
    return reply.send({ ok: true, data, timestamp: new Date().toISOString() });
  });

  // ── Module Stats for Atlas Module Map ────────────────────────
  const MODULE_PREFIXES: Record<string, string[]> = {
    'vision-analysis': ['/v1/vision', '/v1/asset-analysis'],
    'defect-detection': ['/v1/defect', '/v1/quality/defect'],
    'fingerprint-service': ['/v1/fingerprint'],
    'metadata-extractor': ['/v1/metadata'],
    'quality-scoring': ['/v1/quality'],
    'derivative-factory': ['/v1/derivatives'],
    'print-state-machine': ['/v1/print'],
    'stcc-engine': ['/v1/efos/stcc', '/v1/efos/calibration'],
    'sublimation-pipeline': ['/v1/efos/sublimation'],
    'deep-zoom-tiles': ['/v1/deep-zoom', '/v1/tiles'],
    'certificate-pdf': ['/v1/certificates'],
    'fraud-detection': ['/v1/fraud'],
    'rights-engine': ['/v1/rights'],
    'order-matching': ['/v1/fractional', '/v1/secondary-market'],
    'recommendation-engine': ['/v1/recommendations', '/v1/discover'],
    'passport-service': ['/v1/passport'],
    'cortex-ai': ['/v1/cortex'],
    'turnaround-prediction': ['/v1/turnaround', '/v1/eta'],
    'hybrid-search': ['/v1/search', '/v1/hub/search'],
    'etl-orchestrator': ['/v1/etl'],
  };

  fastify.get('/hub/modules/stats', async (_request, reply) => {
    const since = new Date(Date.now() - 3600_000).toISOString();
    const rows: any[] = db.prepare(`
      SELECT path, COUNT(*) as cnt,
             SUM(CASE WHEN status_code >= 400 THEN 1 ELSE 0 END) as errs,
             AVG(response_time_ms) as avg_ms,
             MAX(timestamp) as last_ts
      FROM request_log
      WHERE timestamp >= ?
      GROUP BY path
    `).all(since);

    const modules: Record<string, { requests: number; errors: number; avg_latency_ms: number; last_active: string | null }> = {};

    for (const [moduleId, prefixes] of Object.entries(MODULE_PREFIXES)) {
      let requests = 0, errors = 0, totalMs = 0, totalForAvg = 0;
      let lastActive: string | null = null;

      for (const row of rows) {
        if (prefixes.some(p => row.path.startsWith(p))) {
          requests += row.cnt;
          errors += row.errs;
          totalMs += row.avg_ms * row.cnt;
          totalForAvg += row.cnt;
          if (!lastActive || row.last_ts > lastActive) lastActive = row.last_ts;
        }
      }

      modules[moduleId] = {
        requests,
        errors,
        avg_latency_ms: totalForAvg > 0 ? Math.round(totalMs / totalForAvg) : 0,
        last_active: lastActive,
      };
    }

    return reply.send({ ok: true, modules });
  });
};

export default hubRoutes;
