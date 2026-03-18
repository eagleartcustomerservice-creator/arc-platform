/**
 * EfosCupsAdapter — test suite (16 tests)
 *
 * Covers:
 *   - assertCupsQueueExists() (3 tests) — dryRun behaviour and logging
 *   - cupsLpSpool()           (4 tests) — dryRun response, logging, arg construction
 *   - cupsGetJobState()       (3 tests) — dryRun returns 'completed', logging, type
 *   - CupsTransportAdapter    (6 tests) — constructor defaults, spool() PDF generation,
 *                                          sha256 format, preflight() delegation
 *
 * All CUPS calls use dryRun: true so no real lp/lpstat commands are executed.
 * Uses in-memory SQLite via migrate() for CupsTransportAdapter tests.
 */

import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

import { migrate } from '../../../../src/db/migrate.js';
import EfosTransportService from '../../src/services/efosTransportService.js';
import {
  assertCupsQueueExists,
  cupsLpSpool,
  cupsGetJobState,
  CupsTransportAdapter,
} from '../../src/services/efosCupsAdapter.js';
import type Database from 'better-sqlite3';
import type { RasterPackage, EfosTransportProfile } from '../../src/types/efosRip.js';

// ── Mock Logger ────────────────────────────────────────────────────

interface LogEntry {
  level: string;
  obj: any;
  msg?: string;
}

function createMockLogger() {
  const calls: LogEntry[] = [];
  const logger = {
    info: (obj: any, msg?: string) => calls.push({ level: 'info', obj, msg }),
    warn: (obj: any, msg?: string) => calls.push({ level: 'warn', obj, msg }),
    error: (obj: any, msg?: string) => calls.push({ level: 'error', obj, msg }),
  };
  return { logger, calls };
}

// ── Small 4x4 RGB8 raster (48 bytes) ──────────────────────────────

const RASTER_W = 4;
const RASTER_H = 4;
const RASTER_BYTES = RASTER_W * RASTER_H * 3; // 48
const RASTER_DPI = 360;

function makeSmallRasterData(): Buffer {
  const buf = Buffer.alloc(RASTER_BYTES);
  for (let i = 0; i < RASTER_BYTES; i++) {
    buf[i] = i % 256;
  }
  return buf;
}

function makeSmallRasterPackage(data: Buffer): RasterPackage {
  const sha256 = crypto.createHash('sha256').update(data).digest('hex');
  return {
    rasterData: data,
    width: RASTER_W,
    height: RASTER_H,
    dpiX: RASTER_DPI,
    dpiY: RASTER_DPI,
    sha256,
    screeningVersion: 'error_diffusion_v1',
    format: 'rgb8' as const,
  };
}

// ── 1. assertCupsQueueExists ──────────────────────────────────────

describe('assertCupsQueueExists', () => {
  it('dryRun mode resolves without error', async () => {
    await assert.doesNotReject(
      assertCupsQueueExists('TestQueue', { dryRun: true }),
    );
  });

  it('dryRun logs the expected queue name', async () => {
    const { logger, calls } = createMockLogger();
    await assertCupsQueueExists('MY_QUEUE_NAME', { dryRun: true, logger });

    assert.ok(calls.length >= 1, 'logger should have been called at least once');
    const infoCall = calls.find((c) => c.level === 'info');
    assert.ok(infoCall, 'should have an info log entry');
    assert.equal(infoCall!.obj.queueName, 'MY_QUEUE_NAME');
    assert.ok(
      typeof infoCall!.msg === 'string' && infoCall!.msg.includes('lpstat'),
      'log message should mention lpstat',
    );
  });

  it('returns void (no throw) in dryRun', async () => {
    const result = await assertCupsQueueExists('AnyQueue', { dryRun: true });
    assert.equal(result, undefined);
  });
});

// ── 2. cupsLpSpool ────────────────────────────────────────────────

