import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { CortexEventBus } from '../../dist-app/src/cortex/runtime/CortexEventBus.js';
import type { CortexEvent } from '../../dist-app/src/cortex/runtime/CortexEventBus.js';

describe('CortexEventBus', () => {
  let bus: CortexEventBus;

  beforeEach(() => {
    bus = new CortexEventBus();
  });

  // ── emit / subscribe ──

  it('delivers events to subscribers', () => {
    const received: CortexEvent[] = [];
    bus.subscribe((e) => received.push(e));
    bus.publish('task:completed', { task_id: 't1' });
    assert.equal(received.length, 1);
    assert.equal(received[0].type, 'task:completed');
    assert.equal(received[0].data.task_id, 't1');
  });

  it('delivers to multiple subscribers', () => {
    let count = 0;
    bus.subscribe(() => count++);
    bus.subscribe(() => count++);
    bus.publish('task:failed', {});
    assert.equal(count, 2);
  });

  it('includes timestamp in events', () => {
    const received: CortexEvent[] = [];
    bus.subscribe((e) => received.push(e));
    bus.publish('goal:progress', { pct: 50 });
    assert.ok(received[0].timestamp);
  });

  // ── unsubscribe ──

  it('unsubscribe stops delivery', () => {
    let count = 0;
    const unsub = bus.subscribe(() => count++);
    bus.publish('task:completed', {});
    assert.equal(count, 1);
    unsub();
    bus.publish('task:completed', {});
    assert.equal(count, 1);
  });

  // ── emit raw ──

  it('emit() accepts a full CortexEvent', () => {
    const received: CortexEvent[] = [];
    bus.subscribe((e) => received.push(e));
    bus.emit({ type: 'agent:dispatched', timestamp: '2026-01-01T00:00:00Z', data: { agent: 'fraud' } });
    assert.equal(received[0].type, 'agent:dispatched');
    assert.equal(received[0].data.agent, 'fraud');
  });

  // ── listenerCount ──

  it('tracks listener count', () => {
    assert.equal(bus.listenerCount, 0);
    const unsub1 = bus.subscribe(() => {});
    assert.equal(bus.listenerCount, 1);
    const unsub2 = bus.subscribe(() => {});
    assert.equal(bus.listenerCount, 2);
    unsub1();
    assert.equal(bus.listenerCount, 1);
    unsub2();
    assert.equal(bus.listenerCount, 0);
  });

  // ── removeAll ──

  it('removeAll clears all listeners', () => {
    bus.subscribe(() => {});
    bus.subscribe(() => {});
    assert.equal(bus.listenerCount, 2);
    bus.removeAll();
    assert.equal(bus.listenerCount, 0);
  });

  // ── no listeners ──

  it('emit with no listeners does not throw', () => {
    bus.publish('digest:generated', { summary: 'test' });
    assert.ok(true);
  });

  // ── multiple event types ──

  it('all event types are delivered', () => {
    const types: string[] = [];
    bus.subscribe((e) => types.push(e.type));
    bus.publish('task:completed', {});
    bus.publish('task:failed', {});
    bus.publish('goal:progress', {});
    bus.publish('goal:completed', {});
    bus.publish('agent:dispatched', {});
    bus.publish('learning:experience', {});
    bus.publish('digest:generated', {});
    assert.equal(types.length, 7);
  });
});
