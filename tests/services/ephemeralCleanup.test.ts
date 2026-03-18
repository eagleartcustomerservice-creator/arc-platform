/**
 * Ephemeral Cleanup Service Tests
 *
 * Tests artifact registration, cleanup lifecycle, retention policies,
 * and statistics tracking for provider-side ephemeral files.
 */
import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../dist-app/db/migrate.js';
import { EphemeralCleanupService } from '../../dist-app/services/ephemeralCleanup.js';

const silentLogger = {
  info: () => {},
  error: () => {},
  warn: () => {},
  debug: () => {},
};

describe('EphemeralCleanupService', () => {
  let db: any;
  let service: InstanceType<typeof EphemeralCleanupService>;
  const now = new Date().toISOString();

  before(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
    service = new EphemeralCleanupService(db, silentLogger);

    // Seed a requester person
    db.prepare(
      `INSERT OR IGNORE INTO people (person_id, identity_type, full_name, created_at, updated_at)
       VALUES ('ec-requester', 'collector', 'Ephemeral Cleanup Tester', ?, ?)`
    ).run(now, now);

    // Seed print orders
    db.prepare(
      `INSERT OR IGNORE INTO print_orders
        (order_id, requester_person_id, quantity, print_size, paper_type, status,
         created_at, updated_at)
       VALUES ('ec-order-1', 'ec-requester', 1, '24x36', 'matte', 'print_job_issued', ?, ?)`
    ).run(now, now);

    db.prepare(
      `INSERT OR IGNORE INTO print_orders
        (order_id, requester_person_id, quantity, print_size, paper_type, status,
         created_at, updated_at)
       VALUES ('ec-order-2', 'ec-requester', 1, '16x20', 'glossy', 'completed', ?, ?)`
    ).run(now, now);
  });

  it('registers an ephemeral artifact', () => {
    const artifact = service.register({
      orderId: 'ec-order-1',
      partnerId: 'partner_efa_master',
      artifactType: 'print_derivative',
      filePath: '/tmp/efa/derivative-001.tiff',
      objectKey: 'derivatives/sha256/ab/cd/abcdef.tiff',
      fileSizeBytes: 75_000_000,
    });

    assert.ok(artifact.artifact_id.startsWith('EPA-'), 'artifact_id should start with EPA-');
    assert.equal(artifact.order_id, 'ec-order-1');
    assert.equal(artifact.partner_id, 'partner_efa_master');
    assert.equal(artifact.artifact_type, 'print_derivative');
    assert.equal(artifact.status, 'active');
    assert.equal(artifact.file_size_bytes, 75_000_000);
    assert.equal(artifact.cleanup_attempts, 0);

    // Retrieve by ID
    const retrieved = service.getById(artifact.artifact_id);
    assert.ok(retrieved);
    assert.equal(retrieved!.artifact_id, artifact.artifact_id);
  });

  it('requests cleanup for an order and marks artifacts as cleanup_pending', () => {
    // Register additional artifacts for ec-order-1
    service.register({
      orderId: 'ec-order-1',
      partnerId: 'partner_efa_master',
      artifactType: 'job_manifest',
      filePath: '/tmp/efa/job.json',
      fileSizeBytes: 2048,
    });

    const pendingCount = service.requestCleanup('ec-order-1');
    assert.ok(pendingCount >= 1, 'should mark at least 1 artifact for cleanup');

    // Verify artifacts are in cleanup_pending state
    const artifacts = service.getByOrderId('ec-order-1');
    const pending = artifacts.filter(a => a.status === 'cleanup_pending');
    assert.ok(pending.length >= 1, 'should have at least 1 pending artifact');

    for (const a of pending) {
      assert.ok(a.cleanup_requested_at, 'should have cleanup_requested_at');
    }
  });

  it('executes cleanup and marks artifacts as cleaned', () => {
    // Register a fresh artifact for ec-order-2
    const artifact = service.register({
      orderId: 'ec-order-2',
      partnerId: 'partner_efa_master',
      artifactType: 'print_derivative',
      filePath: '/tmp/efa/derivative-002.tiff',
      fileSizeBytes: 50_000_000,
    });

    // Request cleanup
    service.requestCleanup('ec-order-2');

    // Execute cleanup with a success callback
    const results = service.executeCleanup(() => true);

    assert.ok(results.length >= 1, 'should have cleanup results');
    const cleaned = results.filter(r => r.status === 'cleaned');
    assert.ok(cleaned.length >= 1, 'should have at least 1 cleaned artifact');

    // Verify in DB
    const updated = service.getById(artifact.artifact_id);
    assert.equal(updated!.status, 'cleaned');
    assert.ok(updated!.cleanup_completed_at, 'should have cleanup_completed_at');
  });

  it('respects retention dates and tracks stats', () => {
    // Register artifact with future retention date
    const futureDate = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

    const retained = service.register({
      orderId: 'ec-order-2',
      partnerId: 'partner_efa_master',
      artifactType: 'print_derivative',
      filePath: '/tmp/efa/derivative-retained.tiff',
      fileSizeBytes: 60_000_000,
      retainUntil: futureDate,
      retentionReason: 'Possible reprint',
    });

    assert.equal(retained.status, 'active');
    assert.equal(retained.retain_until, futureDate);

    // Request cleanup — artifact with future retention should become 'retained'
    service.requestCleanup('ec-order-2');

    const updated = service.getById(retained.artifact_id);
    assert.equal(updated!.status, 'retained', 'should be retained, not cleanup_pending');
    assert.equal(updated!.retention_reason, 'Possible reprint');

    // Stats should include retained
    const stats = service.getStats();
    assert.ok(stats.retained >= 1, 'should have at least 1 retained artifact');
    assert.ok(stats.cleaned >= 1, 'should have at least 1 cleaned artifact');
    assert.ok(typeof stats.total_size_bytes === 'number', 'total_size_bytes should be a number');
  });
});
