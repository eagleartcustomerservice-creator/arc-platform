import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import Fastify, { type FastifyInstance } from 'fastify';
import cortexRoutes from '../../dist-app/src/cortex/routes/cortex.routes.js';
import { CAPABILITIES } from '../../dist-app/src/auth/capabilities.js';

let app: FastifyInstance;
let lastRunInput: Record<string, unknown> | null = null;

const orchestratorStub = {
  getStatus: () => ({
    mode: {
      mode: 'draft',
      executeExpiresAt: null,
    },
    lastRun: null,
    health: {
      gmail_oauth_configured: false,
      gmail_oauth_missing: ['GMAIL_CLIENT_ID'],
      shortcuts_enabled: false,
      shortcuts_required: [],
      wakeword_running: false,
    },
  }),
  setMode: () => ({
    mode: 'execute',
    executeExpiresAt: new Date(Date.now() + 60_000).toISOString(),
  }),
  runTextCommand: async (input: Record<string, unknown>) => {
    lastRunInput = input;
    if (typeof input.text === 'string' && input.text.includes('handle my inbox')) {
      return {
        runId: 'jrun_inbox',
        run: null,
        result: {
          run: {
            runId: 'jrun_inbox',
            status: 'completed',
          },
          actions: [
            { actionId: 'gmail.list_unread', status: 'executed' },
            { actionId: 'gmail.summarize_thread', status: 'executed' },
            { actionId: 'gmail.create_draft_reply', status: 'executed' },
          ],
          receipts: [],
        },
      };
    }

    return {
      runId: 'jrun_test',
      run: null,
      result: {
        run: {
          runId: 'jrun_test',
          status: 'awaiting_confirmation',
        },
        actions: [],
        receipts: [],
      },
    };
  },
  getRunDetail: () => null,
};

describe('Cortex Run Routes', () => {
  before(async () => {
    app = Fastify({ logger: false });
    (app as any).decorate('cortexOrchestrator', orchestratorStub);

    app.addHook('onRequest', async (request) => {
      (request as any).actor = {
        actor_person_id: 'person_test',
        person_id: 'person_test',
        caps: [CAPABILITIES.OPS_ADMIN_READ, CAPABILITIES.OPS_ADMIN_WRITE],
      };
    });

    await app.register(cortexRoutes);
    await app.ready();
  });

  after(async () => {
    await app.close();
  });

  it('POST /cortex/run validates text is required', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/cortex/run',
      payload: {},
    });

    assert.equal(response.statusCode, 400);
    const body = response.json();
    assert.equal(body.ok, false);
    assert.equal(body.error, 'VALIDATION_ERROR');
  });

  it('POST /cortex/run returns blocked prompt when awaiting confirmation', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/cortex/run',
      payload: {
        text: 'send draft 123',
      },
    });

    assert.equal(response.statusCode, 201);
    const body = response.json();
    assert.equal(body.ok, true);
    assert.equal(body.blocked, true);
    assert.equal(body.runId, 'jrun_test');
  });

  it('POST /cortex/run supports inbox draft-loop command payload', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/cortex/run',
      payload: {
        text: 'handle my inbox and draft replies',
        providerHint: 'gmail',
        dry_run: false,
      },
    });

    assert.equal(response.statusCode, 201);
    const body = response.json();
    assert.equal(body.ok, true);
    assert.equal(body.blocked, false);
    assert.equal(body.runId, 'jrun_inbox');
    assert.equal(body.result.result.run.status, 'completed');
    assert.deepEqual(lastRunInput, {
      text: 'handle my inbox and draft replies',
      source: 'api',
      providerHint: 'gmail',
      dryRun: false,
      context: {
        frontmostApp: undefined,
        clipboardText: undefined,
        timestampIso: (lastRunInput as any)?.context?.timestampIso,
      },
      voiceConfirmed: false,
      visualConfirmed: false,
      uiConfirmed: false,
      bulkCount: 1,
    });
    assert.equal(typeof (lastRunInput as any)?.context?.timestampIso, 'string');
  });
});
