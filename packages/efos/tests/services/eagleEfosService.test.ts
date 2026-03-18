import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);

function migrateInMemory() {
  const Database = require('better-sqlite3');
  const fs = require('fs');
  const path = require('path');
  const tmpDb = new Database(':memory:');
  tmpDb.pragma('journal_mode = WAL');
  tmpDb.pragma('foreign_keys = ON');

  const migrationsDir = path.join(process.cwd(), 'db', 'migrations');
  const files = fs.readdirSync(migrationsDir)
    .filter((f: string) => f.endsWith('.sql'))
    .sort();

  for (const file of files) {
    const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
    tmpDb.exec(sql);
  }
  return tmpDb;
}

function createDispatchFixture(prefix: string): {
  root: string;
  queue_path: string;
  spool_path: string;
  spool_uri: string;
  spool_hash: string;
} {
  const root = mkdtempSync(path.join(os.tmpdir(), `${prefix}-`));
  const queuePath = path.join(root, 'dispatch-queue');
  const spoolDir = path.join(root, 'spool');
  const spoolPath = path.join(spoolDir, `${prefix}.prn`);
  mkdirSync(queuePath, { recursive: true });
  mkdirSync(spoolDir, { recursive: true });
  const spoolBytes = Buffer.from(`dispatch-spool-${prefix}`, 'utf8');
  writeFileSync(spoolPath, spoolBytes);

  return {
    root,
    queue_path: queuePath,
    spool_path: spoolPath,
    spool_uri: `file://${spoolPath}`,
    spool_hash: `sha256:${createHash('sha256').update(spoolBytes).digest('hex')}`,
  };
}

