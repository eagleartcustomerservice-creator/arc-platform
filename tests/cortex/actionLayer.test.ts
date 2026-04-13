import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { LLMClient } from '../../dist-app/src/cortex/adapters/llm/LLMClient.js';
import { ConversationAgent } from '../../dist-app/src/cortex/agents/conversationAgent.js';
import { clearCircuitBreakerRegistry } from '../../dist-app/src/utils/circuitBreaker.js';

const logger = { info: () => {}, warn: () => {} };

describe('ConversationAgent — action layer', () => {
  let db: Database.Database;
  let originalFetch: typeof globalThis.fetch;

  before(() => {
    originalFetch = globalThis.fetch;
    db = new Database(':memory:');
    db.pragma('journal_mode = WAL');
  });

  after(() => {
    globalThis.fetch = originalFetch;
    db.close();
  });

  beforeEach(() => { clearCircuitBreakerRegistry(); });

  function makeLLM() {
    return new LLMClient(logger, {
      enabled: true,
      apiKey: 'test-key',
      baseUrl: 'http://localhost:9999',
    });
  }

  it('confirm-tier write tool call → pendingAction in data, sidecar not called', async () => {
    const originalUrl = process.env.PERSONAL_AI_URL;
    process.env.PERSONAL_AI_URL = 'http://localhost:8080';
    let actionToolCalled = false;

    try {
      globalThis.fetch = async (url: unknown) => {
        const u = url as string;
        if (u.includes('/personal/context/snapshot')) {
          return { ok: true, json: async () => ({ snapshot: 'Today: Sunday', assembled_at: '' }) } as any;
        }
        if (u.includes('/kb/search')) {
          return { ok: true, json: async () => ({ chunks: [] }) } as any;
        }
        if (u.includes('/personal/action/tool')) {
          actionToolCalled = true;
          return { ok: true, text: async () => '', json: async () => ({ result: '{}', error: null }) } as any;
        }
        // LLM: returns create_event tool call
        return {
          ok: true,
          text: async () => '',
          json: async () => ({
            choices: [{
              message: {
                content: '',
                tool_calls: [{
                  id: 'call_1',
                  type: 'function',
                  function: { name: 'create_event', arguments: '{"title":"Meeting","date":"2026-04-14","time":"14:00","duration_min":60}' },
                }],
              },
              finish_reason: 'tool_calls',
            }],
            model: 'gpt-4o-mini',
            usage: { prompt_tokens: 30, completion_tokens: 10, total_tokens: 40 },
          }),
        } as any;
      };

      const agent = new ConversationAgent(db, logger, null, null, makeLLM());
      const result = await agent.handle({
        category: 'user_request',
        sub_category: 'query',
        confidence: 0.9,
        entities: {},
        parameters: { text: 'Schedule a meeting on Tuesday at 2pm' },
      });

      assert.equal(result.success, true);
      assert.ok(result.data?.pendingAction, 'pendingAction should be present in data');
      assert.equal((result.data?.pendingAction as any).tool, 'create_event');
      assert.equal((result.data?.pendingAction as any).tier, 'confirm');
      assert.ok(!actionToolCalled, 'action sidecar should NOT be called before confirmation');
      assert.ok(result.actions.some((a: string) => a.startsWith('pending_action:')));
    } finally {
      if (originalUrl === undefined) delete process.env.PERSONAL_AI_URL;
      else process.env.PERSONAL_AI_URL = originalUrl;
    }
  });

  it('auto-execute tool (mark_habit_done) → sidecar called immediately, no pendingAction', async () => {
    const originalUrl = process.env.PERSONAL_AI_URL;
    process.env.PERSONAL_AI_URL = 'http://localhost:8080';
    let actionToolCalled = false;
    let llmCallCount = 0;

    try {
      globalThis.fetch = async (url: unknown) => {
        const u = url as string;
        if (u.includes('/personal/context/snapshot')) {
          return { ok: true, json: async () => ({ snapshot: 'Today: Sunday', assembled_at: '' }) } as any;
        }
        if (u.includes('/kb/search')) {
          return { ok: true, json: async () => ({ chunks: [] }) } as any;
        }
        if (u.includes('/personal/action/tool')) {
          actionToolCalled = true;
          return { ok: true, text: async () => '', json: async () => ({ result: "Habit 'Workout' marked done for 2026-04-12.", error: null }) } as any;
        }
        // LLM: first call returns mark_habit_done, second returns final answer
        llmCallCount++;
        if (llmCallCount === 1) {
          return {
            ok: true, text: async () => '',
            json: async () => ({
              choices: [{
                message: { content: '', tool_calls: [{ id: 'call_1', type: 'function', function: { name: 'mark_habit_done', arguments: '{"habit_title":"Workout"}' } }] },
                finish_reason: 'tool_calls',
              }],
              model: 'gpt-4o-mini', usage: { prompt_tokens: 20, completion_tokens: 5, total_tokens: 25 },
            }),
          } as any;
        }
        return {
          ok: true, text: async () => '',
          json: async () => ({
            choices: [{ message: { content: 'Workout marked as done!' }, finish_reason: 'stop' }],
            model: 'gpt-4o-mini', usage: { prompt_tokens: 30, completion_tokens: 8, total_tokens: 38 },
          }),
        } as any;
      };

      const agent = new ConversationAgent(db, logger, null, null, makeLLM());
      const result = await agent.handle({
        category: 'user_request',
        sub_category: 'query',
        confidence: 0.9,
        entities: {},
        parameters: { text: 'Mark my workout as done' },
      });

      assert.equal(result.success, true);
      assert.ok(actionToolCalled, 'action sidecar SHOULD be called for auto-execute tools');
      assert.ok(!result.data?.pendingAction, 'no pendingAction for auto-execute tools');
      assert.ok(result.actions.some((a: string) => a.startsWith('auto_executed:')));
    } finally {
      if (originalUrl === undefined) delete process.env.PERSONAL_AI_URL;
      else process.env.PERSONAL_AI_URL = originalUrl;
    }
  });

  it('always_confirm tool (send_email) → pendingAction with tier always_confirm', async () => {
    const originalUrl = process.env.PERSONAL_AI_URL;
    process.env.PERSONAL_AI_URL = 'http://localhost:8080';

    try {
      globalThis.fetch = async (url: unknown) => {
        const u = url as string;
        if (u.includes('/personal/context/snapshot')) {
          return { ok: true, json: async () => ({ snapshot: 'Today: Sunday', assembled_at: '' }) } as any;
        }
        if (u.includes('/kb/search')) {
          return { ok: true, json: async () => ({ chunks: [] }) } as any;
        }
        return {
          ok: true, text: async () => '',
          json: async () => ({
            choices: [{
              message: { content: '', tool_calls: [{ id: 'call_2', type: 'function', function: { name: 'send_email', arguments: '{"to":"alice@example.com","subject":"Hello","body":"Hi Alice!"}' } }] },
              finish_reason: 'tool_calls',
            }],
            model: 'gpt-4o-mini', usage: { prompt_tokens: 25, completion_tokens: 10, total_tokens: 35 },
          }),
        } as any;
      };

      const agent = new ConversationAgent(db, logger, null, null, makeLLM());
      const result = await agent.handle({
        category: 'user_request',
        sub_category: 'query',
        confidence: 0.9,
        entities: {},
        parameters: { text: 'Send an email to Alice saying hi' },
      });

      assert.equal(result.success, true);
      assert.ok(result.data?.pendingAction);
      assert.equal((result.data?.pendingAction as any).tier, 'always_confirm');
      assert.equal((result.data?.pendingAction as any).tool, 'send_email');
    } finally {
      if (originalUrl === undefined) delete process.env.PERSONAL_AI_URL;
      else process.env.PERSONAL_AI_URL = originalUrl;
    }
  });

  it('confirmed: true + pendingAction → executes action, skips LLM', async () => {
    const originalUrl = process.env.PERSONAL_AI_URL;
    process.env.PERSONAL_AI_URL = 'http://localhost:8080';
    let llmCalled = false;
    let actionToolCalled = false;

    try {
      globalThis.fetch = async (url: unknown) => {
        const u = url as string;
        if (u.includes('/personal/action/tool')) {
          actionToolCalled = true;
          return { ok: true, text: async () => '', json: async () => ({ result: 'Done — Meeting added.', error: null }) } as any;
        }
        // Any other fetch (LLM, snapshot) should not be called
        llmCalled = true;
        return { ok: true, text: async () => '', json: async () => ({}) } as any;
      };

      const agent = new ConversationAgent(db, logger, null, null, makeLLM());
      const result = await agent.handle({
        category: 'user_request',
        sub_category: 'query',
        confidence: 0.9,
        entities: {},
        parameters: {
          text: 'yes',
          confirmed: true,
          pendingAction: {
            tool: 'create_event',
            args: { title: 'Meeting', date: '2026-04-14', time: '14:00', duration_min: 60 },
            summary: 'Create event: Meeting — Tuesday Apr 14 at 2:00pm (1hr)',
            tier: 'confirm',
          },
        },
      });

      assert.equal(result.success, true);
      assert.ok(actionToolCalled, 'action sidecar MUST be called on confirm');
      assert.ok(!llmCalled, 'LLM must NOT be called when executing confirmed action');
      assert.ok(result.actions.some((a: string) => a.startsWith('action_executed:')));
      assert.equal(result.summary, 'Done — Meeting added.');
    } finally {
      if (originalUrl === undefined) delete process.env.PERSONAL_AI_URL;
      else process.env.PERSONAL_AI_URL = originalUrl;
    }
  });
});
