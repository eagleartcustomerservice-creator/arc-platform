import type { FastifyInstance } from 'fastify';

export async function creatorRoutes(fastify: FastifyInstance) {
  const db = (fastify as any).db;
  const logger = fastify.log;
  const hubEvents = (fastify as any).hubEvents;

  // ── Public Profile ───────────────────────────────────────────

  fastify.get('/creators/:personId/profile', async (request, reply) => {
    const { personId } = request.params as any;
    const { CreatorProfileService } = await import('../services/creator/creatorProfileService.js');
    const svc = new CreatorProfileService(db, logger);
    const profile = svc.getPublicProfile(personId);
    if (!profile) return reply.status(404).send({ ok: false, error: 'Creator profile not found or private' });
    return { ok: true, data: profile };
  });

  // ── Edit Own Profile ─────────────────────────────────────────

  fastify.put('/creators/me/profile', async (request, reply) => {
    const personId = (request as any).actor?.person_id;
    if (!personId) return reply.status(401).send({ ok: false, error: 'Authentication required' });
    const updates = request.body as any;

    const { CreatorProfileService } = await import('../services/creator/creatorProfileService.js');
    const svc = new CreatorProfileService(db, logger);
    const profile = svc.updateProfile(personId, updates);
    return { ok: true, data: profile };
  });

  // ── Public Works ─────────────────────────────────────────────

  fastify.get('/creators/:personId/works', async (request) => {
    const { personId } = request.params as any;
    const { limit } = request.query as any;
    const { ArtworkVisibilityService } = await import('../services/creator/artworkVisibilityService.js');
    const svc = new ArtworkVisibilityService(db, logger);
    const works = svc.getPublicWorks(personId, Number(limit) || 50);
    return { ok: true, data: works };
  });

  // ── Set Work Visibility ──────────────────────────────────────

  fastify.put('/creators/me/works/:assetId/visibility', async (request, reply) => {
    const personId = (request as any).actor?.person_id;
    if (!personId) return reply.status(401).send({ ok: false, error: 'Authentication required' });
    const { assetId } = request.params as any;
    const { visibility } = request.body as any;
    if (!visibility || !['draft', 'public', 'featured', 'archived'].includes(visibility)) {
      return reply.status(400).send({ ok: false, error: 'visibility must be draft, public, featured, or archived' });
    }

    const { ArtworkVisibilityService } = await import('../services/creator/artworkVisibilityService.js');
    const svc = new ArtworkVisibilityService(db, logger);
    const result = svc.setVisibility(assetId, personId, visibility);
    if (visibility === 'public' && hubEvents) {
      hubEvents.emitWorkPublished({ masterId: assetId, creatorId: personId, title: result?.title ?? '' }).catch(() => {});
    }
    return { ok: true, data: result };
  });

  // ── Set Featured Works ───────────────────────────────────────

  fastify.put('/creators/me/featured', async (request, reply) => {
    const personId = (request as any).actor?.person_id;
    if (!personId) return reply.status(401).send({ ok: false, error: 'Authentication required' });
    const { workIds } = request.body as any;
    if (!Array.isArray(workIds)) return reply.status(400).send({ ok: false, error: 'workIds array required' });

    const { CreatorProfileService } = await import('../services/creator/creatorProfileService.js');
    const svc = new CreatorProfileService(db, logger);
    const profile = svc.setFeaturedWorks(personId, workIds);
    return { ok: true, data: profile };
  });

  // ── Set Portfolio Visibility ─────────────────────────────────

  fastify.put('/creators/me/portfolio-visibility', async (request, reply) => {
    const personId = (request as any).actor?.person_id;
    if (!personId) return reply.status(401).send({ ok: false, error: 'Authentication required' });
    const { visibility } = request.body as any;
    if (!visibility || !['public', 'private', 'unlisted'].includes(visibility)) {
      return reply.status(400).send({ ok: false, error: 'visibility must be public, private, or unlisted' });
    }

    const { CreatorProfileService } = await import('../services/creator/creatorProfileService.js');
    const svc = new CreatorProfileService(db, logger);
    const profile = svc.setPortfolioVisibility(personId, visibility);
    return { ok: true, data: profile };
  });

  // ── Public Summary (profile + works + followers + badges + trust) ──

  fastify.get('/creators/:personId/summary', async (request, reply) => {
    const { personId } = request.params as any;
    const { CreatorProfileService } = await import('../services/creator/creatorProfileService.js');
    const { ArtworkVisibilityService } = await import('../services/creator/artworkVisibilityService.js');

    const profileSvc = new CreatorProfileService(db, logger);
    const worksSvc = new ArtworkVisibilityService(db, logger);

    const profile = profileSvc.getPublicProfile(personId);
    if (!profile) return reply.status(404).send({ ok: false, error: 'Creator not found or private' });

    const works = worksSvc.getPublicWorks(personId, 20);

    return { ok: true, data: { profile, works } };
  });

  // ── Private Dashboard ────────────────────────────────────────

  fastify.get('/creators/me/dashboard', async (request, reply) => {
    const personId = (request as any).actor?.person_id;
    if (!personId) return reply.status(401).send({ ok: false, error: 'Authentication required' });

    const { CreatorProfileService } = await import('../services/creator/creatorProfileService.js');
    const { ArtworkVisibilityService } = await import('../services/creator/artworkVisibilityService.js');

    const profileSvc = new CreatorProfileService(db, logger);
    const worksSvc = new ArtworkVisibilityService(db, logger);

    const profile = profileSvc.getOrCreateProfile(personId);
    const allWorks = worksSvc.getCreatorWorks(personId);
    const publicWorks = worksSvc.getPublicWorks(personId);
    const draftWorks = worksSvc.getCreatorWorks(personId, 'draft');

    // Cross-system counts
    const followerCount = (db.prepare('SELECT COUNT(*) as c FROM community_follows WHERE following_id = ?').get(personId) as any)?.c ?? 0;
    const unreadNotifications = (db.prepare('SELECT COUNT(*) as c FROM community_notifications WHERE person_id = ? AND read = 0').get(personId) as any)?.c ?? 0;
    const unreadMessages = 0; // would query messaging service

    return {
      ok: true,
      data: {
        profile,
        works: { total: allWorks.length, public: publicWorks.length, drafts: draftWorks.length },
        followerCount,
        unreadNotifications,
        unreadMessages,
      },
    };
  });

  // ── Analytics ────────────────────────────────────────────────

  fastify.post('/creators/me/works/:assetId/view', async (request) => {
    const { assetId } = request.params as any;
    const { source } = request.query as any;
    const viewerId = (request as any).actor?.person_id || null;

    const { CreatorAnalyticsService } = await import('../services/creator/creatorAnalyticsService.js');
    const svc = new CreatorAnalyticsService(db, logger);
    svc.trackView(assetId, viewerId, source || 'direct');
    return { ok: true };
  });

  fastify.get('/creators/me/analytics', async (request, reply) => {
    const personId = (request as any).actor?.person_id;
    if (!personId) return reply.status(401).send({ ok: false, error: 'Authentication required' });

    const { CreatorAnalyticsService } = await import('../services/creator/creatorAnalyticsService.js');
    const svc = new CreatorAnalyticsService(db, logger);
    const stats = svc.getCreatorStats(personId);
    return { ok: true, data: stats };
  });

  fastify.get('/creators/me/analytics/growth', async (request, reply) => {
    const personId = (request as any).actor?.person_id;
    if (!personId) return reply.status(401).send({ ok: false, error: 'Authentication required' });
    const { days } = request.query as any;

    const { CreatorAnalyticsService } = await import('../services/creator/creatorAnalyticsService.js');
    const svc = new CreatorAnalyticsService(db, logger);
    const trend = svc.getGrowthTrend(personId, Number(days) || 30);
    return { ok: true, data: trend };
  });

  fastify.get('/creators/me/analytics/top-works', async (request, reply) => {
    const personId = (request as any).actor?.person_id;
    if (!personId) return reply.status(401).send({ ok: false, error: 'Authentication required' });
    const { limit } = request.query as any;

    const { CreatorAnalyticsService } = await import('../services/creator/creatorAnalyticsService.js');
    const svc = new CreatorAnalyticsService(db, logger);
    const topWorks = svc.getTopWorks(personId, Number(limit) || 10);
    return { ok: true, data: topWorks };
  });

  // ── Verification ─────────────────────────────────────────────

  fastify.get('/creators/me/verification', async (request, reply) => {
    const personId = (request as any).actor?.person_id;
    if (!personId) return reply.status(401).send({ ok: false, error: 'Authentication required' });

    const { CreatorVerificationService } = await import('../services/creator/creatorVerificationService.js');
    const svc = new CreatorVerificationService(db, logger);
    const status = svc.getVerificationStatus(personId);
    return { ok: true, data: status };
  });

  fastify.post('/creators/me/verification/initiate', async (request, reply) => {
    const personId = (request as any).actor?.person_id;
    if (!personId) return reply.status(401).send({ ok: false, error: 'Authentication required' });
    const { method } = request.body as any;
    if (!method) return reply.status(400).send({ ok: false, error: 'verification method required' });

    const { CreatorVerificationService } = await import('../services/creator/creatorVerificationService.js');
    const svc = new CreatorVerificationService(db, logger);
    const result = svc.initiateVerification(personId, method);
    if (!result) return reply.status(500).send({ ok: false, error: 'Failed to initiate verification' });
    return { ok: true, data: result };
  });

  // ── Notification Preferences ─────────────────────────────────

  fastify.get('/creators/me/notifications/preferences', async (request, reply) => {
    const personId = (request as any).actor?.person_id;
    if (!personId) return reply.status(401).send({ ok: false, error: 'Authentication required' });

    const { CreatorNotificationPreferences } = await import('../services/creator/creatorNotificationPreferences.js');
    const svc = new CreatorNotificationPreferences(db, logger);
    const prefs = svc.getPreferences(personId);
    return { ok: true, data: prefs };
  });

  fastify.put('/creators/me/notifications/preferences', async (request, reply) => {
    const personId = (request as any).actor?.person_id;
    if (!personId) return reply.status(401).send({ ok: false, error: 'Authentication required' });
    const { notificationType, emailEnabled, pushEnabled } = request.body as any;
    if (!notificationType) return reply.status(400).send({ ok: false, error: 'notificationType required' });

    const { CreatorNotificationPreferences } = await import('../services/creator/creatorNotificationPreferences.js');
    const svc = new CreatorNotificationPreferences(db, logger);
    const pref = svc.updatePreference(personId, notificationType, emailEnabled, pushEnabled);
    return { ok: true, data: pref };
  });

  // ── Licensing Deals ──────────────────────────────────────────

  fastify.get('/creators/me/licensing/deals', async (request, reply) => {
    const personId = (request as any).actor?.person_id;
    if (!personId) return reply.status(401).send({ ok: false, error: 'Authentication required' });

    const { CreatorLicensingService } = await import('../services/creator/creatorLicensingService.js');
    const svc = new CreatorLicensingService(db, logger);
    const deals = svc.getIncomingDeals(personId);
    return { ok: true, data: deals };
  });

  fastify.get('/creators/me/licensing/deals/:dealId', async (request, reply) => {
    const personId = (request as any).actor?.person_id;
    if (!personId) return reply.status(401).send({ ok: false, error: 'Authentication required' });
    const { dealId } = request.params as any;

    const { CreatorLicensingService } = await import('../services/creator/creatorLicensingService.js');
    const svc = new CreatorLicensingService(db, logger);
    const deal = svc.getDealDetail(dealId, personId);
    if (!deal) return reply.status(404).send({ ok: false, error: 'Deal not found' });
    return { ok: true, data: deal };
  });

  fastify.post('/creators/me/licensing/deals/:dealId/respond', async (request, reply) => {
    const personId = (request as any).actor?.person_id;
    if (!personId) return reply.status(401).send({ ok: false, error: 'Authentication required' });
    const { dealId } = request.params as any;
    const { response } = request.body as any;
    if (!response || !['accepted', 'rejected'].includes(response)) {
      return reply.status(400).send({ ok: false, error: 'response must be accepted or rejected' });
    }

    const { CreatorLicensingService } = await import('../services/creator/creatorLicensingService.js');
    const svc = new CreatorLicensingService(db, logger);
    const result = svc.respondToDeal(dealId, personId, response);
    return { ok: true, data: result };
  });

  fastify.get('/creators/me/licensing/royalties', async (request, reply) => {
    const personId = (request as any).actor?.person_id;
    if (!personId) return reply.status(401).send({ ok: false, error: 'Authentication required' });

    const { CreatorLicensingService } = await import('../services/creator/creatorLicensingService.js');
    const svc = new CreatorLicensingService(db, logger);
    const summary = svc.getRoyaltySummary(personId);
    return { ok: true, data: summary };
  });

  // ── Account Settings ─────────────────────────────────────────

  fastify.post('/creators/me/settings/password', async (request, reply) => {
    const personId = (request as any).actor?.person_id;
    if (!personId) return reply.status(401).send({ ok: false, error: 'Authentication required' });
    const { oldPassword, newPassword } = request.body as any;
    if (!oldPassword || !newPassword) return reply.status(400).send({ ok: false, error: 'oldPassword and newPassword required' });
    if (newPassword.length < 8) return reply.status(400).send({ ok: false, error: 'Password must be at least 8 characters' });

    const { CreatorSettingsService } = await import('../services/creator/creatorSettingsService.js');
    const svc = new CreatorSettingsService(db, logger);
    const result = svc.changePassword(personId, oldPassword, newPassword);
    if (!result.success) return reply.status(400).send({ ok: false, error: result.reason });
    return { ok: true, data: { message: result.reason } };
  });

  fastify.put('/creators/me/settings/email', async (request, reply) => {
    const personId = (request as any).actor?.person_id;
    if (!personId) return reply.status(401).send({ ok: false, error: 'Authentication required' });
    const { email } = request.body as any;
    if (!email) return reply.status(400).send({ ok: false, error: 'email required' });

    const { CreatorSettingsService } = await import('../services/creator/creatorSettingsService.js');
    const svc = new CreatorSettingsService(db, logger);
    const result = svc.updateEmail(personId, email);
    return { ok: true, data: result };
  });

  fastify.get('/creators/me/settings/sessions', async (request, reply) => {
    const personId = (request as any).actor?.person_id;
    if (!personId) return reply.status(401).send({ ok: false, error: 'Authentication required' });

    const { CreatorSettingsService } = await import('../services/creator/creatorSettingsService.js');
    const svc = new CreatorSettingsService(db, logger);
    const sessions = svc.getActiveSessions(personId);
    const overview = svc.getSecurityOverview(personId);
    return { ok: true, data: { sessions, security: overview } };
  });

  fastify.delete('/creators/me/settings/sessions/:sessionId', async (request, reply) => {
    const personId = (request as any).actor?.person_id;
    if (!personId) return reply.status(401).send({ ok: false, error: 'Authentication required' });
    const { sessionId } = request.params as any;

    const { CreatorSettingsService } = await import('../services/creator/creatorSettingsService.js');
    const svc = new CreatorSettingsService(db, logger);
    const revoked = svc.revokeSession(personId, sessionId);
    return { ok: true, data: { revoked } };
  });
}
