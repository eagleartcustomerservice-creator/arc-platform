/**
 * Event Emitter Service Tests
 *
 * Tests domain event emission and querying:
 * - Emitting events to the domain_event table
 * - Retrieving event streams by aggregate
 * - Querying events by correlation ID
 * - Recent events listing
 * - Event count aggregation
 * - EventTypes constants verification
 */

import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../dist-app/db/migrate.js';
import { EventEmitter, EventTypes } from '../../dist-app/services/eventEmitter.js';

function createMockLogger() {
  const logs: any[] = [];
  const mockLogger = {
    info: (...args: any[]) => logs.push({ level: 'info', args }),
    warn: (...args: any[]) => logs.push({ level: 'warn', args }),
    error: (...args: any[]) => logs.push({ level: 'error', args }),
    fatal: (...args: any[]) => logs.push({ level: 'fatal', args }),
  };
  return { logs, mockLogger };
}

describe('EventEmitter', () => {
  let db: any;
  let emitter: EventEmitter;

  before(() => {
    process.env.NODE_ENV = 'test';
    db = migrate();
    const { mockLogger } = createMockLogger();
    emitter = new EventEmitter(db, mockLogger);
  });

  describe('emit', () => {
    it('inserts event and returns event_id', async () => {
      const eventId = await emitter.emit(
        'asset.created',
        'master_asset',
        'master-001',
        { title: 'Test Asset', medium: 'oil' }
      );

      assert.ok(typeof eventId === 'string');
      assert.ok(eventId.length > 0);

      // Verify the event was actually stored
      const row = db.prepare('SELECT * FROM domain_event WHERE event_id = ?').get(eventId);
      assert.ok(row, 'Event should exist in the database');
      assert.strictEqual(row.event_type, 'asset.created');
      assert.strictEqual(row.aggregate_type, 'master_asset');
      assert.strictEqual(row.aggregate_id, 'master-001');
    });

    it('stores event_data as JSON and actor fields', async () => {
      const eventId = await emitter.emit(
        'token.minted',
        'token',
        'token-001',
        { edition: 1, chain: 'polygon' },
        {
          actorId: 'person-abc',
          actorType: 'person',
          correlationId: 'corr-xyz',
          causationId: 'cause-123',
          metadata: { source: 'test' },
        }
      );

      const row = db.prepare('SELECT * FROM domain_event WHERE event_id = ?').get(eventId);
      assert.ok(row);
      assert.strictEqual(row.actor_id, 'person-abc');
      assert.strictEqual(row.actor_type, 'person');
      assert.strictEqual(row.correlation_id, 'corr-xyz');
      assert.strictEqual(row.causation_id, 'cause-123');

      const eventData = JSON.parse(row.event_data);
      assert.strictEqual(eventData.edition, 1);
      assert.strictEqual(eventData.chain, 'polygon');

      const metadata = JSON.parse(row.metadata);
      assert.strictEqual(metadata.source, 'test');
    });
  });

  describe('getEventStream', () => {
    it('returns events for an aggregate in chronological order', async () => {
      const aggId = 'stream-agg-' + Date.now();

      await emitter.emit('order.created', 'order', aggId, { step: 1 });
      await emitter.emit('order.paid', 'order', aggId, { step: 2 });
      await emitter.emit('order.fulfilled', 'order', aggId, { step: 3 });

      const events = emitter.getEventStream('order', aggId);

      assert.strictEqual(events.length, 3);
      assert.strictEqual(events[0].event_type, 'order.created');
      assert.strictEqual(events[1].event_type, 'order.paid');
      assert.strictEqual(events[2].event_type, 'order.fulfilled');

      // Verify chronological order
      for (let i = 1; i < events.length; i++) {
        assert.ok(
          events[i].occurred_at >= events[i - 1].occurred_at,
          'Events should be in chronological order'
        );
      }

      // Verify event_data is parsed from JSON
      assert.deepStrictEqual(events[0].event_data, { step: 1 });
      assert.deepStrictEqual(events[2].event_data, { step: 3 });
    });
  });

  describe('getEventsByCorrelation', () => {
    it('returns events with matching correlation_id', async () => {
      const corrId = 'corr-' + Date.now();

      await emitter.emit('order.created', 'order', 'ord-c1', { a: 1 }, { correlationId: corrId });
      await emitter.emit('financial.payment_received', 'payment', 'pay-c1', { b: 2 }, { correlationId: corrId });
      // This event has a different correlation_id
      await emitter.emit('order.cancelled', 'order', 'ord-c2', { c: 3 }, { correlationId: 'other-corr' });

      const events = emitter.getEventsByCorrelation(corrId);

      assert.strictEqual(events.length, 2);
      assert.ok(events.every(e => e.correlation_id === corrId));
      assert.ok(events.some(e => e.event_type === 'order.created'));
      assert.ok(events.some(e => e.event_type === 'financial.payment_received'));
    });
  });

  describe('getRecentEvents', () => {
    it('returns events in reverse chronological order respecting limit', async () => {
      const suffix = Date.now();

      // Emit several events
      for (let i = 0; i < 5; i++) {
        await emitter.emit('media.uploaded', 'media', `media-recent-${suffix}-${i}`, { index: i });
      }

      const events = emitter.getRecentEvents(3);

      assert.ok(events.length <= 3, 'Should respect the limit parameter');
      assert.ok(events.length > 0, 'Should return at least one event');

      // Verify reverse chronological order
      for (let i = 1; i < events.length; i++) {
        assert.ok(
          events[i].occurred_at <= events[i - 1].occurred_at,
          'Events should be in reverse chronological order'
        );
      }
    });
  });

  describe('getEventCounts', () => {
    it('returns correct count per event type', async () => {
      // Clear existing events for a clean count test
      const suffix = 'cnt-' + Date.now();

      await emitter.emit('asset.created', 'master_asset', `ma-${suffix}-1`, {});
      await emitter.emit('asset.created', 'master_asset', `ma-${suffix}-2`, {});
      await emitter.emit('asset.created', 'master_asset', `ma-${suffix}-3`, {});
      await emitter.emit('token.minted', 'token', `tok-${suffix}-1`, {});
      await emitter.emit('token.minted', 'token', `tok-${suffix}-2`, {});

      const counts = emitter.getEventCounts();

      assert.ok(typeof counts === 'object');
      // There may be events from other tests, so check >= instead of exact
      assert.ok(counts['asset.created'] >= 3, `Expected at least 3 asset.created events, got ${counts['asset.created']}`);
      assert.ok(counts['token.minted'] >= 2, `Expected at least 2 token.minted events, got ${counts['token.minted']}`);
    });
  });

  describe('EventTypes constants', () => {
    it('has expected values for core event types', () => {
      assert.strictEqual(EventTypes.ASSET_CREATED, 'asset.created');
      assert.strictEqual(EventTypes.TOKEN_MINTED, 'token.minted');
      assert.strictEqual(EventTypes.ORDER_CREATED, 'order.created');
      assert.strictEqual(EventTypes.ORDER_PAID, 'order.paid');
      assert.strictEqual(EventTypes.ORDER_FULFILLED, 'order.fulfilled');
      assert.strictEqual(EventTypes.ORDER_CANCELLED, 'order.cancelled');
      assert.strictEqual(EventTypes.FINANCIAL_PAYMENT_RECEIVED, 'financial.payment_received');
      assert.strictEqual(EventTypes.MEDIA_UPLOADED, 'media.uploaded');
    });
  });
});
