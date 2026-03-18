import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { MemoryEngine } from '../../dist-app/src/cortex/memory/memoryEngine.js';
import { CortexInternalBus, CHANNELS } from '../../dist-app/src/cortex/infrastructure/eventBus.js';

/* ══════════════════════════════════════════════════════════════
   Memory Engine
   ══════════════════════════════════════════════════════════════ */

describe('MemoryEngine', () => {
  let db: any;
  let engine: MemoryEngine;

  before(() => {
    db = new Database(':memory:');
    db.pragma('journal_mode = WAL');
    db.pragma('foreign_keys = OFF');

    db.exec(`
      CREATE TABLE cortex_operational_memory (
        entry_id TEXT PRIMARY KEY, memory_type TEXT, memory_key TEXT,
        data TEXT NOT NULL DEFAULT '{}', source TEXT DEFAULT 'system',
        created_at TEXT DEFAULT (datetime('now'))
      );
      CREATE TABLE cortex_asset_memory (
        entry_id TEXT PRIMARY KEY, memory_type TEXT, memory_key TEXT,
        data TEXT NOT NULL DEFAULT '{}', source TEXT DEFAULT 'system',
        created_at TEXT DEFAULT (datetime('now'))
      );
      CREATE TABLE cortex_governance_memory (
        entry_id TEXT PRIMARY KEY, memory_type TEXT, memory_key TEXT,
        data TEXT NOT NULL DEFAULT '{}', source TEXT DEFAULT 'system',
        created_at TEXT DEFAULT (datetime('now'))
      );
      CREATE TABLE cortex_market_intelligence (
        entry_id TEXT PRIMARY KEY, memory_type TEXT, memory_key TEXT,
        data TEXT NOT NULL DEFAULT '{}', source TEXT DEFAULT 'system',
        created_at TEXT DEFAULT (datetime('now'))
      );
      CREATE TABLE cortex_memory_short (
        entry_id TEXT PRIMARY KEY, data TEXT NOT NULL DEFAULT '{}',
        created_at TEXT DEFAULT (datetime('now'))
      );
      CREATE TABLE cortex_memory_long (
        entry_id TEXT PRIMARY KEY, data TEXT NOT NULL DEFAULT '{}',
        created_at TEXT DEFAULT (datetime('now'))
      );
    `);

    engine = new MemoryEngine(db);
  });

  after(() => db.close());

  beforeEach(() => {
    for (const t of [
      'cortex_operational_memory', 'cortex_asset_memory',
      'cortex_governance_memory', 'cortex_market_intelligence',
      'cortex_memory_short', 'cortex_memory_long',
    ]) {
      db.exec(`DELETE FROM ${t}`);
    }
  });

  describe('store', () => {
    it('stores to operational memory', () => {
      const id = engine.store({
        type: 'workflow_metric', domain: 'operational', key: 'intake_v1',
        payload: { avg_duration_ms: 1200, success_rate: 0.95 },
      });
      assert.ok(id);
      const row = db.prepare('SELECT * FROM cortex_operational_memory WHERE entry_id = ?').get(id) as any;
      assert.ok(row);
      assert.equal(row.memory_type, 'workflow_metric');
      assert.equal(row.memory_key, 'intake_v1');
    });

    it('stores to asset memory', () => {
      const id = engine.store({
        type: 'lifecycle_event', domain: 'asset', key: 'master-1',
        payload: { event: 'certified', quality_score: 92 },
      });
      const row = db.prepare('SELECT * FROM cortex_asset_memory WHERE entry_id = ?').get(id) as any;
      assert.ok(row);
      const data = JSON.parse(row.data);
      assert.equal(data.quality_score, 92);
    });

    it('stores to governance memory', () => {
      engine.store({
        type: 'policy_decision', domain: 'governance', key: 'rule-42',
        payload: { effect: 'deny', reason: 'nsfw_content' },
      });
      const row = db.prepare('SELECT COUNT(*) AS cnt FROM cortex_governance_memory').get() as any;
      assert.equal(row.cnt, 1);
    });

    it('stores to market intelligence', () => {
      engine.store({
        type: 'price_signal', domain: 'market', key: 'photography',
        payload: { trend: 'rising', confidence: 0.8 },
      });
      const row = db.prepare('SELECT COUNT(*) AS cnt FROM cortex_market_intelligence').get() as any;
      assert.equal(row.cnt, 1);
    });

    it('also writes to short-term tier', () => {
      engine.store({
        type: 'test', domain: 'operational', key: 'k1',
        payload: { x: 1 },
      });
      const row = db.prepare('SELECT COUNT(*) AS cnt FROM cortex_memory_short').get() as any;
      assert.equal(row.cnt, 1);
    });

    it('throws on unknown domain', () => {
      assert.throws(() => {
        engine.store({ type: 'x', domain: 'unknown' as any, key: 'k', payload: {} });
      }, /Unknown memory domain/);
    });
  });

  describe('query', () => {
    it('queries by domain', () => {
      engine.store({ type: 'a', domain: 'operational', key: 'k1', payload: { v: 1 } });
      engine.store({ type: 'b', domain: 'operational', key: 'k2', payload: { v: 2 } });
      engine.store({ type: 'c', domain: 'asset', key: 'k3', payload: { v: 3 } });

      const ops = engine.query({ domain: 'operational' });
      assert.equal(ops.length, 2);
      const assets = engine.query({ domain: 'asset' });
      assert.equal(assets.length, 1);
    });

    it('filters by type', () => {
      engine.store({ type: 'metric', domain: 'operational', key: 'k1', payload: {} });
      engine.store({ type: 'event', domain: 'operational', key: 'k2', payload: {} });

      const results = engine.query({ domain: 'operational', type: 'metric' });
      assert.equal(results.length, 1);
      assert.equal(results[0].type, 'metric');
    });

    it('filters by key', () => {
      engine.store({ type: 'a', domain: 'operational', key: 'master-1', payload: {} });
      engine.store({ type: 'a', domain: 'operational', key: 'master-2', payload: {} });

      const results = engine.query({ domain: 'operational', key: 'master-1' });
      assert.equal(results.length, 1);
    });

    it('respects limit', () => {
      for (let i = 0; i < 10; i++) {
        engine.store({ type: 'x', domain: 'operational', key: `k${i}`, payload: {} });
      }
      const results = engine.query({ domain: 'operational', limit: 3 });
      assert.equal(results.length, 3);
    });
  });

  describe('recall', () => {
    it('recalls most recent memory by key across domains', () => {
      engine.store({ type: 'a', domain: 'operational', key: 'shared-key', payload: { from: 'ops' } });
      engine.store({ type: 'b', domain: 'asset', key: 'shared-key', payload: { from: 'asset' } });

      const result = engine.recall('shared-key');
      assert.ok(result);
      assert.equal(result.key, 'shared-key');
    });

    it('returns null for unknown key', () => {
      assert.equal(engine.recall('nonexistent'), null);
    });
  });

  describe('stats', () => {
    it('returns counts across all tiers', () => {
      engine.store({ type: 'a', domain: 'operational', key: 'k1', payload: {} });
      engine.store({ type: 'b', domain: 'asset', key: 'k2', payload: {} });
      engine.store({ type: 'c', domain: 'governance', key: 'k3', payload: {} });

      const s = engine.stats();
      assert.equal(s.operational, 1);
      assert.equal(s.asset, 1);
      assert.equal(s.governance, 1);
      assert.equal(s.market, 0);
      assert.equal(s.short_term, 3); // one per store
      assert.ok(s.total >= 6);
    });
  });

  describe('promote', () => {
    it('promotes entry to long-term', () => {
      const id = engine.store({ type: 'a', domain: 'operational', key: 'k1', payload: { important: true } });
      const ok = engine.promote(id, 'operational');
      assert.equal(ok, true);
      const row = db.prepare('SELECT COUNT(*) AS cnt FROM cortex_memory_long').get() as any;
      assert.equal(row.cnt, 1);
    });

    it('returns false for unknown entry', () => {
      assert.equal(engine.promote('nonexistent', 'operational'), false);
    });
  });

  describe('evictExpired', () => {
    it('removes old short-term entries', () => {
      const old = new Date(Date.now() - 7200000).toISOString(); // 2 hours ago
      db.prepare('INSERT INTO cortex_memory_short (entry_id, data, created_at) VALUES (?, ?, ?)').run('old-1', '{}', old);
      db.prepare('INSERT INTO cortex_memory_short (entry_id, data, created_at) VALUES (?, ?, ?)').run('new-1', '{}', new Date().toISOString());

      const removed = engine.evictExpired(3600); // 1 hour cutoff
      assert.equal(removed, 1);
      const remaining = db.prepare('SELECT COUNT(*) AS cnt FROM cortex_memory_short').get() as any;
      assert.equal(remaining.cnt, 1);
    });
  });
});

