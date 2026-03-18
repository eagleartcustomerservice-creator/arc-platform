/**
 * EFOS RIP Pipeline Tests
 *
 * Tests for all FEP stub pipeline stages and the RipOrchestrator.
 * Covers: TiffDecoderStub, DefaultGeometryEngine, IdentityColorTransform,
 * ErrorDiffusionV1, PlanarPacker, CupsTransportAdapterStub, RipOrchestrator.
 */

import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { migrate } from '../../../../src/db/migrate.js';
import EfosRipService from '../../src/services/efosRipService.js';
import EfosTransportService from '../../src/services/efosTransportService.js';
import {
  TiffDecoderStub,
  DefaultGeometryEngine,
  IdentityColorTransform,
  ErrorDiffusionV1,
  PlanarPacker,
  CupsTransportAdapterStub,
  RipOrchestrator,
  createFepPipeline,
  createStage2Pipeline,
  createStage3Pipeline,
} from '../../src/services/efosRipPipeline.js';

let db: InstanceType<typeof Database>;
let ripService: EfosRipService;
let transportService: EfosTransportService;
let tmpDir: string;
let testSourceFile: string;
let testImageData: Buffer;

// Create a 10x10 RGB8 test image with header
const testWidth = 10;
const testHeight = 10;
const header = Buffer.alloc(16);
header.writeUInt32LE(testWidth, 0);
header.writeUInt32LE(testHeight, 4);
header.writeUInt32LE(3, 8);   // channels
header.writeUInt32LE(8, 12);  // bitDepth
const pixels = Buffer.alloc(testWidth * testHeight * 3);
// Fill with a gradient pattern for determinism testing
for (let i = 0; i < pixels.length; i++) {
  pixels[i] = i % 256;
}
testImageData = Buffer.concat([header, pixels]);

before(() => {
  db = migrate() as InstanceType<typeof Database>;
  db.pragma('foreign_keys = OFF');
  ripService = new EfosRipService(db);
  transportService = new EfosTransportService(db);

  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'efos-rip-pipeline-test-'));
  testSourceFile = path.join(tmpDir, 'test-image.rgb8');
  fs.writeFileSync(testSourceFile, testImageData);

  // Insert a test transport profile for orchestrator tests
  // For a 10x10 image at 360dpi, MediaBox = 10 * 72/360 = 2pt x 2pt
  db.prepare(`INSERT INTO efos_transport_profiles (
    transport_profile_id, printer_model, driver, connection, media_key,
    color_management, scaling, dpi_x, dpi_y, raster_format,
    pdf_media_box_width_pt, pdf_media_box_height_pt,
    lp_options_json, profile_hash, status
  ) VALUES (?, ?, ?, ?, ?, 'off_no_color_adjustment', 'none_1to1', 360, 360, 'rgb8', 2.0, 2.0, '{"test":"true"}', 'test-pipe-hash', 'active')`).run(
    'tp-pipeline-test', 'Test Printer', 'test-driver', 'cups', 'test-media',
  );
});

