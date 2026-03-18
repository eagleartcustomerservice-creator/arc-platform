import type { FastifyInstance } from 'fastify';

export async function trustRoutes(fastify: FastifyInstance) {
  const db = (fastify as any).db;
  const logger = fastify.log;
  const hubEvents = (fastify as any).hubEvents;

  // Lazy-initialize services (they may not all be decorated on fastify)
  // Use direct instantiation pattern matching existing routes

  // ── AVE: Authorship Certificates ─────────────────────────────

  // POST /arc/certificates/create
  fastify.post('/arc/certificates/create', {
    preHandler: [(fastify as any).requireCapability('cap:ave.certificate.create')],
  }, async (request, reply) => {
    const { artworkId, artistId, fingerprintHash, fileChecksum } = request.body as any;
    if (!artworkId || !artistId || !fingerprintHash) {
      return reply.status(400).send({ ok: false, error: 'artworkId, artistId, and fingerprintHash required' });
    }

    const { AuthorshipService } = await import('../services/ave/authorshipService.js');
    const svc = new AuthorshipService(db, logger);
    const cert = svc.createCertificate(artworkId, artistId, fingerprintHash, fileChecksum);
    if (hubEvents) {
      hubEvents.emitCertificateIssued({
        certificateId: cert.certificate_id, masterId: artworkId, artistId, certificateType: 'authorship',
      }).catch(() => {});
    }
    return { ok: true, data: cert };
  });

  // GET /arc/certificates/:id
  fastify.get('/arc/certificates/:id', {
    preHandler: [(fastify as any).requireCapability('cap:ave.certificate.read')],
  }, async (request, reply) => {
    const { id } = request.params as any;
    const { AuthorshipService } = await import('../services/ave/authorshipService.js');
    const svc = new AuthorshipService(db, logger);
    const cert = svc.getCertificate(id);
    if (!cert) return reply.status(404).send({ ok: false, error: 'Certificate not found' });
    return { ok: true, data: cert };
  });

  // GET /verify/certificate/:id (PUBLIC — no auth)
  fastify.get('/verify/certificate/:id', async (request, reply) => {
    const { id } = request.params as any;
    const { AuthorshipService } = await import('../services/ave/authorshipService.js');
    const svc = new AuthorshipService(db, logger);
    const result = svc.verifySignature(id);
    return { ok: true, data: result };
  });

  // ── GAR: Artwork Registry ────────────────────────────────────

  // POST /arc/registry/register
  fastify.post('/arc/registry/register', {
    preHandler: [(fastify as any).requireCapability('cap:gar.register')],
  }, async (request, reply) => {
    const { artworkId, artistId, title, medium, fingerprintHash, certificateId } = request.body as any;
    if (!artworkId || !artistId) {
      return reply.status(400).send({ ok: false, error: 'artworkId and artistId required' });
    }

    const { ArtworkRegistry } = await import('../services/gar/artworkRegistry.js');
    const svc = new ArtworkRegistry(db, logger);
    const entry = svc.registerArtwork(artworkId, artistId, title, medium, fingerprintHash, certificateId);
    if (hubEvents) {
      hubEvents.emitArtworkRegistered({
        registrationId: entry.registry_id, masterId: artworkId, artistId, registryType: 'global',
      }).catch(() => {});
    }
    return { ok: true, data: entry };
  });

  // GET /arc/registry/:artworkId
  fastify.get('/arc/registry/:artworkId', {
    preHandler: [(fastify as any).requireCapability('cap:gar.read')],
  }, async (request, reply) => {
    const { artworkId } = request.params as any;
    const { ArtworkRegistry } = await import('../services/gar/artworkRegistry.js');
    const svc = new ArtworkRegistry(db, logger);
    const entry = svc.lookupByArtworkId(artworkId);
    if (!entry) return reply.status(404).send({ ok: false, error: 'Artwork not registered' });
    return { ok: true, data: entry };
  });

  // GET /verify/artwork/:artworkId (PUBLIC — no auth)
  fastify.get('/verify/artwork/:artworkId', async (request, reply) => {
    const { artworkId } = request.params as any;
    const { ArtworkRegistry } = await import('../services/gar/artworkRegistry.js');
    const { AuthorshipService } = await import('../services/ave/authorshipService.js');
    const { ProvenanceLedger } = await import('../services/ave/provenanceLedger.js');
    const { RegistryVerification } = await import('../services/gar/registryVerification.js');

    const registry = new ArtworkRegistry(db, logger);
    const authorship = new AuthorshipService(db, logger);
    const ledger = new ProvenanceLedger(db, logger);
    const verifier = new RegistryVerification(registry, authorship, ledger, logger);

    const result = verifier.verifyArtwork(artworkId);
    return { ok: true, data: result };
  });

  // ── AVMS: Moderation ─────────────────────────────────────────

  // GET /admin/moderation/queue
  fastify.get('/admin/moderation/queue', {
    preHandler: [(fastify as any).requireCapability('cap:avms.moderation.read')],
  }, async (request, reply) => {
    const { limit } = request.query as any;
    const { ModerationQueueService } = await import('../services/avms/moderationQueueService.js');
    const svc = new ModerationQueueService(db, logger);
    const pending = svc.getPending(Number(limit) || 20);
    const stats = svc.getStats();
    return { ok: true, data: { items: pending, stats } };
  });

  // POST /admin/moderation/queue/:scanId/decide
  fastify.post('/admin/moderation/queue/:scanId/decide', {
    preHandler: [(fastify as any).requireCapability('cap:avms.moderation.decide')],
  }, async (request, reply) => {
    const { scanId } = request.params as any;
    const { decision, notes } = request.body as any;
    if (!decision || !['approve', 'reject', 'escalate'].includes(decision)) {
      return reply.status(400).send({ ok: false, error: 'decision must be approve, reject, or escalate' });
    }

    const { ModerationQueueService } = await import('../services/avms/moderationQueueService.js');
    const svc = new ModerationQueueService(db, logger);

    // Find queue item by scan_id
    const queueItem = db.prepare(
      "SELECT queue_id FROM avms_moderation_queue WHERE scan_id = ? AND status IN ('pending','in_review')",
    ).get(scanId) as any;

    if (!queueItem) return reply.status(404).send({ ok: false, error: 'Queue item not found' });

    const result = svc.resolve(queueItem.queue_id, decision, notes);
    const moderatorId = (request as any).actor?.person_id || 'system';

    // If approve/reject, run trust chain moderator decision
    if (decision === 'approve' || decision === 'reject') {
      const { TrustChainOrchestrator } = await import('../services/trustChainOrchestrator.js');
      const { ScanGateway } = await import('../services/avms/scanGateway.js');
      const { ModerationDecisionEngine } = await import('../services/avms/moderationDecisionEngine.js');
      const { NSFWDetector } = await import('../services/avms/nsfwDetector.js');
      const { LogoDetector } = await import('../services/avms/logoDetector.js');
      const { CharacterDetector } = await import('../services/avms/characterDetector.js');
      const { RiskScoringEngine } = await import('../services/vgs/riskScoringEngine.js');
      const { PolicyEngine } = await import('../services/vgs/policyEngine.js');
      const { ArtistTrustService } = await import('../services/vgs/artistTrustService.js');
      const { AuthorshipService } = await import('../services/ave/authorshipService.js');
      const { ProvenanceLedger } = await import('../services/ave/provenanceLedger.js');
      const { ArtworkRegistry } = await import('../services/gar/artworkRegistry.js');

      const orchestrator = new TrustChainOrchestrator(db, logger, {
        scanGateway: new ScanGateway(db, logger, new NSFWDetector(logger), new LogoDetector(logger), new CharacterDetector(logger)),
        moderationDecision: new ModerationDecisionEngine(db),
        moderationQueue: svc,
        riskScoring: new RiskScoringEngine(),
        policyEngine: new PolicyEngine(),
        artistTrust: new ArtistTrustService(db, logger),
        authorshipService: new AuthorshipService(db, logger),
        provenanceLedger: new ProvenanceLedger(db, logger),
        artworkRegistry: new ArtworkRegistry(db, logger),
      });

      const chainResult = orchestrator.processModeratorDecision(scanId, decision, moderatorId);
      if (hubEvents) {
        const scanResult = decision === 'approve' ? 'approved' as const : 'blocked' as const;
        hubEvents.emitTrustScanCompleted({
          scanId, masterId: scanId, result: scanResult, scanType: 'moderation', confidence: 1.0,
        }).catch(() => {});
      }
      return { ok: true, data: { queueResult: result, chainResult } };
    }

    return { ok: true, data: result };
  });

  // POST /admin/dmca/complaints
  fastify.post('/admin/dmca/complaints', {
    preHandler: [(fastify as any).requireCapability('cap:avms.dmca.create')],
  }, async (request, reply) => {
    const { complainantName, description, complainantEmail, assetId, scanId } = request.body as any;
    if (!complainantName || !description) {
      return reply.status(400).send({ ok: false, error: 'complainantName and description required' });
    }

    const { DMCAService } = await import('../services/avms/dmcaService.js');
    const svc = new DMCAService(db, logger);
    const complaint = svc.fileComplaint(complainantName, description, complainantEmail, assetId, scanId);
    return { ok: true, data: complaint };
  });

  // GET /admin/dmca/complaints
  fastify.get('/admin/dmca/complaints', {
    preHandler: [(fastify as any).requireCapability('cap:avms.dmca.read')],
  }, async (request, reply) => {
    const { status } = request.query as any;
    const { DMCAService } = await import('../services/avms/dmcaService.js');
    const svc = new DMCAService(db, logger);
    const complaints = svc.getComplaints(status);
    return { ok: true, data: complaints };
  });

  // ── VGS: Artist Trust ────────────────────────────────────────

  // GET /admin/trust/artists/:artistId
  fastify.get('/admin/trust/artists/:artistId', {
    preHandler: [(fastify as any).requireCapability('cap:vgs.trust.read')],
  }, async (request, reply) => {
    const { artistId } = request.params as any;
    const { ArtistTrustService } = await import('../services/vgs/artistTrustService.js');
    const svc = new ArtistTrustService(db, logger);
    const trust = svc.getOrCreateTrust(artistId);
    return { ok: true, data: trust };
  });

  // POST /admin/trust/artists/:artistId/penalty
  fastify.post('/admin/trust/artists/:artistId/penalty', {
    preHandler: [(fastify as any).requireCapability('cap:vgs.trust.admin')],
  }, async (request, reply) => {
    const { artistId } = request.params as any;
    const { type } = request.body as any;
    if (!type || !['nsfw', 'ip', 'repeat'].includes(type)) {
      return reply.status(400).send({ ok: false, error: 'type must be nsfw, ip, or repeat' });
    }

    const { ArtistTrustService } = await import('../services/vgs/artistTrustService.js');
    const svc = new ArtistTrustService(db, logger);
    const result = svc.applyPenalty(artistId, type);
    return { ok: true, data: result };
  });

  // GET /admin/vgs/rescan
  fastify.get('/admin/vgs/rescan', {
    preHandler: [(fastify as any).requireCapability('cap:vgs.rescan.read')],
  }, async (request, reply) => {
    const { RescanScheduler } = await import('../services/vgs/rescanScheduler.js');
    const svc = new RescanScheduler(db, logger);
    const pending = svc.getPendingRescans();
    const history = svc.getRescanHistory();
    return { ok: true, data: { pending, history } };
  });

  // ── EPCV: Print Verification ─────────────────────────────────

  // GET /verify/print/:jobId (PUBLIC — no auth)
  fastify.get('/verify/print/:jobId', async (request, reply) => {
    const { jobId } = request.params as any;
    const row = db.prepare(
      'SELECT * FROM efos_print_watermarks WHERE sublimation_job_id = ?',
    ).get(jobId) as any;

    if (!row) return reply.status(404).send({ ok: false, error: 'Print not found' });

    return {
      ok: true,
      data: {
        watermarkHash: row.watermark_hash,
        artworkId: row.artwork_id,
        editionNumber: row.edition_number,
        status: row.status,
        embeddedAt: row.embedded_at,
        verificationCount: row.verification_count,
      },
    };
  });

  // GET /arc/prints/:jobId/watermark
  fastify.get('/arc/prints/:jobId/watermark', {
    preHandler: [(fastify as any).requireCapability('cap:epcv.read')],
  }, async (request, reply) => {
    const { jobId } = request.params as any;
    const row = db.prepare(
      'SELECT * FROM efos_print_watermarks WHERE sublimation_job_id = ?',
    ).get(jobId) as any;

    if (!row) return reply.status(404).send({ ok: false, error: 'Print watermark not found' });
    return { ok: true, data: row };
  });
}
