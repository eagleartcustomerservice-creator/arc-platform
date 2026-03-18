/**
 * EfosRipService — test suite
 *
 * Covers:
 *   - createJob (fields, SHA-256, spec hash, defaults)
 *   - getJob / listJobs (retrieval, filtering)
 *   - State machine transitions (valid chain, invalid, terminal, fail, cancel)
 *   - claimNextJob (FIFO, atomicity)
 *   - Events (logging, ordering, sha256 fields)
 *   - Artifacts (registration, retrieval, type storage)
 *   - Stats (mixed statuses, empty DB)
 *   - Hash helpers (_computeFileSha256, _computeJobSpecHash, computeJobHash)
 */

import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { migrate } from '../../../../src/db/migrate.js';
import EfosRipService from '../../src/services/efosRipService.js';
import type { EfosJobSpec } from '../../src/types/efosRip.js';

// ── Shared fixtures ──────────────────────────────────────────────────────────

const logger = { info: () => {}, warn: () => {}, error: () => {} };

const CREATOR = 'test-user-001';
const TRANSPORT_PROFILE_ID = 'tp-test';

let tmpDir: string;
let testSourceFile: string;

function baseSpec(overrides: Partial<EfosJobSpec> = {}): EfosJobSpec {
  return {
    sourceFilePath: testSourceFile,
    dpiX: 360,
    dpiY: 360,
    transportProfileId: TRANSPORT_PROFILE_ID,
    engineBuildId: 'engine-build-test-001',
    ...overrides,
  };
}