/* ══════════════════════════════════════════════════════════════
   Event Bus
   ══════════════════════════════════════════════════════════════ */

describe('CortexEventBus', () => {
  let bus: CortexInternalBus;

  beforeEach(() => {
    bus = new CortexInternalBus(100);
  });

  it('publishes and subscribes on a channel', () => {
    const received: any[] = [];
    bus.subscribe(CHANNELS.EXECUTION, (e) => received.push(e));

    bus.publish(CHANNELS.EXECUTION, 'execution.started', 'ATE', { id: 'exec-1' });

    assert.equal(received.length, 1);
    assert.equal(received[0].type, 'execution.started');
    assert.equal(received[0].source, 'ATE');
    assert.equal(received[0].payload.id, 'exec-1');
    assert.ok(received[0].timestamp);
  });

  it('wildcard subscriber receives all events', () => {
    const all: any[] = [];
    bus.subscribe('*', (e) => all.push(e));

    bus.publish(CHANNELS.GOAL, 'goal.created', 'GM', {});
    bus.publish(CHANNELS.AGENT, 'agent.dispatched', 'ATE', {});

    assert.equal(all.length, 2);
  });

  it('unsubscribe stops receiving events', () => {
    const received: any[] = [];
    const unsub = bus.subscribe(CHANNELS.TOOL, (e) => received.push(e));

    bus.publish(CHANNELS.TOOL, 'tool.invoked', 'TI', {});
    assert.equal(received.length, 1);

    unsub();
    bus.publish(CHANNELS.TOOL, 'tool.invoked', 'TI', {});
    assert.equal(received.length, 1); // no new events
  });

  it('once receives only one event', () => {
    const received: any[] = [];
    bus.once(CHANNELS.LEARNING, (e) => received.push(e));

    bus.publish(CHANNELS.LEARNING, 'learning.recorded', 'ALE', {});
    bus.publish(CHANNELS.LEARNING, 'learning.recorded', 'ALE', {});

    assert.equal(received.length, 1);
  });

  it('maintains event history', () => {
    bus.publish(CHANNELS.GOAL, 'a', 's', {});
    bus.publish(CHANNELS.GOAL, 'b', 's', {});
    bus.publish(CHANNELS.GOAL, 'c', 's', {});

    const history = bus.getHistory(10);
    assert.equal(history.length, 3);
    assert.equal(history[0].type, 'c'); // newest first
  });

  it('limits history size', () => {
    const smallBus = new CortexInternalBus(5);
    for (let i = 0; i < 10; i++) {
      smallBus.publish(CHANNELS.SYSTEM, `event-${i}`, 's', {});
    }
    const history = smallBus.getHistory(100);
    assert.equal(history.length, 5);
  });

  it('reports subscriber count', () => {
    assert.equal(bus.subscriberCount(CHANNELS.EXECUTION), 0);
    const unsub = bus.subscribe(CHANNELS.EXECUTION, () => {});
    assert.equal(bus.subscriberCount(CHANNELS.EXECUTION), 1);
    unsub();
    assert.equal(bus.subscriberCount(CHANNELS.EXECUTION), 0);
  });

  it('clearHistory empties history', () => {
    bus.publish(CHANNELS.SYSTEM, 'x', 's', {});
    assert.equal(bus.getHistory().length, 1);
    bus.clearHistory();
    assert.equal(bus.getHistory().length, 0);
  });

  it('removeAll clears all subscribers', () => {
    bus.subscribe(CHANNELS.EXECUTION, () => {});
    bus.subscribe(CHANNELS.GOAL, () => {});
    bus.removeAll();
    assert.equal(bus.subscriberCount(CHANNELS.EXECUTION), 0);
    assert.equal(bus.subscriberCount(CHANNELS.GOAL), 0);
  });
});