describe('Eagle EFOS service', () => {
  let db: any;
  let svc: any;

  before(async () => {
    db = migrateInMemory();
    const mod = await import('../../src/services/eagleEfos.js');
    const { EagleEfosService } = mod;
    svc = new EagleEfosService(db, {
      info: () => {},
      warn: () => {},
    });
  });

  after(() => {
    if (db) db.close();
  });

  it('computes deterministic preset bundle hash regardless of key order', async () => {
    const { EagleEfosService } = await import('../../src/services/eagleEfos.js');

    const inputA = {
      preset_id: 'AQ44_PRESET_BUNDLE_STD',
      lane: 'AQ',
      printer_class: 'AQ44',
      version: 1,
      allowed_media_skus: [
        'AQ_MEDIA_EPSON_HOT_PRESS',
        'AQ_MEDIA_EPSON_COLD_PRESS',
        'AQ_MEDIA_EPSON_ENHANCED_MATTE',
      ],
      onyx_profile_map: {
        AQ_MEDIA_EPSON_HOT_PRESS: 'ONYX_PROFILE_AQ44_EPSON_HOT_PRESS_V1',
        AQ_MEDIA_EPSON_COLD_PRESS: 'ONYX_PROFILE_AQ44_EPSON_COLD_PRESS_V1',
        AQ_MEDIA_EPSON_ENHANCED_MATTE: 'ONYX_PROFILE_AQ44_EPSON_ENHANCED_MATTE_V1',
      },
      color_lock: {
        policy: 'locked',
        working_space: 'AdobeRGB1998',
        rendering_intent: 'relative_colorimetric',
        black_point_compensation: true,
      },
    };

    const inputB = {
      ...inputA,
      allowed_media_skus: [...inputA.allowed_media_skus].reverse(),
      onyx_profile_map: {
        AQ_MEDIA_EPSON_ENHANCED_MATTE: 'ONYX_PROFILE_AQ44_EPSON_ENHANCED_MATTE_V1',
        AQ_MEDIA_EPSON_COLD_PRESS: 'ONYX_PROFILE_AQ44_EPSON_COLD_PRESS_V1',
        AQ_MEDIA_EPSON_HOT_PRESS: 'ONYX_PROFILE_AQ44_EPSON_HOT_PRESS_V1',
      },
    };

    const payloadA = EagleEfosService.canonicalizePresetBundlePayload(inputA as any);
    const payloadB = EagleEfosService.canonicalizePresetBundlePayload(inputB as any);

    const hashA = EagleEfosService.hashPresetBundlePayload(payloadA);
    const hashB = EagleEfosService.hashPresetBundlePayload(payloadB);

    assert.equal(hashA.bundle_hash, hashB.bundle_hash);
    assert.equal(hashA.canonical, hashB.canonical);
  });

  it('verifies built-in preset hash test vectors', async () => {
    const { EagleEfosService } = await import('../../src/services/eagleEfos.js');
    assert.doesNotThrow(() => {
      EagleEfosService.verifyPresetHashTestVectors();
    });
  });

  it('fails preset hash vector verification when expected hash drifts', async () => {
    const { EagleEfosService } = await import('../../src/services/eagleEfos.js');
    const vectors = EagleEfosService.presetHashTestVectors();
    const drifted = vectors.map((vector: any, idx: number) => (
      idx === 0
        ? { ...vector, expected_bundle_hash: 'sha256:deadbeef' }
        : vector
    ));

    assert.throws(() => {
      EagleEfosService.verifyPresetHashTestVectors(drifted);
    });
  });

  it('upserts site topology and enforces lane/class isolation', () => {
    const topology = svc.upsertSiteTopology({
      site: {
        site_id: 'site_eagle_single_01',
        site_name: 'Eagle Main Production',
        timezone: 'America/New_York',
        status: 'active',
      },
      printers: [
        {
          printer_id: 'P_AQ44_TOPO_01',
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
          dispatch_queue_id: 'DQ_P_AQ44_TOPO_01',
          printer_id: 'P_AQ44_TOPO_01',
          lane: 'AQ',
          printer_class: 'AQ44',
          queue_path: '/eagle/dispatch/P_AQ44_TOPO_01/queue',
          state: 'active',
        },
      ],
    });

    assert.equal(topology.site.site_id, 'site_eagle_single_01');
    assert.equal(topology.site.media_policy.mode, 'automatic_only');
    assert.equal(topology.printers.length, 1);
    assert.equal(topology.dispatch_queues.length, 1);

    assert.throws(() => {
      svc.upsertSiteTopology({
        site: {
          site_id: 'site_bad',
          site_name: 'Bad Site',
          timezone: 'UTC',
          status: 'active',
        },
        printers: [
          {
            printer_id: 'P_BAD_01',
            lane: 'SOL',
            printer_class: 'AQ44',
          },
        ],
        dispatch_queues: [
          {
            dispatch_queue_id: 'DQ_BAD_01',
            printer_id: 'P_BAD_01',
            lane: 'SOL',
            printer_class: 'AQ44',
          },
        ],
      });
    });
  });

  it('rejects operator_confirmed media sources when site policy is automatic-only', () => {
    assert.throws(() => {
      svc.upsertSiteTopology({
        site: {
          site_id: 'site_media_policy_block',
          site_name: 'Media Policy Block',
          timezone: 'UTC',
          status: 'active',
          media_policy: {
            mode: 'automatic_only',
            allow_operator_override: false,
            unknown_media_policy: 'hard_block',
          },
        },
        printers: [
          {
            printer_id: 'P_MEDIA_POLICY_BLOCK_01',
            lane: 'AQ',
            printer_class: 'AQ44',
            calibration_max_age_hours: 24,
            media_source: 'operator_confirmed',
            enabled: true,
          },
        ],
        dispatch_queues: [
          {
            dispatch_queue_id: 'DQ_MEDIA_POLICY_BLOCK_01',
            printer_id: 'P_MEDIA_POLICY_BLOCK_01',
            lane: 'AQ',
            printer_class: 'AQ44',
            state: 'active',
          },
        ],
      });
    });
  });

  it('syncs lane/class allowlist rows from media catalog updates', () => {
    const mediaSku = 'AQ_MEDIA_SYNC_ALLOWLIST_TEST';

    svc.upsertMediaCatalog([
      {
        canonical_media_sku: mediaSku,
        display_name: 'Allowlist Sync Test',
        lane: 'AQ',
        allowed_printer_classes: ['AQ44', 'AQ64'],
        attributes: { finish: 'matte' },
        is_active: true,
      },
    ]);

    let rows = db.prepare(
      `SELECT lane, printer_class, canonical_media_sku
       FROM eagle_lane_class_media_allowlist
       WHERE canonical_media_sku = ?
       ORDER BY printer_class ASC`,
    ).all(mediaSku);
    assert.equal(rows.length, 2);
    assert.deepEqual(rows.map((row: any) => row.printer_class), ['AQ44', 'AQ64']);

    svc.upsertMediaCatalog([
      {
        canonical_media_sku: mediaSku,
        display_name: 'Allowlist Sync Test',
        lane: 'AQ',
        allowed_printer_classes: ['AQ44'],
        attributes: { finish: 'matte' },
        is_active: false,
      },
    ]);

    rows = db.prepare(
      `SELECT lane, printer_class, canonical_media_sku
       FROM eagle_lane_class_media_allowlist
       WHERE canonical_media_sku = ?`,
    ).all(mediaSku);
    assert.equal(rows.length, 0);
  });

  it('resolves normalized device media ids to canonical sku', () => {
    svc.upsertMediaAliases([
      {
        canonical_media_sku: 'AQ_MEDIA_EPSON_ENHANCED_MATTE',
        device_media_id: 'EPSON ENHANCED MATTE',
      },
      {
        canonical_media_sku: 'AQ_MEDIA_EPSON_ENHANCED_MATTE',
        device_media_id: 'ENHANCED-MATTE',
      },
    ]);

    const resolved = svc.resolveMediaAlias(' Epson  Enhanced-Matte ', 'global');
    assert.equal(resolved.matched, true);
    assert.equal(resolved.canonical_media_sku, 'AQ_MEDIA_EPSON_ENHANCED_MATTE');
    assert.equal(resolved.normalized_device_media_id, 'EPSON ENHANCED MATTE');
  });

  it('validates and seals immutable job package against preset/media constraints', () => {
    const published = svc.publishPresetBundle({
      preset_id: 'AQ44_PRESET_BUNDLE_STD',
      lane: 'AQ',
      printer_class: 'AQ44',
      version: 1,
      allowed_media_skus: [
        'AQ_MEDIA_EPSON_ENHANCED_MATTE',
        'AQ_MEDIA_EPSON_COLD_PRESS',
        'AQ_MEDIA_EPSON_HOT_PRESS',
      ],
      onyx_profile_map: {
        AQ_MEDIA_EPSON_ENHANCED_MATTE: 'ONYX_PROFILE_AQ44_EPSON_ENHANCED_MATTE_V1',
        AQ_MEDIA_EPSON_COLD_PRESS: 'ONYX_PROFILE_AQ44_EPSON_COLD_PRESS_V1',
        AQ_MEDIA_EPSON_HOT_PRESS: 'ONYX_PROFILE_AQ44_EPSON_HOT_PRESS_V1',
      },
      color_lock: {
        policy: 'locked',
        working_space: 'AdobeRGB1998',
        rendering_intent: 'relative_colorimetric',
        black_point_compensation: true,
      },
    });

    db.prepare(
      `INSERT INTO eagle_site_printers (
        printer_id,
        site_id,
        lane,
        printer_class,
        adapter,
        host,
        calibration_max_age_hours,
        media_source,
        enabled
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      'P_AQ44_01',
      'site_eagle_single_01',
      'AQ',
      'AQ44',
      'snmp',
      '10.30.0.41',
      24,
      'device_sensed',
      1,
    );

    const manifest = {
      job_package_version: '1.0',
      job_id: 'job_test_001',
      job_version: 1,
      tenant: {
        account_id: 'acct_test',
        project_id: 'proj_test',
      },
      color_lock: {
        policy: 'locked',
        preset_id: 'AQ44_PRESET_BUNDLE_STD',
        preset_version: 1,
        preset_hash: published.bundle_hash,
      },
      production: {
        site_id: 'site_eagle_single_01',
        printer_class: 'AQ44',
        target_printer_id: 'P_AQ44_01',
        media_sku: 'AQ_MEDIA_EPSON_ENHANCED_MATTE',
      },
      integrity: {
        idempotency_key: 'print_job:ord_001:line_001:v1',
      },
    };

    const validation = svc.validateJobPackage(manifest);
    assert.equal(validation.ok, true);
    assert.equal(validation.errors.length, 0);

    const sealed = svc.sealJobPackage(manifest, 'tester');
    assert.equal(sealed.job_id, 'job_test_001');
    assert.equal(sealed.job_version, 1);
    assert.equal(sealed.status, 'SEALED');

    // Idempotent seal with same manifest should return existing row
    const sealedAgain = svc.sealJobPackage(manifest, 'tester');
    assert.equal(sealedAgain.eagle_job_package_id, sealed.eagle_job_package_id);
  });

  it('enforces device-sensed media from site policy even when caller disables per-request flag', () => {
    const gate = svc.evaluateDispatchGate({
      job_id: 'job_test_001',
      job_version: 1,
      submit_printer_id: 'P_AQ44_01',
      require_device_sensed_media: false,
      calibration_age_hours: 1,
    });
    assert.equal(gate.ok, false);
    assert.ok(gate.errors.some((error: string) => error.includes('device_sensed_media_id is required')));
  });

  it('uses site-level mixed media policy over env-only automatic toggle', () => {
    const previous = process.env.EAGLE_MEDIA_POLICY_AUTOMATIC_ONLY;
    process.env.EAGLE_MEDIA_POLICY_AUTOMATIC_ONLY = 'true';
    try {
      db.prepare(
        `UPDATE eagle_sites
         SET media_policy_mode = 'mixed',
             media_policy_allow_operator_override = 1,
             media_policy_unknown_media_policy = 'hard_block'
         WHERE site_id = ?`,
      ).run('site_eagle_single_01');

      const gate = svc.evaluateDispatchGate({
        job_id: 'job_test_001',
        job_version: 1,
        submit_printer_id: 'P_AQ44_01',
        require_device_sensed_media: false,
        calibration_age_hours: 1,
      });
      assert.equal(gate.ok, true);
      assert.equal(gate.errors.length, 0);
    } finally {
      db.prepare(
        `UPDATE eagle_sites
         SET media_policy_mode = 'automatic_only',
             media_policy_allow_operator_override = 0,
             media_policy_unknown_media_policy = 'hard_block'
         WHERE site_id = ?`,
      ).run('site_eagle_single_01');

      if (typeof previous === 'undefined') delete process.env.EAGLE_MEDIA_POLICY_AUTOMATIC_ONLY;
      else process.env.EAGLE_MEDIA_POLICY_AUTOMATIC_ONLY = previous;
    }
  });

  it('tracks pipeline stage attempts, idempotency, and artifacts', () => {
    const startedPull = svc.startPipelineStage({
      job_id: 'job_test_001',
      job_version: 1,
      stage_name: 'JOB_100_PACKAGE_PULL',
      idempotency_key: 'pull:job_test_001:1',
      worker_id: 'worker-01',
      input: { source: 'service-test' },
    });
    assert.equal(startedPull.status, 'started');
    assert.equal(startedPull.attempt_no, 1);

    const startedPullAgain = svc.startPipelineStage({
      job_id: 'job_test_001',
      job_version: 1,
      stage_name: 'JOB_100_PACKAGE_PULL',
      idempotency_key: 'pull:job_test_001:1',
    });
    assert.equal(startedPullAgain.stage_run_id, startedPull.stage_run_id);

    const completePull = svc.completePipelineStage({
      job_id: 'job_test_001',
      job_version: 1,
      stage_name: 'JOB_100_PACKAGE_PULL',
      idempotency_key: 'pull:job_test_001:1',
      output: { pulled: true },
    });
    assert.equal(completePull.stage_run.status, 'succeeded');

    const startValidateAttempt1 = svc.startPipelineStage({
      job_id: 'job_test_001',
      job_version: 1,
      stage_name: 'JOB_110_VALIDATE_AND_LOCK',
      idempotency_key: 'lock:job_test_001:1:attempt1',
    });
    assert.equal(startValidateAttempt1.attempt_no, 1);

    const failValidateAttempt1 = svc.failPipelineStage({
      job_id: 'job_test_001',
      job_version: 1,
      stage_name: 'JOB_110_VALIDATE_AND_LOCK',
      idempotency_key: 'lock:job_test_001:1:attempt1',
      error_code: 'E_TEST',
      error_message: 'forced failure',
    });
    assert.equal(failValidateAttempt1.status, 'failed');

    const startValidateAttempt2 = svc.startPipelineStage({
      job_id: 'job_test_001',
      job_version: 1,
      stage_name: 'JOB_110_VALIDATE_AND_LOCK',
      idempotency_key: 'lock:job_test_001:1:attempt2',
    });
    assert.equal(startValidateAttempt2.attempt_no, 2);

    const completeValidateAttempt2 = svc.completePipelineStage({
      job_id: 'job_test_001',
      job_version: 1,
      stage_name: 'JOB_110_VALIDATE_AND_LOCK',
      idempotency_key: 'lock:job_test_001:1:attempt2',
      output: { validated: true },
    });
    assert.equal(completeValidateAttempt2.stage_run.status, 'succeeded');

    const startRender = svc.startPipelineStage({
      job_id: 'job_test_001',
      job_version: 1,
      stage_name: 'JOB_120_RENDER_DERIVATIVE',
      idempotency_key: 'render:job_test_001:1',
    });
    assert.equal(startRender.status, 'started');

    const completeRender = svc.completePipelineStage({
      job_id: 'job_test_001',
      job_version: 1,
      stage_name: 'JOB_120_RENDER_DERIVATIVE',
      idempotency_key: 'render:job_test_001:1',
      artifacts: [
        {
          artifact_type: 'derivative',
          artifact_uri: 's3://arc-cache/derivs/job_test_001/v1/render.tif',
          artifact_hash: 'sha256:jobtest001render',
        },
        {
          artifact_type: 'rip_log',
          artifact_uri: 'file:///eagle/cache/rip-logs/job_test_001/v1/render.log',
        },
      ],
    });
    assert.equal(completeRender.stage_run.status, 'succeeded');
    assert.equal(completeRender.artifacts.length, 2);

    const pipeline = svc.getPipelineState('job_test_001', 1);
    assert.ok(Array.isArray(pipeline.stages));
    assert.ok(pipeline.stages.length >= 4);
    assert.ok(Array.isArray(pipeline.artifacts));
    assert.ok(pipeline.artifacts.length >= 2);

    const bundle = svc.listPresetBundles({ lane: 'AQ', printer_class: 'AQ44', status: 'active' })[0];
    assert.ok(bundle);
    const manifestPrereq = {
      job_package_version: '1.0',
      job_id: 'job_test_prereq_001',
      job_version: 1,
      tenant: {
        account_id: 'acct_test',
        project_id: 'proj_test',
      },
      color_lock: {
        policy: 'locked',
        preset_id: 'AQ44_PRESET_BUNDLE_STD',
        preset_version: 1,
        preset_hash: bundle.bundle_hash,
      },
      production: {
        site_id: 'site_eagle_single_01',
        printer_class: 'AQ44',
        target_printer_id: 'P_AQ44_01',
        media_sku: 'AQ_MEDIA_EPSON_ENHANCED_MATTE',
      },
      integrity: {
        idempotency_key: 'print_job:ord_prereq_001:line_001:v1',
      },
    };
    svc.sealJobPackage(manifestPrereq, 'tester');

    assert.throws(() => {
      svc.startPipelineStage({
        job_id: 'job_test_prereq_001',
        job_version: 1,
        stage_name: 'JOB_130_RIP_SPOOL',
        idempotency_key: 'rip:job_test_prereq_001:1',
      });
    });
  });

  it('completes JOB_120/JOB_130 with worker helpers and blocks spool hash drift', () => {
    const bundle = svc.listPresetBundles({ lane: 'AQ', printer_class: 'AQ44', status: 'active' })[0];
    assert.ok(bundle);

    const manifest = {
      job_package_version: '1.0',
      job_id: 'job_worker_ops_001',
      job_version: 1,
      tenant: {
        account_id: 'acct_test',
        project_id: 'proj_test',
      },
      color_lock: {
        policy: 'locked',
        preset_id: 'AQ44_PRESET_BUNDLE_STD',
        preset_version: 1,
        preset_hash: bundle.bundle_hash,
      },
      production: {
        site_id: 'site_eagle_single_01',
        printer_class: 'AQ44',
        target_printer_id: 'P_AQ44_01',
        media_sku: 'AQ_MEDIA_EPSON_ENHANCED_MATTE',
      },
      integrity: {
        idempotency_key: 'print_job:worker_ops_ord_001:line_001:v1',
      },
    };
    svc.sealJobPackage(manifest, 'tester');

    const prereqStages: Array<{ stage_name: 'JOB_100_PACKAGE_PULL' | 'JOB_110_VALIDATE_AND_LOCK'; key: string }> = [
      { stage_name: 'JOB_100_PACKAGE_PULL', key: 'pull:job_worker_ops_001:1' },
      { stage_name: 'JOB_110_VALIDATE_AND_LOCK', key: 'lock:job_worker_ops_001:1' },
    ];
    for (const stage of prereqStages) {
      svc.startPipelineStage({
        job_id: 'job_worker_ops_001',
        job_version: 1,
        stage_name: stage.stage_name,
        idempotency_key: stage.key,
      });
      svc.completePipelineStage({
        job_id: 'job_worker_ops_001',
        job_version: 1,
        stage_name: stage.stage_name,
        idempotency_key: stage.key,
      });
    }

    const render = svc.completeRenderDerivative({
      job_id: 'job_worker_ops_001',
      job_version: 1,
      derivative_uri: 's3://arc-cache/derivs/job_worker_ops_001/v1/render.tif',
      derivative_hash: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
      worker_id: 'ripworker-ops-01',
    });
    assert.equal(render.completed, true);
    assert.equal(render.stage_run?.stage_name, 'JOB_120_RENDER_DERIVATIVE');
    assert.equal(render.stage_run?.status, 'succeeded');

    const rip = svc.completeRipSpool({
      job_id: 'job_worker_ops_001',
      job_version: 1,
      spool_uri: 'file:///eagle/cache/spools/job_worker_ops_001/v1/spool.prn',
      spool_hash: 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
      rip_log_uri: 'file:///eagle/cache/rip-logs/job_worker_ops_001/v1/rip.log',
      worker_id: 'ripworker-ops-01',
    });
    assert.equal(rip.completed, true);
    assert.equal(rip.stage_run?.stage_name, 'JOB_130_RIP_SPOOL');
    assert.equal(rip.stage_run?.status, 'succeeded');
    assert.ok(rip.artifacts.some((artifact: any) => artifact.artifact_type === 'spool'));

    const drift = svc.completeRipSpool({
      job_id: 'job_worker_ops_001',
      job_version: 1,
      spool_uri: 'file:///eagle/cache/spools/job_worker_ops_001/v1/spool-rerun.prn',
      spool_hash: 'cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc',
      worker_id: 'ripworker-ops-02',
    });
    assert.equal(drift.completed, false);
    assert.equal(drift.stage_run, null);
    assert.ok(drift.warnings.some((warning) => warning.includes('spool hash drift detected')));
  });

  it('executes JOB_140 worker dispatch atomically with firmware snapshot metadata', () => {
    const fixture = createDispatchFixture('job-dispatch-exec-001');
    db.prepare(
      `INSERT OR IGNORE INTO eagle_site_printers (
        printer_id,
        site_id,
        lane,
        printer_class,
        adapter,
        host,
        calibration_max_age_hours,
        media_source,
        enabled
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run('P_AQ44_EXEC_01', 'site_eagle_single_01', 'AQ', 'AQ44', 'snmp', '10.30.0.171', 24, 'device_sensed', 1);
    db.prepare(
      `INSERT OR IGNORE INTO eagle_dispatch_queues (
        dispatch_queue_id,
        site_id,
        printer_id,
        lane,
        printer_class,
        queue_path,
        state
      ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run('DQ_P_AQ44_EXEC_01', 'site_eagle_single_01', 'P_AQ44_EXEC_01', 'AQ', 'AQ44', fixture.queue_path, 'active');

    svc.upsertMediaAliases([
      {
        canonical_media_sku: 'AQ_MEDIA_EPSON_ENHANCED_MATTE',
        device_media_id: 'AQ44 EXEC SENSOR',
      },
    ]);

    const bundle = svc.listPresetBundles({ lane: 'AQ', printer_class: 'AQ44', status: 'active' })[0];
    assert.ok(bundle);
    svc.sealJobPackage({
      job_package_version: '1.0',
      job_id: 'job_dispatch_exec_001',
      job_version: 1,
      tenant: {
        account_id: 'acct_dispatch_exec',
        project_id: 'proj_dispatch_exec',
      },
      color_lock: {
        policy: 'locked',
        preset_id: String(bundle.preset_id),
        preset_version: Number(bundle.version),
        preset_hash: String(bundle.bundle_hash),
      },
      production: {
        site_id: 'site_eagle_single_01',
        printer_class: 'AQ44',
        media_sku: 'AQ_MEDIA_EPSON_ENHANCED_MATTE',
      },
      integrity: {
        idempotency_key: 'print_job:dispatch_exec_ord_001:line_001:v1',
      },
    }, 'tester');

    const stageSequence: Array<{ stage_name: 'JOB_100_PACKAGE_PULL' | 'JOB_110_VALIDATE_AND_LOCK' | 'JOB_120_RENDER_DERIVATIVE'; key: string }> = [
      { stage_name: 'JOB_100_PACKAGE_PULL', key: 'pull:job_dispatch_exec_001:1' },
      { stage_name: 'JOB_110_VALIDATE_AND_LOCK', key: 'lock:job_dispatch_exec_001:1' },
      { stage_name: 'JOB_120_RENDER_DERIVATIVE', key: 'render:job_dispatch_exec_001:1' },
    ];
    for (const stage of stageSequence) {
      svc.startPipelineStage({
        job_id: 'job_dispatch_exec_001',
        job_version: 1,
        stage_name: stage.stage_name,
        idempotency_key: stage.key,
      });
      svc.completePipelineStage({
        job_id: 'job_dispatch_exec_001',
        job_version: 1,
        stage_name: stage.stage_name,
        idempotency_key: stage.key,
      });
    }

    const rip = svc.completeRipSpool({
      job_id: 'job_dispatch_exec_001',
      job_version: 1,
      spool_uri: fixture.spool_uri,
      spool_hash: fixture.spool_hash,
      worker_id: 'ripworker-exec-01',
    });
    assert.equal(rip.completed, true);

    const dispatch = svc.executePrintDispatch({
      job_id: 'job_dispatch_exec_001',
      job_version: 1,
      worker_id: 'dispatch-worker-1',
      dispatch_metadata: {
        spool_hash: fixture.spool_hash,
      },
      printer_snapshot: {
        firmware: 'v1.2.3',
        status: 'READY',
      },
      candidates: [
        {
          printer_id: 'P_AQ44_EXEC_01',
          status: 'READY',
          queue_depth: 0,
          warning_count_last_n_minutes: 0,
          sensed_media_id: 'AQ44 EXEC SENSOR',
          calibration_age_hours: 1,
        },
      ],
    });

    assert.equal(dispatch.dispatched, true);
    assert.ok(dispatch.selection);
    assert.ok(dispatch.reservation);
    assert.equal(dispatch.reservation?.status, 'consumed');
    assert.ok(dispatch.stage_run);
    assert.equal(dispatch.stage_run?.stage_name, 'JOB_140_PRINT_DISPATCH');
    assert.equal(dispatch.stage_run?.status, 'succeeded');

    const stageOutput = dispatch.stage_run?.output_json
      ? JSON.parse(String(dispatch.stage_run.output_json))
      : {};
    assert.equal(stageOutput.metadata.firmware_state_snapshot.firmware, 'v1.2.3');
    assert.equal(stageOutput.metadata.spool_hash, fixture.spool_hash);
    assert.equal(stageOutput.metadata.spool_handoff.handoff_hash, fixture.spool_hash);
    assert.ok(String(stageOutput.metadata.spool_handoff.handoff_uri).startsWith('file://'));

    const queueFiles = readdirSync(fixture.queue_path);
    assert.equal(queueFiles.length, 1);
    assert.ok(existsSync(path.join(fixture.queue_path, queueFiles[0])));

    const idempotent = svc.executePrintDispatch({
      job_id: 'job_dispatch_exec_001',
      job_version: 1,
      candidates: [
        {
          printer_id: 'P_AQ44_EXEC_01',
          status: 'READY',
          queue_depth: 0,
          warning_count_last_n_minutes: 0,
          sensed_media_id: 'AQ44 EXEC SENSOR',
          calibration_age_hours: 1,
        },
      ],
    });
    assert.equal(idempotent.dispatched, true);
    assert.equal(idempotent.summary.idempotent, true);
    assert.equal(idempotent.stage_run?.stage_run_id, dispatch.stage_run?.stage_run_id);
  });

  it('creates dispatch exception requests when worker dispatch cannot select a target', () => {
    const bundle = svc.listPresetBundles({ lane: 'AQ', printer_class: 'AQ44', status: 'active' })[0];
    assert.ok(bundle);
    svc.sealJobPackage({
      job_package_version: '1.0',
      job_id: 'job_dispatch_exec_fail_001',
      job_version: 1,
      tenant: {
        account_id: 'acct_dispatch_exec',
        project_id: 'proj_dispatch_exec',
      },
      color_lock: {
        policy: 'locked',
        preset_id: String(bundle.preset_id),
        preset_version: Number(bundle.version),
        preset_hash: String(bundle.bundle_hash),
      },
      production: {
        site_id: 'site_eagle_single_01',
        printer_class: 'AQ44',
        media_sku: 'AQ_MEDIA_EPSON_ENHANCED_MATTE',
      },
      integrity: {
        idempotency_key: 'print_job:dispatch_exec_fail_ord_001:line_001:v1',
      },
    }, 'tester');

    const stageSequence: Array<{ stage_name: 'JOB_100_PACKAGE_PULL' | 'JOB_110_VALIDATE_AND_LOCK' | 'JOB_120_RENDER_DERIVATIVE' | 'JOB_130_RIP_SPOOL'; key: string }> = [
      { stage_name: 'JOB_100_PACKAGE_PULL', key: 'pull:job_dispatch_exec_fail_001:1' },
      { stage_name: 'JOB_110_VALIDATE_AND_LOCK', key: 'lock:job_dispatch_exec_fail_001:1' },
      { stage_name: 'JOB_120_RENDER_DERIVATIVE', key: 'render:job_dispatch_exec_fail_001:1' },
      { stage_name: 'JOB_130_RIP_SPOOL', key: 'rip:job_dispatch_exec_fail_001:1' },
    ];
    for (const stage of stageSequence) {
      svc.startPipelineStage({
        job_id: 'job_dispatch_exec_fail_001',
        job_version: 1,
        stage_name: stage.stage_name,
        idempotency_key: stage.key,
      });
      svc.completePipelineStage({
        job_id: 'job_dispatch_exec_fail_001',
        job_version: 1,
        stage_name: stage.stage_name,
        idempotency_key: stage.key,
      });
    }

    const failed = svc.executePrintDispatch({
      job_id: 'job_dispatch_exec_fail_001',
      job_version: 1,
      worker_id: 'dispatch-worker-fail',
      candidates: [
        {
          printer_id: 'P_AQ44_EXEC_01',
          status: 'ERROR',
          queue_depth: 0,
          warning_count_last_n_minutes: 0,
          sensed_media_id: 'AQ44 EXEC SENSOR',
          calibration_age_hours: 1,
        },
      ],
    });
    assert.equal(failed.dispatched, false);
    assert.ok(failed.auto_exception_request);
    assert.equal(failed.auto_exception_request?.status, 'pending');
    assert.equal(failed.auto_exception_request?.reason_code, 'EXC_DISPATCH_TARGET_BLOCKED');

    const duplicate = svc.executePrintDispatch({
      job_id: 'job_dispatch_exec_fail_001',
      job_version: 1,
      worker_id: 'dispatch-worker-fail',
      candidates: [
        {
          printer_id: 'P_AQ44_EXEC_01',
          status: 'ERROR',
          queue_depth: 0,
          warning_count_last_n_minutes: 0,
          sensed_media_id: 'AQ44 EXEC SENSOR',
          calibration_age_hours: 1,
        },
      ],
    });
    assert.equal(duplicate.dispatched, false);
    assert.equal(
      duplicate.auto_exception_request?.exception_id,
      failed.auto_exception_request?.exception_id,
    );
  });

  it('fails JOB_140 when spool handoff checksum verification fails', () => {
    const fixture = createDispatchFixture('job-dispatch-handoff-fail-001');
    db.prepare(
      `INSERT OR IGNORE INTO eagle_site_printers (
        printer_id,
        site_id,
        lane,
        printer_class,
        adapter,
        host,
        calibration_max_age_hours,
        media_source,
        enabled
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run('P_AQ44_HANDOFF_FAIL_01', 'site_eagle_single_01', 'AQ', 'AQ44', 'snmp', '10.30.0.191', 24, 'device_sensed', 1);
    db.prepare(
      `INSERT OR IGNORE INTO eagle_dispatch_queues (
        dispatch_queue_id,
        site_id,
        printer_id,
        lane,
        printer_class,
        queue_path,
        state
      ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      'DQ_P_AQ44_HANDOFF_FAIL_01',
      'site_eagle_single_01',
      'P_AQ44_HANDOFF_FAIL_01',
      'AQ',
      'AQ44',
      fixture.queue_path,
      'active',
    );

    svc.upsertMediaAliases([
      {
        canonical_media_sku: 'AQ_MEDIA_EPSON_ENHANCED_MATTE',
        device_media_id: 'AQ44 HANDOFF FAIL SENSOR',
      },
    ]);

    const bundle = svc.listPresetBundles({ lane: 'AQ', printer_class: 'AQ44', status: 'active' })[0];
    assert.ok(bundle);
    svc.sealJobPackage({
      job_package_version: '1.0',
      job_id: 'job_dispatch_handoff_fail_001',
      job_version: 1,
      tenant: {
        account_id: 'acct_dispatch_exec',
        project_id: 'proj_dispatch_exec',
      },
      color_lock: {
        policy: 'locked',
        preset_id: String(bundle.preset_id),
        preset_version: Number(bundle.version),
        preset_hash: String(bundle.bundle_hash),
      },
      production: {
        site_id: 'site_eagle_single_01',
        printer_class: 'AQ44',
        media_sku: 'AQ_MEDIA_EPSON_ENHANCED_MATTE',
      },
      integrity: {
        idempotency_key: 'print_job:dispatch_handoff_fail_ord_001:line_001:v1',
      },
    }, 'tester');

    const stageSequence: Array<{ stage_name: 'JOB_100_PACKAGE_PULL' | 'JOB_110_VALIDATE_AND_LOCK' | 'JOB_120_RENDER_DERIVATIVE'; key: string }> = [
      { stage_name: 'JOB_100_PACKAGE_PULL', key: 'pull:job_dispatch_handoff_fail_001:1' },
      { stage_name: 'JOB_110_VALIDATE_AND_LOCK', key: 'lock:job_dispatch_handoff_fail_001:1' },
      { stage_name: 'JOB_120_RENDER_DERIVATIVE', key: 'render:job_dispatch_handoff_fail_001:1' },
    ];
    for (const stage of stageSequence) {
      svc.startPipelineStage({
        job_id: 'job_dispatch_handoff_fail_001',
        job_version: 1,
        stage_name: stage.stage_name,
        idempotency_key: stage.key,
      });
      svc.completePipelineStage({
        job_id: 'job_dispatch_handoff_fail_001',
        job_version: 1,
        stage_name: stage.stage_name,
        idempotency_key: stage.key,
      });
    }

    const rip = svc.completeRipSpool({
      job_id: 'job_dispatch_handoff_fail_001',
      job_version: 1,
      spool_uri: fixture.spool_uri,
      spool_hash: fixture.spool_hash,
      worker_id: 'ripworker-handoff-fail-01',
    });
    assert.equal(rip.completed, true);

    db.prepare(
      `UPDATE eagle_job_artifacts
       SET artifact_hash = ?
       WHERE job_id = ?
         AND job_version = 1
         AND artifact_type = 'spool'`,
    ).run(`sha256:${'f'.repeat(64)}`, 'job_dispatch_handoff_fail_001');

    const failed = svc.executePrintDispatch({
      job_id: 'job_dispatch_handoff_fail_001',
      job_version: 1,
      worker_id: 'dispatch-worker-handoff-fail',
      candidates: [
        {
          printer_id: 'P_AQ44_HANDOFF_FAIL_01',
          status: 'READY',
          queue_depth: 0,
          warning_count_last_n_minutes: 0,
          sensed_media_id: 'AQ44 HANDOFF FAIL SENSOR',
          calibration_age_hours: 1,
        },
      ],
    });
    assert.equal(failed.dispatched, false);
    assert.equal(failed.auto_exception_request?.reason_code, 'EXC_DISPATCH_ERROR');
    assert.ok(failed.errors.some((error: string) => error.includes('dispatch spool handoff failed')));

    const stage140 = db.prepare(
      `SELECT status, error_code
       FROM eagle_job_stage_runs
       WHERE job_id = ?
         AND job_version = 1
         AND stage_name = 'JOB_140_PRINT_DISPATCH'
       ORDER BY created_at DESC
       LIMIT 1`,
    ).get('job_dispatch_handoff_fail_001') as { status: string; error_code: string | null } | undefined;
    assert.ok(stage140);
    assert.equal(stage140?.status, 'failed');
    assert.equal(stage140?.error_code, 'E_DISPATCH_HANDOFF');
  });

  it('ingests hotfolder inbound payloads with deterministic filename checks', () => {
    const bundle = svc.listPresetBundles({ lane: 'AQ', printer_class: 'AQ44', status: 'active' })[0];
    assert.ok(bundle);

    const manifest = {
      job_package_version: '1.0',
      job_id: 'job_hotfolder_001',
      job_version: 1,
      tenant: {
        account_id: 'acct_test',
        project_id: 'proj_test',
      },
      color_lock: {
        policy: 'locked',
        preset_id: 'AQ44_PRESET_BUNDLE_STD',
        preset_version: 1,
        preset_hash: bundle.bundle_hash,
      },
      production: {
        site_id: 'site_eagle_single_01',
        printer_class: 'AQ44',
        target_printer_id: 'P_AQ44_01',
        media_sku: 'AQ_MEDIA_EPSON_ENHANCED_MATTE',
      },
      integrity: {
        idempotency_key: 'print_job:ord_hot_001:line_001:v1',
      },
    };

    const accepted = svc.ingestHotfolderInbound({
      rip_queue_id: 'RIP_AQ44',
      media_sku: 'AQ_MEDIA_EPSON_ENHANCED_MATTE',
      inbound_filename: `job_hotfolder_001__v1__${bundle.bundle_hash}__AQ44__AQ_MEDIA_EPSON_ENHANCED_MATTE.json`,
      manifest,
      artifact_ref: {
        job_id: 'job_hotfolder_001',
        job_version: 1,
        derivative_render_uri: 's3://arc-cache/derivs/job_hotfolder_001/v1/render.tif',
        derivative_render_hash: 'sha256:hotfolderderivative001',
      },
    });

    assert.equal(accepted.accepted, true);
    assert.equal(accepted.status, 'accepted');
    assert.equal(accepted.stage_run?.stage_name, 'JOB_100_PACKAGE_PULL');
    assert.equal(accepted.stage_run?.status, 'succeeded');
    assert.equal(accepted.validation_stage_run?.stage_name, 'JOB_110_VALIDATE_AND_LOCK');
    assert.equal(accepted.validation_stage_run?.status, 'succeeded');
    assert.ok(Array.isArray(accepted.artifacts));
    assert.ok((accepted.artifacts?.length ?? 0) >= 1);

    const rejected = svc.ingestHotfolderInbound({
      rip_queue_id: 'RIP_AQ44',
      media_sku: 'AQ_MEDIA_EPSON_ENHANCED_MATTE',
      inbound_filename: `job_hotfolder_001__v1__${bundle.bundle_hash}__AQ44__AQ_MEDIA_EPSON_COLD_PRESS.json`,
      manifest,
    });

    assert.equal(rejected.accepted, false);
    assert.equal(rejected.status, 'rejected');
    assert.ok(rejected.errors.some((err: string) => err.includes('filename media_sku')));
    assert.ok(String(rejected.routing.fail_path).includes('/fail/'));

    const unknownQueue = svc.ingestHotfolderInbound({
      rip_queue_id: 'RIP_UNKNOWN',
      media_sku: 'AQ_MEDIA_EPSON_ENHANCED_MATTE',
      inbound_filename: `job_hotfolder_001__v1__${bundle.bundle_hash}__AQ44__AQ_MEDIA_EPSON_ENHANCED_MATTE.json`,
      manifest,
    });
    assert.equal(unknownQueue.accepted, false);
    assert.equal(unknownQueue.status, 'rejected');
    assert.ok(unknownQueue.errors.some((err: string) => err.includes('not declared in rip queue registry')));
  });

  it('selects dispatch target by score and manages reservation lifecycle', () => {
    db.prepare(
      `INSERT OR IGNORE INTO eagle_site_printers (
        printer_id,
        site_id,
        lane,
        printer_class,
        adapter,
        host,
        calibration_max_age_hours,
        media_source,
        enabled
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run('P_AQ44_SEL_01', 'site_eagle_single_01', 'AQ', 'AQ44', 'snmp', '10.30.0.81', 24, 'device_sensed', 1);
    db.prepare(
      `INSERT OR IGNORE INTO eagle_site_printers (
        printer_id,
        site_id,
        lane,
        printer_class,
        adapter,
        host,
        calibration_max_age_hours,
        media_source,
        enabled
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run('P_AQ44_SEL_02', 'site_eagle_single_01', 'AQ', 'AQ44', 'snmp', '10.30.0.82', 24, 'device_sensed', 1);

    db.prepare(
      `INSERT OR IGNORE INTO eagle_dispatch_queues (
        dispatch_queue_id,
        site_id,
        printer_id,
        lane,
        printer_class,
        queue_path,
        state
      ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run('DQ_P_AQ44_SEL_01', 'site_eagle_single_01', 'P_AQ44_SEL_01', 'AQ', 'AQ44', '/eagle/dispatch/P_AQ44_SEL_01/queue', 'active');
    db.prepare(
      `INSERT OR IGNORE INTO eagle_dispatch_queues (
        dispatch_queue_id,
        site_id,
        printer_id,
        lane,
        printer_class,
        queue_path,
        state
      ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run('DQ_P_AQ44_SEL_02', 'site_eagle_single_01', 'P_AQ44_SEL_02', 'AQ', 'AQ44', '/eagle/dispatch/P_AQ44_SEL_02/queue', 'active');

    const bundle = svc.publishPresetBundle({
      preset_id: 'AQ44_PRESET_BUNDLE_SELECT',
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

    svc.upsertMediaAliases([
      {
        canonical_media_sku: 'AQ_MEDIA_EPSON_ENHANCED_MATTE',
        device_media_id: 'ENHANCED MATTE SENSOR',
      },
    ]);

    svc.sealJobPackage({
      job_package_version: '1.0',
      job_id: 'job_dispatch_select_001',
      job_version: 1,
      tenant: {
        account_id: 'acct_dispatch',
        project_id: 'proj_dispatch',
      },
      color_lock: {
        policy: 'locked',
        preset_id: 'AQ44_PRESET_BUNDLE_SELECT',
        preset_version: 1,
        preset_hash: bundle.bundle_hash,
      },
      production: {
        site_id: 'site_eagle_single_01',
        printer_class: 'AQ44',
        media_sku: 'AQ_MEDIA_EPSON_ENHANCED_MATTE',
      },
      integrity: {
        idempotency_key: 'print_job:dispatch_select_ord_001:line_001:v1',
      },
    }, 'tester');

    const selected = svc.selectDispatchTarget({
      job_id: 'job_dispatch_select_001',
      job_version: 1,
      reservation_ttl_seconds: 120,
      require_device_sensed_media: true,
      candidates: [
        {
          printer_id: 'P_AQ44_SEL_01',
          status: 'READY',
          queue_depth: 8,
          warning_count_last_n_minutes: 1,
          sensed_media_id: 'ENHANCED MATTE SENSOR',
          calibration_age_hours: 2,
        },
        {
          printer_id: 'P_AQ44_SEL_02',
          status: 'READY',
          queue_depth: 1,
          warning_count_last_n_minutes: 0,
          sensed_media_id: 'ENHANCED MATTE SENSOR',
          calibration_age_hours: 2,
        },
      ],
    });

    assert.equal(selected.ok, true);
    assert.ok(selected.selected);
    assert.equal(selected.selected?.printer_id, 'P_AQ44_SEL_02');
    assert.equal(selected.selected?.dispatch_queue_id, 'DQ_P_AQ44_SEL_02');

    const selectedAgain = svc.selectDispatchTarget({
      job_id: 'job_dispatch_select_001',
      job_version: 1,
      reservation_ttl_seconds: 120,
      require_device_sensed_media: true,
      candidates: [
        {
          printer_id: 'P_AQ44_SEL_01',
          status: 'READY',
          queue_depth: 0,
          warning_count_last_n_minutes: 0,
          sensed_media_id: 'ENHANCED MATTE SENSOR',
          calibration_age_hours: 1,
        },
        {
          printer_id: 'P_AQ44_SEL_02',
          status: 'READY',
          queue_depth: 0,
          warning_count_last_n_minutes: 0,
          sensed_media_id: 'ENHANCED MATTE SENSOR',
          calibration_age_hours: 1,
        },
      ],
    });

    assert.equal(selectedAgain.ok, true);
    assert.equal(selectedAgain.selected?.reservation_id, selected.selected?.reservation_id);

    const released = svc.releaseDispatchReservation({
      reservation_id: String(selected.selected?.reservation_id),
      released_by: 'operator-1',
      reason: 'dispatch_complete',
    });
    assert.equal(released.status, 'released');

    const selectedAfterRelease = svc.selectDispatchTarget({
      job_id: 'job_dispatch_select_001',
      job_version: 1,
      reservation_ttl_seconds: 120,
      require_device_sensed_media: true,
      candidates: [
        {
          printer_id: 'P_AQ44_SEL_01',
          status: 'READY',
          queue_depth: 2,
          warning_count_last_n_minutes: 0,
          sensed_media_id: 'ENHANCED MATTE SENSOR',
          calibration_age_hours: 1,
        },
        {
          printer_id: 'P_AQ44_SEL_02',
          status: 'READY',
          queue_depth: 1,
          warning_count_last_n_minutes: 0,
          sensed_media_id: 'ENHANCED MATTE SENSOR',
          calibration_age_hours: 1,
        },
      ],
    });

    assert.equal(selectedAfterRelease.ok, true);
    assert.notEqual(selectedAfterRelease.selected?.reservation_id, selected.selected?.reservation_id);
  });

  it('consumes dispatch reservation and persists reservation_id into JOB_140 output', () => {
    const fixture = createDispatchFixture('job-dispatch-consume-001');
    db.prepare(
      `INSERT OR IGNORE INTO eagle_site_printers (
        printer_id,
        site_id,
        lane,
        printer_class,
        adapter,
        host,
        calibration_max_age_hours,
        media_source,
        enabled
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run('P_AQ44_CONSUME_01', 'site_eagle_single_01', 'AQ', 'AQ44', 'snmp', '10.30.0.91', 24, 'device_sensed', 1);
    db.prepare(
      `INSERT OR IGNORE INTO eagle_dispatch_queues (
        dispatch_queue_id,
        site_id,
        printer_id,
        lane,
        printer_class,
        queue_path,
        state
      ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run('DQ_P_AQ44_CONSUME_01', 'site_eagle_single_01', 'P_AQ44_CONSUME_01', 'AQ', 'AQ44', fixture.queue_path, 'active');

    const bundle = svc.publishPresetBundle({
      preset_id: 'AQ44_PRESET_BUNDLE_DISPATCH_CONSUME',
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

    svc.upsertMediaAliases([
      {
        canonical_media_sku: 'AQ_MEDIA_EPSON_ENHANCED_MATTE',
        device_media_id: 'ENHANCED MATTE SENSOR',
      },
    ]);

    svc.sealJobPackage({
      job_package_version: '1.0',
      job_id: 'job_dispatch_consume_001',
      job_version: 1,
      tenant: {
        account_id: 'acct_dispatch',
        project_id: 'proj_dispatch',
      },
      color_lock: {
        policy: 'locked',
        preset_id: 'AQ44_PRESET_BUNDLE_DISPATCH_CONSUME',
        preset_version: 1,
        preset_hash: bundle.bundle_hash,
      },
      production: {
        site_id: 'site_eagle_single_01',
        printer_class: 'AQ44',
        media_sku: 'AQ_MEDIA_EPSON_ENHANCED_MATTE',
      },
      integrity: {
        idempotency_key: 'print_job:dispatch_consume_ord_001:line_001:v1',
      },
    }, 'tester');

    svc.startPipelineStage({
      job_id: 'job_dispatch_consume_001',
      job_version: 1,
      stage_name: 'JOB_100_PACKAGE_PULL',
      idempotency_key: 'pull:job_dispatch_consume_001:1',
    });
    svc.completePipelineStage({
      job_id: 'job_dispatch_consume_001',
      job_version: 1,
      stage_name: 'JOB_100_PACKAGE_PULL',
      idempotency_key: 'pull:job_dispatch_consume_001:1',
    });
    svc.startPipelineStage({
      job_id: 'job_dispatch_consume_001',
      job_version: 1,
      stage_name: 'JOB_110_VALIDATE_AND_LOCK',
      idempotency_key: 'lock:job_dispatch_consume_001:1',
    });
    svc.completePipelineStage({
      job_id: 'job_dispatch_consume_001',
      job_version: 1,
      stage_name: 'JOB_110_VALIDATE_AND_LOCK',
      idempotency_key: 'lock:job_dispatch_consume_001:1',
    });
    svc.startPipelineStage({
      job_id: 'job_dispatch_consume_001',
      job_version: 1,
      stage_name: 'JOB_120_RENDER_DERIVATIVE',
      idempotency_key: 'render:job_dispatch_consume_001:1',
    });
    svc.completePipelineStage({
      job_id: 'job_dispatch_consume_001',
      job_version: 1,
      stage_name: 'JOB_120_RENDER_DERIVATIVE',
      idempotency_key: 'render:job_dispatch_consume_001:1',
    });
    const rip = svc.completeRipSpool({
      job_id: 'job_dispatch_consume_001',
      job_version: 1,
      spool_uri: fixture.spool_uri,
      spool_hash: fixture.spool_hash,
      worker_id: 'ripworker-consume-01',
    });
    assert.equal(rip.completed, true);

    const selection = svc.selectDispatchTarget({
      job_id: 'job_dispatch_consume_001',
      job_version: 1,
      reservation_ttl_seconds: 120,
      require_device_sensed_media: true,
      candidates: [
        {
          printer_id: 'P_AQ44_CONSUME_01',
          status: 'READY',
          queue_depth: 1,
          warning_count_last_n_minutes: 0,
          sensed_media_id: 'ENHANCED MATTE SENSOR',
          calibration_age_hours: 1,
        },
      ],
    });
    assert.equal(selection.ok, true);
    const reservationId = String(selection.selected?.reservation_id);

    const consumed = svc.consumeDispatchReservation({
      reservation_id: reservationId,
      consumed_by: 'agent-dispatch',
      dispatch_metadata: {
        spool_hash: fixture.spool_hash,
      },
    });
    assert.equal(consumed.reservation.status, 'consumed');
    assert.equal(consumed.stage_run.stage_name, 'JOB_140_PRINT_DISPATCH');
    assert.equal(consumed.stage_run.status, 'succeeded');

    const pipeline = svc.getPipelineState('job_dispatch_consume_001', 1);
    const dispatchStage = pipeline.stages.find((row: any) => row.stage_name === 'JOB_140_PRINT_DISPATCH');
    assert.ok(dispatchStage);
    const output = dispatchStage?.output_json ? JSON.parse(String(dispatchStage.output_json)) : {};
    assert.equal(output.reservation_id, reservationId);
    assert.equal(output.metadata.spool_handoff.handoff_hash, fixture.spool_hash);

    const pkg = svc.getJobPackage('job_dispatch_consume_001', 1);
    assert.equal(pkg.status, 'DISPATCHED');
  });

  it('records telemetry events with normalized severity and printer context', () => {
    db.prepare(
      `INSERT OR IGNORE INTO eagle_site_printers (
        printer_id,
        site_id,
        lane,
        printer_class,
        adapter,
        host,
        calibration_max_age_hours,
        media_source,
        enabled
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      'P_AQ44_01',
      'site_eagle_single_01',
      'AQ',
      'AQ44',
      'snmp',
      '10.30.0.41',
      24,
      'device_sensed',
      1,
    );

    const result = svc.appendTelemetryEvents({
      job_id: 'job_tel_001',
      job_version: 1,
      printer_id: 'P_AQ44_01',
      events: [
        { type: 'PRINT_START', ts: '2026-02-20T01:00:00Z' },
        { type: 'ERROR', ts: '2026-02-20T01:05:00Z', payload: { code: 'E1234' } },
      ],
    });
    assert.equal(result.count, 2);

    const rows = db.prepare(
      `SELECT site_id, printer_id, event_type, severity
       FROM eagle_telemetry_events
       WHERE job_id = 'job_tel_001'
       ORDER BY event_ts ASC`,
    ).all();
    assert.equal(rows.length, 2);
    assert.equal(rows[0].site_id, 'site_eagle_single_01');
    assert.equal(rows[0].printer_id, 'P_AQ44_01');
    assert.equal(rows[0].event_type, 'PRINT_START');
    assert.equal(rows[0].severity, 'info');
    assert.equal(rows[1].event_type, 'ERROR');
    assert.equal(rows[1].severity, 'error');
  });

  it('correlates telemetry against consumed dispatch reservation and writes JOB_150 artifact', () => {
    const fixture = createDispatchFixture('job-tel-correlate-001');
    db.prepare(
      `INSERT OR IGNORE INTO eagle_site_printers (
        printer_id,
        site_id,
        lane,
        printer_class,
        adapter,
        host,
        calibration_max_age_hours,
        media_source,
        enabled
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      'P_AQ44_CORRELATE_01',
      'site_eagle_single_01',
      'AQ',
      'AQ44',
      'snmp',
      '10.30.0.81',
      24,
      'device_sensed',
      1,
    );
    db.prepare(
      `INSERT OR IGNORE INTO eagle_dispatch_queues (
        dispatch_queue_id,
        site_id,
        printer_id,
        lane,
        printer_class,
        queue_path,
        state
      ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      'DQ_P_AQ44_CORRELATE_01',
      'site_eagle_single_01',
      'P_AQ44_CORRELATE_01',
      'AQ',
      'AQ44',
      fixture.queue_path,
      'active',
    );

    const bundle = svc.publishPresetBundle({
      preset_id: 'AQ44_PRESET_BUNDLE_TELEMETRY_CORRELATE',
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

    svc.upsertMediaAliases([
      {
        canonical_media_sku: 'AQ_MEDIA_EPSON_ENHANCED_MATTE',
        device_media_id: 'ENHANCED MATTE CORRELATE',
      },
    ]);

    svc.sealJobPackage({
      job_package_version: '1.0',
      job_id: 'job_tel_correlate_001',
      job_version: 1,
      tenant: {
        account_id: 'acct_tel_correlate',
        project_id: 'proj_tel_correlate',
      },
      color_lock: {
        policy: 'locked',
        preset_id: 'AQ44_PRESET_BUNDLE_TELEMETRY_CORRELATE',
        preset_version: 1,
        preset_hash: bundle.bundle_hash,
      },
      production: {
        site_id: 'site_eagle_single_01',
        printer_class: 'AQ44',
        media_sku: 'AQ_MEDIA_EPSON_ENHANCED_MATTE',
      },
      integrity: {
        idempotency_key: 'print_job:tel_correlate_ord_001:line_001:v1',
      },
    }, 'tester');

    const stages: Array<{ stage_name: string; key: string }> = [
      { stage_name: 'JOB_100_PACKAGE_PULL', key: 'pull:job_tel_correlate_001:1' },
      { stage_name: 'JOB_110_VALIDATE_AND_LOCK', key: 'lock:job_tel_correlate_001:1' },
      { stage_name: 'JOB_120_RENDER_DERIVATIVE', key: 'render:job_tel_correlate_001:1' },
    ];
    for (const stage of stages) {
      svc.startPipelineStage({
        job_id: 'job_tel_correlate_001',
        job_version: 1,
        stage_name: stage.stage_name,
        idempotency_key: stage.key,
      });
      svc.completePipelineStage({
        job_id: 'job_tel_correlate_001',
        job_version: 1,
        stage_name: stage.stage_name,
        idempotency_key: stage.key,
      });
    }
    const rip = svc.completeRipSpool({
      job_id: 'job_tel_correlate_001',
      job_version: 1,
      spool_uri: fixture.spool_uri,
      spool_hash: fixture.spool_hash,
      worker_id: 'ripworker-correlate-01',
    });
    assert.equal(rip.completed, true);

    const selection = svc.selectDispatchTarget({
      job_id: 'job_tel_correlate_001',
      job_version: 1,
      reservation_ttl_seconds: 120,
      require_device_sensed_media: true,
      candidates: [
        {
          printer_id: 'P_AQ44_CORRELATE_01',
          status: 'READY',
          queue_depth: 1,
          warning_count_last_n_minutes: 0,
          sensed_media_id: 'ENHANCED MATTE CORRELATE',
          calibration_age_hours: 2,
        },
      ],
    });
    assert.equal(selection.ok, true);
    const reservationId = String(selection.selected?.reservation_id);

    svc.consumeDispatchReservation({
      reservation_id: reservationId,
      consumed_by: 'agent-telemetry',
      dispatch_metadata: {
        spool_hash: fixture.spool_hash,
      },
    });

    const append = svc.appendTelemetryEvents({
      job_id: 'job_tel_correlate_001',
      job_version: 1,
      printer_id: 'P_AQ44_CORRELATE_01',
      events: [
        { type: 'PRINT_STARTED', ts: '2026-02-21T13:00:00Z', payload: { spool_hash: fixture.spool_hash } },
        { type: 'PRINT_COMPLETED', ts: '2026-02-21T13:15:00Z', payload: { spool_hash: fixture.spool_hash } },
      ],
    });
    assert.equal(append.count, 2);

    const correlated = svc.correlateTelemetryToDispatch({
      job_id: 'job_tel_correlate_001',
      job_version: 1,
      reservation_id: reservationId,
      spool_hash: fixture.spool_hash,
    });

    assert.equal(correlated.correlated, true);
    assert.equal(correlated.stage_run?.stage_name, 'JOB_150_TELEMETRY_CORRELATE');
    assert.equal(correlated.stage_run?.status, 'succeeded');
    assert.equal(correlated.summary.event_count, 2);
    assert.equal(correlated.summary.printer_id, 'P_AQ44_CORRELATE_01');
    assert.ok(
      Array.isArray(correlated.artifacts)
      && correlated.artifacts.some((artifact: any) => artifact.artifact_type === 'telemetry_link'),
    );

    const pipeline = svc.getPipelineState('job_tel_correlate_001', 1);
    const stage150 = pipeline.stages.find((row: any) => row.stage_name === 'JOB_150_TELEMETRY_CORRELATE');
    assert.ok(stage150);
    assert.equal(stage150.status, 'succeeded');
  });

  it('promotes QC submissions to JOB_160 when telemetry correlation is complete', () => {
    const qc = svc.recordQcRecord({
      job_id: 'job_tel_correlate_001',
      job_version: 1,
      operator_id: 'operator-qc-1',
      qc_result: 'PASS',
      reason_codes: ['QC_VISUAL_PASS'],
      notes: 'Looks good',
    });

    assert.equal(qc.qc_record.job_id, 'job_tel_correlate_001');
    assert.equal(qc.qc_record.qc_result, 'PASS');
    assert.equal(qc.stage_run?.stage_name, 'JOB_160_QC_GATE');
    assert.equal(qc.stage_run?.status, 'succeeded');
    assert.equal(qc.auto_exception_request, null);
    assert.equal(qc.warnings.length, 0);

    const pipeline = svc.getPipelineState('job_tel_correlate_001', 1);
    const stage160 = pipeline.stages.find((row: any) => row.stage_name === 'JOB_160_QC_GATE');
    assert.ok(stage160);
    assert.equal(stage160.status, 'succeeded');

    const pkg = svc.getJobPackage('job_tel_correlate_001', 1);
    assert.equal(pkg.status, 'QC');
  });

  it('executes worker QC gate idempotently without duplicating QC records', () => {
    const before = db.prepare(
      `SELECT COUNT(*) AS cnt
       FROM eagle_qc_records
       WHERE job_id = ? AND job_version = ?`,
    ).get('job_tel_correlate_001', 1) as { cnt: number } | undefined;

    const idempotencyKey = 'qc:job_tel_correlate_001:1:worker';
    const first = svc.executeQcGate({
      job_id: 'job_tel_correlate_001',
      job_version: 1,
      worker_id: 'qc-worker-01',
      qc_result: 'PASS',
      reason_codes: ['QC_WORKER_PASS'],
      notes: 'worker qc pass',
      idempotency_key: idempotencyKey,
    });

    assert.equal(first.completed, true);
    assert.equal(first.stage_run?.stage_name, 'JOB_160_QC_GATE');
    assert.equal(first.summary.idempotent, false);
    assert.ok(first.qc_record?.qc_record_id);

    const second = svc.executeQcGate({
      job_id: 'job_tel_correlate_001',
      job_version: 1,
      worker_id: 'qc-worker-01',
      qc_result: 'PASS',
      idempotency_key: idempotencyKey,
    });

    assert.equal(second.completed, true);
    assert.equal(second.summary.idempotent, true);
    assert.equal(second.stage_run?.stage_run_id, first.stage_run?.stage_run_id);
    assert.equal(second.qc_record?.qc_record_id, first.qc_record?.qc_record_id);

    const after = db.prepare(
      `SELECT COUNT(*) AS cnt
       FROM eagle_qc_records
       WHERE job_id = ? AND job_version = ?`,
    ).get('job_tel_correlate_001', 1) as { cnt: number } | undefined;

    assert.equal(Number(after?.cnt ?? 0), Number(before?.cnt ?? 0) + 1);
  });

  it('completes JOB_170 ship closeout after QC stage and closes package', () => {
    const closeout = svc.completeShipCloseout({
      job_id: 'job_tel_correlate_001',
      job_version: 1,
      tracking_number: '1Z999AA10123456784',
      label_uri: 'ship://labels/job_tel_correlate_001_v1.pdf',
      carrier: 'UPS',
      service_level: 'GROUND',
      dispatch_reservation_id: 'reservation_for_test',
      closed_by: 'ship-agent-1',
      cost_allocations: {
        fulfillment_cost_usd: 12.5,
      },
    });

    assert.equal(closeout.closed, true);
    assert.equal(closeout.stage_run?.stage_name, 'JOB_170_SHIP_CLOSEOUT');
    assert.equal(closeout.stage_run?.status, 'succeeded');
    assert.ok(closeout.artifacts.some((artifact: any) => artifact.artifact_type === 'shipping_label'));

    const pipeline = svc.getPipelineState('job_tel_correlate_001', 1);
    const stage170 = pipeline.stages.find((row: any) => row.stage_name === 'JOB_170_SHIP_CLOSEOUT');
    assert.ok(stage170);
    assert.equal(stage170.status, 'succeeded');

    const pkg = svc.getJobPackage('job_tel_correlate_001', 1);
    assert.equal(pkg.status, 'CLOSED');
  });

  it('blocks ship closeout when JOB_160 is missing', () => {
    const closeout = svc.completeShipCloseout({
      job_id: 'job_test_001',
      job_version: 1,
      tracking_number: 'blocked-ship-001',
      label_uri: 'ship://labels/blocked.pdf',
      carrier: 'UPS',
      service_level: 'GROUND',
    });

    assert.equal(closeout.closed, false);
    assert.equal(closeout.stage_run, null);
    assert.ok(closeout.warnings.some((warning) => warning.includes("requires 'JOB_160_QC_GATE'")));
  });

  it('blocks telemetry correlation when dispatch stage is incomplete', () => {
    const bundle = svc.publishPresetBundle({
      preset_id: 'AQ44_PRESET_BUNDLE_TELEMETRY_PREREQ',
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

    svc.sealJobPackage({
      job_package_version: '1.0',
      job_id: 'job_tel_correlate_prereq_001',
      job_version: 1,
      tenant: {
        account_id: 'acct_tel_prereq',
        project_id: 'proj_tel_prereq',
      },
      color_lock: {
        policy: 'locked',
        preset_id: 'AQ44_PRESET_BUNDLE_TELEMETRY_PREREQ',
        preset_version: 1,
        preset_hash: bundle.bundle_hash,
      },
      production: {
        site_id: 'site_eagle_single_01',
        printer_class: 'AQ44',
        media_sku: 'AQ_MEDIA_EPSON_ENHANCED_MATTE',
      },
      integrity: {
        idempotency_key: 'print_job:tel_prereq_ord_001:line_001:v1',
      },
    }, 'tester');

    const append = svc.appendTelemetryEvents({
      job_id: 'job_tel_correlate_prereq_001',
      job_version: 1,
      printer_id: 'P_AQ44_CORRELATE_01',
      events: [
        { type: 'PRINT_STARTED', ts: '2026-02-21T14:00:00Z', payload: { spool_hash: 'sha256:telprereq001' } },
      ],
    });
    assert.equal(append.count, 1);

    const correlated = svc.correlateTelemetryToDispatch({
      job_id: 'job_tel_correlate_prereq_001',
      job_version: 1,
      printer_id: 'P_AQ44_CORRELATE_01',
      spool_hash: 'sha256:telprereq001',
    });

    assert.equal(correlated.correlated, false);
    assert.equal(correlated.stage_run, null);
    assert.ok(
      correlated.warnings.some((warning) => warning.includes("requires 'JOB_140_PRINT_DISPATCH'")),
    );
  });

  it('creates telemetry exception requests when correlation has no matching events', () => {
    const bundle = svc.publishPresetBundle({
      preset_id: 'AQ44_PRESET_BUNDLE_TELEMETRY_MISSING',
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

    svc.sealJobPackage({
      job_package_version: '1.0',
      job_id: 'job_tel_missing_001',
      job_version: 1,
      tenant: {
        account_id: 'acct_tel_missing',
        project_id: 'proj_tel_missing',
      },
      color_lock: {
        policy: 'locked',
        preset_id: 'AQ44_PRESET_BUNDLE_TELEMETRY_MISSING',
        preset_version: 1,
        preset_hash: bundle.bundle_hash,
      },
      production: {
        site_id: 'site_eagle_single_01',
        printer_class: 'AQ44',
        media_sku: 'AQ_MEDIA_EPSON_ENHANCED_MATTE',
      },
      integrity: {
        idempotency_key: 'print_job:tel_missing_ord_001:line_001:v1',
      },
    }, 'tester');

    const completedStages = [
      ['JOB_100_PACKAGE_PULL', 'pull'],
      ['JOB_110_VALIDATE_AND_LOCK', 'lock'],
      ['JOB_120_RENDER_DERIVATIVE', 'render'],
      ['JOB_130_RIP_SPOOL', 'rip'],
      ['JOB_140_PRINT_DISPATCH', 'dispatch'],
    ] as const;

    for (const [stageName, token] of completedStages) {
      svc.startPipelineStage({
        job_id: 'job_tel_missing_001',
        job_version: 1,
        stage_name: stageName,
        idempotency_key: `${token}:job_tel_missing_001:v1`,
      });
      svc.completePipelineStage({
        job_id: 'job_tel_missing_001',
        job_version: 1,
        stage_name: stageName,
        idempotency_key: `${token}:job_tel_missing_001:v1`,
      });
    }

    const missing = svc.correlateTelemetryToDispatch({
      job_id: 'job_tel_missing_001',
      job_version: 1,
      printer_id: 'P_AQ44_MISSING_01',
      spool_hash: 'sha256:missingtelemetry001',
    });

    assert.equal(missing.correlated, false);
    assert.ok(
      missing.warnings.some((warning) => warning.includes('no telemetry events found')),
    );
    assert.ok(missing.auto_exception_request);
    assert.equal(missing.auto_exception_request?.reason_code, 'EXC_TELEMETRY_MISSING_MANUAL_QC');
    assert.equal(missing.auto_exception_request?.status, 'pending');
    assert.equal(missing.summary.exception_reason_code, 'EXC_TELEMETRY_MISSING_MANUAL_QC');
    assert.ok(missing.summary.exception_id);

    const duplicate = svc.correlateTelemetryToDispatch({
      job_id: 'job_tel_missing_001',
      job_version: 1,
      printer_id: 'P_AQ44_MISSING_01',
      spool_hash: 'sha256:missingtelemetry001',
    });

    assert.equal(duplicate.correlated, false);
    assert.equal(
      duplicate.auto_exception_request?.exception_id,
      missing.auto_exception_request?.exception_id,
    );
  });

  it('rejects cross-lane media contamination', () => {
    const manifest = {
      job_package_version: '1.0',
      job_id: 'job_test_002',
      job_version: 1,
      color_lock: {
        policy: 'locked',
        preset_id: 'AQ44_PRESET_BUNDLE_STD',
        preset_version: 1,
        preset_hash: 'sha256:does-not-match',
      },
      production: {
        site_id: 'site_eagle_single_01',
        printer_class: 'AQ44',
        target_printer_id: 'P_AQ44_01',
        media_sku: 'SOL_MEDIA_VINYL_13oz',
      },
      integrity: {
        idempotency_key: 'print_job:ord_002:line_001:v1',
      },
    };

    const validation = svc.validateJobPackage(manifest);
    assert.equal(validation.ok, false);
    assert.ok(validation.errors.some((err) => err.includes('lane mismatch')) || validation.errors.some((err) => err.includes('not lane/class approved')));
  });

  it('records QC and applies approved reprint exception as a new job version', () => {
    const qc = svc.recordQcRecord({
      job_id: 'job_test_001',
      job_version: 1,
      operator_id: 'operator-test',
      qc_result: 'FAIL',
      reason_codes: ['QC_BANDING'],
      notes: 'Banding visible in shadows',
    });
    assert.equal(qc.qc_record.job_id, 'job_test_001');
    assert.equal(qc.qc_record.qc_result, 'FAIL');
    assert.equal(qc.stage_run, null);
    assert.ok(qc.auto_exception_request);
    assert.equal(qc.auto_exception_request?.reason_code, 'EXC_REPRINT_QC_FAIL');
    assert.equal(qc.auto_exception_request?.status, 'pending');
    assert.ok(qc.warnings.some((warning) => warning.includes("requires 'JOB_150_TELEMETRY_CORRELATE'")));

    const duplicate = svc.createExceptionRequest({
      job_id: 'job_test_001',
      job_version: 1,
      reason_code: 'EXC_REPRINT_QC_FAIL',
      requested_by: 'manager-test',
      details: { source: 'unit-test' },
    });
    assert.equal(duplicate.reason_code, 'EXC_REPRINT_QC_FAIL');
    assert.equal(duplicate.status, 'pending');
    assert.equal(duplicate.exception_id, qc.auto_exception_request?.exception_id);

    const resolved = svc.resolveExceptionRequest({
      exception_id: String(qc.auto_exception_request?.exception_id),
      resolution: 'approved',
      apply_reprint: true,
      resolved_by: 'manager-test',
      notes: 'Approved reprint',
    });
    assert.equal(resolved.exception_request.status, 'applied');
    assert.ok(resolved.reprint_job_package);
    assert.equal(resolved.reprint_job_package?.job_id, 'job_test_001');
    assert.equal(resolved.reprint_job_package?.job_version, 2);

    const nextPkg = svc.getJobPackage('job_test_001', 2);
    assert.ok(nextPkg);
  });

  it('executes worker package pull and validate lock idempotently', () => {
    const bundle = svc.listPresetBundles({ lane: 'AQ', printer_class: 'AQ44', status: 'active' })[0];
    assert.ok(bundle);

    svc.sealJobPackage({
      job_package_version: '1.0',
      job_id: 'job_worker_lock_001',
      job_version: 1,
      tenant: {
        account_id: 'acct_worker_lock',
        project_id: 'proj_worker_lock',
      },
      color_lock: {
        policy: 'locked',
        preset_id: String(bundle.preset_id),
        preset_version: Number(bundle.version),
        preset_hash: String(bundle.bundle_hash),
      },
      production: {
        site_id: 'site_eagle_single_01',
        printer_class: 'AQ44',
        target_printer_id: 'P_AQ44_01',
        media_sku: 'AQ_MEDIA_EPSON_ENHANCED_MATTE',
      },
      integrity: {
        idempotency_key: 'print_job:worker_lock_ord_001:line_001:v1',
      },
    }, 'tester');

    const pullIdempotencyKey = 'pull:job_worker_lock_001:1:worker';
    const pull = svc.executePackagePull({
      job_id: 'job_worker_lock_001',
      job_version: 1,
      idempotency_key: pullIdempotencyKey,
      worker_id: 'edge-pull-1',
      manifest_uri: 's3://arc-prod/job-packages/job_worker_lock_001/v1/manifest.json',
    });
    assert.equal(pull.completed, true);
    assert.equal(pull.summary.idempotent, false);
    assert.equal(pull.stage_run?.stage_name, 'JOB_100_PACKAGE_PULL');

    const pullReplay = svc.executePackagePull({
      job_id: 'job_worker_lock_001',
      job_version: 1,
      idempotency_key: pullIdempotencyKey,
      worker_id: 'edge-pull-1',
    });
    assert.equal(pullReplay.completed, true);
    assert.equal(pullReplay.summary.idempotent, true);
    assert.equal(pullReplay.stage_run?.stage_name, 'JOB_100_PACKAGE_PULL');

    const lockIdempotencyKey = 'lock:job_worker_lock_001:1:worker';
    const lock = svc.executeValidateAndLock({
      job_id: 'job_worker_lock_001',
      job_version: 1,
      idempotency_key: lockIdempotencyKey,
      worker_id: 'edge-lock-1',
    });
    assert.equal(lock.completed, true);
    assert.equal(lock.summary.idempotent, false);
    assert.equal(lock.stage_run?.stage_name, 'JOB_110_VALIDATE_AND_LOCK');

    const lockReplay = svc.executeValidateAndLock({
      job_id: 'job_worker_lock_001',
      job_version: 1,
      idempotency_key: lockIdempotencyKey,
      worker_id: 'edge-lock-1',
    });
    assert.equal(lockReplay.completed, true);
    assert.equal(lockReplay.summary.idempotent, true);
    assert.equal(lockReplay.stage_run?.stage_name, 'JOB_110_VALIDATE_AND_LOCK');

    const pkg = svc.getJobPackage('job_worker_lock_001', 1);
    assert.equal(pkg.status, 'VALIDATED');

    svc.sealJobPackage({
      job_package_version: '1.0',
      job_id: 'job_worker_lock_prereq_001',
      job_version: 1,
      tenant: {
        account_id: 'acct_worker_lock_prereq',
        project_id: 'proj_worker_lock_prereq',
      },
      color_lock: {
        policy: 'locked',
        preset_id: String(bundle.preset_id),
        preset_version: Number(bundle.version),
        preset_hash: String(bundle.bundle_hash),
      },
      production: {
        site_id: 'site_eagle_single_01',
        printer_class: 'AQ44',
        target_printer_id: 'P_AQ44_01',
        media_sku: 'AQ_MEDIA_EPSON_ENHANCED_MATTE',
      },
      integrity: {
        idempotency_key: 'print_job:worker_lock_prereq_ord_001:line_001:v1',
      },
    }, 'tester');

    const blocked = svc.executeValidateAndLock({
      job_id: 'job_worker_lock_prereq_001',
      job_version: 1,
      idempotency_key: 'lock:job_worker_lock_prereq_001:1:worker',
      worker_id: 'edge-lock-2',
    });
    assert.equal(blocked.completed, false);
    assert.ok(
      blocked.warnings.some((warning: string) => warning.includes("requires 'JOB_100_PACKAGE_PULL'")),
    );
  });

  it('executes worker exception resolution idempotently with reprint apply', () => {
    const bundle = svc.publishPresetBundle({
      preset_id: 'AQ44_PRESET_BUNDLE_EXCEPTION_WORKER',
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

    svc.sealJobPackage({
      job_package_version: '1.0',
      job_id: 'job_exception_worker_001',
      job_version: 1,
      tenant: {
        account_id: 'acct_exception_worker',
        project_id: 'proj_exception_worker',
      },
      color_lock: {
        policy: 'locked',
        preset_id: 'AQ44_PRESET_BUNDLE_EXCEPTION_WORKER',
        preset_version: 1,
        preset_hash: bundle.bundle_hash,
      },
      production: {
        site_id: 'site_eagle_single_01',
        printer_class: 'AQ44',
        media_sku: 'AQ_MEDIA_EPSON_ENHANCED_MATTE',
      },
      integrity: {
        idempotency_key: 'print_job:exception_worker_ord_001:line_001:v1',
      },
    }, 'tester');

    const exceptionRequest = svc.createExceptionRequest({
      job_id: 'job_exception_worker_001',
      job_version: 1,
      reason_code: 'EXC_REPRINT_QC_FAIL',
      requested_by: 'manager-worker',
      details: {
        source: 'exception-worker-test',
      },
    });
    const exceptionId = String(exceptionRequest.exception_id);
    const idempotencyKey = `exception_resolve:${exceptionId}:approved:apply`;

    const first = svc.executeExceptionResolution({
      exception_id: exceptionId,
      resolution: 'approved',
      apply_reprint: true,
      worker_id: 'manager-worker',
      notes: 'worker apply reprint',
      idempotency_key: idempotencyKey,
    });

    assert.equal(first.completed, true);
    assert.equal(first.summary.idempotent, false);
    assert.equal(first.exception_request?.status, 'applied');
    assert.equal(first.reprint_job_package?.job_id, 'job_exception_worker_001');
    assert.equal(first.reprint_job_package?.job_version, 2);

    const second = svc.executeExceptionResolution({
      exception_id: exceptionId,
      resolution: 'approved',
      apply_reprint: true,
      worker_id: 'manager-worker',
      idempotency_key: idempotencyKey,
    });

    assert.equal(second.completed, true);
    assert.equal(second.summary.idempotent, true);
    assert.equal(second.exception_request?.status, 'applied');
    assert.equal(second.reprint_job_package?.job_id, 'job_exception_worker_001');
    assert.equal(second.reprint_job_package?.job_version, 2);
  });

  it('executes worker exception create idempotently across status changes', () => {
    const bundle = svc.publishPresetBundle({
      preset_id: 'AQ44_PRESET_BUNDLE_EXCEPTION_CREATE_WORKER',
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

    svc.sealJobPackage({
      job_package_version: '1.0',
      job_id: 'job_exception_create_worker_001',
      job_version: 1,
      tenant: {
        account_id: 'acct_exception_create_worker',
        project_id: 'proj_exception_create_worker',
      },
      color_lock: {
        policy: 'locked',
        preset_id: 'AQ44_PRESET_BUNDLE_EXCEPTION_CREATE_WORKER',
        preset_version: 1,
        preset_hash: bundle.bundle_hash,
      },
      production: {
        site_id: 'site_eagle_single_01',
        printer_class: 'AQ44',
        media_sku: 'AQ_MEDIA_EPSON_ENHANCED_MATTE',
      },
      integrity: {
        idempotency_key: 'print_job:exception_create_worker_ord_001:line_001:v1',
      },
    }, 'tester');

    const idempotencyKey = 'exception_create:job_exception_create_worker_001:1:EXC_MEDIA_SUBSTITUTE';
    const first = svc.executeExceptionCreate({
      job_id: 'job_exception_create_worker_001',
      job_version: 1,
      reason_code: 'EXC_MEDIA_SUBSTITUTE',
      worker_id: 'ops-worker-1',
      idempotency_key: idempotencyKey,
      details: {
        source: 'worker-test',
      },
    });

    assert.equal(first.completed, true);
    assert.equal(first.summary.idempotent, false);
    assert.equal(first.exception_request?.status, 'pending');
    const exceptionId = String(first.exception_request?.exception_id);
    assert.ok(exceptionId);

    const approved = svc.executeExceptionResolution({
      exception_id: exceptionId,
      resolution: 'approved',
      worker_id: 'ops-manager-1',
      idempotency_key: `exception_resolve:${exceptionId}:approved:noapply`,
    });
    assert.equal(approved.completed, true);
    assert.equal(approved.exception_request?.status, 'approved');

    const second = svc.executeExceptionCreate({
      job_id: 'job_exception_create_worker_001',
      job_version: 1,
      reason_code: 'EXC_MEDIA_SUBSTITUTE',
      worker_id: 'ops-worker-1',
      idempotency_key: idempotencyKey,
    });

    assert.equal(second.completed, true);
    assert.equal(second.summary.idempotent, true);
    assert.equal(second.exception_request?.exception_id, exceptionId);
    assert.equal(second.exception_request?.status, 'approved');

    const row = db.prepare(
      `SELECT COUNT(*) AS cnt
       FROM eagle_exception_requests
       WHERE job_id = ? AND job_version = ? AND reason_code = ?`,
    ).get('job_exception_create_worker_001', 1, 'EXC_MEDIA_SUBSTITUTE') as { cnt: number } | undefined;
    assert.equal(Number(row?.cnt ?? 0), 1);
  });
});