/** Insert the test transport profile directly into the DB. */
function seedTransportProfile(db: any): void {
  db.prepare(`
    INSERT OR IGNORE INTO efos_transport_profiles
      (transport_profile_id, printer_model, driver, connection, media_key,
       dpi_x, dpi_y, profile_hash, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    TRANSPORT_PROFILE_ID, 'Test Printer', 'test-driver', 'cups',
    'test-media', 360, 360, 'test-hash-123', 'active',
  );
}

/** Clean EFOS tables between tests (events first due to FK). */
function cleanTables(db: any): void {
  db.exec('DELETE FROM efos_print_job_events');
  db.exec('DELETE FROM efos_artifacts');
  db.exec('DELETE FROM efos_print_jobs');
}

/** Walk a job through the full pipeline from queued to spooling. */
function walkToSpooling(svc: EfosRipService, jobId: string): void {
  svc.transitionJob(jobId, 'claimed');
  svc.transitionJob(jobId, 'decoding');
  svc.transitionJob(jobId, 'geometry');
  svc.transitionJob(jobId, 'color');
  svc.transitionJob(jobId, 'screening');
  svc.transitionJob(jobId, 'packing');
  svc.transitionJob(jobId, 'spooling');
}

// ═════════════════════════════════════════════════════════════════════════════
// Setup & Teardown
// ═════════════════════════════════════════════════════════════════════════════

let db: any;
let svc: EfosRipService;

before(() => {
  // Create temp dir and test source file
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'efos-rip-test-'));
  testSourceFile = path.join(tmpDir, 'test-image.rgb8');
  fs.writeFileSync(testSourceFile, Buffer.alloc(3 * 100, 0xAA)); // 100 RGB8 pixels

  // Create DB, run all migrations
  db = migrate();
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');

  seedTransportProfile(db);
  svc = new EfosRipService(db, logger);
});

after(() => {
  db.close();
  // Clean up temp directory
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

beforeEach(() => {
  cleanTables(db);
});

// ═════════════════════════════════════════════════════════════════════════════
// 1. createJob
// ═════════════════════════════════════════════════════════════════════════════

describe('EfosRipService — createJob', () => {
  it('creates job with correct fields and status=queued', () => {
    const jobId = svc.createJob(baseSpec(), CREATOR);
    const job = svc.getJob(jobId);

    assert.ok(job, 'job should exist');
    assert.equal(job.status, 'queued');
    assert.equal(job.dpi_x, 360);
    assert.equal(job.dpi_y, 360);
    assert.equal(job.engine_build_id, 'engine-build-test-001');
    assert.equal(job.transport_profile_id, TRANSPORT_PROFILE_ID);
    assert.equal(job.source_file_path, testSourceFile);
    assert.equal(job.created_by, CREATOR);
    assert.ok(job.created_at, 'should have created_at');
    assert.ok(job.updated_at, 'should have updated_at');
    assert.equal(job.finished_at, null);
    assert.equal(job.raster_sha256, null);
    assert.equal(job.job_hash, null);
    assert.equal(job.error_code, null);
    assert.equal(job.error_message, null);
  });

  it('computes input_sha256 from source file', () => {
    const jobId = svc.createJob(baseSpec(), CREATOR);
    const job = svc.getJob(jobId)!;

    // Compute expected hash from the test file
    const fileData = fs.readFileSync(testSourceFile);
    const expectedSha = crypto.createHash('sha256').update(fileData).digest('hex');

    assert.equal(job.input_sha256, expectedSha);
    assert.equal(job.input_sha256.length, 64, 'SHA-256 hex should be 64 chars');
  });

  it('computes job_spec_hash deterministically (same spec → same hash)', () => {
    const spec = baseSpec({ policyHash: 'policy-abc', presetHash: 'preset-xyz' });
    const jobId1 = svc.createJob(spec, CREATOR);
    const jobId2 = svc.createJob(spec, CREATOR);
    const job1 = svc.getJob(jobId1)!;
    const job2 = svc.getJob(jobId2)!;

    assert.equal(job1.job_spec_hash, job2.job_spec_hash);
    assert.equal(job1.job_spec_hash.length, 64);
  });

  it('uses default tile_size=512 when not specified', () => {
    const spec = baseSpec(); // no tileSize in spec
    const jobId = svc.createJob(spec, CREATOR);
    const job = svc.getJob(jobId)!;

    assert.equal(job.tile_size, 512);
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// 2. getJob / listJobs
// ═════════════════════════════════════════════════════════════════════════════

describe('EfosRipService — getJob / listJobs', () => {
  it('getJob returns null for unknown ID', () => {
    const result = svc.getJob('nonexistent-job-id');
    assert.equal(result, null);
  });

  it('getJob returns correct job by ID', () => {
    const jobId = svc.createJob(baseSpec(), CREATOR);
    const job = svc.getJob(jobId);

    assert.ok(job);
    assert.equal(job.job_id, jobId);
    assert.equal(job.status, 'queued');
  });

  it('listJobs returns all jobs', () => {
    svc.createJob(baseSpec(), CREATOR);
    svc.createJob(baseSpec(), CREATOR);
    svc.createJob(baseSpec(), CREATOR);

    const { jobs, total } = svc.listJobs();
    assert.equal(total, 3);
    assert.equal(jobs.length, 3);
  });

  it('listJobs filters by status', () => {
    const id1 = svc.createJob(baseSpec(), CREATOR);
    svc.createJob(baseSpec(), CREATOR);
    svc.createJob(baseSpec(), CREATOR);

    // Transition one job to claimed
    svc.transitionJob(id1, 'claimed');

    const { jobs: queued, total: queuedTotal } = svc.listJobs({ status: 'queued' });
    assert.equal(queuedTotal, 2);
    assert.equal(queued.length, 2);

    const { jobs: claimed, total: claimedTotal } = svc.listJobs({ status: 'claimed' });
    assert.equal(claimedTotal, 1);
    assert.equal(claimed.length, 1);
    assert.equal(claimed[0].job_id, id1);
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// 3. State machine
// ═════════════════════════════════════════════════════════════════════════════

describe('EfosRipService — state machine', () => {
  it('valid transition: queued → claimed', () => {
    const jobId = svc.createJob(baseSpec(), CREATOR);
    const updated = svc.transitionJob(jobId, 'claimed');

    assert.equal(updated.status, 'claimed');
    assert.ok(updated.updated_at);
    assert.equal(updated.finished_at, null, 'non-terminal should not set finished_at');
  });

  it('valid full chain: queued → claimed → decoding → geometry → color → screening → packing → spooling → completed', () => {
    const jobId = svc.createJob(baseSpec(), CREATOR);

    svc.transitionJob(jobId, 'claimed');
    svc.transitionJob(jobId, 'decoding');
    svc.transitionJob(jobId, 'geometry');
    svc.transitionJob(jobId, 'color');
    svc.transitionJob(jobId, 'screening');
    svc.transitionJob(jobId, 'packing');
    svc.transitionJob(jobId, 'spooling');

    // Use completeJob for the final step
    const rasterSha = crypto.randomBytes(32).toString('hex');
    const jobHash = crypto.randomBytes(32).toString('hex');
    svc.completeJob(jobId, rasterSha, jobHash);

    const job = svc.getJob(jobId)!;
    assert.equal(job.status, 'completed');
    assert.equal(job.raster_sha256, rasterSha);
    assert.equal(job.job_hash, jobHash);
    assert.ok(job.finished_at, 'completed should have finished_at');
  });

  it('invalid transition throws error (queued → completed)', () => {
    const jobId = svc.createJob(baseSpec(), CREATOR);

    assert.throws(
      () => svc.transitionJob(jobId, 'completed'),
      (err: Error) => {
        assert.ok(err.message.includes('Invalid RIP job transition'));
        assert.ok(err.message.includes('queued'));
        assert.ok(err.message.includes('completed'));
        return true;
      },
    );
  });

  it('terminal states are immutable (completed → anything throws)', () => {
    const jobId = svc.createJob(baseSpec(), CREATOR);
    walkToSpooling(svc, jobId);
    svc.completeJob(jobId, 'raster-sha', 'job-hash');

    const job = svc.getJob(jobId)!;
    assert.equal(job.status, 'completed');

    // Try to transition from completed
    assert.throws(
      () => svc.transitionJob(jobId, 'queued'),
      (err: Error) => {
        assert.ok(err.message.includes('Invalid RIP job transition'));
        return true;
      },
    );
  });

  it('failJob sets error_code and error_message', () => {
    const jobId = svc.createJob(baseSpec(), CREATOR);
    svc.transitionJob(jobId, 'claimed');
    svc.transitionJob(jobId, 'decoding');

    svc.failJob(jobId, 'DECODE_ERROR', 'Unsupported image format');

    const job = svc.getJob(jobId)!;
    assert.equal(job.status, 'failed');
    assert.equal(job.error_code, 'DECODE_ERROR');
    assert.equal(job.error_message, 'Unsupported image format');
    assert.ok(job.finished_at, 'failed should have finished_at');
  });

  it('failJob from terminal state throws', () => {
    const jobId = svc.createJob(baseSpec(), CREATOR);
    walkToSpooling(svc, jobId);
    svc.completeJob(jobId, 'raster-sha', 'job-hash');

    assert.throws(
      () => svc.failJob(jobId, 'LATE_ERROR', 'Too late'),
      (err: Error) => {
        assert.ok(err.message.includes('Cannot fail RIP job in terminal status'));
        return true;
      },
    );
  });

  it('cancelJob works from any non-terminal state', () => {
    // Cancel from queued
    const jobId1 = svc.createJob(baseSpec(), CREATOR);
    svc.cancelJob(jobId1);
    assert.equal(svc.getJob(jobId1)!.status, 'canceled');

    // Cancel from claimed
    const jobId2 = svc.createJob(baseSpec(), CREATOR);
    svc.transitionJob(jobId2, 'claimed');
    svc.cancelJob(jobId2);
    assert.equal(svc.getJob(jobId2)!.status, 'canceled');

    // Cancel from a mid-pipeline state (color)
    const jobId3 = svc.createJob(baseSpec(), CREATOR);
    svc.transitionJob(jobId3, 'claimed');
    svc.transitionJob(jobId3, 'decoding');
    svc.transitionJob(jobId3, 'geometry');
    svc.transitionJob(jobId3, 'color');
    svc.cancelJob(jobId3);
    const job3 = svc.getJob(jobId3)!;
    assert.equal(job3.status, 'canceled');
    assert.ok(job3.finished_at, 'canceled should have finished_at');
  });

  it('cancelJob from terminal state throws', () => {
    const jobId = svc.createJob(baseSpec(), CREATOR);
    svc.failJob(jobId, 'ERR', 'failed already');

    assert.throws(
      () => svc.cancelJob(jobId),
      (err: Error) => {
        assert.ok(err.message.includes('Cannot cancel RIP job in terminal status'));
        return true;
      },
    );
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// 4. claimNextJob
// ═════════════════════════════════════════════════════════════════════════════

describe('EfosRipService — claimNextJob', () => {
  it('claims oldest queued job (FIFO order)', () => {
    const id1 = svc.createJob(baseSpec(), CREATOR);
    // Tiny delay to ensure different created_at (SQLite has ms precision)
    const id2 = svc.createJob(baseSpec(), CREATOR);

    const claimed = svc.claimNextJob('worker-1');
    assert.ok(claimed, 'should claim a job');
    assert.equal(claimed.job_id, id1, 'should claim the oldest job first');
    assert.equal(claimed.status, 'claimed');

    // Second job should still be queued
    const job2 = svc.getJob(id2)!;
    assert.equal(job2.status, 'queued');
  });

  it('returns null when no queued jobs', () => {
    const result = svc.claimNextJob('worker-1');
    assert.equal(result, null);
  });

  it('atomic: second claim returns next job after first claim', () => {
    const id1 = svc.createJob(baseSpec(), CREATOR);
    const id2 = svc.createJob(baseSpec(), CREATOR);

    const first = svc.claimNextJob('worker-1');
    assert.ok(first);
    assert.equal(first.job_id, id1);
    assert.equal(first.status, 'claimed');

    const second = svc.claimNextJob('worker-2');
    assert.ok(second);
    assert.equal(second.job_id, id2);
    assert.equal(second.status, 'claimed');

    // Third claim returns null — no more queued jobs
    const third = svc.claimNextJob('worker-3');
    assert.equal(third, null);
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// 5. Events
// ═════════════════════════════════════════════════════════════════════════════

describe('EfosRipService — events', () => {
  it('logEvent creates event with all fields', () => {
    const jobId = svc.createJob(baseSpec(), CREATOR);
    const eventId = svc.logEvent(jobId, 'decode', 'started', {
      message: 'Decoding TIFF input',
      durationMs: 42,
      metadata: { codec: 'tiff', layers: 1 },
    });

    assert.ok(eventId, 'should return event ID');
    assert.equal(eventId.length, 32, 'event ID should be 32 hex chars');

    const events = svc.getJobEvents(jobId);
    assert.equal(events.length, 1);

    const evt = events[0];
    assert.equal(evt.job_event_id, eventId);
    assert.equal(evt.job_id, jobId);
    assert.equal(evt.stage, 'decode');
    assert.equal(evt.status, 'started');
    assert.equal(evt.message, 'Decoding TIFF input');
    assert.equal(evt.duration_ms, 42);
    assert.ok(evt.created_at);

    const meta = JSON.parse(evt.metadata_json!);
    assert.equal(meta.codec, 'tiff');
    assert.equal(meta.layers, 1);
  });

  it('getJobEvents returns events ordered by created_at', () => {
    const jobId = svc.createJob(baseSpec(), CREATOR);

    svc.logEvent(jobId, 'decode', 'started', { message: 'first' });
    svc.logEvent(jobId, 'decode', 'completed', { message: 'second' });
    svc.logEvent(jobId, 'geometry', 'started', { message: 'third' });

    const events = svc.getJobEvents(jobId);
    assert.equal(events.length, 3);
    assert.equal(events[0].message, 'first');
    assert.equal(events[1].message, 'second');
    assert.equal(events[2].message, 'third');

    // Verify ascending order
    for (let i = 1; i < events.length; i++) {
      assert.ok(events[i].created_at >= events[i - 1].created_at, 'events should be ordered ASC');
    }
  });

  it('event with sha256 fields stored correctly', () => {
    const jobId = svc.createJob(baseSpec(), CREATOR);
    const sha256Before = crypto.randomBytes(32).toString('hex');
    const sha256After = crypto.randomBytes(32).toString('hex');

    svc.logEvent(jobId, 'screening', 'completed', {
      sha256Before,
      sha256After,
      durationMs: 1500,
    });

    const events = svc.getJobEvents(jobId);
    assert.equal(events.length, 1);
    assert.equal(events[0].sha256_before, sha256Before);
    assert.equal(events[0].sha256_after, sha256After);
    assert.equal(events[0].duration_ms, 1500);
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// 6. Artifacts
// ═════════════════════════════════════════════════════════════════════════════

describe('EfosRipService — artifacts', () => {
  it('registerArtifact creates artifact', () => {
    const jobId = svc.createJob(baseSpec(), CREATOR);
    const artifactSha = crypto.randomBytes(32).toString('hex');
    const artifactId = svc.registerArtifact(jobId, 'source_image', '/tmp/source.rgb8', {
      sha256: artifactSha,
      sizeBytes: 1024000,
    });

    assert.ok(artifactId);
    assert.equal(artifactId.length, 32, 'artifact ID should be 32 hex chars');

    const artifacts = svc.getJobArtifacts(jobId);
    assert.equal(artifacts.length, 1);
    assert.equal(artifacts[0].artifact_id, artifactId);
    assert.equal(artifacts[0].job_id, jobId);
    assert.equal(artifacts[0].file_path, '/tmp/source.rgb8');
    assert.equal(artifacts[0].sha256, artifactSha);
    assert.equal(artifacts[0].size_bytes, 1024000);
    assert.ok(artifacts[0].created_at);
  });

  it('getJobArtifacts returns artifacts for correct job only', () => {
    const jobId1 = svc.createJob(baseSpec(), CREATOR);
    const jobId2 = svc.createJob(baseSpec(), CREATOR);

    svc.registerArtifact(jobId1, 'source_image', '/tmp/source1.rgb8');
    svc.registerArtifact(jobId1, 'decoded_buffer', '/tmp/decoded1.rgb8');
    svc.registerArtifact(jobId2, 'raster_package', '/tmp/raster2.rgb8');

    const artifacts1 = svc.getJobArtifacts(jobId1);
    assert.equal(artifacts1.length, 2);
    assert.ok(artifacts1.every(a => a.job_id === jobId1));

    const artifacts2 = svc.getJobArtifacts(jobId2);
    assert.equal(artifacts2.length, 1);
    assert.equal(artifacts2[0].job_id, jobId2);
  });

  it('artifact type is stored correctly', () => {
    const jobId = svc.createJob(baseSpec(), CREATOR);

    const types = ['source_image', 'decoded_buffer', 'screened_buffer', 'raster_package', 'spool_file'] as const;
    for (const t of types) {
      svc.registerArtifact(jobId, t, `/tmp/${t}.dat`);
    }

    const artifacts = svc.getJobArtifacts(jobId);
    assert.equal(artifacts.length, types.length);

    const storedTypes = artifacts.map(a => a.artifact_type).sort();
    const expectedTypes = [...types].sort();
    assert.deepEqual(storedTypes, expectedTypes);
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// 7. Stats
// ═════════════════════════════════════════════════════════════════════════════

describe('EfosRipService — stats', () => {
  it('getQueueStats with mixed statuses', () => {
    // Create jobs in various states
    const id1 = svc.createJob(baseSpec(), CREATOR); // queued
    const id2 = svc.createJob(baseSpec(), CREATOR); // claimed
    const id3 = svc.createJob(baseSpec(), CREATOR); // decoding (processing)
    const id4 = svc.createJob(baseSpec(), CREATOR); // completed
    const id5 = svc.createJob(baseSpec(), CREATOR); // failed
    const id6 = svc.createJob(baseSpec(), CREATOR); // canceled
    const id7 = svc.createJob(baseSpec(), CREATOR); // queued (another)

    svc.transitionJob(id2, 'claimed');

    svc.transitionJob(id3, 'claimed');
    svc.transitionJob(id3, 'decoding');

    walkToSpooling(svc, id4);
    svc.completeJob(id4, 'raster-sha', 'job-hash');

    svc.failJob(id5, 'ERR', 'test fail');

    svc.cancelJob(id6);

    const stats = svc.getQueueStats();
    assert.equal(stats.queued, 2, 'should have 2 queued');
    assert.equal(stats.claimed, 1, 'should have 1 claimed');
    assert.equal(stats.processing, 1, 'should have 1 processing (decoding)');
    assert.equal(stats.completed, 1, 'should have 1 completed');
    assert.equal(stats.failed, 1, 'should have 1 failed');
    assert.equal(stats.canceled, 1, 'should have 1 canceled');
  });

  it('getQueueStats returns zeros for empty DB', () => {
    const stats = svc.getQueueStats();
    assert.equal(stats.queued, 0);
    assert.equal(stats.claimed, 0);
    assert.equal(stats.processing, 0);
    assert.equal(stats.completed, 0);
    assert.equal(stats.failed, 0);
    assert.equal(stats.canceled, 0);
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// 8. Hash helpers
// ═════════════════════════════════════════════════════════════════════════════

describe('EfosRipService — hash helpers', () => {
  it('_computeFileSha256 returns hex string for existing file', () => {
    const hash = svc._computeFileSha256(testSourceFile);

    assert.equal(typeof hash, 'string');
    assert.equal(hash.length, 64, 'SHA-256 hex should be 64 chars');
    assert.ok(/^[0-9a-f]{64}$/.test(hash), 'should be valid lowercase hex');

    // Verify against manual computation
    const fileData = fs.readFileSync(testSourceFile);
    const expected = crypto.createHash('sha256').update(fileData).digest('hex');
    assert.equal(hash, expected);
  });

  it('_computeJobSpecHash is deterministic', () => {
    const spec1 = baseSpec({ policyHash: 'p1', presetHash: 'pr1', bundleHash: 'b1' });
    const spec2 = baseSpec({ policyHash: 'p1', presetHash: 'pr1', bundleHash: 'b1' });

    const hash1 = svc._computeJobSpecHash(spec1);
    const hash2 = svc._computeJobSpecHash(spec2);

    assert.equal(hash1, hash2, 'same spec should produce same hash');
    assert.equal(hash1.length, 64);

    // Different spec should produce different hash
    const spec3 = baseSpec({ policyHash: 'p2', presetHash: 'pr1', bundleHash: 'b1' });
    const hash3 = svc._computeJobSpecHash(spec3);
    assert.notEqual(hash1, hash3, 'different spec should produce different hash');
  });

  it('computeJobHash returns deterministic hash', () => {
    const inputSha = crypto.randomBytes(32).toString('hex');
    const rasterSha = crypto.randomBytes(32).toString('hex');
    const specHash = crypto.randomBytes(32).toString('hex');
    const engineBuildId = 'engine-build-test-001';
    const screeningVersion = 'error_diffusion_v1';

    const hash1 = svc.computeJobHash(inputSha, rasterSha, specHash, engineBuildId, screeningVersion);
    const hash2 = svc.computeJobHash(inputSha, rasterSha, specHash, engineBuildId, screeningVersion);

    assert.equal(hash1, hash2, 'same inputs should produce same hash');
    assert.equal(hash1.length, 64);
    assert.ok(/^[0-9a-f]{64}$/.test(hash1), 'should be valid lowercase hex');

    // Different inputs should produce different hash
    const hash3 = svc.computeJobHash(inputSha, rasterSha, specHash, 'different-engine', screeningVersion);
    assert.notEqual(hash1, hash3, 'different inputs should produce different hash');
  });

  // ═══════════════════════════════════════════════════════════════
  // ── Stage 2: Additional Methods ─────────────────────────────────
  // ═══════════════════════════════════════════════════════════════

  describe('Stage 2 methods', () => {
    it('updateJobManifest stores raster_manifest_json', () => {
      cleanTables(db);
      const jobId = svc.createJob(baseSpec(), CREATOR);
      const manifest = JSON.stringify({ schema_version: '1.0.0', format: 'rgb8_interleaved' });

      svc.updateJobManifest(jobId, manifest);

      const job = svc.getJob(jobId)!;
      assert.equal(job.raster_manifest_json, manifest);
    });

    it('updateJobPdfPath stores pdf_path', () => {
      cleanTables(db);
      const jobId = svc.createJob(baseSpec(), CREATOR);
      const pdfPath = '/tmp/efos-spool/test.pdf';

      svc.updateJobPdfPath(jobId, pdfPath);

      const job = svc.getJob(jobId)!;
      assert.equal(job.pdf_path, pdfPath);
    });

    it('updateJobTransportId stores transport_job_id', () => {
      cleanTables(db);
      const jobId = svc.createJob(baseSpec(), CREATOR);
      const transportJobId = 'CUPS-Test-42';

      svc.updateJobTransportId(jobId, transportJobId);

      const job = svc.getJob(jobId)!;
      assert.equal(job.transport_job_id, transportJobId);
    });

    it('selectNextQueuedJob returns null for empty queue', () => {
      cleanTables(db);
      const result = svc.selectNextQueuedJob();
      assert.equal(result, null);
    });

    it('selectNextQueuedJob returns oldest queued job', () => {
      cleanTables(db);
      const jobId1 = svc.createJob(baseSpec(), CREATOR);
      const jobId2 = svc.createJob(baseSpec(), CREATOR);

      const next = svc.selectNextQueuedJob();
      assert.ok(next);
      assert.equal(next!.job_id, jobId1, 'Should return the first (oldest) queued job');
    });

    it('selectNextQueuedJob returns FIFO order', () => {
      cleanTables(db);
      const jobId1 = svc.createJob(baseSpec(), CREATOR);
      const jobId2 = svc.createJob(baseSpec(), CREATOR);

      // Claim the first job — selectNextQueuedJob should now return the second
      svc.transitionJob(jobId1, 'claimed');

      const next = svc.selectNextQueuedJob();
      assert.ok(next);
      assert.equal(next!.job_id, jobId2, 'Should skip claimed job and return next queued');
    });
  });

  // ═══════════════════════════════════════════════════════════════
  // ── Stage 3: requeueFailedJob & updateJobCacheDir ─────────────
  // ═══════════════════════════════════════════════════════════════

  describe('Stage 3: requeueFailedJob', () => {
    /** Helper: create a job and immediately fail it. */
    function createAndFailJob(): string {
      const jobId = svc.createJob(baseSpec(), CREATOR);
      svc.failJob(jobId, 'TEST_FAIL', 'deliberate failure');
      return jobId;
    }

    it('requeueFailedJob succeeds for failed job, status becomes queued', () => {
      const jobId = createAndFailJob();
      assert.equal(svc.getJob(jobId)!.status, 'failed');

      const result = svc.requeueFailedJob(jobId);
      assert.equal(result, true);

      const job = svc.getJob(jobId)!;
      assert.equal(job.status, 'queued');
    });

    it('requeueFailedJob increments retry_count from 0 to 1', () => {
      const jobId = createAndFailJob();
      assert.equal(svc.getJob(jobId)!.retry_count ?? 0, 0);

      svc.requeueFailedJob(jobId);

      const job = svc.getJob(jobId)!;
      assert.equal(job.retry_count, 1);
    });

    it('requeueFailedJob clears error_code and error_message', () => {
      const jobId = createAndFailJob();
      const failedJob = svc.getJob(jobId)!;
      assert.equal(failedJob.error_code, 'TEST_FAIL');
      assert.equal(failedJob.error_message, 'deliberate failure');

      svc.requeueFailedJob(jobId);

      const job = svc.getJob(jobId)!;
      assert.equal(job.error_code, null);
      assert.equal(job.error_message, null);
      assert.equal(job.finished_at, null);
    });

    it('requeueFailedJob returns false when retry_count >= maxRetries', () => {
      const jobId = createAndFailJob();

      // Re-queue 3 times to hit the default limit
      svc.requeueFailedJob(jobId); // retry_count → 1
      svc.failJob(jobId, 'FAIL_2', 'second failure');
      svc.requeueFailedJob(jobId); // retry_count → 2
      svc.failJob(jobId, 'FAIL_3', 'third failure');
      svc.requeueFailedJob(jobId); // retry_count → 3
      svc.failJob(jobId, 'FAIL_4', 'fourth failure');

      // Now at retry_count=3, default maxRetries=3 → should return false
      const result = svc.requeueFailedJob(jobId);
      assert.equal(result, false);

      // Job should still be failed
      assert.equal(svc.getJob(jobId)!.status, 'failed');
    });

    it('requeueFailedJob throws for non-failed job (e.g. queued status)', () => {
      const jobId = svc.createJob(baseSpec(), CREATOR);
      assert.equal(svc.getJob(jobId)!.status, 'queued');

      assert.throws(
        () => svc.requeueFailedJob(jobId),
        (err: Error) => {
          assert.ok(err.message.includes('must be failed'));
          return true;
        },
      );
    });

    it('requeueFailedJob throws for non-existent job', () => {
      assert.throws(
        () => svc.requeueFailedJob('nonexistent-job-id'),
        (err: Error) => {
          assert.ok(err.message.includes('not found'));
          return true;
        },
      );
    });
  });

  describe('Stage 3: updateJobCacheDir', () => {
    it('sets cache_dir on job', () => {
      const jobId = svc.createJob(baseSpec(), CREATOR);
      const cacheDir = '/tmp/efos-tile-cache/test-job-123';

      svc.updateJobCacheDir(jobId, cacheDir);

      const job = svc.getJob(jobId)!;
      assert.equal(job.cache_dir, cacheDir);
    });
  });
});
