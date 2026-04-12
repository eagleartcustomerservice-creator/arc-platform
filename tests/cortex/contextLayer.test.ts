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
