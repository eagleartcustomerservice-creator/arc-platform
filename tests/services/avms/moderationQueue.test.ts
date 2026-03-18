import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'crypto';
import { migrate } from '../../../dist-app/db/migrate.js';
import { ModerationQueueService } from '../../../dist-app/src/services/avms/moderationQueueService.js';

const silent = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };
let db: any;
let queue: ModerationQueueService;

function seedScanResult(db: any): string {
  const scanId = randomUUID();
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO avms_scan_results (scan_id, upload_path, nsfw_score, logo_score, character_score, decision, created_at, updated_at)
    VALUES (?, '/tmp/test.png', 0.1, 0.1, 0.1, 'pending_scan', ?, ?)
  `).run(scanId, now, now);
  return scanId;
}

before(() => {
  process.env.NODE_ENV = 'test';
  db = migrate();
  db.pragma('foreign_keys = OFF');
  queue = new ModerationQueueService(db, silent);
});

after(() => { db?.close(); });

describe('ModerationQueueService', () => {
  it('enqueue creates record', () => {
    const scanId = seedScanResult(db);
    const item = queue.enqueue(scanId, 'high');
    assert.ok(item);
    assert.ok(item.queue_id);
    assert.equal(item.scan_id, scanId);
    assert.equal(item.priority, 'high');
    assert.equal(item.status, 'pending');
  });

  it('claimNext returns pending item', () => {
    const scanId = seedScanResult(db);
    queue.enqueue(scanId, 'critical');
    const claimed = queue.claimNext('mod-1');
    assert.ok(claimed);
    assert.equal(claimed.status, 'pending'); // returned before update (original row)
    // After claiming, DB status should be in_review
    const updated = db.prepare('SELECT * FROM avms_moderation_queue WHERE queue_id = ?').get(claimed.queue_id);
    assert.equal(updated.status, 'in_review');
  });

  it('resolve sets decision + resolved_at', () => {
    const scanId = seedScanResult(db);
    const item = queue.enqueue(scanId);
    const resolved = queue.resolve(item.queue_id, 'approve', 'Looks good');
    assert.ok(resolved);
    assert.equal(resolved.status, 'resolved');
    assert.equal(resolved.moderator_decision, 'approve');
    assert.equal(resolved.moderator_notes, 'Looks good');
    assert.ok(resolved.resolved_at);
  });

  it('getStats returns counts', () => {
    // Clear the queue first for a clean count
    db.prepare('DELETE FROM avms_moderation_queue').run();
    const s1 = seedScanResult(db);
    const s2 = seedScanResult(db);
    const s3 = seedScanResult(db);
    queue.enqueue(s1);
    queue.enqueue(s2);
    const item = queue.enqueue(s3);
    queue.resolve(item.queue_id, 'reject', 'Not allowed');

    const stats = queue.getStats();
    assert.equal(stats.pending, 2);
    assert.equal(stats.resolved, 1);
  });

  it('getPending returns list', () => {
    db.prepare('DELETE FROM avms_moderation_queue').run();
    const s1 = seedScanResult(db);
    const s2 = seedScanResult(db);
    queue.enqueue(s1);
    queue.enqueue(s2);
    const pending = queue.getPending();
    assert.ok(Array.isArray(pending));
    assert.equal(pending.length, 2);
    // Should include joined scan result fields
    assert.ok(pending[0].upload_path);
  });
});
