import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../../../src/db/migrate.js';
import { EagleTelemetryCorrelatorWorker } from '../../src/jobs/eagleTelemetryCorrelator.js';
import { EagleEfosService } from '../../src/services/eagleEfos.js';

const silentLogger = {
  info: () => {},
  warn: () => {},
  error: () => {},
};

const SPOOL_HASH = `sha256:${'b'.repeat(64)}`;

function seedBaseTopology(efos: EagleEfosService) {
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
        queue_path: '/eagle/dispatch/P_AQ44_01/queue',
        state: 'active',
      },
    ],
  });
}

function seedMediaCatalogAndAliases(efos: EagleEfosService) {
  efos.upsertMediaCatalog([
    {
      canonical_media_sku: 'AQ_MEDIA_EPSON_ENHANCED_MATTE',
      display_name: 'Epson Enhanced Matte',
      lane: 'AQ',
      allowed_printer_classes: ['AQ44'],
    },
  ]);
  efos.upsertMediaAliases([
    {
      canonical_media_sku: 'AQ_MEDIA_EPSON_ENHANCED_MATTE',
      device_media_id: 'ENHANCED MATTE SENSOR',
    },
  ]);
}

function seedPresetBundle(efos: EagleEfosService) {
  return efos.publishPresetBundle({
    preset_id: 'AQ44_PRESET_BUNDLE_TELEMETRY_WORKER_TEST',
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

function seedRipReadyJob(efos: EagleEfosService, jobId: string, presetHash: string) {
  const manifest = {
    job_package_version: '1.0',
    job_id: jobId,
    job_version: 1,
    tenant: { account_id: 'acct_telemetry', project_id: 'proj_telemetry' },
    color_lock: {
      policy: 'locked',
      preset_id: 'AQ44_PRESET_BUNDLE_TELEMETRY_WORKER_TEST',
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

  efos.sealJobPackage(manifest, 'telemetry-worker-test');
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
    spool_uri: `/eagle/cache/spools/${jobId}/v1/spool.prn`,
    spool_hash: SPOOL_HASH,
    rip_log_uri: `/eagle/cache/rip-logs/${jobId}/v1/rip.log`,
    rip_log_hash: `sha256:${'c'.repeat(64)}`,
    idempotency_key: `rip:${jobId}:1`,
    worker_id: 'RIP_AQ44',
  });
  assert.equal(ripped.completed, true);
}

function dispatchRipReadyJob(efos: EagleEfosService, jobId: string) {
  efos.appendTelemetryEvents({
    job_id: jobId,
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

  const dispatch = efos.executePrintDispatch({
    job_id: jobId,
    job_version: 1,
    worker_id: 'dispatch-seed-worker',
    require_device_sensed_media: true,
    dispatch_metadata: {
      source: 'telemetry-correlator-test',
      spool_hash: SPOOL_HASH,
    },
    candidates: [
      {
        printer_id: 'P_AQ44_01',
        status: 'READY',
        queue_depth: 0,
        warning_count_last_n_minutes: 0,
        sensed_media_id: 'ENHANCED MATTE SENSOR',
        calibration_age_hours: 1,
      },
    ],
  });
  assert.equal(dispatch.dispatched, true);
}

describe('EagleTelemetryCorrelatorWorker', () => {
  it('correlates dispatched jobs into JOB_150 when telemetry events are present', async () => {
    process.env.NODE_ENV = 'test';
    const db = migrate();
    db.pragma('foreign_keys = OFF');

    const efos = new EagleEfosService(db, silentLogger);
    seedBaseTopology(efos);
    seedMediaCatalogAndAliases(efos);
    const bundle = seedPresetBundle(efos);

    seedRipReadyJob(efos, 'job_telemetry_worker_001', bundle.bundle_hash);
    dispatchRipReadyJob(efos, 'job_telemetry_worker_001');

    efos.appendTelemetryEvents({
      job_id: 'job_telemetry_worker_001',
      job_version: 1,
      printer_id: 'P_AQ44_01',
      events: [
        { type: 'PRINT_STARTED', ts: '2026-02-21T11:00:00Z', payload: { spool_hash: SPOOL_HASH } },
        { type: 'PRINT_COMPLETED', ts: '2026-02-21T11:08:00Z', payload: { spool_hash: SPOOL_HASH } },
      ],
    });

    const worker = new EagleTelemetryCorrelatorWorker(db, silentLogger, {
      batch_size: 10,
      dispatch_grace_minutes: 0,
      worker_id: 'telemetry-correlator-test',
    });
    const summary = await worker.run();

    assert.equal(summary.scanned, 1);
    assert.equal(summary.correlated, 1);
    assert.equal(summary.blocked, 0);
    assert.equal(summary.errors, 0);

    const stage150 = db.prepare(
      `SELECT status
       FROM eagle_job_stage_runs
       WHERE job_id = ?
         AND job_version = 1
         AND stage_name = 'JOB_150_TELEMETRY_CORRELATE'
       ORDER BY created_at DESC
       LIMIT 1`,
    ).get('job_telemetry_worker_001') as { status: string } | undefined;
    assert.equal(stage150?.status, 'succeeded');

    const telemetryArtifact = db.prepare(
      `SELECT artifact_type
       FROM eagle_job_artifacts
       WHERE job_id = ?
         AND job_version = 1
         AND artifact_type = 'telemetry_link'
       LIMIT 1`,
    ).get('job_telemetry_worker_001') as { artifact_type: string } | undefined;
    assert.equal(telemetryArtifact?.artifact_type, 'telemetry_link');

    db.close();
  });

  it('blocks and raises EXC_TELEMETRY_MISSING_MANUAL_QC when telemetry is absent', async () => {
    process.env.NODE_ENV = 'test';
    const db = migrate();
    db.pragma('foreign_keys = OFF');

    const efos = new EagleEfosService(db, silentLogger);
    seedBaseTopology(efos);
    seedMediaCatalogAndAliases(efos);
    const bundle = seedPresetBundle(efos);

    seedRipReadyJob(efos, 'job_telemetry_worker_002', bundle.bundle_hash);
    dispatchRipReadyJob(efos, 'job_telemetry_worker_002');

    const worker = new EagleTelemetryCorrelatorWorker(db, silentLogger, {
      batch_size: 10,
      dispatch_grace_minutes: 0,
      worker_id: 'telemetry-correlator-test',
    });
    const summary = await worker.run();

    assert.equal(summary.scanned, 1);
    assert.equal(summary.correlated, 0);
    assert.equal(summary.blocked, 1);
    assert.equal(summary.errors, 0);

    const stage150 = db.prepare(
      `SELECT status
       FROM eagle_job_stage_runs
       WHERE job_id = ?
         AND job_version = 1
         AND stage_name = 'JOB_150_TELEMETRY_CORRELATE'
       ORDER BY created_at DESC
       LIMIT 1`,
    ).get('job_telemetry_worker_002') as { status: string } | undefined;
    assert.equal(stage150, undefined);

    const exceptionRow = db.prepare(
      `SELECT reason_code
       FROM eagle_exception_requests
       WHERE job_id = ?
         AND job_version = 1
       ORDER BY created_at DESC
       LIMIT 1`,
    ).get('job_telemetry_worker_002') as { reason_code: string } | undefined;
    assert.equal(exceptionRow?.reason_code, 'EXC_TELEMETRY_MISSING_MANUAL_QC');

    db.close();
  });
});
