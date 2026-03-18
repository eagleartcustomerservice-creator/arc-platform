import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { migrate } from '../../../../src/db/migrate.js';
import { EagleDispatchExecutorWorker } from '../../src/jobs/eagleDispatchExecutor.js';
import { EagleEfosService } from '../../src/services/eagleEfos.js';

const silentLogger = {
  info: () => {},
  warn: () => {},
  error: () => {},
};

function createDispatchFixture(prefix: string): {
  root: string;
  queue_path: string;
  spool_uri: string;
  spool_hash: string;
  rip_log_uri: string;
  rip_log_hash: string;
} {
  const root = mkdtempSync(path.join(os.tmpdir(), `${prefix}-`));
  const queuePath = path.join(root, 'dispatch-queue');
  const spoolDir = path.join(root, 'spool');
  const logsDir = path.join(root, 'rip-logs');
  mkdirSync(queuePath, { recursive: true });
  mkdirSync(spoolDir, { recursive: true });
  mkdirSync(logsDir, { recursive: true });

  const spoolPath = path.join(spoolDir, `${prefix}.prn`);
  const ripLogPath = path.join(logsDir, `${prefix}.log`);
  const spoolBytes = Buffer.from(`dispatch-worker-spool-${prefix}`, 'utf8');
  const ripLogBytes = Buffer.from(`dispatch-worker-log-${prefix}`, 'utf8');
  writeFileSync(spoolPath, spoolBytes);
  writeFileSync(ripLogPath, ripLogBytes);

  return {
    root,
    queue_path: queuePath,
    spool_uri: `file://${spoolPath}`,
    spool_hash: `sha256:${createHash('sha256').update(spoolBytes).digest('hex')}`,
    rip_log_uri: `file://${ripLogPath}`,
    rip_log_hash: `sha256:${createHash('sha256').update(ripLogBytes).digest('hex')}`,
  };
}

function seedBaseTopology(efos: EagleEfosService, queuePath: string) {
  efos.upsertSiteTopology({
    site: {
      site_id: 'site_eagle_single_01',
      site_name: 'Eagle Main',
      timezone: 'America/New_York',
      status: 'active',
    },
    printers: [
      {
        printer_id: 'P_AQ44_01',
        lane: 'AQ',
        printer_class: 'AQ44',
        adapter: 'snmp',
        host: '10.30.0.41',
        calibration_max_age_hours: 24,
        media_source: 'device_sensed',
        enabled: true,
      },
    ],
    dispatch_queues: [
      {
        dispatch_queue_id: 'DQ_P_AQ44_01',
        printer_id: 'P_AQ44_01',
        lane: 'AQ',
        printer_class: 'AQ44',
        queue_path: queuePath,
        state: 'active',
      },
    ],
  });
}

function seedMediaCatalog(efos: EagleEfosService) {
  efos.upsertMediaCatalog([
    {
      canonical_media_sku: 'AQ_MEDIA_EPSON_ENHANCED_MATTE',
      display_name: 'Epson Enhanced Matte',
      lane: 'AQ',
      allowed_printer_classes: ['AQ44'],
    },
    {
      canonical_media_sku: 'AQ_MEDIA_EPSON_COLD_PRESS',
      display_name: 'Epson Cold Press',
      lane: 'AQ',
      allowed_printer_classes: ['AQ44'],
    },
  ]);
}

function seedPresetBundle(efos: EagleEfosService) {
  return efos.publishPresetBundle({
    preset_id: 'AQ44_PRESET_BUNDLE_DISPATCH_TEST',
    lane: 'AQ',
    printer_class: 'AQ44',
    version: 1,
    allowed_media_skus: ['AQ_MEDIA_EPSON_ENHANCED_MATTE'],
    onyx_profile_map: {
      AQ_MEDIA_EPSON_ENHANCED_MATTE: 'ONYX_PROFILE_AQ44_EPSON_ENHANCED_MATTE_V1',
    },
    color_lock: {
      policy: 'locked',
      working_space: 'AdobeRGB1998',
      rendering_intent: 'relative_colorimetric',
      black_point_compensation: true,
    },
  });
}