describe('cupsLpSpool', () => {
  it('dryRun returns cupsJobId "dry-run-0"', async () => {
    const result = await cupsLpSpool({
      queue: 'TestQueue',
      filePath: '/tmp/test.pdf',
      options: {},
      dryRun: true,
    });
    assert.equal(result.cupsJobId, 'dry-run-0');
  });

  it('dryRun returns descriptive raw message', async () => {
    const result = await cupsLpSpool({
      queue: 'TestQueue',
      filePath: '/tmp/test.pdf',
      options: {},
      dryRun: true,
    });
    assert.ok(typeof result.raw === 'string', 'raw should be a string');
    assert.ok(result.raw.includes('dry-run'), 'raw should mention dry-run');
  });

  it('dryRun logs queue and filePath', async () => {
    const { logger, calls } = createMockLogger();
    await cupsLpSpool({
      queue: 'EPSON_P9570',
      filePath: '/tmp/output.pdf',
      options: { media: 'letter' },
      dryRun: true,
      logger,
    });

    assert.ok(calls.length >= 1, 'logger should have been called');
    const infoCall = calls.find((c) => c.level === 'info');
    assert.ok(infoCall, 'should have an info log entry');
    assert.equal(infoCall!.obj.queue, 'EPSON_P9570');
    assert.equal(infoCall!.obj.filePath, '/tmp/output.pdf');
  });

  it('constructs correct args with job title and options', async () => {
    const { logger, calls } = createMockLogger();
    await cupsLpSpool({
      queue: 'CANON_PRO',
      filePath: '/tmp/art.pdf',
      options: { media: 'A3', quality: 'high' },
      jobTitle: 'EFOS:abc123',
      dryRun: true,
      logger,
    });

    const infoCall = calls.find((c) => c.level === 'info');
    assert.ok(infoCall, 'should have an info log entry');
    const args: string[] = infoCall!.obj.args;
    assert.ok(Array.isArray(args), 'args should be an array');

    // Verify queue destination
    const dIdx = args.indexOf('-d');
    assert.ok(dIdx >= 0, 'args should contain -d');
    assert.equal(args[dIdx + 1], 'CANON_PRO');

    // Verify job title
    const tIdx = args.indexOf('-t');
    assert.ok(tIdx >= 0, 'args should contain -t for job title');
    assert.equal(args[tIdx + 1], 'EFOS:abc123');

    // Verify options are present as -o key=value
    assert.ok(args.includes('-o'), 'args should contain -o for options');
    assert.ok(args.includes('media=A3'), 'args should contain media=A3');
    assert.ok(args.includes('quality=high'), 'args should contain quality=high');

    // Verify filePath is last arg
    assert.equal(args[args.length - 1], '/tmp/art.pdf');
  });
});

// ── 3. cupsGetJobState ────────────────────────────────────────────

describe('cupsGetJobState', () => {
  it('dryRun returns "completed"', async () => {
    const state = await cupsGetJobState('EPSON-42', { dryRun: true });
    assert.equal(state, 'completed');
  });

  it('dryRun logs the cupsJobId', async () => {
    const { logger, calls } = createMockLogger();
    await cupsGetJobState('JOB-999', { dryRun: true, logger });

    assert.ok(calls.length >= 1, 'logger should have been called');
    const infoCall = calls.find((c) => c.level === 'info');
    assert.ok(infoCall, 'should have an info log entry');
    assert.equal(infoCall!.obj.cupsJobId, 'JOB-999');
  });

  it('returns CupsJobState type', async () => {
    const validStates = new Set(['pending', 'processing', 'completed', 'canceled', 'aborted', 'unknown']);
    const state = await cupsGetJobState('DRY-0', { dryRun: true });
    assert.ok(validStates.has(state), `"${state}" should be a valid CupsJobState`);
  });
});

// ── 4. CupsTransportAdapter ───────────────────────────────────────

