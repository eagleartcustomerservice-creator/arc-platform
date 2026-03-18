import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { AgentPool } from '../../dist-app/src/cortex/orchestration/MultiAgentOrchestrator.js';

describe('AgentPool', () => {
  let pool: AgentPool;

  beforeEach(() => {
    pool = new AgentPool();
  });

  // ── Registration ──

  it('starts empty', () => {
    assert.equal(pool.size, 0);
    assert.equal(pool.totalCapacity, 0);
  });

  it('registers an agent', () => {
    pool.register('fraud', ['security_event'], 3);
    assert.equal(pool.size, 1);
    assert.equal(pool.totalCapacity, 3);
  });

  it('registers multiple agents', () => {
    pool.register('fraud', ['security_event'], 3);
    pool.register('verification', ['asset_verification'], 2);
    assert.equal(pool.size, 2);
    assert.equal(pool.totalCapacity, 5);
  });

  it('default concurrency is 3', () => {
    pool.register('fraud', ['security_event']);
    assert.equal(pool.totalCapacity, 3);
  });

  // ── Acquire ──

  it('acquires agent by matching category', () => {
    pool.register('fraud', ['security_event'], 2);
    const agent = pool.acquire('security_event');
    assert.ok(agent);
    assert.equal(agent!.name, 'fraud');
  });

  it('returns null when no agents registered', () => {
    assert.equal(pool.acquire('security_event'), null);
  });

  it('falls back to any available agent', () => {
    pool.register('fraud', ['security_event'], 2);
    const agent = pool.acquire('unknown_category');
    assert.ok(agent);
    assert.equal(agent!.name, 'fraud');
  });

  it('respects concurrency limit', () => {
    pool.register('fraud', ['security_event'], 1);
    const a1 = pool.acquire('security_event');
    assert.ok(a1);
    const a2 = pool.acquire('security_event');
    assert.equal(a2, null);
  });

  it('increments active count on acquire', () => {
    pool.register('fraud', ['security_event'], 3);
    pool.acquire('security_event');
    const util = pool.getUtilization();
    assert.equal(util.fraud.active, 1);
  });

  it('acquires from correct agent among multiple', () => {
    pool.register('fraud', ['security_event'], 2);
    pool.register('verification', ['asset_verification'], 2);
    const agent = pool.acquire('asset_verification');
    assert.ok(agent);
    assert.equal(agent!.name, 'verification');
  });

  // ── Release ──

  it('decrements active count on release', () => {
    pool.register('fraud', ['security_event'], 3);
    pool.acquire('security_event');
    pool.release('fraud');
    const util = pool.getUtilization();
    assert.equal(util.fraud.active, 0);
  });

  it('does not go below 0 on release', () => {
    pool.register('fraud', ['security_event'], 3);
    pool.release('fraud');
    const util = pool.getUtilization();
    assert.equal(util.fraud.active, 0);
  });

  it('release unknown agent is safe', () => {
    pool.release('nonexistent');
    assert.ok(true);
  });

  it('can acquire after release', () => {
    pool.register('fraud', ['security_event'], 1);
    pool.acquire('security_event');
    assert.equal(pool.acquire('security_event'), null);
    pool.release('fraud');
    const agent = pool.acquire('security_event');
    assert.ok(agent);
  });

  // ── getUtilization ──

  it('returns utilization for all agents', () => {
    pool.register('fraud', ['security_event'], 3);
    pool.register('verification', ['asset_verification'], 2);
    const util = pool.getUtilization();
    assert.ok('fraud' in util);
    assert.ok('verification' in util);
    assert.equal(util.fraud.capacity, 3);
    assert.equal(util.verification.capacity, 2);
    assert.equal(util.fraud.active, 0);
  });

  it('returns empty object when no agents', () => {
    const util = pool.getUtilization();
    assert.deepEqual(util, {});
  });

  // ── Multi-category agent ──

  it('agent handles multiple categories', () => {
    pool.register('conversation', ['user_request', 'market_analysis'], 3);
    const a1 = pool.acquire('user_request');
    assert.ok(a1);
    assert.equal(a1!.name, 'conversation');
    const a2 = pool.acquire('market_analysis');
    assert.ok(a2);
    assert.equal(a2!.name, 'conversation');
  });
});