function seedRipReadyJob(
  efos: EagleEfosService,
  jobId: string,
  presetHash: string,
  fixture: {
    spool_uri: string;
    spool_hash: string;
    rip_log_uri: string;
    rip_log_hash: string;
  },
) {
  const manifest = {
    job_package_version: '1.0',
    job_id: jobId,
    job_version: 1,
    tenant: { account_id: 'acct_dispatch', project_id: 'proj_dispatch' },
    color_lock: {
      policy: 'locked',
      preset_id: 'AQ44_PRESET_BUNDLE_DISPATCH_TEST',
      preset_version: 1,
      preset_hash: presetHash,
    },
    production: {
      site_id: 'site_eagle_single_01',
      printer_class: 'AQ44',
      target_printer_id: 'P_AQ44_01',
      media_sku: 'AQ_MEDIA_EPSON_ENHANCED_MATTE',
    },
    integrity: {
      idempotency_key: `print_job:${jobId}:line_001:v1`,
    },
  };

  efos.sealJobPackage(manifest, 'dispatch-test');
  const pulled = efos.executePackagePull({
    job_id: jobId,
    job_version: 1,
    idempotency_key: `pull:${jobId}:1`,
    worker_id: 'RIP_AQ44',
    manifest_uri: `/eagle/hot/RIP_AQ44/AQ_MEDIA_EPSON_ENHANCED_MATTE/work/${jobId}.json`,
  });
  assert.equal(pulled.completed, true);

  const locked = efos.executeValidateAndLock({
    job_id: jobId,
    job_version: 1,
    idempotency_key: `lock:${jobId}:1`,
    worker_id: 'RIP_AQ44',
  });
  assert.equal(locked.completed, true);

  const rendered = efos.completeRenderDerivative({
    job_id: jobId,
    job_version: 1,
    derivative_uri: `/eagle/cache/derivatives/${jobId}/v1/render.tif`,
    derivative_hash: `sha256:${'a'.repeat(64)}`,
    idempotency_key: `render:${jobId}:1`,
    worker_id: 'RIP_AQ44',
  });
  assert.equal(rendered.completed, true);

  const ripped = efos.completeRipSpool({
    job_id: jobId,
    job_version: 1,
    spool_uri: fixture.spool_uri,
    spool_hash: fixture.spool_hash,
    rip_log_uri: fixture.rip_log_uri,
    rip_log_hash: fixture.rip_log_hash,
    idempotency_key: `rip:${jobId}:1`,
    worker_id: 'RIP_AQ44',
  });
  assert.equal(ripped.completed, true);
}