describe('CupsTransportAdapter', () => {
  let db: Database.Database;
  let transportService: EfosTransportService;
  let tmpDir: string;
  const profileId = 'tp_cups_test_4x4';

  before(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
    transportService = new EfosTransportService(db);

    // Create temp directory for spool output
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cups-adapter-test-'));

    // Insert a small 4x4 transport profile matching our test raster
    // MediaBox in points = pixels * 72 / dpi  →  4 * 72 / 360 = 0.8 pt
    const mediaBoxWidthPt = (RASTER_W * 72) / RASTER_DPI;
    const mediaBoxHeightPt = (RASTER_H * 72) / RASTER_DPI;

    db.prepare(`INSERT INTO efos_transport_profiles (
      transport_profile_id, printer_model, driver, connection, media_key,
      color_management, scaling, dpi_x, dpi_y, raster_format,
      pdf_media_box_width_pt, pdf_media_box_height_pt,
      profile_hash, status
    ) VALUES (?, ?, ?, ?, ?, 'off_no_color_adjustment', 'none_1to1', ?, ?, 'rgb8', ?, ?, ?, 'active')`).run(
      profileId,
      'Test CUPS Printer',
      'cups-test-driver',
      'cups',
      'test-media',
      RASTER_DPI,
      RASTER_DPI,
      mediaBoxWidthPt,
      mediaBoxHeightPt,
      'test-cups-hash-' + crypto.randomBytes(8).toString('hex'),
    );
  });

  after(() => {
    // Clean up temp directory
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      // Non-fatal cleanup failure
    }
    db.close();
  });

  it('constructor defaults dryRun to true in test env', () => {
    // NODE_ENV is 'test' during test runs, so dryRun defaults to true
    const adapter = new CupsTransportAdapter(transportService, { outputDir: tmpDir });
    // We can verify indirectly: spool should not call real lp
    // Accessing private field via type assertion for white-box check
    const adapterAny = adapter as any;
    assert.equal(adapterAny.dryRun, true, 'dryRun should default to true when NODE_ENV=test');
  });

  it('spool() generates a PDF file (check file exists)', async () => {
    const adapter = new CupsTransportAdapter(transportService, {
      dryRun: true,
      outputDir: tmpDir,
    });

    const rasterData = makeSmallRasterData();
    const rasterPkg = makeSmallRasterPackage(rasterData);

    const profile = db.prepare(
      'SELECT * FROM efos_transport_profiles WHERE transport_profile_id = ?',
    ).get(profileId) as EfosTransportProfile;

    const result = await adapter.spool(rasterPkg, profile);

    assert.ok(fs.existsSync(result.spoolPath), 'PDF file should exist at spoolPath');
    const stat = fs.statSync(result.spoolPath);
    assert.ok(stat.size > 0, 'PDF file should have non-zero size');
  });

  it('spool() returns spoolPath and sha256', async () => {
    const adapter = new CupsTransportAdapter(transportService, {
      dryRun: true,
      outputDir: tmpDir,
    });

    const rasterData = makeSmallRasterData();
    const rasterPkg = makeSmallRasterPackage(rasterData);

    const profile = db.prepare(
      'SELECT * FROM efos_transport_profiles WHERE transport_profile_id = ?',
    ).get(profileId) as EfosTransportProfile;

    const result = await adapter.spool(rasterPkg, profile);

    assert.ok(typeof result.spoolPath === 'string', 'spoolPath should be a string');
    assert.ok(result.spoolPath.endsWith('.print.pdf'), 'spoolPath should end with .print.pdf');
    assert.ok(typeof result.sha256 === 'string', 'sha256 should be a string');
    assert.ok(result.sha256.length > 0, 'sha256 should be non-empty');
  });

  it('spool() sha256 is 64-char hex', async () => {
    const adapter = new CupsTransportAdapter(transportService, {
      dryRun: true,
      outputDir: tmpDir,
    });

    const rasterData = makeSmallRasterData();
    const rasterPkg = makeSmallRasterPackage(rasterData);

    const profile = db.prepare(
      'SELECT * FROM efos_transport_profiles WHERE transport_profile_id = ?',
    ).get(profileId) as EfosTransportProfile;

    const result = await adapter.spool(rasterPkg, profile);

    assert.equal(result.sha256.length, 64, 'sha256 should be 64 characters');
    assert.match(result.sha256, /^[0-9a-f]{64}$/, 'sha256 should be lowercase hex');
  });

  it('preflight() delegates to transportService.runPreflight()', () => {
    const { logger } = createMockLogger();
    const adapter = new CupsTransportAdapter(transportService, {
      dryRun: true,
      outputDir: tmpDir,
      logger,
    });

    const rasterData = makeSmallRasterData();
    const rasterPkg = makeSmallRasterPackage(rasterData);

    const profile = db.prepare(
      'SELECT * FROM efos_transport_profiles WHERE transport_profile_id = ?',
    ).get(profileId) as EfosTransportProfile;

    // Call preflight through the adapter
    const adapterResult = adapter.preflight(rasterPkg, profile);

    // Call runPreflight directly on the service for comparison
    const directResult = transportService.runPreflight(rasterPkg, profile);

    // Both should produce identical gate results
    assert.equal(adapterResult.passed, directResult.passed);
    assert.equal(adapterResult.gates.length, directResult.gates.length);
    for (let i = 0; i < adapterResult.gates.length; i++) {
      assert.equal(adapterResult.gates[i].gate, directResult.gates[i].gate);
      assert.equal(adapterResult.gates[i].passed, directResult.gates[i].passed);
    }
  });

  it('preflight() returns PreflightResult with gates array', () => {
    const adapter = new CupsTransportAdapter(transportService, {
      dryRun: true,
      outputDir: tmpDir,
    });

    const rasterData = makeSmallRasterData();
    const rasterPkg = makeSmallRasterPackage(rasterData);

    const profile = db.prepare(
      'SELECT * FROM efos_transport_profiles WHERE transport_profile_id = ?',
    ).get(profileId) as EfosTransportProfile;

    const result = adapter.preflight(rasterPkg, profile);

    assert.ok(typeof result.passed === 'boolean', 'passed should be a boolean');
    assert.ok(Array.isArray(result.gates), 'gates should be an array');
    assert.ok(result.gates.length >= 6, 'should have at least 6 preflight gates');

    // Each gate should have the required shape
    for (const gate of result.gates) {
      assert.ok(typeof gate.gate === 'string', 'gate.gate should be a string');
      assert.ok(typeof gate.passed === 'boolean', 'gate.passed should be a boolean');
      assert.ok(typeof gate.expected === 'string', 'gate.expected should be a string');
      assert.ok(typeof gate.actual === 'string', 'gate.actual should be a string');
    }
  });
});
