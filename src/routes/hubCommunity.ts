import { FastifyPluginAsync } from 'fastify';
import { HubWorkspaceService } from '../services/hubWorkspaceService.js';
import { HubForumService } from '../services/hubForumService.js';
import { HubReputationService } from '../services/hubReputationService.js';

const hubCommunityRoutes: FastifyPluginAsync = async (fastify) => {
  const db = (fastify as any).db;
  const workspaceService = new HubWorkspaceService(db);
  const forumService = new HubForumService(db);
  const reputationService = new HubReputationService(db);

  const ts = () => new Date().toISOString();

  // ── Workspaces ──

  fastify.post('/hub/workspaces', async (request, reply) => {
    const actor = (request as any).actor;
    const personId = actor?.sub ?? actor?.person_id;
    if (!personId) return reply.status(401).send({ ok: false, error: 'Not authenticated' });
    const { title, description, workspace_type } = request.body as any;
    if (!title || !workspace_type) return reply.status(400).send({ ok: false, error: 'title and workspace_type required' });
    const data = workspaceService.createWorkspace(personId, title, description ?? null, workspace_type);
    return reply.status(201).send({ ok: true, data, timestamp: ts() });
  });

  fastify.get('/hub/workspaces', async (request, reply) => {
    const actor = (request as any).actor;
    const personId = actor?.sub ?? actor?.person_id;
    if (!personId) return reply.status(401).send({ ok: false, error: 'Not authenticated' });
    const data = workspaceService.listWorkspaces(personId);
    return reply.send({ ok: true, data, timestamp: ts() });
  });

  fastify.get('/hub/workspaces/:id', async (request, reply) => {
    const actor = (request as any).actor;
    const personId = actor?.sub ?? actor?.person_id;
    if (!personId) return reply.status(401).send({ ok: false, error: 'Not authenticated' });
    const { id } = request.params as { id: string };
    const data = workspaceService.getWorkspace(id, personId);
    if (!data) return reply.status(404).send({ ok: false, error: 'Workspace not found or not a member' });
    return reply.send({ ok: true, data, timestamp: ts() });
  });

  fastify.post('/hub/workspaces/:id/members', async (request, reply) => {
    const actor = (request as any).actor;
    const actorId = actor?.sub ?? actor?.person_id;
    if (!actorId) return reply.status(401).send({ ok: false, error: 'Not authenticated' });
    const { id } = request.params as { id: string };
    const { person_id, role } = request.body as any;
    if (!person_id) return reply.status(400).send({ ok: false, error: 'person_id required' });
    workspaceService.addMember(id, person_id, role ?? 'viewer', actorId);
    return reply.status(201).send({ ok: true, timestamp: ts() });
  });

  fastify.delete('/hub/workspaces/:id/members/:personId', async (request, reply) => {
    const actor = (request as any).actor;
    const actorId = actor?.sub ?? actor?.person_id;
    if (!actorId) return reply.status(401).send({ ok: false, error: 'Not authenticated' });
    const { id, personId } = request.params as { id: string; personId: string };
    const result = workspaceService.removeMember(id, personId, actorId);
    if (!result.ok) return reply.status(400).send({ ok: false, error: result.error });
    return reply.send({ ok: true, timestamp: ts() });
  });

  fastify.post('/hub/workspaces/:id/assets', async (request, reply) => {
    const actor = (request as any).actor;
    const actorId = actor?.sub ?? actor?.person_id;
    if (!actorId) return reply.status(401).send({ ok: false, error: 'Not authenticated' });
    const { id } = request.params as { id: string };
    const { master_id, note } = request.body as any;
    if (!master_id) return reply.status(400).send({ ok: false, error: 'master_id required' });
    workspaceService.addAsset(id, master_id, actorId, note ?? null);
    return reply.status(201).send({ ok: true, timestamp: ts() });
  });

  fastify.patch('/hub/workspaces/:id/assets/:masterId', async (request, reply) => {
    const actor = (request as any).actor;
    const actorId = actor?.sub ?? actor?.person_id;
    if (!actorId) return reply.status(401).send({ ok: false, error: 'Not authenticated' });
    const { id, masterId } = request.params as { id: string; masterId: string };
    const { status } = request.body as any;
    if (!status) return reply.status(400).send({ ok: false, error: 'status required' });
    workspaceService.updateAssetStatus(id, masterId, status, actorId);
    return reply.send({ ok: true, timestamp: ts() });
  });

  // ── Forum ──

  fastify.post('/hub/forum/threads', async (request, reply) => {
    const actor = (request as any).actor;
    const authorId = actor?.sub ?? actor?.person_id;
    if (!authorId) return reply.status(401).send({ ok: false, error: 'Not authenticated' });
    const { category, title, body, is_question, entity_type, entity_id } = request.body as any;
    if (!category || !title || !body) return reply.status(400).send({ ok: false, error: 'category, title, body required' });
    const data = forumService.createThread(authorId, category, title, body, !!is_question, entity_type, entity_id);
    return reply.status(201).send({ ok: true, data, timestamp: ts() });
  });

  fastify.get('/hub/forum/threads', async (request, reply) => {
    const q = request.query as any;
    const page = Math.max(Number(q.page) || 1, 1);
    const limit = Math.min(Number(q.limit) || 20, 100);
    const filters: any = {};
    if (q.category) filters.category = q.category;
    if (q.entity_type) filters.entityType = q.entity_type;
    if (q.entity_id) filters.entityId = q.entity_id;
    if (q.is_question != null) filters.isQuestion = q.is_question === 'true' || q.is_question === '1';
    const data = forumService.listThreads(filters, page, limit);
    return reply.send({ ok: true, data, timestamp: ts() });
  });

  fastify.get('/hub/forum/threads/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const data = forumService.getThread(id);
    if (!data) return reply.status(404).send({ ok: false, error: 'Thread not found' });
    return reply.send({ ok: true, data, timestamp: ts() });
  });

  fastify.post('/hub/forum/threads/:id/replies', async (request, reply) => {
    const actor = (request as any).actor;
    const authorId = actor?.sub ?? actor?.person_id;
    if (!authorId) return reply.status(401).send({ ok: false, error: 'Not authenticated' });
    const { id } = request.params as { id: string };
    const { body, parent_reply_id } = request.body as any;
    if (!body) return reply.status(400).send({ ok: false, error: 'body required' });
    const result = forumService.createReply(id, authorId, body, parent_reply_id);
    if ('error' in result) return reply.status(400).send({ ok: false, error: result.error });
    return reply.status(201).send({ ok: true, data: result, timestamp: ts() });
  });

  fastify.post('/hub/forum/votes', async (request, reply) => {
    const actor = (request as any).actor;
    const personId = actor?.sub ?? actor?.person_id;
    if (!personId) return reply.status(401).send({ ok: false, error: 'Not authenticated' });
    const { thread_id, reply_id, value } = request.body as any;
    if (!thread_id && !reply_id) return reply.status(400).send({ ok: false, error: 'thread_id or reply_id required' });
    if (value !== 1 && value !== -1) return reply.status(400).send({ ok: false, error: 'value must be 1 or -1' });
    forumService.vote(personId, thread_id ?? null, reply_id ?? null, value);
    return reply.send({ ok: true, timestamp: ts() });
  });

  fastify.patch('/hub/forum/threads/:id/accept', async (request, reply) => {
    const actor = (request as any).actor;
    const authorId = actor?.sub ?? actor?.person_id;
    if (!authorId) return reply.status(401).send({ ok: false, error: 'Not authenticated' });
    const { id } = request.params as { id: string };
    const { reply_id } = request.body as any;
    if (!reply_id) return reply.status(400).send({ ok: false, error: 'reply_id required' });
    const result = forumService.acceptAnswer(id, reply_id, authorId);
    if (!result.ok) return reply.status(400).send({ ok: false, error: result.error });
    return reply.send({ ok: true, timestamp: ts() });
  });

  fastify.patch('/hub/forum/threads/:id/moderate', async (request, reply) => {
    const { id } = request.params as { id: string };
    const { action } = request.body as any;
    if (action === 'pin') forumService.pinThread(id);
    else if (action === 'lock') forumService.lockThread(id);
    else return reply.status(400).send({ ok: false, error: 'action must be pin or lock' });
    return reply.send({ ok: true, timestamp: ts() });
  });

  // ── Reputation ──

  fastify.get('/hub/reputation/leaderboard', async (request, reply) => {
    const q = request.query as any;
    const dimension = q.dimension || 'overall';
    const limit = Math.min(Number(q.limit) || 20, 100);
    const data = reputationService.getLeaderboard(dimension, limit);
    return reply.send({ ok: true, data, timestamp: ts() });
  });

  fastify.get('/hub/reputation/:personId', async (request, reply) => {
    const { personId } = request.params as { personId: string };
    const data = reputationService.getScore(personId);
    if (!data) {
      const computed = reputationService.computeScore(personId);
      return reply.send({ ok: true, data: computed, timestamp: ts() });
    }
    return reply.send({ ok: true, data, timestamp: ts() });
  });

  fastify.get('/hub/reputation/:personId/history', async (request, reply) => {
    const { personId } = request.params as { personId: string };
    const q = request.query as any;
    const limit = Math.min(Number(q.limit) || 50, 200);
    const data = reputationService.getHistory(personId, limit);
    return reply.send({ ok: true, data, timestamp: ts() });
  });
};

export default hubCommunityRoutes;
