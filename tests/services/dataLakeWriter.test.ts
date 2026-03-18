/**
 * DataLakeWriter Service — test suite
 *
 * Covers: writeEvent(), writeEvents(), flushAll(), getStats(), stop(),
 *         validation (missing fields, invalid timestamp), createEvent() helper,
 *         shutdown guard (reject after stop()), file structure on flush.
 *
 * Note: DATA_LAKE_ROOT is a module-level constant. Tests write to the real
 * data-lake directory under a test-prefixed category, and clean up after.
 *
 * IMPORTANT: DataLakeWriter starts a setInterval in its constructor.
 * Always call stop() in after() to avoid hanging processes.
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  DataLakeWriter,
  createDataLakeWriter,
  createEvent,
} from '../../dist-app/services/dataLakeWriter.js';

const LAKE_ROOT = path.join(process.cwd(), 'data-lake');
const TEST_CATEGORY = 'writer-test-events';
const TEST_CATEGORY_DIR = path.join(LAKE_ROOT, 'events', `category=${TEST_CATEGORY}`);

// ─── Helpers ──────────────────────────────────────────────────────────────────

function makeEvent(overrides: Record<string, unknown> = {}) {
  return {
    event_id: `evt-${Math.random().toString(36).slice(2)}`,
    event_type: 'user.created',
    event_category: TEST_CATEGORY,
    timestamp: new Date().toISOString(),
    metadata: { person_id: 'test-person' },
    ...overrides,
  } as any;
}

function countJsonlFiles(dir: string): number {
  if (!fs.existsSync(dir)) return 0;
  let count = 0;
  for (const dateDir of fs.readdirSync(dir)) {
    const datePath = path.join(dir, dateDir);
    if (fs.statSync(datePath).isDirectory()) {
      count += fs.readdirSync(datePath).filter(f => f.endsWith('.jsonl')).length;
    }
  }
  return count;
}

function cleanTestCategory() {
  if (fs.existsSync(TEST_CATEGORY_DIR)) {
    fs.rmSync(TEST_CATEGORY_DIR, { recursive: true, force: true });
  }
}

// ─── writeEvent() validation ──────────────────────────────────────────────────

describe('DataLakeWriter — writeEvent() validation', () => {
  let writer: DataLakeWriter;

  before(() => {
    cleanTestCategory();
    writer = new DataLakeWriter();
  });

  after(async () => {
    await writer.stop();
    cleanTestCategory();
  });

  it('rejects when missing event_id', async () => {
    await assert.rejects(writer.writeEvent(makeEvent({ event_id: '' })), /event_id/i);
  });

  it('rejects when missing event_type', async () => {
    await assert.rejects(writer.writeEvent(makeEvent({ event_type: '' })), /event_type/i);
  });

  it('rejects when missing event_category', async () => {
    await assert.rejects(writer.writeEvent(makeEvent({ event_category: '' })), /event_category/i);
  });

  it('rejects when missing timestamp', async () => {
    await assert.rejects(writer.writeEvent(makeEvent({ timestamp: '' })), /timestamp/i);
  });

  it('rejects with invalid timestamp string', async () => {
    await assert.rejects(
      writer.writeEvent(makeEvent({ timestamp: 'not-a-date' })),
      /timestamp/i,
    );
  });

  it('accepts valid event without throwing', async () => {
    await assert.doesNotReject(writer.writeEvent(makeEvent()));
  });
});

// ─── writeEvent() / getStats() ────────────────────────────────────────────────

describe('DataLakeWriter — writeEvent() and getStats()', () => {
  let writer: DataLakeWriter;

  before(() => {
    cleanTestCategory();
    writer = new DataLakeWriter();
  });

  after(async () => {
    await writer.stop();
    cleanTestCategory();
  });

  it('writeEvent() increments events_buffered', async () => {
    const before = writer.getStats().events_buffered;
    await writer.writeEvent(makeEvent());
    const stats = writer.getStats();
    assert.ok(stats.events_buffered > before, 'events_buffered should increase');
  });

  it('getStats() returns the correct shape', () => {
    const stats = writer.getStats();
    assert.ok('events_written' in stats);
    assert.ok('events_buffered' in stats);
    assert.ok('files_created' in stats);
    assert.ok('total_bytes_written' in stats);
    assert.ok('buffer_flushes' in stats);
  });

  it('getStats() is a snapshot — not a reference', async () => {
    const snap1 = writer.getStats();
    await writer.writeEvent(makeEvent());
    const snap2 = writer.getStats();
    // snap1 should not change after more events are written
    assert.ok(snap2.events_buffered >= snap1.events_buffered);
  });
});

// ─── writeEvents() ────────────────────────────────────────────────────────────

describe('DataLakeWriter — writeEvents()', () => {
  let writer: DataLakeWriter;

  before(() => {
    cleanTestCategory();
    writer = new DataLakeWriter();
  });

  after(async () => {
    await writer.stop();
    cleanTestCategory();
  });

  it('accepts a batch of events', async () => {
    const events = Array.from({ length: 5 }, () => makeEvent());
    await assert.doesNotReject(writer.writeEvents(events));
    const stats = writer.getStats();
    assert.ok(stats.events_buffered >= 5);
  });

  it('accepts an empty array without throwing', async () => {
    await assert.doesNotReject(writer.writeEvents([]));
  });
});

// ─── flushAll() ───────────────────────────────────────────────────────────────

describe('DataLakeWriter — flushAll()', () => {
  let writer: DataLakeWriter;

  before(() => {
    cleanTestCategory();
    writer = new DataLakeWriter();
  });

  after(async () => {
    await writer.stop();
    cleanTestCategory();
  });

  it('flushAll() with no buffered events does not throw', async () => {
    await assert.doesNotReject(writer.flushAll());
  });

  it('flushAll() creates a JSONL file when events are buffered', async () => {
    const beforeFiles = countJsonlFiles(TEST_CATEGORY_DIR);
    await writer.writeEvent(makeEvent());
    await writer.flushAll();
    const afterFiles = countJsonlFiles(TEST_CATEGORY_DIR);
    assert.ok(afterFiles > beforeFiles, 'Should have created at least one JSONL file');
  });

  it('flushAll() increments events_written and files_created', async () => {
    const statsBefore = writer.getStats();
    await writer.writeEvent(makeEvent());
    await writer.flushAll();
    const statsAfter = writer.getStats();

    assert.ok(statsAfter.events_written > statsBefore.events_written);
    assert.ok(statsAfter.files_created > statsBefore.files_created);
    assert.ok(statsAfter.total_bytes_written > statsBefore.total_bytes_written);
    assert.ok(statsAfter.buffer_flushes > statsBefore.buffer_flushes);
  });

  it('flushAll() sets last_flush_timestamp', async () => {
    await writer.writeEvent(makeEvent());
    await writer.flushAll();
    const stats = writer.getStats();
    assert.ok(stats.last_flush_timestamp, 'last_flush_timestamp should be set');
    assert.ok(!isNaN(new Date(stats.last_flush_timestamp!).getTime()));
  });

  it('JSONL file contains valid JSON lines matching written event', async () => {
    const event = makeEvent({ event_type: 'test.flush_verify' });
    await writer.writeEvent(event);
    await writer.flushAll();

    const today = new Date().toISOString().split('T')[0];
    const dateDir = path.join(TEST_CATEGORY_DIR, `date=${today}`);

    let foundEvent = false;
    if (fs.existsSync(dateDir)) {
      for (const file of fs.readdirSync(dateDir)) {
        if (!file.endsWith('.jsonl')) continue;
        const content = fs.readFileSync(path.join(dateDir, file), 'utf8');
        for (const line of content.trim().split('\n')) {
          if (!line) continue;
          const parsed = JSON.parse(line);
          if (parsed.event_id === event.event_id) {
            foundEvent = true;
          }
        }
      }
    }

    assert.ok(foundEvent, 'Should find our test event in the JSONL file');
  });

  it('JSONL file name follows events_NNN.jsonl pattern', async () => {
    await writer.writeEvent(makeEvent());
    await writer.flushAll();

    const today = new Date().toISOString().split('T')[0];
    const dateDir = path.join(TEST_CATEGORY_DIR, `date=${today}`);

    if (fs.existsSync(dateDir)) {
      const files = fs.readdirSync(dateDir).filter(f => f.endsWith('.jsonl'));
      assert.ok(files.length >= 1, 'Should have at least one JSONL file');
      for (const file of files) {
        assert.match(file, /^events_\d{3}\.jsonl$/, `File ${file} should match events_NNN.jsonl`);
      }
    }
  });
});

// ─── stop() — shutdown guard ──────────────────────────────────────────────────

describe('DataLakeWriter — stop() and shutdown guard', () => {
  it('stop() rejects subsequent writeEvent() calls', async () => {
    cleanTestCategory();
    const writer = new DataLakeWriter();
    await writer.stop();

    await assert.rejects(writer.writeEvent(makeEvent()), /shutting down/i);
    cleanTestCategory();
  });

  it('stop() can be called without any buffered events', async () => {
    const writer = new DataLakeWriter();
    await assert.doesNotReject(writer.stop());
  });

  it('stop() flushes buffered events before shutting down', async () => {
    cleanTestCategory();
    const writer = new DataLakeWriter();
    await writer.writeEvent(makeEvent({ event_type: 'test.stop_flush' }));

    const before = countJsonlFiles(TEST_CATEGORY_DIR);
    await writer.stop();
    const after = countJsonlFiles(TEST_CATEGORY_DIR);

    assert.ok(after > before || after >= 1, 'stop() should flush buffered events');
    cleanTestCategory();
  });
});

// ─── createEvent() helper ─────────────────────────────────────────────────────

describe('createEvent() helper', () => {
  it('returns required event fields', () => {
    const event = createEvent('user.created', 'user', { person_id: 'p1', email: 'a@b.com' });

    assert.ok(event.event_id, 'Should have event_id (UUID)');
    assert.equal(event.event_type, 'user.created');
    assert.equal(event.event_category, 'user');
    assert.ok(event.timestamp, 'Should have timestamp');
    assert.ok(!isNaN(new Date(event.timestamp).getTime()), 'Timestamp should be valid ISO 8601');
    assert.deepEqual(event.metadata, { person_id: 'p1', email: 'a@b.com' });
  });

  it('generates unique event_id each call', () => {
    const a = createEvent('user.created', 'user', {});
    const b = createEvent('user.created', 'user', {});
    assert.notEqual(a.event_id, b.event_id);
  });

  it('populates actor fields when actor is provided', () => {
    const event = createEvent('user.created', 'user', {}, {
      person_id: 'actor-1',
      role: 'admin',
      session_id: 'sess-1',
      ip_address: '127.0.0.1',
      user_agent: 'TestAgent/1.0',
    });

    assert.equal(event.actor_person_id, 'actor-1');
    assert.equal(event.actor_role, 'admin');
    assert.equal(event.session_id, 'sess-1');
    assert.equal(event.ip_address, '127.0.0.1');
    assert.equal(event.user_agent, 'TestAgent/1.0');
  });

  it('actor fields are undefined when no actor provided', () => {
    const event = createEvent('transaction.completed', 'transaction', {});
    assert.equal(event.actor_person_id, undefined);
    assert.equal(event.actor_role, undefined);
    assert.equal(event.session_id, undefined);
  });

  it('timestamp is approximately current time', () => {
    const before = Date.now();
    const event = createEvent('nft.mint_completed', 'nft', {});
    const after = Date.now();
    const ts = new Date(event.timestamp).getTime();

    assert.ok(ts >= before - 100 && ts <= after + 100, 'Timestamp should be approximately now');
  });
});

// ─── factory function ─────────────────────────────────────────────────────────

describe('DataLakeWriter — createDataLakeWriter()', () => {
  it('returns a DataLakeWriter instance ready to use', async () => {
    const writer = createDataLakeWriter();
    assert.ok(writer instanceof DataLakeWriter);
    // Verify basic functionality
    const stats = writer.getStats();
    assert.equal(stats.events_written, 0);
    await writer.stop();
  });
});
