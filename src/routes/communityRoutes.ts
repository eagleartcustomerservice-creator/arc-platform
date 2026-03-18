import type { FastifyInstance } from 'fastify';

export async function communityRoutes(fastify: FastifyInstance) {
  const db = (fastify as any).db;
  const logger = fastify.log;
  const hubEvents = (fastify as any).hubEvents;

  // ── Follow/Unfollow ──────────────────────────────────────────

  fastify.post('/community/follow/:personId', async (request, reply) => {
    const { personId } = request.params as any;
    const followerId = (request as any).actor?.person_id;
    if (!followerId) return reply.status(401).send({ ok: false, error: 'Authentication required' });

    const { FollowService } = await import('../services/community/followService.js');
    const svc = new FollowService(db, logger);
    try {
      const result = svc.follow(followerId, personId);
      if (result && hubEvents) {
        hubEvents.emitFollowCreated({ followerId, followeeId: personId }).catch(() => {});
      }
      return { ok: true, data: result || { already_following: true } };
    } catch (err: any) {
      return reply.status(400).send({ ok: false, error: err.message });
    }
  });

  fastify.delete('/community/follow/:personId', async (request, reply) => {
    const { personId } = request.params as any;
    const followerId = (request as any).actor?.person_id;
    if (!followerId) return reply.status(401).send({ ok: false, error: 'Authentication required' });

    const { FollowService } = await import('../services/community/followService.js');
    const svc = new FollowService(db, logger);
    const unfollowed = svc.unfollow(followerId, personId);
    return { ok: true, data: { unfollowed } };
  });

  fastify.get('/community/followers/:personId', async (request) => {
    const { personId } = request.params as any;
    const { limit } = request.query as any;
    const { FollowService } = await import('../services/community/followService.js');
    const svc = new FollowService(db, logger);
    const followers = svc.getFollowers(personId, Number(limit) || 50);
    const counts = svc.getFollowCounts(personId);
    return { ok: true, data: { followers, counts } };
  });

  fastify.get('/community/following/:personId', async (request) => {
    const { personId } = request.params as any;
    const { limit } = request.query as any;
    const { FollowService } = await import('../services/community/followService.js');
    const svc = new FollowService(db, logger);
    const following = svc.getFollowing(personId, Number(limit) || 50);
    const counts = svc.getFollowCounts(personId);
    return { ok: true, data: { following, counts } };
  });

  // ── Reactions ────────────────────────────────────────────────

  fastify.post('/community/reactions', async (request, reply) => {
    const { targetType, targetId, reactionType } = request.body as any;
    const personId = (request as any).actor?.person_id;
    if (!personId) return reply.status(401).send({ ok: false, error: 'Authentication required' });
    if (!targetType || !targetId || !reactionType) {
      return reply.status(400).send({ ok: false, error: 'targetType, targetId, reactionType required' });
    }

    const { ReactionService } = await import('../services/community/reactionService.js');
    const svc = new ReactionService(db, logger);
    const result = svc.addReaction(personId, targetType, targetId, reactionType);
    if (result && hubEvents) {
      hubEvents.emitReactionAdded({ targetId, targetType, reactionType, actorId: personId }).catch(() => {});
    }
    return { ok: true, data: result || { already_reacted: true } };
  });

  fastify.delete('/community/reactions', async (request, reply) => {
    const { targetType, targetId, reactionType } = request.body as any;
    const personId = (request as any).actor?.person_id;
    if (!personId) return reply.status(401).send({ ok: false, error: 'Authentication required' });

    const { ReactionService } = await import('../services/community/reactionService.js');
    const svc = new ReactionService(db, logger);
    const removed = svc.removeReaction(personId, targetType, targetId, reactionType);
    return { ok: true, data: { removed } };
  });

  fastify.get('/community/reactions/:targetType/:targetId', async (request) => {
    const { targetType, targetId } = request.params as any;
    const { ReactionService } = await import('../services/community/reactionService.js');
    const svc = new ReactionService(db, logger);
    const counts = svc.getReactionCounts(targetType, targetId);
    const reactions = svc.getReactions(targetType, targetId);
    return { ok: true, data: { counts, reactions } };
  });

  // ── Bookmarks ────────────────────────────────────────────────

  fastify.post('/community/bookmarks', async (request, reply) => {
    const { targetType, targetId } = request.body as any;
    const personId = (request as any).actor?.person_id;
    if (!personId) return reply.status(401).send({ ok: false, error: 'Authentication required' });
    if (!targetType || !targetId) {
      return reply.status(400).send({ ok: false, error: 'targetType and targetId required' });
    }

    const { BookmarkService } = await import('../services/community/bookmarkService.js');
    const svc = new BookmarkService(db, logger);
    const result = svc.bookmark(personId, targetType, targetId);
    return { ok: true, data: result || { already_bookmarked: true } };
  });

  fastify.delete('/community/bookmarks', async (request, reply) => {
    const { targetType, targetId } = request.body as any;
    const personId = (request as any).actor?.person_id;
    if (!personId) return reply.status(401).send({ ok: false, error: 'Authentication required' });

    const { BookmarkService } = await import('../services/community/bookmarkService.js');
    const svc = new BookmarkService(db, logger);
    const removed = svc.unbookmark(personId, targetType, targetId);
    return { ok: true, data: { removed } };
  });

  fastify.get('/community/bookmarks', async (request, reply) => {
    const personId = (request as any).actor?.person_id;
    if (!personId) return reply.status(401).send({ ok: false, error: 'Authentication required' });
    const { targetType, limit } = request.query as any;

    const { BookmarkService } = await import('../services/community/bookmarkService.js');
    const svc = new BookmarkService(db, logger);
    const bookmarks = svc.getBookmarks(personId, targetType, Number(limit) || 50);
    return { ok: true, data: bookmarks };
  });

  // ── Conversations & Messages ─────────────────────────────────

  fastify.post('/community/conversations', async (request, reply) => {
    const personId = (request as any).actor?.person_id;
    if (!personId) return reply.status(401).send({ ok: false, error: 'Authentication required' });
    const { participantIds, title } = request.body as any;
    if (!participantIds || !Array.isArray(participantIds) || participantIds.length === 0) {
      return reply.status(400).send({ ok: false, error: 'participantIds array required' });
    }

    const { MessagingService } = await import('../services/community/messagingService.js');
    const svc = new MessagingService(db, logger);
    const conversation = svc.createConversation(personId, participantIds, title);
    return { ok: true, data: conversation };
  });

  fastify.get('/community/conversations', async (request, reply) => {
    const personId = (request as any).actor?.person_id;
    if (!personId) return reply.status(401).send({ ok: false, error: 'Authentication required' });
    const { limit } = request.query as any;

    const { MessagingService } = await import('../services/community/messagingService.js');
    const svc = new MessagingService(db, logger);
    const conversations = svc.getConversations(personId, Number(limit) || 20);
    return { ok: true, data: conversations };
  });

  fastify.post('/community/conversations/:id/messages', async (request, reply) => {
    const personId = (request as any).actor?.person_id;
    if (!personId) return reply.status(401).send({ ok: false, error: 'Authentication required' });
    const { id } = request.params as any;
    const { body: msgBody, messageType } = request.body as any;
    if (!msgBody) return reply.status(400).send({ ok: false, error: 'body required' });

    const { MessagingService } = await import('../services/community/messagingService.js');
    const svc = new MessagingService(db, logger);
    try {
      const message = svc.sendMessage(id, personId, msgBody, messageType);
      return { ok: true, data: message };
    } catch (err: any) {
      return reply.status(403).send({ ok: false, error: err.message });
    }
  });

  fastify.get('/community/conversations/:id/messages', async (request, reply) => {
    const { id } = request.params as any;
    const { limit, before } = request.query as any;

    const { MessagingService } = await import('../services/community/messagingService.js');
    const svc = new MessagingService(db, logger);
    const messages = svc.getMessages(id, Number(limit) || 50, before);
    return { ok: true, data: messages };
  });

  fastify.post('/community/conversations/:id/read', async (request, reply) => {
    const personId = (request as any).actor?.person_id;
    if (!personId) return reply.status(401).send({ ok: false, error: 'Authentication required' });
    const { id } = request.params as any;

    const { MessagingService } = await import('../services/community/messagingService.js');
    const svc = new MessagingService(db, logger);
    svc.markRead(id, personId);
    return { ok: true };
  });

  // ── Notifications ────────────────────────────────────────────

  fastify.get('/community/notifications', async (request, reply) => {
    const personId = (request as any).actor?.person_id;
    if (!personId) return reply.status(401).send({ ok: false, error: 'Authentication required' });
    const { limit, unreadOnly } = request.query as any;

    const { NotificationService } = await import('../services/community/notificationService.js');
    const svc = new NotificationService(db, logger);
    const notifications = svc.getNotifications(personId, Number(limit) || 30, unreadOnly === 'true');
    return { ok: true, data: notifications };
  });

  fastify.post('/community/notifications/read', async (request, reply) => {
    const personId = (request as any).actor?.person_id;
    if (!personId) return reply.status(401).send({ ok: false, error: 'Authentication required' });
    const { notificationId } = request.body as any;

    const { NotificationService } = await import('../services/community/notificationService.js');
    const svc = new NotificationService(db, logger);

    if (notificationId) {
      svc.markRead(notificationId);
      return { ok: true, data: { marked: 1 } };
    } else {
      const count = svc.markAllRead(personId);
      return { ok: true, data: { marked: count } };
    }
  });

  fastify.get('/community/notifications/unread-count', async (request, reply) => {
    const personId = (request as any).actor?.person_id;
    if (!personId) return reply.status(401).send({ ok: false, error: 'Authentication required' });

    const { NotificationService } = await import('../services/community/notificationService.js');
    const svc = new NotificationService(db, logger);
    const count = svc.getUnreadCount(personId);
    return { ok: true, data: { unread: count } };
  });

  // ── Events ───────────────────────────────────────────────────

  fastify.post('/community/events', async (request, reply) => {
    const personId = (request as any).actor?.person_id;
    if (!personId) return reply.status(401).send({ ok: false, error: 'Authentication required' });
    const { title, eventType, startDate, description, endDate, location, maxAttendees } = request.body as any;
    if (!title || !startDate) return reply.status(400).send({ ok: false, error: 'title and startDate required' });

    const { EventService } = await import('../services/community/eventService.js');
    const svc = new EventService(db, logger);
    const event = svc.createEvent(personId, title, eventType || 'exhibition', startDate, description, endDate, location, maxAttendees);
    return { ok: true, data: event };
  });

  fastify.get('/community/events', async (request) => {
    const { status, limit } = request.query as any;
    const { EventService } = await import('../services/community/eventService.js');
    const svc = new EventService(db, logger);
    const events = svc.getEvents(status, Number(limit) || 20);
    return { ok: true, data: events };
  });

  fastify.post('/community/events/:eventId/rsvp', async (request, reply) => {
    const personId = (request as any).actor?.person_id;
    if (!personId) return reply.status(401).send({ ok: false, error: 'Authentication required' });
    const { eventId } = request.params as any;
    const { status: rsvpStatus } = request.body as any;

    const { EventService } = await import('../services/community/eventService.js');
    const svc = new EventService(db, logger);
    const result = svc.rsvp(eventId, personId, rsvpStatus || 'going');
    return { ok: true, data: result };
  });

  fastify.get('/community/events/:eventId/attendees', async (request) => {
    const { eventId } = request.params as any;
    const { EventService } = await import('../services/community/eventService.js');
    const svc = new EventService(db, logger);
    const attendees = svc.getAttendees(eventId);
    return { ok: true, data: attendees };
  });

  // ── Galleries ────────────────────────────────────────────────

  fastify.post('/community/galleries', async (request, reply) => {
    const personId = (request as any).actor?.person_id;
    if (!personId) return reply.status(401).send({ ok: false, error: 'Authentication required' });
    const { title, description, visibility } = request.body as any;
    if (!title) return reply.status(400).send({ ok: false, error: 'title required' });

    const { GalleryService } = await import('../services/community/galleryService.js');
    const svc = new GalleryService(db, logger);
    const gallery = svc.createGallery(personId, title, description, visibility);
    if (hubEvents && gallery) {
      hubEvents.emitGalleryPublished({
        galleryId: gallery.gallery_id, curatorId: personId, title, assetCount: 0,
      }).catch(() => {});
    }
    return { ok: true, data: gallery };
  });

  fastify.get('/community/galleries', async (request) => {
    const { curatorId, limit } = request.query as any;
    const { GalleryService } = await import('../services/community/galleryService.js');
    const svc = new GalleryService(db, logger);
    const galleries = svc.getGalleries(curatorId, Number(limit) || 20);
    return { ok: true, data: galleries };
  });

  fastify.post('/community/galleries/:galleryId/artworks', async (request, reply) => {
    const { galleryId } = request.params as any;
    const { artworkId, curatorNote } = request.body as any;
    if (!artworkId) return reply.status(400).send({ ok: false, error: 'artworkId required' });

    const { GalleryService } = await import('../services/community/galleryService.js');
    const svc = new GalleryService(db, logger);
    const item = svc.addArtwork(galleryId, artworkId, curatorNote);
    return { ok: true, data: item || { already_added: true } };
  });

  fastify.get('/community/galleries/:galleryId', async (request, reply) => {
    const { galleryId } = request.params as any;
    const { GalleryService } = await import('../services/community/galleryService.js');
    const svc = new GalleryService(db, logger);
    const gallery = svc.getGallery(galleryId);
    if (!gallery) return reply.status(404).send({ ok: false, error: 'Gallery not found' });
    const items = svc.getGalleryItems(galleryId);
    return { ok: true, data: { ...gallery, items } };
  });

  // ── Badges ───────────────────────────────────────────────────

  fastify.get('/community/badges', async () => {
    const { BadgeService } = await import('../services/community/badgeService.js');
    const svc = new BadgeService(db, logger);
    const badges = svc.getAllBadges();
    return { ok: true, data: badges };
  });

  fastify.get('/community/badges/:personId', async (request) => {
    const { personId } = request.params as any;
    const { BadgeService } = await import('../services/community/badgeService.js');
    const svc = new BadgeService(db, logger);
    const badges = svc.getUserBadges(personId);
    return { ok: true, data: badges };
  });

  fastify.get('/community/badges/leaderboard', async (request) => {
    const { limit } = request.query as any;
    const { BadgeService } = await import('../services/community/badgeService.js');
    const svc = new BadgeService(db, logger);
    const leaderboard = svc.getBadgeLeaderboard(Number(limit) || 20);
    return { ok: true, data: leaderboard };
  });

  // ── Trust Badges (public) ────────────────────────────────────

  fastify.get('/community/trust/:personId', async (request) => {
    const { personId } = request.params as any;
    const { ContentModerationBridge } = await import('../services/community/contentModerationBridge.js');
    const svc = new ContentModerationBridge(db, logger);
    const trustData = svc.getTrustBadges(personId);
    return { ok: true, data: trustData };
  });
}
