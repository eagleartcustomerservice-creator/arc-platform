import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { LLMClient, type ToolDefinition } from '../../dist-app/src/cortex/adapters/llm/LLMClient.js';
import { ConversationAgent } from '../../dist-app/src/cortex/agents/conversationAgent.js';
import { clearCircuitBreakerRegistry } from '../../dist-app/src/utils/circuitBreaker.js';

const logger = { info: () => {}, warn: () => {} };

const TEST_TOOLS: ToolDefinition[] = [
  {
    type: 'function',
    function: {
      name: 'get_calendar_events',
      description: 'Get calendar events',
      parameters: { type: 'object', properties: {} },
    },
  },
];

describe('LLMClient — chatWithTools', () => {
  let originalFetch: typeof globalThis.fetch;

  before(() => { originalFetch = globalThis.fetch; });
  after(() => { globalThis.fetch = originalFetch; });
  beforeEach(() => { clearCircuitBreakerRegistry(); });

  it('returns fallback with no tool_calls when disabled', async () => {
    const client = new LLMClient(logger, { enabled: false });
    const result = await client.chatWithTools(
      [{ role: 'user', content: 'What is on my calendar?' }],
      TEST_TOOLS,
    );
    assert.equal(result.finish_reason, 'fallback');
    assert.ok(!result.tool_calls?.length);
  });

  it('returns tool_calls when OpenAI responds with finish_reason tool_calls', async () => {
    const client = new LLMClient(logger, {
      enabled: true,
      apiKey: 'test-key',
      baseUrl: 'http://localhost:9999',
    });
    globalThis.fetch = async () => ({
      ok: true,
      text: async () => '',
      json: async () => ({
        choices: [{
          message: {
            content: '',
            tool_calls: [{
              id: 'call_abc',
              type: 'function',
              function: { name: 'get_calendar_events', arguments: '{"date":"2026-04-12"}' },
            }],
          },
          finish_reason: 'tool_calls',
        }],
        model: 'gpt-4o-mini',
        usage: { prompt_tokens: 20, completion_tokens: 10, total_tokens: 30 },
      }),
    }) as any;

    const result = await client.chatWithTools(
      [{ role: 'user', content: 'What is on my calendar today?' }],
      TEST_TOOLS,
    );
    assert.equal(result.finish_reason, 'tool_calls');
    assert.equal(result.tool_calls?.length, 1);
    assert.equal(result.tool_calls?.[0].function.name, 'get_calendar_events');
  });

  it('returns content normally when OpenAI responds without tool_calls', async () => {
    const client = new LLMClient(logger, {
      enabled: true,
      apiKey: 'test-key',
      baseUrl: 'http://localhost:9999',
    });
    globalThis.fetch = async () => ({
      ok: true,
      text: async () => '',
      json: async () => ({
        choices: [{
          message: { content: 'You have 3 events today.' },
          finish_reason: 'stop',
        }],
        model: 'gpt-4o-mini',
        usage: { prompt_tokens: 20, completion_tokens: 10, total_tokens: 30 },
      }),
    }) as any;

    const result = await client.chatWithTools(
      [{ role: 'user', content: 'What is on my calendar?' }],
      TEST_TOOLS,
    );
    assert.equal(result.finish_reason, 'stop');
    assert.equal(result.content, 'You have 3 events today.');
    assert.ok(!result.tool_calls?.length);
  });

  it('falls back when fetch throws', async () => {
    const client = new LLMClient(logger, {
      enabled: true,
      apiKey: 'test-key',
      baseUrl: 'http://localhost:9999',
    });
    globalThis.fetch = async () => { throw new Error('network error'); };

    const result = await client.chatWithTools(
      [{ role: 'user', content: 'test' }],
      TEST_TOOLS,
    );
    assert.equal(result.finish_reason, 'fallback');
  });

  it('exposes systemPrompt getter', () => {
    const client = new LLMClient(logger, { enabled: false });
    assert.equal(typeof client.systemPrompt, 'string');
    assert.ok(client.systemPrompt.length > 0);
  });
});

