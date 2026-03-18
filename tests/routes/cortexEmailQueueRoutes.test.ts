import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import Fastify, { type FastifyInstance } from 'fastify';
import cortexEmailRoutes from '../../dist-app/src/cortex/routes/cortex.email.routes.js';
import { CAPABILITIES } from '../../dist-app/src/auth/capabilities.js';

let app: FastifyInstance;

let lastQueueArgs: Record<string, unknown> | null = null;
let lastDraftCreateArgs: Record<string, unknown> | null = null;
let lastListDraftArgs: Record<string, unknown> | null = null;
let lastRefreshArgs: Record<string, unknown> | null = null;
let upsertedCount = 0;

const orchestratorStub = {
  listEmailQueue: async (args: Record<string, unknown>) => {
    lastQueueArgs = args;
    return [
      {
        provider: 'mail',
        provider_message_id: 'msg_1',
        subject: 'Follow up',
      },
    ];
  },
  createEmailDraft: async (args: Record<string, unknown>) => {
    lastDraftCreateArgs = args;
    return { runId: 'run_1', run: null, result: null };
  },
  listDrafts: (args: Record<string, unknown>) => {
    lastListDraftArgs = args;
    return [
      {
        draftId: 'draft_1',
        provider: 'mail',
        subject: 'Subject',
        body: 'Body',
      },
    ];
  },
};

const gmailAdapterStub = {
  getConfigStatus: () => ({ configured: true, missing: [] }),
  refreshUnreadQueue: async (limit: number, query?: string) => {
    lastRefreshArgs = { limit, query };
    return {
      items: [
        {
          provider: 'gmail',
          providerMessageId: 'g_msg_1',
          providerThreadId: 'g_thr_1',
          from: 'sender@example.com',
          subject: 'Subject',
          dateIso: new Date().toISOString(),
          snippet: 'Snippet',
          riskHint: null,
          labels: [],
        },
      ],
      simulated: false,
      reason: undefined,
    };
  },
};

const repoStub = {
  upsertEmailItems: (items: unknown[]) => {
    upsertedCount = items.length;
  },
};

describe('Cortex Email Queue Routes', () => {
  before(async () => {
    app = Fastify({ logger: false });
    (app as any).decorate('cortexOrchestrator', orchestratorStub);
    (app as any).decorate('cortexGmailAdapter', gmailAdapterStub);
    (app as any).decorate('cortexRepo', repoStub);

    app.addHook('onRequest', async (request) => {
      (request as any).actor = {
        actor_person_id: 'person_test',
        person_id: 'person_test',
        caps: [CAPABILITIES.OPS_ADMIN_READ, CAPABILITIES.OPS_ADMIN_WRITE],
      };
    });

    await app.register(cortexEmailRoutes);
    await app.ready();
  });

  after(async () => {
    await app.close();
  });

  it('GET /cortex/email/queue normalizes apple_mail provider and suggested actions', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/cortex/email/queue?provider=apple_mail&refresh=true&limit=10',
    });

    assert.equal(response.statusCode, 200);
    const body = response.json();
    assert.equal(body.ok, true);
    assert.equal(body.items[0].provider, 'apple_mail');
    assert.deepEqual(body.items[0].suggestedActions, ['summarize', 'draft_reply']);
    assert.deepEqual(lastQueueArgs, {
      limit: 10,
      provider: 'mail',
      refresh: true,
    });
  });

  it('POST /cortex/email/draft maps apple_mail provider to mail', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/cortex/email/draft',
      payload: {
        provider: 'apple_mail',
        message_id: 'msg_1',
        body: 'Draft reply',
      },
    });

    assert.equal(response.statusCode, 201);
    const body = response.json();
    assert.equal(body.ok, true);
    assert.deepEqual(lastDraftCreateArgs, {
      provider: 'mail',
      threadId: undefined,
      messageId: 'msg_1',
      subject: undefined,
      body: 'Draft reply',
      toneProfile: undefined,
      constraints: undefined,
      dryRun: false,
    });
  });

  it('POST /cortex/gmail/refresh refreshes queue and persists normalized items', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/cortex/gmail/refresh',
      payload: { limit: 10 },
    });

    assert.equal(response.statusCode, 200);
    const body = response.json();
    assert.equal(body.ok, true);
    assert.equal(body.count, 1);
    assert.deepEqual(lastRefreshArgs, { limit: 10, query: 'is:unread' });
    assert.equal(upsertedCount, 1);
  });

  it('GET /cortex/email/drafts normalizes provider in response', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/cortex/email/drafts?provider=apple_mail&limit=5',
    });

    assert.equal(response.statusCode, 200);
    const body = response.json();
    assert.equal(body.ok, true);
    assert.equal(body.drafts[0].provider, 'apple_mail');
    assert.deepEqual(lastListDraftArgs, {
      limit: 5,
      provider: 'mail',
    });
  });
});
