import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../../../src/db/migrate.js';
import { EaglePipelineConductorWorker } from '../../src/jobs/eaglePipelineConductor.js';
import { EagleEfosService } from '../../src/services/eagleEfos.js';

const silentLogger = {
  info: () => {},
  warn: () => {},
  error: () => {},
};

const SPOOL_HASH = `sha256:${'f'.repeat(64)}`;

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
    preset_id: 'AQ44_PRESET_BUNDLE_CONDUCTOR_TEST',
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
  efos.sealJobPackage({
    job_package_version: '1.0',
    job_id: jobId,
    job_version: 1,
    tenant: { account_id: 'acct_conductor', project_id: 'proj_conductor' },
    color_lock: {
      policy: 'locked',
      preset_id: 'AQ44_PRESET_BUNDLE_CONDUCTOR_TEST',
      preset_version: 1,
      preset_hash: presetHash,
    },
    production: {
      site_id: 'site_eagle_single_01',
      printer_class: 'AQ44',
      target_printer_id: 'P_AQ44_01',
      media_sku: 'AQ_MEDIA_EPSON_ENHANCED_MATTE',
      shipping: {
        carrier: 'UPS',
        service: 'GROUND',
      },
    },
    integrity: {
      idempotency_key: `print_job:${jobId}:line_001:v1`,
    },
  }, 'conductor-test');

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

describe('EaglePipelineConductorWorker', () => {
  it('supports dry_run preview without mutating pipeline stages', async () => {
    process.env.NODE_ENV = 'test';
    const db = migrate();
    db.pragma('foreign_keys = OFF');

    const efos = new EagleEfosService(db, silentLogger);
    seedBaseTopology(efos);
    seedMediaCatalogAndAliases(efos);
    const bundle = seedPresetBundle(efos);

    seedRipReadyJob(efos, 'job_conductor_dry_001', bundle.bundle_hash);

    const conductor = new EaglePipelineConductorWorker(db, silentLogger, {
      run_hotfolder: false,
      run_dispatch: true,
      run_telemetry: true,
      run_qc: true,
      run_ship: true,
      telemetry_dispatch_grace_minutes: 0,
    });

    const summary = await conductor.run({ dry_run: true });
    assert.equal(summary.dry_run, true);
    assert.equal(summary.errors, 0);
    assert.ok(Number(summary.dispatch?.pending ?? 0) >= 1);
    assert.equal(Number(summary.telemetry?.pending ?? 0), 0);
    assert.equal(Number(summary.qc?.pending ?? 0), 0);
    assert.equal(Number(summary.ship?.pending ?? 0), 0);

    const pipeline = efos.getPipelineState('job_conductor_dry_001', 1);
    const stageNames = pipeline.stages.map((row: any) => row.stage_name);
    assert.ok(!stageNames.includes('JOB_140_PRINT_DISPATCH'));

    const pkg = efos.getJobPackage('job_conductor_dry_001', 1) as { status: string } | undefined;
    assert.notEqual(pkg?.status, 'CLOSED');

    db.close();
  });

  it('progresses rip-ready job through dispatch, telemetry, qc, and ship in one sweep', async () => {
    process.env.NODE_ENV = 'test';
    const db = migrate();
    db.pragma('foreign_keys = OFF');

    const efos = new EagleEfosService(db, silentLogger);
    seedBaseTopology(efos);
    seedMediaCatalogAndAliases(efos);
    const bundle = seedPresetBundle(efos);

    seedRipReadyJob(efos, 'job_conductor_001', bundle.bundle_hash);

    efos.appendTelemetryEvents({
      job_id: 'job_conductor_001',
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
        { type: 'PRINT_STARTED', ts: '2026-02-21T10:02:00Z', payload: { spool_hash: SPOOL_HASH } },
        { type: 'PRINT_COMPLETED', ts: '2026-02-21T10:11:00Z', payload: { spool_hash: SPOOL_HASH } },
      ],
    });

    const conductor = new EaglePipelineConductorWorker(db, silentLogger, {
      run_hotfolder: false,
      run_dispatch: true,
      run_telemetry: true,
      run_qc: true,
      run_ship: true,
      telemetry_dispatch_grace_minutes: 0,
    });

    const summary = await conductor.run();
    assert.equal(summary.errors, 0);
    assert.equal(Number(summary.dispatch?.dispatched ?? 0), 1);
    assert.equal(Number(summary.telemetry?.correlated ?? 0), 1);
    assert.equal(Number(summary.qc?.passed ?? 0), 1);
    assert.equal(Number(summary.ship?.closed ?? 0), 1);

    const pipeline = efos.getPipelineState('job_conductor_001', 1);
    const stageNames = pipeline.stages.map((row: any) => row.stage_name);
    assert.ok(stageNames.includes('JOB_140_PRINT_DISPATCH'));
    assert.ok(stageNames.includes('JOB_150_TELEMETRY_CORRELATE'));
    assert.ok(stageNames.includes('JOB_160_QC_GATE'));
    assert.ok(stageNames.includes('JOB_170_SHIP_CLOSEOUT'));

    const pkg = efos.getJobPackage('job_conductor_001', 1) as { status: string } | undefined;
    assert.equal(pkg?.status, 'CLOSED');

    db.close();
  });
});