describe('EagleDispatchExecutorWorker', () => {
  it('dispatches rip-ready jobs into JOB_140 using telemetry-derived candidates', async () => {
    process.env.NODE_ENV = 'test';
    const db = migrate();
    db.pragma('foreign_keys = OFF');

    const efos = new EagleEfosService(db, silentLogger);
    const fixture = createDispatchFixture('dispatch-worker-001');
    seedBaseTopology(efos, fixture.queue_path);
    seedMediaCatalog(efos);
    efos.upsertMediaAliases([
      {
        canonical_media_sku: 'AQ_MEDIA_EPSON_ENHANCED_MATTE',
        device_media_id: 'ENHANCED MATTE SENSOR',
      },
    ]);
    const bundle = seedPresetBundle(efos);

    seedRipReadyJob(efos, 'job_dispatch_worker_001', bundle.bundle_hash, fixture);
    efos.appendTelemetryEvents({
      job_id: 'job_dispatch_worker_001',
      job_version: 1,
      printer_id: 'P_AQ44_01',
      events: [
        {
          type: 'CALIBRATION',
          ts: '2026-02-21T10:00:00Z',
          payload: {
            sensed_media_id: 'ENHANCED MATTE SENSOR',
          },
        },
      ],
    });

    const worker = new EagleDispatchExecutorWorker(db, silentLogger, {
      batch_size: 10,
      worker_id: 'dispatch-executor-test',
    });
    const summary = await worker.run();

    assert.equal(summary.scanned, 1);
    assert.equal(summary.dispatched, 1);
    assert.equal(summary.blocked, 0);
    assert.equal(summary.errors, 0);

    const dispatchStage = db.prepare(
      `SELECT status
       FROM eagle_job_stage_runs
       WHERE job_id = ?
         AND job_version = 1
         AND stage_name = 'JOB_140_PRINT_DISPATCH'
       ORDER BY created_at DESC
       LIMIT 1`,
    ).get('job_dispatch_worker_001') as { status: string } | undefined;
    assert.equal(dispatchStage?.status, 'succeeded');

    const pkg = efos.getJobPackage('job_dispatch_worker_001', 1) as { status: string } | undefined;
    assert.equal(pkg?.status, 'DISPATCHED');

    db.close();
  });

  it('blocks dispatch and creates exception when media/calibration telemetry gates fail', async () => {
    process.env.NODE_ENV = 'test';
    const db = migrate();
    db.pragma('foreign_keys = OFF');

    const efos = new EagleEfosService(db, silentLogger);
    const fixture = createDispatchFixture('dispatch-worker-002');
    seedBaseTopology(efos, fixture.queue_path);
    seedMediaCatalog(efos);
    const bundle = seedPresetBundle(efos);
    seedRipReadyJob(efos, 'job_dispatch_worker_002', bundle.bundle_hash, fixture);

    const worker = new EagleDispatchExecutorWorker(db, silentLogger, {
      batch_size: 10,
      worker_id: 'dispatch-executor-test',
    });
    const summary = await worker.run();

    assert.equal(summary.scanned, 1);
    assert.equal(summary.dispatched, 0);
    assert.equal(summary.blocked, 1);
    assert.equal(summary.errors, 0);

    const dispatchStage = db.prepare(
      `SELECT status
       FROM eagle_job_stage_runs
       WHERE job_id = ?
         AND job_version = 1
         AND stage_name = 'JOB_140_PRINT_DISPATCH'
       ORDER BY created_at DESC
       LIMIT 1`,
    ).get('job_dispatch_worker_002') as { status: string } | undefined;
    assert.equal(dispatchStage, undefined);

    const exceptionRow = db.prepare(
      `SELECT reason_code
       FROM eagle_exception_requests
       WHERE job_id = ?
         AND job_version = 1
       ORDER BY created_at DESC
       LIMIT 1`,
    ).get('job_dispatch_worker_002') as { reason_code: string } | undefined;
    assert.ok(exceptionRow);
    assert.equal(exceptionRow?.reason_code, 'EXC_MEDIA_UNKNOWN');

    db.close();
  });

  it('does not synthesize sensed media from alias mappings when telemetry omits media identity', async () => {
    process.env.NODE_ENV = 'test';
    const db = migrate();
    db.pragma('foreign_keys = OFF');

    const efos = new EagleEfosService(db, silentLogger);
    const fixture = createDispatchFixture('dispatch-worker-003');
    seedBaseTopology(efos, fixture.queue_path);
    seedMediaCatalog(efos);
    efos.upsertMediaAliases([
      {
        canonical_media_sku: 'AQ_MEDIA_EPSON_ENHANCED_MATTE',
        device_media_id: 'ENHANCED MATTE SENSOR',
      },
    ]);
    const bundle = seedPresetBundle(efos);
    seedRipReadyJob(efos, 'job_dispatch_worker_003', bundle.bundle_hash, fixture);
    efos.appendTelemetryEvents({
      job_id: 'job_dispatch_worker_003',
      job_version: 1,
      printer_id: 'P_AQ44_01',
      events: [
        {
          type: 'CALIBRATION',
          ts: '2026-02-21T11:00:00Z',
          payload: {
            calibration_age_hours: 1,
          },
        },
      ],
    });

    const worker = new EagleDispatchExecutorWorker(db, silentLogger, {
      batch_size: 10,
      worker_id: 'dispatch-executor-test',
    });
    const summary = await worker.run();

    assert.equal(summary.scanned, 1);
    assert.equal(summary.dispatched, 0);
    assert.equal(summary.blocked, 1);
    assert.equal(summary.errors, 0);

    const exceptionRow = db.prepare(
      `SELECT reason_code
       FROM eagle_exception_requests
       WHERE job_id = ?
         AND job_version = 1
       ORDER BY created_at DESC
       LIMIT 1`,
    ).get('job_dispatch_worker_003') as { reason_code: string } | undefined;
    assert.ok(exceptionRow);
    assert.equal(exceptionRow?.reason_code, 'EXC_MEDIA_UNKNOWN');

    db.close();
  });

  it('creates media-mismatch exceptions when sensed media resolves to a different canonical sku', async () => {
    process.env.NODE_ENV = 'test';
    const db = migrate();
    db.pragma('foreign_keys = OFF');

    const efos = new EagleEfosService(db, silentLogger);
    const fixture = createDispatchFixture('dispatch-worker-004');
    seedBaseTopology(efos, fixture.queue_path);
    seedMediaCatalog(efos);
    efos.upsertMediaAliases([
      {
        canonical_media_sku: 'AQ_MEDIA_EPSON_COLD_PRESS',
        device_media_id: 'COLD PRESS SENSOR',
      },
    ]);
    const bundle = seedPresetBundle(efos);
    seedRipReadyJob(efos, 'job_dispatch_worker_004', bundle.bundle_hash, fixture);
    efos.appendTelemetryEvents({
      job_id: 'job_dispatch_worker_004',
      job_version: 1,
      printer_id: 'P_AQ44_01',
      events: [
        {
          type: 'CALIBRATION',
          ts: '2026-02-21T12:00:00Z',
          payload: {
            sensed_media_id: 'COLD PRESS SENSOR',
            calibration_age_hours: 1,
          },
        },
      ],
    });

    const worker = new EagleDispatchExecutorWorker(db, silentLogger, {
      batch_size: 10,
      worker_id: 'dispatch-executor-test',
    });
    const summary = await worker.run();

    assert.equal(summary.scanned, 1);
    assert.equal(summary.dispatched, 0);
    assert.equal(summary.blocked, 1);
    assert.equal(summary.errors, 0);

    const exceptionRow = db.prepare(
      `SELECT reason_code
       FROM eagle_exception_requests
       WHERE job_id = ?
         AND job_version = 1
       ORDER BY created_at DESC
       LIMIT 1`,
    ).get('job_dispatch_worker_004') as { reason_code: string } | undefined;
    assert.ok(exceptionRow);
    assert.equal(exceptionRow?.reason_code, 'EXC_MEDIA_MISMATCH');

    db.close();
  });

  it('creates stale-calibration exceptions when calibration age exceeds policy threshold', async () => {
    process.env.NODE_ENV = 'test';
    const db = migrate();
    db.pragma('foreign_keys = OFF');

    const efos = new EagleEfosService(db, silentLogger);
    const fixture = createDispatchFixture('dispatch-worker-005');
    seedBaseTopology(efos, fixture.queue_path);
    seedMediaCatalog(efos);
    efos.upsertMediaAliases([
      {
        canonical_media_sku: 'AQ_MEDIA_EPSON_ENHANCED_MATTE',
        device_media_id: 'ENHANCED MATTE SENSOR',
      },
    ]);
    const bundle = seedPresetBundle(efos);
    seedRipReadyJob(efos, 'job_dispatch_worker_005', bundle.bundle_hash, fixture);
    efos.appendTelemetryEvents({
      job_id: 'job_dispatch_worker_005',
      job_version: 1,
      printer_id: 'P_AQ44_01',
      events: [
        {
          type: 'CALIBRATION',
          ts: '2026-02-21T13:00:00Z',
          payload: {
            sensed_media_id: 'ENHANCED MATTE SENSOR',
            calibration_age_hours: 25,
          },
        },
      ],
    });

    const worker = new EagleDispatchExecutorWorker(db, silentLogger, {
      batch_size: 10,
      worker_id: 'dispatch-executor-test',
    });
    const summary = await worker.run();

    assert.equal(summary.scanned, 1);
    assert.equal(summary.dispatched, 0);
    assert.equal(summary.blocked, 1);
    assert.equal(summary.errors, 0);

    const exceptionRow = db.prepare(
      `SELECT reason_code
       FROM eagle_exception_requests
       WHERE job_id = ?
         AND job_version = 1
       ORDER BY created_at DESC
       LIMIT 1`,
    ).get('job_dispatch_worker_005') as { reason_code: string } | undefined;
    assert.ok(exceptionRow);
    assert.equal(exceptionRow?.reason_code, 'EXC_CAL_STALE');

    db.close();
  });

  it('blocks SOL dispatch when calibration exceeds deployed 24h policy threshold', async () => {
    process.env.NODE_ENV = 'test';
    const db = migrate();
    db.pragma('foreign_keys = OFF');

    const efos = new EagleEfosService(db, silentLogger);
    const fixture = createDispatchFixture('dispatch-worker-sol-001');
    efos.upsertSiteTopology({
      site: {
        site_id: 'site_eagle_single_01',
        site_name: 'Eagle Main',
        timezone: 'America/New_York',
        status: 'active',
        media_policy: {
          mode: 'automatic_only',
          allow_operator_override: false,
          unknown_media_policy: 'hard_block',
        },
      },
      printers: [
        {
          printer_id: 'P_SOL64_01',
          lane: 'SOL',
          printer_class: 'SOL64',
          adapter: 'snmp',
          host: '10.30.0.61',
          calibration_max_age_hours: 24,
          media_source: 'device_sensed',
          enabled: true,
        },
      ],
      dispatch_queues: [
        {
          dispatch_queue_id: 'DQ_P_SOL64_01',
          printer_id: 'P_SOL64_01',
          lane: 'SOL',
          printer_class: 'SOL64',
          queue_path: fixture.queue_path,
          state: 'active',
        },
      ],
    });
    efos.upsertMediaCatalog([
      {
        canonical_media_sku: 'SOL_MEDIA_VINYL_13oz',
        display_name: 'Solvent Vinyl 13oz',
        lane: 'SOL',
        allowed_printer_classes: ['SOL64'],
      },
    ]);
    efos.upsertMediaAliases([
      {
        canonical_media_sku: 'SOL_MEDIA_VINYL_13oz',
        device_media_id: 'VINYL SENSOR',
      },
    ]);

    const bundle = efos.publishPresetBundle({
      preset_id: 'SOL64_PRESET_BUNDLE_DISPATCH_TEST',
      lane: 'SOL',
      printer_class: 'SOL64',
      version: 1,
      allowed_media_skus: ['SOL_MEDIA_VINYL_13oz'],
      onyx_profile_map: {
        SOL_MEDIA_VINYL_13oz: 'ONYX_PROFILE_SOL64_VINYL13_V1',
      },
      color_lock: {
        policy: 'locked',
        working_space: 'AdobeRGB1998',
        rendering_intent: 'relative_colorimetric',
        black_point_compensation: true,
      },
    });

    const jobId = 'job_dispatch_worker_sol_cal_001';
    const manifest = {
      job_package_version: '1.0',
      job_id: jobId,
      job_version: 1,
      tenant: { account_id: 'acct_dispatch', project_id: 'proj_dispatch' },
      color_lock: {
        policy: 'locked',
        preset_id: 'SOL64_PRESET_BUNDLE_DISPATCH_TEST',
        preset_version: 1,
        preset_hash: bundle.bundle_hash,
      },
      production: {
        site_id: 'site_eagle_single_01',
        printer_class: 'SOL64',
        target_printer_id: 'P_SOL64_01',
        media_sku: 'SOL_MEDIA_VINYL_13oz',
      },
      integrity: {
        idempotency_key: `print_job:${jobId}:line_001:v1`,
      },
    };

    efos.sealJobPackage(manifest, 'dispatch-test');
    efos.executePackagePull({
      job_id: jobId,
      job_version: 1,
      idempotency_key: `pull:${jobId}:1`,
      worker_id: 'RIP_SOL64',
      manifest_uri: `/eagle/hot/RIP_SOL64/SOL_MEDIA_VINYL_13oz/work/${jobId}.json`,
    });
    efos.executeValidateAndLock({
      job_id: jobId,
      job_version: 1,
      idempotency_key: `lock:${jobId}:1`,
      worker_id: 'RIP_SOL64',
    });
    efos.completeRenderDerivative({
      job_id: jobId,
      job_version: 1,
      derivative_uri: `/eagle/cache/derivatives/${jobId}/v1/render.tif`,
      derivative_hash: `sha256:${'b'.repeat(64)}`,
      idempotency_key: `render:${jobId}:1`,
      worker_id: 'RIP_SOL64',
    });
    efos.completeRipSpool({
      job_id: jobId,
      job_version: 1,
      spool_uri: fixture.spool_uri,
      spool_hash: fixture.spool_hash,
      rip_log_uri: fixture.rip_log_uri,
      rip_log_hash: fixture.rip_log_hash,
      idempotency_key: `rip:${jobId}:1`,
      worker_id: 'RIP_SOL64',
    });

    efos.appendTelemetryEvents({
      job_id: jobId,
      job_version: 1,
      printer_id: 'P_SOL64_01',
      events: [
        {
          type: 'CALIBRATION',
          ts: '2026-02-21T15:00:00Z',
          payload: {
            sensed_media_id: 'VINYL SENSOR',
            calibration_age_hours: 25,
          },
        },
      ],
    });

    const worker = new EagleDispatchExecutorWorker(db, silentLogger, {
      batch_size: 10,
      worker_id: 'dispatch-executor-test',
    });
    const summary = await worker.run();

    assert.equal(summary.scanned, 1);
    assert.equal(summary.dispatched, 0);
    assert.equal(summary.blocked, 1);
    assert.equal(summary.errors, 0);

    const exceptionRow = db.prepare(
      `SELECT reason_code
       FROM eagle_exception_requests
       WHERE job_id = ?
         AND job_version = 1
       ORDER BY created_at DESC
       LIMIT 1`,
    ).get(jobId) as { reason_code: string } | undefined;
    assert.ok(exceptionRow);
    assert.equal(exceptionRow?.reason_code, 'EXC_CAL_STALE');

    db.close();
  });

  it('creates media-not-allowed exceptions when sensed media is disallowed for printer class', async () => {
    process.env.NODE_ENV = 'test';
    const db = migrate();
    db.pragma('foreign_keys = OFF');

    const efos = new EagleEfosService(db, silentLogger);
    const fixture = createDispatchFixture('dispatch-worker-006');
    seedBaseTopology(efos, fixture.queue_path);
    seedMediaCatalog(efos);
    efos.upsertMediaCatalog([
      {
        canonical_media_sku: 'AQ_MEDIA_AQ64_ONLY',
        display_name: 'AQ64 Only Media',
        lane: 'AQ',
        allowed_printer_classes: ['AQ64'],
      },
    ]);
    efos.upsertMediaAliases([
      {
        canonical_media_sku: 'AQ_MEDIA_AQ64_ONLY',
        device_media_id: 'AQ64 ONLY SENSOR',
      },
    ]);
    const bundle = seedPresetBundle(efos);
    seedRipReadyJob(efos, 'job_dispatch_worker_006', bundle.bundle_hash, fixture);
    efos.appendTelemetryEvents({
      job_id: 'job_dispatch_worker_006',
      job_version: 1,
      printer_id: 'P_AQ44_01',
      events: [
        {
          type: 'CALIBRATION',
          ts: '2026-02-21T14:00:00Z',
          payload: {
            sensed_media_id: 'AQ64 ONLY SENSOR',
            calibration_age_hours: 1,
          },
        },
      ],
    });

    const worker = new EagleDispatchExecutorWorker(db, silentLogger, {
      batch_size: 10,
      worker_id: 'dispatch-executor-test',
    });
    const summary = await worker.run();

    assert.equal(summary.scanned, 1);
    assert.equal(summary.dispatched, 0);
    assert.equal(summary.blocked, 1);
    assert.equal(summary.errors, 0);

    const exceptionRow = db.prepare(
      `SELECT reason_code
       FROM eagle_exception_requests
       WHERE job_id = ?
         AND job_version = 1
       ORDER BY created_at DESC
       LIMIT 1`,
    ).get('job_dispatch_worker_006') as { reason_code: string } | undefined;
    assert.ok(exceptionRow);
    assert.equal(exceptionRow?.reason_code, 'EXC_MEDIA_NOT_ALLOWED');

    db.close();
  });
});