describe('ConversationAgent — personal context', () => {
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

  function makeLLM(fetchImpl?: typeof globalThis.fetch) {
    return new LLMClient(logger, {
      enabled: true,
      apiKey: 'test-key',
      baseUrl: 'http://localhost:9999',
    });
  }

  it('injects personal_snapshot action when sidecar responds', async () => {
    const originalUrl = process.env.PERSONAL_AI_URL;
    process.env.PERSONAL_AI_URL = 'http://localhost:8080';

    try {
      const snapshotFetch = async (url: unknown) => {
        const u = url as string;
        if (u.includes('/personal/context/snapshot')) {
          return {
            ok: true,
            json: async () => ({ snapshot: 'Today: Monday\nCALENDAR: 2 events', assembled_at: '' }),
          } as any;
        }
        // LLM call
        return {
          ok: true,
          text: async () => '',
          json: async () => ({
            choices: [{ message: { content: 'You have 2 events.' }, finish_reason: 'stop' }],
            model: 'gpt-4o-mini',
            usage: { prompt_tokens: 50, completion_tokens: 20, total_tokens: 70 },
          }),
        } as any;
      };
      globalThis.fetch = snapshotFetch;

      const agent = new ConversationAgent(db, logger, null, null, makeLLM());
      const result = await agent.handle({
        category: 'user_request',
        sub_category: 'query',
        confidence: 0.9,
        entities: {},
        parameters: { text: 'What is on my calendar today?' },
      });

      assert.equal(result.success, true);
      assert.ok(result.actions.includes('personal_snapshot'));
    } finally {
      if (originalUrl === undefined) {
        delete process.env.PERSONAL_AI_URL;
      } else {
        process.env.PERSONAL_AI_URL = originalUrl;
      }
    }
  });

  it('proceeds without snapshot when sidecar is down', async () => {
    const originalUrl = process.env.PERSONAL_AI_URL;
    process.env.PERSONAL_AI_URL = 'http://localhost:8080';

    try {
      globalThis.fetch = async (url: unknown) => {
        const u = url as string;
        if (u.includes('/personal/context/snapshot')) {
          throw new Error('connection refused');
        }
        return {
          ok: true,
          text: async () => '',
          json: async () => ({
            choices: [{ message: { content: 'I can help with that.' }, finish_reason: 'stop' }],
            model: 'gpt-4o-mini',
            usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
          }),
        } as any;
      };

      const agent = new ConversationAgent(db, logger, null, null, makeLLM());
      const result = await agent.handle({
        category: 'user_request',
        sub_category: 'query',
        confidence: 0.9,
        entities: {},
        parameters: { text: 'Hello' },
      });

      assert.equal(result.success, true);
      assert.ok(!result.actions.includes('personal_snapshot'));
    } finally {
      if (originalUrl === undefined) {
        delete process.env.PERSONAL_AI_URL;
      } else {
        process.env.PERSONAL_AI_URL = originalUrl;
      }
    }
  });

  it('executes tool call loop and returns final response', async () => {
    const originalUrl = process.env.PERSONAL_AI_URL;
    process.env.PERSONAL_AI_URL = 'http://localhost:8080';

    try {
      let callCount = 0;
      globalThis.fetch = async (url: unknown) => {
        const u = url as string;
        if (u.includes('/personal/context/snapshot')) {
          return {
            ok: true,
            json: async () => ({ snapshot: 'Today: Monday', assembled_at: '' }),
          } as any;
        }
        if (u.includes('/personal/context/tool')) {
          return {
            ok: true,
            json: async () => ({ result: JSON.stringify([{ id: '1', title: 'Standup' }]), error: null }),
          } as any;
        }
        if (u.includes('/kb/search')) {
          return {
            ok: true,
            json: async () => ({ chunks: [] }),
          } as any;
        }
        // LLM: first call returns tool_calls, second returns final answer
        callCount++;
        if (callCount === 1) {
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
                    function: { name: 'get_calendar_events', arguments: '{"date":"2026-04-12"}' },
                  }],
                },
                finish_reason: 'tool_calls',
              }],
              model: 'gpt-4o-mini',
              usage: { prompt_tokens: 30, completion_tokens: 10, total_tokens: 40 },
            }),
          } as any;
        }
        return {
          ok: true,
          text: async () => '',
          json: async () => ({
            choices: [{ message: { content: 'You have Standup at 09:00.' }, finish_reason: 'stop' }],
            model: 'gpt-4o-mini',
            usage: { prompt_tokens: 50, completion_tokens: 15, total_tokens: 65 },
          }),
        } as any;
      };

      const agent = new ConversationAgent(db, logger, null, null, makeLLM());
      const result = await agent.handle({
        category: 'user_request',
        sub_category: 'query',
        confidence: 0.9,
        entities: {},
        parameters: { text: 'What is on my calendar today?' },
      });

      assert.equal(result.success, true);
      assert.ok(result.actions.some((a: string) => a.startsWith('tool_round:')));
      assert.equal(result.summary, 'You have Standup at 09:00.');
    } finally {
      if (originalUrl === undefined) {
        delete process.env.PERSONAL_AI_URL;
      } else {
        process.env.PERSONAL_AI_URL = originalUrl;
      }
    }
  });
});