after(() => {
  // Clean up temp directory
  if (tmpDir && fs.existsSync(tmpDir)) {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
  // Clean up efos-spool directory if created
  const spoolDir = path.join(process.cwd(), 'efos-spool', 'tp-pipeline-test');
  if (fs.existsSync(spoolDir)) {
    fs.rmSync(spoolDir, { recursive: true, force: true });
  }
  db?.close();
});

beforeEach(() => {
  db.prepare('DELETE FROM efos_print_job_events').run();
  db.prepare('DELETE FROM efos_artifacts').run();
  db.prepare('DELETE FROM efos_print_jobs').run();
  // Recreate test source file in case a test deleted it
  fs.writeFileSync(testSourceFile, testImageData);
});

// ── TiffDecoderStub ─────────────────────────────────────────────

describe('TiffDecoderStub', () => {
  it('decode() with header returns correct width, height, channels, bitDepth', async () => {
    const decoder = new TiffDecoderStub();
    const decoded = await decoder.decode(testImageData);

    assert.equal(decoded.width, testWidth);
    assert.equal(decoded.height, testHeight);
    assert.equal(decoded.channels, 3);
    assert.equal(decoded.bitDepth, 8);
    assert.equal(decoded.format, 'raw');
    assert.equal(decoded.pixels.length, testWidth * testHeight * 3);
    // Verify pixel data matches the gradient pattern after header
    assert.equal(decoded.pixels[0], 0);
    assert.equal(decoded.pixels[1], 1);
    assert.equal(decoded.pixels[2], 2);
  });

  it('supportedFormats() returns [tiff, raw]', () => {
    const decoder = new TiffDecoderStub();
    const formats = decoder.supportedFormats();
    assert.deepEqual(formats, ['tiff', 'raw']);
  });
});

// ── DefaultGeometryEngine ───────────────────────────────────────

describe('DefaultGeometryEngine', () => {
  it('computeRenderPlan returns correct output dimensions and tile grid', async () => {
    const decoder = new TiffDecoderStub();
    const decoded = await decoder.decode(testImageData);

    const engine = new DefaultGeometryEngine();
    const plan = engine.computeRenderPlan(decoded, {
      dpiX: 360,
      dpiY: 360,
      tileSize: 512,
    });

    // FEP: output dimensions = input dimensions
    assert.equal(plan.outputWidthPx, testWidth);
    assert.equal(plan.outputHeightPx, testHeight);
    assert.equal(plan.targetDpiX, 360);
    assert.equal(plan.targetDpiY, 360);
    assert.equal(plan.tileSize, 512);
    assert.equal(plan.scaleFactor, 1.0);
    // 10x10 image with 512 tile size => 1 tile
    assert.equal(plan.tiles.length, 1);
    assert.deepEqual(plan.tiles[0], { x: 0, y: 0, w: 10, h: 10 });
  });

  it('computeRenderPlan with larger image computes multiple tiles', async () => {
    // Create a 1024x512 image
    const bigWidth = 1024;
    const bigHeight = 512;
    const bigHeader = Buffer.alloc(16);
    bigHeader.writeUInt32LE(bigWidth, 0);
    bigHeader.writeUInt32LE(bigHeight, 4);
    bigHeader.writeUInt32LE(3, 8);
    bigHeader.writeUInt32LE(8, 12);
    const bigPixels = Buffer.alloc(bigWidth * bigHeight * 3);
    const bigImageData = Buffer.concat([bigHeader, bigPixels]);

    const decoder = new TiffDecoderStub();
    const decoded = await decoder.decode(bigImageData);

    const engine = new DefaultGeometryEngine();
    const plan = engine.computeRenderPlan(decoded, {
      dpiX: 360,
      dpiY: 360,
      tileSize: 512,
    });

    // 1024 / 512 = 2 tilesX, 512 / 512 = 1 tilesY => 2 tiles
    assert.equal(plan.tiles.length, 2);
    assert.equal(plan.outputWidthPx, 1024);
    assert.equal(plan.outputHeightPx, 512);
    assert.deepEqual(plan.tiles[0], { x: 0, y: 0, w: 512, h: 512 });
    assert.deepEqual(plan.tiles[1], { x: 512, y: 0, w: 512, h: 512 });
  });

  it('resample returns pass-through when dimensions match', async () => {
    const decoder = new TiffDecoderStub();
    const decoded = await decoder.decode(testImageData);

    const engine = new DefaultGeometryEngine();
    const plan = engine.computeRenderPlan(decoded, {
      dpiX: 360,
      dpiY: 360,
      tileSize: 512,
    });

    const resampled = await engine.resample(decoded, plan);

    // Pass-through: output = input pixels (same dimensions)
    assert.equal(resampled.length, decoded.pixels.length);
    assert.ok(Buffer.compare(resampled, decoded.pixels) === 0,
      'Resampled buffer should equal input pixels when dimensions match');
  });
});

// ── IdentityColorTransform ──────────────────────────────────────

describe('IdentityColorTransform', () => {
  it('transform returns Buffer equal to input', async () => {
    const transform = new IdentityColorTransform();
    const input = Buffer.from([10, 20, 30, 40, 50, 60]);

    const result = await transform.transform(input, 2, 1, 3);

    assert.equal(result.length, input.length);
    assert.ok(Buffer.compare(result, input) === 0,
      'Identity transform should return identical buffer');
    // Verify it is a copy, not the same reference
    assert.notEqual(result, input);
  });
});

// ── ErrorDiffusionV1 ────────────────────────────────────────────

describe('ErrorDiffusionV1', () => {
  it('screen returns deterministic output (same input twice = same output)', async () => {
    const screening = new ErrorDiffusionV1();
    const input = Buffer.from(pixels); // Use the gradient pattern

    const result1 = await screening.screen(input, testWidth, testHeight, 'error_diffusion_v1');
    const result2 = await screening.screen(input, testWidth, testHeight, 'error_diffusion_v1');

    assert.ok(Buffer.compare(result1, result2) === 0,
      'Deterministic screening: same input must produce identical output');
  });

  it('version() returns error_diffusion_v1', () => {
    const screening = new ErrorDiffusionV1();
    assert.equal(screening.version(), 'error_diffusion_v1');
  });

  it('output has same length as input', async () => {
    const screening = new ErrorDiffusionV1();
    const input = Buffer.from(pixels);

    const result = await screening.screen(input, testWidth, testHeight, 'error_diffusion_v1');
    assert.equal(result.length, input.length);
  });
});

// ── PlanarPacker ────────────────────────────────────────────────

describe('PlanarPacker', () => {
  it('pack produces valid RasterPackage with correct fields', async () => {
    const packer = new PlanarPacker();
    const screenedPixels = Buffer.from(pixels);

    const pkg = await packer.pack(screenedPixels, testWidth, testHeight, 360, 360);

    assert.equal(pkg.width, testWidth);
    assert.equal(pkg.height, testHeight);
    assert.equal(pkg.dpiX, 360);
    assert.equal(pkg.dpiY, 360);
    assert.equal(pkg.format, 'rgb8');
    assert.equal(pkg.screeningVersion, 'error_diffusion_v1');
    assert.equal(pkg.rasterData.length, screenedPixels.length);
    assert.ok(Buffer.compare(pkg.rasterData, screenedPixels) === 0,
      'rasterData should match the screened pixels input');
  });

  it('sha256 is computed (non-empty hex string)', async () => {
    const packer = new PlanarPacker();
    const screenedPixels = Buffer.from(pixels);

    const pkg = await packer.pack(screenedPixels, testWidth, testHeight, 360, 360);

    assert.ok(typeof pkg.sha256 === 'string');
    assert.ok(pkg.sha256.length === 64, 'SHA-256 hex digest should be 64 characters');
    assert.ok(/^[0-9a-f]{64}$/.test(pkg.sha256), 'SHA-256 should be lowercase hex');
  });
});

// ── CupsTransportAdapterStub ────────────────────────────────────

describe('CupsTransportAdapterStub', () => {
  it('spool writes a file to disk and returns path + sha256', async () => {
    const adapter = new CupsTransportAdapterStub(transportService);
    const profile = transportService.getProfile('tp-pipeline-test')!;
    assert.ok(profile, 'Transport profile should exist');

    const rasterPkg = {
      rasterData: Buffer.from(pixels),
      width: testWidth,
      height: testHeight,
      dpiX: 360,
      dpiY: 360,
      sha256: 'abcdef1234567890abcdef1234567890abcdef1234567890abcdef1234567890',
      screeningVersion: 'error_diffusion_v1',
      format: 'rgb8' as const,
    };

    const result = await adapter.spool(rasterPkg, profile);

    assert.ok(typeof result.spoolPath === 'string');
    assert.ok(result.spoolPath.length > 0);
    assert.ok(fs.existsSync(result.spoolPath), 'Spooled file should exist on disk');
    assert.ok(typeof result.sha256 === 'string');
    assert.ok(/^[0-9a-f]{64}$/.test(result.sha256), 'SHA-256 should be lowercase hex');

    // Verify the written file content matches the raster data
    const written = fs.readFileSync(result.spoolPath);
    assert.ok(Buffer.compare(written, rasterPkg.rasterData) === 0,
      'Written file should contain exact raster data');
  });

  it('preflight delegates to transportService.runPreflight (check result structure)', () => {
    const adapter = new CupsTransportAdapterStub(transportService);
    const profile = transportService.getProfile('tp-pipeline-test')!;
    assert.ok(profile, 'Transport profile should exist');

    const rasterPkg = {
      rasterData: Buffer.from(pixels),
      width: testWidth,
      height: testHeight,
      dpiX: 360,
      dpiY: 360,
      sha256: 'abcdef1234567890abcdef1234567890abcdef1234567890abcdef1234567890',
      screeningVersion: 'error_diffusion_v1',
      format: 'rgb8' as const,
    };

    const result = adapter.preflight(rasterPkg, profile);

    assert.ok(typeof result.passed === 'boolean');
    assert.ok(Array.isArray(result.gates));
    // Should have exactly 6 gates from the transport service preflight
    assert.equal(result.gates.length, 6);
    // Verify gate names
    const gateNames = result.gates.map((g: { gate: string }) => g.gate);
    assert.ok(gateNames.includes('dpi_allowed'));
    assert.ok(gateNames.includes('geometry_match'));
    assert.ok(gateNames.includes('scaling_policy'));
    assert.ok(gateNames.includes('driver_attestation'));
    assert.ok(gateNames.includes('lp_options_valid'));
    assert.ok(gateNames.includes('pdf_page_size'));
  });
});

// ── RipOrchestrator ─────────────────────────────────────────────

describe('RipOrchestrator', () => {
  function createOrchestrator(): RipOrchestrator {
    return createFepPipeline(ripService, transportService);
  }

  function createAndClaimJob(): string {
    const jobId = ripService.createJob({
      sourceFilePath: testSourceFile,
      dpiX: 360,
      dpiY: 360,
      tileSize: 512,
      transportProfileId: 'tp-pipeline-test',
      engineBuildId: 'fep-test-build-001',
    }, 'test-user');

    const claimed = ripService.claimNextJob('test-worker');
    assert.ok(claimed, 'Job should be claimable');
    assert.equal(claimed!.job_id, jobId);
    return jobId;
  }

  it('full pipeline success: create job -> claim -> processJob -> job status is completed', async () => {
    const orchestrator = createOrchestrator();
    const jobId = createAndClaimJob();

    const result = await orchestrator.processJob(jobId);

    assert.equal(result.success, true);
    assert.ok(typeof result.jobHash === 'string');
    assert.ok(typeof result.rasterSha256 === 'string');
    assert.equal(result.error, undefined);

    const job = ripService.getJob(jobId)!;
    assert.equal(job.status, 'completed');
    assert.ok(job.finished_at !== null, 'finished_at should be set');
  });

  it('events are logged for each stage', async () => {
    const orchestrator = createOrchestrator();
    const jobId = createAndClaimJob();

    await orchestrator.processJob(jobId);

    const events = ripService.getJobEvents(jobId);
    assert.ok(events.length > 0, 'Should have logged events');

    // Extract distinct stages
    const stages = events.map((e: { stage: string }) => e.stage);
    const uniqueStages = [...new Set(stages)];

    // Expected stages: decode, geometry, pcs_transform, screening, pack, preflight, spool, complete
    assert.ok(uniqueStages.includes('decode'), 'Should have decode events');
    assert.ok(uniqueStages.includes('geometry'), 'Should have geometry events');
    assert.ok(uniqueStages.includes('pcs_transform'), 'Should have pcs_transform events');
    assert.ok(uniqueStages.includes('screening'), 'Should have screening events');
    assert.ok(uniqueStages.includes('pack'), 'Should have pack events');
    assert.ok(uniqueStages.includes('spool'), 'Should have spool events');
    assert.ok(uniqueStages.includes('complete'), 'Should have complete events');

    // Each pipeline stage should have started + completed events
    const decodeEvents = events.filter((e: { stage: string }) => e.stage === 'decode');
    const startedDecode = decodeEvents.find((e: { status: string }) => e.status === 'started');
    const completedDecode = decodeEvents.find((e: { status: string }) => e.status === 'completed');
    assert.ok(startedDecode, 'Decode should have a started event');
    assert.ok(completedDecode, 'Decode should have a completed event');
  });

  it('artifacts are registered (raster_package at minimum)', async () => {
    const orchestrator = createOrchestrator();
    const jobId = createAndClaimJob();

    await orchestrator.processJob(jobId);

    const artifacts = ripService.getJobArtifacts(jobId);
    assert.ok(artifacts.length >= 1, 'Should have at least 1 artifact');

    const rasterArtifact = artifacts.find(
      (a: { artifact_type: string }) => a.artifact_type === 'raster_package',
    );
    assert.ok(rasterArtifact, 'Should have a raster_package artifact');
    assert.ok(rasterArtifact!.sha256, 'raster_package artifact should have sha256');
    assert.ok((rasterArtifact!.size_bytes ?? 0) > 0, 'raster_package artifact should have size_bytes');
  });

  it('job_hash and raster_sha256 are set on completed job', async () => {
    const orchestrator = createOrchestrator();
    const jobId = createAndClaimJob();

    const result = await orchestrator.processJob(jobId);

    const job = ripService.getJob(jobId)!;
    assert.ok(job.job_hash !== null, 'job_hash should be set');
    assert.ok(job.raster_sha256 !== null, 'raster_sha256 should be set');
    assert.equal(job.job_hash, result.jobHash);
    assert.equal(job.raster_sha256, result.rasterSha256);
    // Verify they are valid SHA-256 hex strings
    assert.ok(/^[0-9a-f]{64}$/.test(job.job_hash!), 'job_hash should be 64-char hex');
    assert.ok(/^[0-9a-f]{64}$/.test(job.raster_sha256!), 'raster_sha256 should be 64-char hex');
  });

  it('determinism: process same source file twice -> same raster_sha256', async () => {
    // First run
    const orchestrator1 = createOrchestrator();
    const jobId1 = createAndClaimJob();
    const result1 = await orchestrator1.processJob(jobId1);

    // Clean tables for second run (but keep transport profile)
    db.prepare('DELETE FROM efos_print_job_events').run();
    db.prepare('DELETE FROM efos_artifacts').run();
    db.prepare('DELETE FROM efos_print_jobs').run();

    // Second run with same source file
    const orchestrator2 = createOrchestrator();
    const jobId2 = createAndClaimJob();
    const result2 = await orchestrator2.processJob(jobId2);

    assert.equal(result1.success, true);
    assert.equal(result2.success, true);
    assert.equal(result1.rasterSha256, result2.rasterSha256,
      'Determinism guarantee: same input must produce same raster_sha256');
  });

  it('decode failure (missing source file) -> job status failed', async () => {
    // Create a job pointing to a nonexistent file
    const missingFile = path.join(tmpDir, 'does-not-exist.rgb8');
    const jobId = ripService.createJob({
      sourceFilePath: missingFile,
      dpiX: 360,
      dpiY: 360,
      tileSize: 512,
      transportProfileId: 'tp-pipeline-test',
      engineBuildId: 'fep-test-build-001',
    }, 'test-user');

    const claimed = ripService.claimNextJob('test-worker');
    assert.ok(claimed);

    const orchestrator = createOrchestrator();
    const result = await orchestrator.processJob(jobId);

    assert.equal(result.success, false);
    assert.ok(result.error, 'Should have an error message');
    assert.equal(result.errorCode, 'DECODE_FILE_NOT_FOUND');

    const job = ripService.getJob(jobId)!;
    assert.equal(job.status, 'failed');
    assert.ok(job.error_code !== null);
    assert.ok(job.error_message !== null);
  });

  it('processing unclaimed job returns error', async () => {
    // Create a job but do NOT claim it (stays in queued status)
    const jobId = ripService.createJob({
      sourceFilePath: testSourceFile,
      dpiX: 360,
      dpiY: 360,
      tileSize: 512,
      transportProfileId: 'tp-pipeline-test',
      engineBuildId: 'fep-test-build-001',
    }, 'test-user');

    const orchestrator = createOrchestrator();
    const result = await orchestrator.processJob(jobId);

    assert.equal(result.success, false);
    assert.equal(result.errorCode, 'INVALID_STATUS');
    assert.ok(result.error!.includes('claimed'), 'Error should mention claimed status requirement');

    // Job should still be in queued status (not modified)
    const job = ripService.getJob(jobId)!;
    assert.equal(job.status, 'queued');
  });
});

// ═══════════════════════════════════════════════════════════════
// ── Stage 2: createStage2Pipeline & processJobTileStream ──────
// ═══════════════════════════════════════════════════════════════

describe('Stage 2 Pipeline', () => {
  it('createStage2Pipeline returns a RipOrchestrator instance', () => {
    const orchestrator = createStage2Pipeline(ripService, transportService, undefined, { dryRun: true });
    assert.ok(orchestrator instanceof RipOrchestrator);
  });

  it('createStage2Pipeline with dryRun processes a job end-to-end', async () => {
    // Clean tables first
    db.exec('DELETE FROM efos_print_job_events');
    db.exec('DELETE FROM efos_artifacts');
    db.exec('DELETE FROM efos_print_jobs');

    const jobId = ripService.createJob({
      sourceFilePath: testSourceFile,
      dpiX: 360,
      dpiY: 360,
      tileSize: 512,
      transportProfileId: 'tp-pipeline-test',
      engineBuildId: 'stage2-test-build-001',
    }, 'test-user');

    ripService.claimNextJob('stage2-worker');

    const orchestrator = createStage2Pipeline(ripService, transportService, undefined, {
      dryRun: true,
      outputDir: tmpDir,
    });

    const result = await orchestrator.processJob(jobId);
    assert.equal(result.success, true);
    assert.ok(result.jobHash, 'Should have a job hash');
    assert.ok(result.rasterSha256, 'Should have a raster sha256');

    const job = ripService.getJob(jobId)!;
    assert.equal(job.status, 'completed');
  });

  it('processJobTileStream completes with tile-stream transport', async () => {
    db.exec('DELETE FROM efos_print_job_events');
    db.exec('DELETE FROM efos_artifacts');
    db.exec('DELETE FROM efos_print_jobs');

    const jobId = ripService.createJob({
      sourceFilePath: testSourceFile,
      dpiX: 360,
      dpiY: 360,
      tileSize: 512,
      transportProfileId: 'tp-pipeline-test',
      engineBuildId: 'tile-stream-test-001',
    }, 'test-user');

    ripService.claimNextJob('tile-worker');

    const orchestrator = createStage2Pipeline(ripService, transportService, undefined, {
      dryRun: true,
      outputDir: tmpDir,
    });

    const result = await orchestrator.processJobTileStream(jobId);
    assert.equal(result.success, true);
    assert.ok(result.jobHash, 'Should have a job hash');
    assert.ok(result.rasterSha256, 'Should have a raster sha256');

    const job = ripService.getJob(jobId)!;
    assert.equal(job.status, 'completed');
    assert.ok(job.raster_manifest_json, 'Should have raster manifest stored');
    assert.ok(job.pdf_path, 'Should have PDF path stored');
  });

  it('processJobTileStream produces a valid manifest', async () => {
    db.exec('DELETE FROM efos_print_job_events');
    db.exec('DELETE FROM efos_artifacts');
    db.exec('DELETE FROM efos_print_jobs');

    const jobId = ripService.createJob({
      sourceFilePath: testSourceFile,
      dpiX: 360,
      dpiY: 360,
      tileSize: 512,
      transportProfileId: 'tp-pipeline-test',
      engineBuildId: 'manifest-test-001',
    }, 'test-user');

    ripService.claimNextJob('manifest-worker');

    const orchestrator = createStage2Pipeline(ripService, transportService, undefined, {
      dryRun: true,
      outputDir: tmpDir,
    });

    const result = await orchestrator.processJobTileStream(jobId);
    assert.equal(result.success, true);

    const job = ripService.getJob(jobId)!;
    const manifest = JSON.parse(job.raster_manifest_json!);

    assert.equal(manifest.schema_version, '1.0.0');
    assert.equal(manifest.format, 'rgb8_interleaved');
    assert.equal(manifest.tile_order, 'row_major_ty_tx');
    assert.ok(Array.isArray(manifest.tile_hashes_sha256));
    assert.ok(manifest.tile_hashes_sha256.length > 0);
    assert.ok(/^[0-9a-f]{64}$/.test(manifest.raw_raster_sha256), 'raw_raster_sha256 should be valid hex');
  });

  it('tile-stream determinism: same input produces same rasterSha256', async () => {
    const results: string[] = [];

    for (let i = 0; i < 2; i++) {
      db.exec('DELETE FROM efos_print_job_events');
      db.exec('DELETE FROM efos_artifacts');
      db.exec('DELETE FROM efos_print_jobs');

      const jobId = ripService.createJob({
        sourceFilePath: testSourceFile,
        dpiX: 360,
        dpiY: 360,
        tileSize: 512,
        transportProfileId: 'tp-pipeline-test',
        engineBuildId: 'determinism-test-001',
      }, 'test-user');

      ripService.claimNextJob('determinism-worker');

      const orchestrator = createStage2Pipeline(ripService, transportService, undefined, {
        dryRun: true,
        outputDir: tmpDir,
      });

      const result = await orchestrator.processJobTileStream(jobId);
      assert.equal(result.success, true);
      results.push(result.rasterSha256!);
    }

    assert.equal(results[0], results[1], 'Same input should produce same rasterSha256');
  });

  it('processJobTileStream without tile transport returns error', async () => {
    db.exec('DELETE FROM efos_print_job_events');
    db.exec('DELETE FROM efos_artifacts');
    db.exec('DELETE FROM efos_print_jobs');

    const jobId = ripService.createJob({
      sourceFilePath: testSourceFile,
      dpiX: 360,
      dpiY: 360,
      tileSize: 512,
      transportProfileId: 'tp-pipeline-test',
      engineBuildId: 'no-tile-test-001',
    }, 'test-user');

    ripService.claimNextJob('no-tile-worker');

    // FEP pipeline has no tileStreamTransport
    const orchestrator = createFepPipeline(ripService, transportService);
    const result = await orchestrator.processJobTileStream(jobId);

    assert.equal(result.success, false);
    assert.equal(result.errorCode, 'NO_TILE_TRANSPORT');
  });
});

// ═══════════════════════════════════════════════════════════════
// ── Stage 3: createStage3Pipeline & processJobCachedTileStream ─
// ═══════════════════════════════════════════════════════════════

describe('Stage 3 Cached Pipeline', () => {
  let cacheDir: string;

  before(() => {
    cacheDir = path.join(tmpDir, 'tile-cache');
    fs.mkdirSync(cacheDir, { recursive: true });
  });

  function cleanJobTables(): void {
    db.exec('DELETE FROM efos_print_job_events');
    db.exec('DELETE FROM efos_artifacts');
    db.exec('DELETE FROM efos_job_tile_checkpoint');
    db.exec('DELETE FROM efos_job_tiles');
    db.exec('DELETE FROM efos_print_jobs');
  }

  function createAndClaimJobForStage3(): string {
    const jobId = ripService.createJob({
      sourceFilePath: testSourceFile,
      dpiX: 360,
      dpiY: 360,
      tileSize: 512,
      transportProfileId: 'tp-pipeline-test',
      engineBuildId: 'stage3-test-build-001',
    }, 'test-user');

    const claimed = ripService.claimNextJob('stage3-worker');
    assert.ok(claimed, 'Job should be claimable');
    assert.equal(claimed!.job_id, jobId);
    return jobId;
  }

  it('createStage3Pipeline returns a RipOrchestrator', () => {
    const orchestrator = createStage3Pipeline(db, ripService, transportService, undefined, {
      dryRun: true,
      outputDir: tmpDir,
      cacheBaseDir: cacheDir,
    });
    assert.ok(orchestrator instanceof RipOrchestrator);
  });

  it('processJobCachedTileStream completes successfully for a valid job', async () => {
    cleanJobTables();
    const jobId = createAndClaimJobForStage3();

    const orchestrator = createStage3Pipeline(db, ripService, transportService, undefined, {
      dryRun: true,
      outputDir: tmpDir,
      cacheBaseDir: cacheDir,
    });

    const result = await orchestrator.processJobCachedTileStream(jobId);
    assert.equal(result.success, true);
    assert.ok(result.jobHash, 'Should have a job hash');
    assert.ok(result.rasterSha256, 'Should have a raster sha256');
  });

  it('processJobCachedTileStream: job status is completed after success', async () => {
    cleanJobTables();
    const jobId = createAndClaimJobForStage3();

    const orchestrator = createStage3Pipeline(db, ripService, transportService, undefined, {
      dryRun: true,
      outputDir: tmpDir,
      cacheBaseDir: cacheDir,
    });

    await orchestrator.processJobCachedTileStream(jobId);

    const job = ripService.getJob(jobId)!;
    assert.equal(job.status, 'completed');
    assert.ok(job.finished_at !== null, 'finished_at should be set');
  });

  it('processJobCachedTileStream: raster_manifest_json is set', async () => {
    cleanJobTables();
    const jobId = createAndClaimJobForStage3();

    const orchestrator = createStage3Pipeline(db, ripService, transportService, undefined, {
      dryRun: true,
      outputDir: tmpDir,
      cacheBaseDir: cacheDir,
    });

    await orchestrator.processJobCachedTileStream(jobId);

    const job = ripService.getJob(jobId)!;
    assert.ok(job.raster_manifest_json, 'raster_manifest_json should be set');
    const manifest = JSON.parse(job.raster_manifest_json!);
    assert.equal(manifest.schema_version, '1.0.0');
    assert.ok(Array.isArray(manifest.tile_hashes_sha256));
  });

  it('processJobCachedTileStream: pdf_path points to a real file', async () => {
    cleanJobTables();
    const jobId = createAndClaimJobForStage3();

    const orchestrator = createStage3Pipeline(db, ripService, transportService, undefined, {
      dryRun: true,
      outputDir: tmpDir,
      cacheBaseDir: cacheDir,
    });

    await orchestrator.processJobCachedTileStream(jobId);

    const job = ripService.getJob(jobId)!;
    assert.ok(job.pdf_path, 'pdf_path should be set');
    assert.ok(fs.existsSync(job.pdf_path!), 'PDF file should exist on disk');
  });

  it('processJobCachedTileStream: cache_dir is set on job', async () => {
    cleanJobTables();
    const jobId = createAndClaimJobForStage3();

    const orchestrator = createStage3Pipeline(db, ripService, transportService, undefined, {
      dryRun: true,
      outputDir: tmpDir,
      cacheBaseDir: cacheDir,
    });

    await orchestrator.processJobCachedTileStream(jobId);

    const job = ripService.getJob(jobId)!;
    assert.ok(job.cache_dir, 'cache_dir should be set');
    assert.ok(job.cache_dir!.startsWith(cacheDir) || job.cache_dir!.includes(jobId),
      'cache_dir should be within cacheBaseDir or contain the job ID');
  });

  it('processJobCachedTileStream: tile cache row(s) exist in DB', async () => {
    cleanJobTables();
    const jobId = createAndClaimJobForStage3();

    const orchestrator = createStage3Pipeline(db, ripService, transportService, undefined, {
      dryRun: true,
      outputDir: tmpDir,
      cacheBaseDir: cacheDir,
    });

    await orchestrator.processJobCachedTileStream(jobId);

    // Check that the efos_job_tiles table has entries for this job
    const rows = db.prepare(
      'SELECT COUNT(*) as cnt FROM efos_job_tiles WHERE job_id = ?',
    ).get(jobId) as { cnt: number };
    assert.ok(rows.cnt > 0, 'Should have at least one tile cache entry');
  });

  it('processJobCachedTileStream: fails for missing source file (DECODE_FILE_NOT_FOUND)', async () => {
    cleanJobTables();

    const missingFile = path.join(tmpDir, 'stage3-does-not-exist.rgb8');
    const jobId = ripService.createJob({
      sourceFilePath: missingFile,
      dpiX: 360,
      dpiY: 360,
      tileSize: 512,
      transportProfileId: 'tp-pipeline-test',
      engineBuildId: 'stage3-missing-file-001',
    }, 'test-user');

    ripService.claimNextJob('stage3-worker');

    const orchestrator = createStage3Pipeline(db, ripService, transportService, undefined, {
      dryRun: true,
      outputDir: tmpDir,
      cacheBaseDir: cacheDir,
    });

    const result = await orchestrator.processJobCachedTileStream(jobId);
    assert.equal(result.success, false);
    assert.equal(result.errorCode, 'DECODE_FILE_NOT_FOUND');

    const job = ripService.getJob(jobId)!;
    assert.equal(job.status, 'failed');
  });
});
