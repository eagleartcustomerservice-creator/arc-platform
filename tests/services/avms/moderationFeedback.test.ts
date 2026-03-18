import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'crypto';
import { migrate } from '../../../dist-app/db/migrate.js';
import { ModerationFeedbackService } from '../../../dist-app/src/services/avms/moderationFeedbackService.js';

const silent = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };
let db: any;
let feedback: ModerationFeedbackService;

function seedScanResult(db: any, overrides: Record<string, any> = {}): string {
  const scanId = randomUUID();
  const now = new Date().toISOString();
  const nsfw = overrides.nsfw_score ?? 0.1;
  const logo = overrides.logo_score ?? 0.1;
  const char = overrides.character_score ?? 0.1;
  db.prepare(`
    INSERT INTO avms_scan_results (scan_id, upload_path, nsfw_score, logo_score, character_score, decision, created_at, updated_at)
    VALUES (?, '/tmp/test.png', ?, ?, ?, 'pending_scan', ?, ?)
  `).run(scanId, nsfw, logo, char, now, now);
  return scanId;
}

before(() => {
  process.env.NODE_ENV = 'test';
  db = migrate();
  db.pragma('foreign_keys = OFF');
  feedback = new ModerationFeedbackService(db, silent);
});

after(() => { db?.close(); });

describe('ModerationFeedbackService', () => {
  it('logDecision updates scan result', () => {
    const scanId = seedScanResult(db);
    feedback.logDecision(scanId, 'approved', 'mod-user-1');
    const row = db.prepare('SELECT * FROM avms_scan_results WHERE scan_id = ?').get(scanId);
    assert.equal(row.decision, 'approved');
    assert.equal(row.reviewed_by, 'mod-user-1');
    assert.ok(row.reviewed_at);
  });

  it('getTrainingExport returns reviewed items', () => {
    // Clear for clean test
    db.prepare('DELETE FROM avms_scan_results').run();

    const s1 = seedScanResult(db);
    const s2 = seedScanResult(db);
    seedScanResult(db); // unreviewed

    feedback.logDecision(s1, 'approved', 'mod-1');
    feedback.logDecision(s2, 'blocked', 'mod-2');

    const exported = feedback.getTrainingExport();
    assert.equal(exported.length, 2);
    assert.ok(exported.every((r: any) => r.reviewed_by));
  });

  it('getFalsePositiveRate returns valid metrics', () => {
    db.prepare('DELETE FROM avms_scan_results').run();

    // High-score item approved by human = false positive
    const s1 = seedScanResult(db, { nsfw_score: 0.8 });
    feedback.logDecision(s1, 'approved', 'mod-1');

    // Low-score item approved by human = NOT false positive
    const s2 = seedScanResult(db, { nsfw_score: 0.1 });
    feedback.logDecision(s2, 'approved', 'mod-2');

    // High-score item blocked by human = NOT false positive (correct)
    const s3 = seedScanResult(db, { nsfw_score: 0.9 });
    feedback.logDecision(s3, 'blocked', 'mod-3');

    const metrics = feedback.getFalsePositiveRate();
    assert.equal(metrics.total, 3);
    assert.equal(metrics.falsePositives, 1); // only s1
    assert.ok(metrics.rate > 0);
    assert.ok(metrics.rate < 1);
    // Rate should be 1/3
    assert.ok(Math.abs(metrics.rate - 1 / 3) < 0.01);
  });
});
