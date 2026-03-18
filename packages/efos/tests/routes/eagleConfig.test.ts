import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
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
  queue_path: string;
  spool_uri: string;
  spool_hash: string;
  rip_log_uri: string;
} {
  const root = mkdtempSync(join(tmpdir(), `${prefix}-`));
  const queuePath = join(root, 'dispatch-queue');
  const spoolDir = join(root, 'spool');
  const logsDir = join(root, 'rip-logs');
  mkdirSync(queuePath, { recursive: true });
  mkdirSync(spoolDir, { recursive: true });
  mkdirSync(logsDir, { recursive: true });

  const spoolPath = join(spoolDir, `${prefix}.prn`);
  const ripLogPath = join(logsDir, `${prefix}.log`);
  const spoolBytes = Buffer.from(`route-spool-${prefix}`, 'utf8');
  writeFileSync(spoolPath, spoolBytes);
  writeFileSync(ripLogPath, `route-rip-log-${prefix}`, 'utf8');

  return {
    queue_path: queuePath,
    spool_uri: `file://${spoolPath}`,
    spool_hash: `sha256:${createHash('sha256').update(spoolBytes).digest('hex')}`,
    rip_log_uri: `file://${ripLogPath}`,
  };
}

describe('Eagle EFOS config routes', () => {
  let app: FastifyInstance;
  let db: any;

  before(async () => {
    db = migrateInMemory();
    app = Fastify({ logger: false });
    app.decorate('db', db);

    const { EagleEfosService } = await import('../../src/services/eagleEfos.js');
    app.decorate('eagleEfosService', new EagleEfosService(db, { info: () => {}, warn: () => {} }));

    app.decorateRequest('actor', undefined);
    app.addHook('preHandler', async (request) => {
      (request as any).actor = {
        sub: 'efos-test-user',
        actor_person_id: 'efos-test-user',
      };
    });

    const eagleConfigRoutes = (await import('../../src/routes/eagleConfig.js')).default;
    await app.register(eagleConfigRoutes);
    await app.ready();
  });

  after(async () => {
    await app.close();
    db.close();
  });

  it('publishes preset bundles and lists them', async () => {
    const create = await app.inject({
      method: 'POST',
      url: '/preset-bundles',
      payload: {
        preset_id: 'AQ64_PRESET_BUNDLE_STD',
        lane: 'AQ',
        printer_class: 'AQ64',
        version: 1,
        allowed_media_skus: [
          'AQ_MEDIA_EPSON_ENHANCED_MATTE',
          'AQ_MEDIA_EPSON_COLD_PRESS',
          'AQ_MEDIA_EPSON_HOT_PRESS',
        ],
        onyx_profile_map: {
          AQ_MEDIA_EPSON_ENHANCED_MATTE: 'ONYX_PROFILE_AQ64_EPSON_ENHANCED_MATTE_V1',
          AQ_MEDIA_EPSON_COLD_PRESS: 'ONYX_PROFILE_AQ64_EPSON_COLD_PRESS_V1',
          AQ_MEDIA_EPSON_HOT_PRESS: 'ONYX_PROFILE_AQ64_EPSON_HOT_PRESS_V1',
        },
        color_lock: {
          policy: 'locked',
          working_space: 'AdobeRGB1998',
          rendering_intent: 'relative_colorimetric',
          black_point_compensation: true,
        },
      },
    });

    assert.equal(create.statusCode, 201);
    assert.equal(create.json().ok, true);
    assert.ok(create.json().data.preset_bundle.bundle_hash.startsWith('sha256:'));

    const list = await app.inject({ method: 'GET', url: '/preset-bundles?lane=AQ&printer_class=AQ64' });
    assert.equal(list.statusCode, 200);
    const bundles = list.json().data.bundles;
    assert.ok(Array.isArray(bundles));
    assert.equal(bundles.length, 1);
    assert.equal(bundles[0].preset_id, 'AQ64_PRESET_BUNDLE_STD');
  });

  it('upserts and reads site topology', async () => {
    const upsert = await app.inject({
      method: 'POST',
      url: '/sites/topology',
      payload: {
        site: {
          site_id: 'site_eagle_single_01',
          site_name: 'Eagle Main Production',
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
            dispatch_queue_id: 'DQ_P_AQ44_01',
            printer_id: 'P_AQ44_01',
            lane: 'AQ',
            printer_class: 'AQ44',
            queue_path: '/eagle/dispatch/P_AQ44_01/queue',
            state: 'active',
          },
          {
            dispatch_queue_id: 'DQ_P_SOL64_01',
            printer_id: 'P_SOL64_01',
            lane: 'SOL',
            printer_class: 'SOL64',
            queue_path: '/eagle/dispatch/P_SOL64_01/queue',
            state: 'active',
          },
        ],
      },
    });

    assert.equal(upsert.statusCode, 201);
    assert.equal(upsert.json().ok, true);
    assert.equal(upsert.json().data.topology.site.site_id, 'site_eagle_single_01');
    assert.equal(upsert.json().data.topology.printers.length, 2);
    assert.equal(upsert.json().data.topology.dispatch_queues.length, 2);

    const list = await app.inject({ method: 'GET', url: '/sites?status=active' });
    assert.equal(list.statusCode, 200);
    assert.ok(Array.isArray(list.json().data.sites));
    assert.ok(list.json().data.sites.some((row: any) => row.site_id === 'site_eagle_single_01'));

    const getTopology = await app.inject({ method: 'GET', url: '/sites/site_eagle_single_01/topology' });
    assert.equal(getTopology.statusCode, 200);
    assert.equal(getTopology.json().data.topology.site.site_id, 'site_eagle_single_01');
    assert.equal(getTopology.json().data.topology.site.media_policy.mode, 'automatic_only');
    assert.equal(getTopology.json().data.topology.printers.length, 2);
    assert.equal(getTopology.json().data.topology.dispatch_queues.length, 2);
  });

  it('rejects invalid lane/class combinations in topology payload', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/sites/topology',
      payload: {
        site: {
          site_id: 'site_bad_lane',
          site_name: 'Bad Lane',
          timezone: 'UTC',
          status: 'active',
        },
        printers: [
          {
            printer_id: 'P_BAD_01',
            lane: 'SOL',
            printer_class: 'AQ44',
            adapter: 'snmp',
            host: '10.30.0.99',
            calibration_max_age_hours: 24,
            media_source: 'device_sensed',
            enabled: true,
          },
        ],
        dispatch_queues: [
          {
            dispatch_queue_id: 'DQ_BAD_01',
            printer_id: 'P_BAD_01',
            lane: 'SOL',
            printer_class: 'AQ44',
            queue_path: '/eagle/dispatch/P_BAD_01/queue',
            state: 'active',
          },
        ],
      },
    });

    assert.ok(res.statusCode >= 400);
    const body = res.json();
    if (Object.prototype.hasOwnProperty.call(body, 'ok')) {
      assert.equal(body.ok, false);
    }
  });

  it('rejects operator_confirmed media sources in topology payload', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/sites/topology',
      payload: {
        site: {
          site_id: 'site_bad_media_source',
          site_name: 'Bad Media Source',
          timezone: 'UTC',
          status: 'active',
        },
        printers: [
          {
            printer_id: 'P_BAD_MEDIA_01',
            lane: 'AQ',
            printer_class: 'AQ44',
            adapter: 'snmp',
            host: '10.30.0.99',
            calibration_max_age_hours: 24,
            media_source: 'operator_confirmed',
            enabled: true,
          },
        ],
        dispatch_queues: [
          {
            dispatch_queue_id: 'DQ_BAD_MEDIA_01',
            printer_id: 'P_BAD_MEDIA_01',
            lane: 'AQ',
            printer_class: 'AQ44',
            queue_path: '/eagle/dispatch/P_BAD_MEDIA_01/queue',
            state: 'active',
          },
        ],
      },
    });

    assert.ok(res.statusCode >= 400);
  });

  it('maps media aliases and resolves normalized media ids', async () => {
    const createAliases = await app.inject({
      method: 'POST',
      url: '/media/aliases',
      payload: {
        items: [
          {
            canonical_media_sku: 'AQ_MEDIA_EPSON_ENHANCED_MATTE',
            device_media_id: 'Enhanced-Matte',
          },
        ],
      },
    });

    assert.equal(createAliases.statusCode, 201);

    const resolve = await app.inject({
      method: 'POST',
      url: '/media/resolve',
      payload: {
        device_media_id: ' Enhanced   Matte ',
      },
    });

    assert.equal(resolve.statusCode, 200);
    assert.equal(resolve.json().data.matched, true);
    assert.equal(resolve.json().data.canonical_media_sku, 'AQ_MEDIA_EPSON_ENHANCED_MATTE');
    assert.equal(resolve.json().data.normalized_device_media_id, 'ENHANCED MATTE');
  });

  it('validates and seals a job package', async () => {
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
    ).run('P_AQ64_01', 'site_eagle_single_01', 'AQ', 'AQ64', 'snmp', '10.30.0.51', 24, 'device_sensed', 1);

    const list = await app.inject({ method: 'GET', url: '/preset-bundles?preset_id=AQ64_PRESET_BUNDLE_STD' });
    const bundleHash = list.json().data.bundles[0].bundle_hash;

    const manifest = {
      job_package_version: '1.0',
      job_id: 'job_route_001',
      job_version: 1,
      tenant: {
        account_id: 'acct_route',
        project_id: 'proj_route',
      },
      color_lock: {
        policy: 'locked',
        preset_id: 'AQ64_PRESET_BUNDLE_STD',
        preset_version: 1,
        preset_hash: bundleHash,
      },
      production: {
        site_id: 'site_eagle_single_01',
        printer_class: 'AQ64',
        target_printer_id: 'P_AQ64_01',
        media_sku: 'AQ_MEDIA_EPSON_ENHANCED_MATTE',
      },
      integrity: {
        idempotency_key: 'print_job:route_ord_001:line_1:v1',
      },
    };

    const validate = await app.inject({
      method: 'POST',
      url: '/job-packages/validate',
      payload: { manifest },
    });

    assert.equal(validate.statusCode, 200);
    assert.equal(validate.json().data.ok, true);

    const seal = await app.inject({
      method: 'POST',
      url: '/job-packages/seal',
      payload: { manifest },
    });

    assert.equal(seal.statusCode, 201);
    assert.equal(seal.json().data.job_package.job_id, 'job_route_001');

    const get = await app.inject({ method: 'GET', url: '/job-packages/job_route_001/1' });
    assert.equal(get.statusCode, 200);
    assert.equal(get.json().data.job_package.job_id, 'job_route_001');

    const listPackages = await app.inject({ method: 'GET', url: '/job-packages?status=SEALED&job_id=job_route_001' });
    assert.equal(listPackages.statusCode, 200);
    assert.equal(listPackages.json().data.total, 1);
    assert.equal(listPackages.json().data.job_packages.length, 1);
    assert.equal(listPackages.json().data.job_packages[0].job_id, 'job_route_001');
    assert.equal(listPackages.json().data.job_packages[0].status, 'SEALED');
  });

  it('tracks pipeline stages with idempotency, retries, and artifacts', async () => {
    const startPull = await app.inject({
      method: 'POST',
      url: '/pipeline/stages/start',
      payload: {
        job_id: 'job_route_001',
        job_version: 1,
        stage_name: 'JOB_100_PACKAGE_PULL',
        idempotency_key: 'pull:job_route_001:1',
        worker_id: 'ripworker-01',
        input: { source: 'test' },
      },
    });
    assert.equal(startPull.statusCode, 201);
    assert.equal(startPull.json().data.stage_run.status, 'started');
    assert.equal(startPull.json().data.stage_run.attempt_no, 1);

    const startPullAgain = await app.inject({
      method: 'POST',
      url: '/pipeline/stages/start',
      payload: {
        job_id: 'job_route_001',
        job_version: 1,
        stage_name: 'JOB_100_PACKAGE_PULL',
        idempotency_key: 'pull:job_route_001:1',
      },
    });
    assert.equal(startPullAgain.statusCode, 201);
    assert.equal(startPullAgain.json().data.stage_run.stage_run_id, startPull.json().data.stage_run.stage_run_id);

    const completePull = await app.inject({
      method: 'POST',
      url: '/pipeline/stages/complete',
      payload: {
        job_id: 'job_route_001',
        job_version: 1,
        stage_name: 'JOB_100_PACKAGE_PULL',
        idempotency_key: 'pull:job_route_001:1',
        output: { pulled: true },
      },
    });
    assert.equal(completePull.statusCode, 200);
    assert.equal(completePull.json().data.stage_run.status, 'succeeded');

    const startValidate = await app.inject({
      method: 'POST',
      url: '/pipeline/stages/start',
      payload: {
        job_id: 'job_route_001',
        job_version: 1,
        stage_name: 'JOB_110_VALIDATE_AND_LOCK',
        idempotency_key: 'lock:job_route_001:1:attempt1',
      },
    });
    assert.equal(startValidate.statusCode, 201);
    assert.equal(startValidate.json().data.stage_run.attempt_no, 1);

    const failValidate = await app.inject({
      method: 'POST',
      url: '/pipeline/stages/fail',
      payload: {
        job_id: 'job_route_001',
        job_version: 1,
        stage_name: 'JOB_110_VALIDATE_AND_LOCK',
        idempotency_key: 'lock:job_route_001:1:attempt1',
        error_code: 'E_PRESET_MISSING',
        error_message: 'preset not present on worker',
      },
    });
    assert.equal(failValidate.statusCode, 200);
    assert.equal(failValidate.json().data.stage_run.status, 'failed');

    const retryValidate = await app.inject({
      method: 'POST',
      url: '/pipeline/stages/start',
      payload: {
        job_id: 'job_route_001',
        job_version: 1,
        stage_name: 'JOB_110_VALIDATE_AND_LOCK',
        idempotency_key: 'lock:job_route_001:1:attempt2',
      },
    });
    assert.equal(retryValidate.statusCode, 201);
    assert.equal(retryValidate.json().data.stage_run.attempt_no, 2);

    const completeValidate = await app.inject({
      method: 'POST',
      url: '/pipeline/stages/complete',
      payload: {
        job_id: 'job_route_001',
        job_version: 1,
        stage_name: 'JOB_110_VALIDATE_AND_LOCK',
        idempotency_key: 'lock:job_route_001:1:attempt2',
      },
    });
    assert.equal(completeValidate.statusCode, 200);
    assert.equal(completeValidate.json().data.stage_run.status, 'succeeded');

    const startRender = await app.inject({
      method: 'POST',
      url: '/pipeline/stages/start',
      payload: {
        job_id: 'job_route_001',
        job_version: 1,
        stage_name: 'JOB_120_RENDER_DERIVATIVE',
        idempotency_key: 'render:job_route_001:1',
      },
    });
    assert.equal(startRender.statusCode, 201);

    const completeRender = await app.inject({
      method: 'POST',
      url: '/pipeline/stages/complete',
      payload: {
        job_id: 'job_route_001',
        job_version: 1,
        stage_name: 'JOB_120_RENDER_DERIVATIVE',
        idempotency_key: 'render:job_route_001:1',
        artifacts: [
          {
            artifact_type: 'derivative',
            artifact_uri: 's3://arc-cache/derivs/job_route_001/v1/render.tif',
            artifact_hash: 'sha256:derivhash001',
          },
        ],
      },
    });
    assert.equal(completeRender.statusCode, 200);
    assert.equal(completeRender.json().data.stage_run.status, 'succeeded');
    assert.equal(completeRender.json().data.artifacts.length, 1);

    const pipeline = await app.inject({
      method: 'GET',
      url: '/pipeline/job_route_001/1',
    });
    assert.equal(pipeline.statusCode, 200);
    assert.ok(Array.isArray(pipeline.json().data.pipeline.stages));
    assert.ok(pipeline.json().data.pipeline.stages.length >= 4);
    assert.ok(Array.isArray(pipeline.json().data.pipeline.artifacts));
    assert.ok(pipeline.json().data.pipeline.artifacts.length >= 1);

    const listBundle = await app.inject({ method: 'GET', url: '/preset-bundles?lane=AQ&printer_class=AQ64' });
    const bundleHash = listBundle.json().data.bundles[0].bundle_hash;
    const prerequisiteManifest = {
      job_package_version: '1.0',
      job_id: 'job_route_prereq_001',
      job_version: 1,
      tenant: {
        account_id: 'acct_route',
        project_id: 'proj_route',
      },
      color_lock: {
        policy: 'locked',
        preset_id: 'AQ64_PRESET_BUNDLE_STD',
        preset_version: 1,
        preset_hash: bundleHash,
      },
      production: {
        site_id: 'site_eagle_single_01',
        printer_class: 'AQ64',
        target_printer_id: 'P_AQ64_01',
        media_sku: 'AQ_MEDIA_EPSON_ENHANCED_MATTE',
      },
      integrity: {
        idempotency_key: 'print_job:route_prereq_ord_001:line_1:v1',
      },
    };
    const sealPrereq = await app.inject({
      method: 'POST',
      url: '/job-packages/seal',
      payload: { manifest: prerequisiteManifest },
    });
    assert.equal(sealPrereq.statusCode, 201);

    const badOrder = await app.inject({
      method: 'POST',
      url: '/pipeline/stages/start',
      payload: {
        job_id: 'job_route_prereq_001',
        job_version: 1,
        stage_name: 'JOB_130_RIP_SPOOL',
        idempotency_key: 'rip:job_route_prereq_001:1',
      },
    });
    assert.ok(badOrder.statusCode >= 400);
  });

  it('completes worker render/rip stages and rejects spool hash drift', async () => {
    const fixture = createDispatchFixture('route-worker-001');
    const listBundle = await app.inject({ method: 'GET', url: '/preset-bundles?lane=AQ&printer_class=AQ64' });
    const bundleHash = listBundle.json().data.bundles[0].bundle_hash;

    const manifest = {
      job_package_version: '1.0',
      job_id: 'job_route_worker_001',
      job_version: 1,
      tenant: {
        account_id: 'acct_route',
        project_id: 'proj_route',
      },
      color_lock: {
        policy: 'locked',
        preset_id: 'AQ64_PRESET_BUNDLE_STD',
        preset_version: 1,
        preset_hash: bundleHash,
      },
      production: {
        site_id: 'site_eagle_single_01',
        printer_class: 'AQ64',
        target_printer_id: 'P_AQ64_01',
        media_sku: 'AQ_MEDIA_EPSON_ENHANCED_MATTE',
      },
      integrity: {
        idempotency_key: 'print_job:route_worker_ord_001:line_1:v1',
      },
    };
    const seal = await app.inject({
      method: 'POST',
      url: '/job-packages/seal',
      payload: { manifest },
    });
    assert.equal(seal.statusCode, 201);

    const prereqStages: Array<{ stage_name: 'JOB_100_PACKAGE_PULL' | 'JOB_110_VALIDATE_AND_LOCK'; key: string }> = [
      { stage_name: 'JOB_100_PACKAGE_PULL', key: 'pull:job_route_worker_001:1' },
      { stage_name: 'JOB_110_VALIDATE_AND_LOCK', key: 'lock:job_route_worker_001:1' },
    ];
    for (const stage of prereqStages) {
      const start = await app.inject({
        method: 'POST',
        url: '/pipeline/stages/start',
        payload: {
          job_id: 'job_route_worker_001',
          job_version: 1,
          stage_name: stage.stage_name,
          idempotency_key: stage.key,
        },
      });
      assert.equal(start.statusCode, 201);

      const complete = await app.inject({
        method: 'POST',
        url: '/pipeline/stages/complete',
        payload: {
          job_id: 'job_route_worker_001',
          job_version: 1,
          stage_name: stage.stage_name,
          idempotency_key: stage.key,
        },
      });
      assert.equal(complete.statusCode, 200);
    }

    const render = await app.inject({
      method: 'POST',
      url: '/pipeline/workers/render-derivative',
      payload: {
        job_id: 'job_route_worker_001',
        job_version: 1,
        derivative_uri: 's3://arc-cache/derivs/job_route_worker_001/v1/render.tif',
        derivative_hash: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
        worker_id: 'ripworker-01',
      },
    });
    assert.equal(render.statusCode, 201);
    assert.equal(render.json().data.render_derivative.completed, true);
    assert.equal(render.json().data.render_derivative.stage_run.stage_name, 'JOB_120_RENDER_DERIVATIVE');

    const rip = await app.inject({
      method: 'POST',
      url: '/pipeline/workers/rip-spool',
      payload: {
        job_id: 'job_route_worker_001',
        job_version: 1,
        spool_uri: fixture.spool_uri,
        spool_hash: fixture.spool_hash,
        rip_log_uri: fixture.rip_log_uri,
        worker_id: 'ripworker-01',
      },
    });
    assert.equal(rip.statusCode, 201);
    assert.equal(rip.json().data.rip_spool.completed, true);
    assert.equal(rip.json().data.rip_spool.stage_run.stage_name, 'JOB_130_RIP_SPOOL');

    const drift = await app.inject({
      method: 'POST',
      url: '/pipeline/workers/rip-spool',
      payload: {
        job_id: 'job_route_worker_001',
        job_version: 1,
        spool_uri: 'file:///eagle/cache/spools/job_route_worker_001/v1/spool-rerun.prn',
        spool_hash: 'cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc',
        worker_id: 'ripworker-02',
      },
    });
    assert.equal(drift.statusCode, 409);
    assert.equal(drift.json().error, 'RIP_SPOOL_INCOMPLETE');
    assert.ok(
      drift.json().details.warnings.some((warning: string) => warning.includes('spool hash drift detected')),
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
    ).run('DQ_P_AQ64_01', 'site_eagle_single_01', 'P_AQ64_01', 'AQ', 'AQ64', fixture.queue_path, 'active');

    const alias = await app.inject({
      method: 'POST',
      url: '/media/aliases',
      payload: {
        items: [
          {
            canonical_media_sku: 'AQ_MEDIA_EPSON_ENHANCED_MATTE',
            device_media_id: 'AQ64 WORKER SENSOR',
          },
        ],
      },
    });
    assert.equal(alias.statusCode, 201);

    const dispatch = await app.inject({
      method: 'POST',
      url: '/pipeline/workers/print-dispatch',
      payload: {
        job_id: 'job_route_worker_001',
        job_version: 1,
        worker_id: 'dispatch-worker-01',
        dispatch_metadata: {
          spool_hash: fixture.spool_hash,
        },
        printer_snapshot: {
          firmware: 'v2026.02.21',
          status: 'READY',
        },
        candidates: [
          {
            printer_id: 'P_AQ64_01',
            status: 'READY',
            queue_depth: 0,
            warning_count_last_n_minutes: 0,
            sensed_media_id: 'AQ64 WORKER SENSOR',
            calibration_age_hours: 1,
          },
        ],
      },
    });
    assert.equal(dispatch.statusCode, 201);
    assert.equal(dispatch.json().data.print_dispatch.dispatched, true);
    assert.equal(dispatch.json().data.print_dispatch.stage_run.stage_name, 'JOB_140_PRINT_DISPATCH');
    const dispatchOutput = dispatch.json().data.print_dispatch.stage_run.output_json
      ? JSON.parse(String(dispatch.json().data.print_dispatch.stage_run.output_json))
      : {};
    assert.equal(dispatchOutput.metadata.firmware_state_snapshot.firmware, 'v2026.02.21');
    assert.equal(dispatchOutput.metadata.spool_hash, fixture.spool_hash);

    const dispatchAgain = await app.inject({
      method: 'POST',
      url: '/pipeline/workers/print-dispatch',
      payload: {
        job_id: 'job_route_worker_001',
        job_version: 1,
        candidates: [
          {
            printer_id: 'P_AQ64_01',
            status: 'READY',
            queue_depth: 0,
            warning_count_last_n_minutes: 0,
            sensed_media_id: 'AQ64 WORKER SENSOR',
            calibration_age_hours: 1,
          },
        ],
      },
    });
    assert.equal(dispatchAgain.statusCode, 201);
    assert.equal(dispatchAgain.json().data.print_dispatch.dispatched, true);
    assert.equal(dispatchAgain.json().data.print_dispatch.summary.idempotent, true);
    assert.equal(
      dispatchAgain.json().data.print_dispatch.stage_run.stage_run_id,
      dispatch.json().data.print_dispatch.stage_run.stage_run_id,
    );

    const reservationId = String(dispatch.json().data.print_dispatch.reservation.reservation_id);
    const correlateMissing = await app.inject({
      method: 'POST',
      url: '/pipeline/workers/telemetry-correlate',
      payload: {
        job_id: 'job_route_worker_001',
        job_version: 1,
        reservation_id: reservationId,
        spool_hash: fixture.spool_hash,
      },
    });
    assert.equal(correlateMissing.statusCode, 409);
    assert.equal(correlateMissing.json().error, 'TELEMETRY_CORRELATION_INCOMPLETE');
    assert.equal(
      correlateMissing.json().details.auto_exception_request.reason_code,
      'EXC_TELEMETRY_MISSING_MANUAL_QC',
    );

    const telemetry = await app.inject({
      method: 'POST',
      url: '/telemetry/events',
      payload: {
        job_id: 'job_route_worker_001',
        job_version: 1,
        printer_id: 'P_AQ64_01',
        events: [
          { type: 'PRINT_STARTED', ts: '2026-02-21T17:00:00Z', payload: { spool_hash: fixture.spool_hash } },
          { type: 'PRINT_COMPLETED', ts: '2026-02-21T17:05:00Z', payload: { spool_hash: fixture.spool_hash } },
        ],
      },
    });
    assert.equal(telemetry.statusCode, 201);
    assert.equal(telemetry.json().data.count, 2);

    const correlateSuccess = await app.inject({
      method: 'POST',
      url: '/pipeline/workers/telemetry-correlate',
      payload: {
        job_id: 'job_route_worker_001',
        job_version: 1,
        reservation_id: reservationId,
        spool_hash: fixture.spool_hash,
      },
    });
    assert.equal(correlateSuccess.statusCode, 201);
    assert.equal(correlateSuccess.json().data.telemetry_correlation.correlated, true);
    assert.equal(
      correlateSuccess.json().data.telemetry_correlation.stage_run.stage_name,
      'JOB_150_TELEMETRY_CORRELATE',
    );

    const qcWorker = await app.inject({
      method: 'POST',
      url: '/pipeline/workers/qc-gate',
      payload: {
        job_id: 'job_route_worker_001',
        job_version: 1,
        worker_id: 'qc-worker-route-01',
        qc_result: 'PASS',
        reason_codes: ['QC_WORKER_PASS'],
        notes: 'worker qc pass',
        idempotency_key: 'qc:job_route_worker_001:1:worker',
      },
    });
    assert.equal(qcWorker.statusCode, 201);
    assert.equal(qcWorker.json().data.qc_gate.completed, true);
    assert.equal(qcWorker.json().data.qc_gate.stage_run.stage_name, 'JOB_160_QC_GATE');
    assert.equal(qcWorker.json().data.qc_gate.summary.idempotent, false);

    const qcWorkerAgain = await app.inject({
      method: 'POST',
      url: '/pipeline/workers/qc-gate',
      payload: {
        job_id: 'job_route_worker_001',
        job_version: 1,
        worker_id: 'qc-worker-route-01',
        qc_result: 'PASS',
        idempotency_key: 'qc:job_route_worker_001:1:worker',
      },
    });
    assert.equal(qcWorkerAgain.statusCode, 201);
    assert.equal(qcWorkerAgain.json().data.qc_gate.completed, true);
    assert.equal(qcWorkerAgain.json().data.qc_gate.summary.idempotent, true);
    assert.equal(
      qcWorkerAgain.json().data.qc_gate.stage_run.stage_run_id,
      qcWorker.json().data.qc_gate.stage_run.stage_run_id,
    );

    const shipWorker = await app.inject({
      method: 'POST',
      url: '/pipeline/workers/ship-closeout',
      payload: {
        job_id: 'job_route_worker_001',
        job_version: 1,
        worker_id: 'ship-worker-route-01',
        tracking_number: '1ZWORKERROUTE001',
        label_uri: 'ship://labels/job_route_worker_001_v1.pdf',
        carrier: 'UPS',
        service_level: 'GROUND',
        dispatch_reservation_id: reservationId,
        idempotency_key: 'ship:job_route_worker_001:1:worker',
      },
    });
    assert.equal(shipWorker.statusCode, 201);
    assert.equal(shipWorker.json().data.ship_closeout.closed, true);
    assert.equal(
      shipWorker.json().data.ship_closeout.stage_run.stage_name,
      'JOB_170_SHIP_CLOSEOUT',
    );

    const shipWorkerAgain = await app.inject({
      method: 'POST',
      url: '/pipeline/workers/ship-closeout',
      payload: {
        job_id: 'job_route_worker_001',
        job_version: 1,
        idempotency_key: 'ship:job_route_worker_001:1:worker',
      },
    });
    assert.equal(shipWorkerAgain.statusCode, 201);
    assert.equal(shipWorkerAgain.json().data.ship_closeout.closed, true);
    assert.equal(
      shipWorkerAgain.json().data.ship_closeout.stage_run.stage_run_id,
      shipWorker.json().data.ship_closeout.stage_run.stage_run_id,
    );
  });

  it('enforces device-sensed media at dispatch gate and ingests telemetry', async () => {
    const alias = await app.inject({
      method: 'POST',
      url: '/media/aliases',
      payload: {
        items: [
          {
            canonical_media_sku: 'AQ_MEDIA_EPSON_ENHANCED_MATTE',
            device_media_id: 'Epson Enhanced Matte Auto',
          },
        ],
      },
    });
    assert.equal(alias.statusCode, 201);

    const listBundle = await app.inject({ method: 'GET', url: '/preset-bundles?lane=AQ&printer_class=AQ64' });
    const bundleHash = listBundle.json().data.bundles[0].bundle_hash;

    const manifest = {
      job_package_version: '1.0',
      job_id: 'job_route_gate_001',
      job_version: 1,
      tenant: {
        account_id: 'acct_route',
        project_id: 'proj_route',
      },
      color_lock: {
        policy: 'locked',
        preset_id: 'AQ64_PRESET_BUNDLE_STD',
        preset_version: 1,
        preset_hash: bundleHash,
      },
      production: {
        site_id: 'site_eagle_single_01',
        printer_class: 'AQ64',
        target_printer_id: 'P_AQ64_01',
        media_sku: 'AQ_MEDIA_EPSON_ENHANCED_MATTE',
      },
      integrity: {
        idempotency_key: 'print_job:route_gate_ord_001:line_1:v1',
      },
    };

    const seal = await app.inject({
      method: 'POST',
      url: '/job-packages/seal',
      payload: { manifest },
    });
    assert.equal(seal.statusCode, 201);

    const gateMissingMedia = await app.inject({
      method: 'POST',
      url: '/dispatch/gate/evaluate',
      payload: {
        job_id: 'job_route_gate_001',
        job_version: 1,
        submit_printer_id: 'P_AQ64_01',
        require_device_sensed_media: true,
        calibration_age_hours: 2,
      },
    });
    assert.equal(gateMissingMedia.statusCode, 409);
    const gateMissingMediaBody = gateMissingMedia.json();
    assert.equal(gateMissingMediaBody.error, 'DISPATCH_GATE_BLOCKED');
    assert.ok(
      gateMissingMediaBody.details.errors.some((msg: string) => msg.includes('device_sensed_media_id is required')),
    );

    const gateBypassDenied = await app.inject({
      method: 'POST',
      url: '/dispatch/gate/evaluate',
      payload: {
        job_id: 'job_route_gate_001',
        job_version: 1,
        submit_printer_id: 'P_AQ64_01',
        require_device_sensed_media: false,
        calibration_age_hours: 2,
      },
    });
    assert.equal(gateBypassDenied.statusCode, 409);
    assert.ok(
      gateBypassDenied.json().details.errors.some((msg: string) => msg.includes('device_sensed_media_id is required')),
    );

    const gateMissingCalibration = await app.inject({
      method: 'POST',
      url: '/dispatch/gate/evaluate',
      payload: {
        job_id: 'job_route_gate_001',
        job_version: 1,
        submit_printer_id: 'P_AQ64_01',
        require_device_sensed_media: true,
        sensed_media_id: ' Epson  Enhanced-Matte  Auto ',
      },
    });
    assert.equal(gateMissingCalibration.statusCode, 409);
    assert.ok(
      gateMissingCalibration.json().details.errors.some((msg: string) => msg.includes('calibration_age_hours is required')),
    );

    const gateAllowed = await app.inject({
      method: 'POST',
      url: '/dispatch/gate/evaluate',
      payload: {
        job_id: 'job_route_gate_001',
        job_version: 1,
        submit_printer_id: 'P_AQ64_01',
        require_device_sensed_media: true,
        sensed_media_id: ' Epson  Enhanced-Matte  Auto ',
        calibration_age_hours: 2,
      },
    });
    assert.equal(gateAllowed.statusCode, 200);
    assert.equal(gateAllowed.json().data.dispatch_gate.ok, true);

    const telemetry = await app.inject({
      method: 'POST',
      url: '/telemetry/events',
      payload: {
        job_id: 'job_route_gate_001',
        job_version: 1,
        printer_id: 'P_AQ64_01',
        events: [
          { type: 'PRINT_STARTED', ts: '2026-02-21T10:00:00Z', payload: { spool_hash: 'sha256:spoolgate001' } },
          { type: 'PRINT_COMPLETED', ts: '2026-02-21T10:15:00Z', payload: { spool_hash: 'sha256:spoolgate001' } },
        ],
      },
    });
    assert.equal(telemetry.statusCode, 201);
    assert.equal(telemetry.json().data.count, 2);
    assert.equal(telemetry.json().data.efos_package_status, 'QC');

    const pkg = await app.inject({ method: 'GET', url: '/job-packages/job_route_gate_001/1' });
    assert.equal(pkg.statusCode, 200);
    assert.equal(pkg.json().data.job_package.status, 'QC');
  });

  it('processes hotfolder intake with canonical filename enforcement and fail routing', async () => {
    const listBundle = await app.inject({ method: 'GET', url: '/preset-bundles?lane=AQ&printer_class=AQ64' });
    const bundleHash = listBundle.json().data.bundles[0].bundle_hash as string;

    const manifest = {
      job_package_version: '1.0',
      job_id: 'job_route_hot_001',
      job_version: 1,
      tenant: {
        account_id: 'acct_route',
        project_id: 'proj_route',
      },
      color_lock: {
        policy: 'locked',
        preset_id: 'AQ64_PRESET_BUNDLE_STD',
        preset_version: 1,
        preset_hash: bundleHash,
      },
      production: {
        site_id: 'site_eagle_single_01',
        printer_class: 'AQ64',
        target_printer_id: 'P_AQ64_01',
        media_sku: 'AQ_MEDIA_EPSON_ENHANCED_MATTE',
      },
      integrity: {
        idempotency_key: 'print_job:route_hot_ord_001:line_1:v1',
      },
    };

    const goodFilename = `job_route_hot_001__v1__${bundleHash}__AQ64__AQ_MEDIA_EPSON_ENHANCED_MATTE.json`;
    const accepted = await app.inject({
      method: 'POST',
      url: '/hotfolders/intake',
      payload: {
        rip_queue_id: 'RIP_AQ64',
        media_sku: 'AQ_MEDIA_EPSON_ENHANCED_MATTE',
        inbound_filename: goodFilename,
        manifest,
        artifact_ref: {
          job_id: 'job_route_hot_001',
          job_version: 1,
          derivative_render_uri: 's3://arc-cache/derivs/job_route_hot_001/v1/render.tif',
          derivative_render_hash: 'sha256:routehotderivative001',
          expected_spool_format: 'prn',
        },
      },
    });
    assert.equal(accepted.statusCode, 201);
    assert.equal(accepted.json().data.intake.accepted, true);
    assert.equal(accepted.json().data.intake.status, 'accepted');
    assert.equal(accepted.json().data.intake.stage_run.stage_name, 'JOB_100_PACKAGE_PULL');
    assert.equal(accepted.json().data.intake.stage_run.status, 'succeeded');
    assert.equal(accepted.json().data.intake.validation_stage_run.stage_name, 'JOB_110_VALIDATE_AND_LOCK');
    assert.equal(accepted.json().data.intake.validation_stage_run.status, 'succeeded');
    assert.ok(Array.isArray(accepted.json().data.intake.artifacts));
    assert.ok(accepted.json().data.intake.artifacts.length >= 1);
    assert.ok(String(accepted.json().data.intake.routing.work_path).includes('/work/'));

    const badFilename = `job_route_hot_001__v1__${bundleHash}__AQ64__AQ_MEDIA_EPSON_COLD_PRESS.json`;
    const rejected = await app.inject({
      method: 'POST',
      url: '/hotfolders/intake',
      payload: {
        rip_queue_id: 'RIP_AQ64',
        media_sku: 'AQ_MEDIA_EPSON_ENHANCED_MATTE',
        inbound_filename: badFilename,
        manifest,
      },
    });
    assert.equal(rejected.statusCode, 409);
    const rejectedBody = rejected.json();
    assert.equal(rejectedBody.ok, false);
    assert.equal(rejectedBody.error, 'HOTFOLDER_INTAKE_REJECTED');
    assert.ok(
      rejectedBody.details.errors.some((msg: string) => msg.includes('filename media_sku')),
    );
    assert.ok(String(rejectedBody.details.routing.fail_path).includes('/fail/'));

    const unknownQueue = await app.inject({
      method: 'POST',
      url: '/hotfolders/intake',
      payload: {
        rip_queue_id: 'RIP_UNKNOWN',
        media_sku: 'AQ_MEDIA_EPSON_ENHANCED_MATTE',
        inbound_filename: goodFilename,
        manifest,
      },
    });
    assert.equal(unknownQueue.statusCode, 409);
    const unknownQueueBody = unknownQueue.json();
    assert.equal(unknownQueueBody.ok, false);
    assert.ok(
      unknownQueueBody.details.errors.some((msg: string) => msg.includes('not declared in rip queue registry')),
    );
  });

  it('selects dispatch target and supports reservation release', async () => {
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
    ).run('P_AQ44_02', 'site_eagle_single_01', 'AQ', 'AQ44', 'snmp', '10.30.0.42', 24, 'device_sensed', 1);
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
    ).run('DQ_P_AQ44_02', 'site_eagle_single_01', 'P_AQ44_02', 'AQ', 'AQ44', '/eagle/dispatch/P_AQ44_02/queue', 'active');

    const publishBundle = await app.inject({
      method: 'POST',
      url: '/preset-bundles',
      payload: {
        preset_id: 'AQ44_PRESET_BUNDLE_ROUTE_SELECT',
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
      },
    });
    assert.equal(publishBundle.statusCode, 201);
    const bundleHash = publishBundle.json().data.preset_bundle.bundle_hash as string;

    const alias = await app.inject({
      method: 'POST',
      url: '/media/aliases',
      payload: {
        items: [
          {
            canonical_media_sku: 'AQ_MEDIA_EPSON_ENHANCED_MATTE',
            device_media_id: 'ENHANCED MATTE SENSOR',
          },
        ],
      },
    });
    assert.equal(alias.statusCode, 201);

    const seal = await app.inject({
      method: 'POST',
      url: '/job-packages/seal',
      payload: {
        manifest: {
          job_package_version: '1.0',
          job_id: 'job_route_select_001',
          job_version: 1,
          tenant: {
            account_id: 'acct_route',
            project_id: 'proj_route',
          },
          color_lock: {
            policy: 'locked',
            preset_id: 'AQ44_PRESET_BUNDLE_ROUTE_SELECT',
            preset_version: 1,
            preset_hash: bundleHash,
          },
          production: {
            site_id: 'site_eagle_single_01',
            printer_class: 'AQ44',
            media_sku: 'AQ_MEDIA_EPSON_ENHANCED_MATTE',
          },
          integrity: {
            idempotency_key: 'print_job:route_select_ord_001:line_1:v1',
          },
        },
      },
    });
    assert.equal(seal.statusCode, 201);

    const select = await app.inject({
      method: 'POST',
      url: '/dispatch/select-target',
      payload: {
        job_id: 'job_route_select_001',
        job_version: 1,
        reservation_ttl_seconds: 120,
        require_device_sensed_media: true,
        candidates: [
          {
            printer_id: 'P_AQ44_01',
            status: 'READY',
            queue_depth: 8,
            warning_count_last_n_minutes: 1,
            sensed_media_id: 'ENHANCED MATTE SENSOR',
            calibration_age_hours: 2,
          },
          {
            printer_id: 'P_AQ44_02',
            status: 'READY',
            queue_depth: 1,
            warning_count_last_n_minutes: 0,
            sensed_media_id: 'ENHANCED MATTE SENSOR',
            calibration_age_hours: 2,
          },
        ],
      },
    });
    assert.equal(select.statusCode, 201);
    const selected = select.json().data.dispatch_selection.selected;
    assert.equal(selected.printer_id, 'P_AQ44_02');
    assert.equal(selected.dispatch_queue_id, 'DQ_P_AQ44_02');

    const release = await app.inject({
      method: 'POST',
      url: `/dispatch/reservations/${selected.reservation_id}/release`,
      payload: {
        reason: 'route_test_release',
      },
    });
    assert.equal(release.statusCode, 200);
    assert.equal(release.json().data.reservation.status, 'released');
  });

  it('consumes reservation into JOB_140 dispatch stage output', async () => {
    const fixture = createDispatchFixture('route-consume-001');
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
    ).run('P_AQ44_CONSUME_RT_01', 'site_eagle_single_01', 'AQ', 'AQ44', 'snmp', '10.30.0.92', 24, 'device_sensed', 1);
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
      'DQ_P_AQ44_CONSUME_RT_01',
      'site_eagle_single_01',
      'P_AQ44_CONSUME_RT_01',
      'AQ',
      'AQ44',
      fixture.queue_path,
      'active',
    );

    const publishBundle = await app.inject({
      method: 'POST',
      url: '/preset-bundles',
      payload: {
        preset_id: 'AQ44_PRESET_BUNDLE_ROUTE_CONSUME',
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
      },
    });
    assert.equal(publishBundle.statusCode, 201);
    const bundleHash = publishBundle.json().data.preset_bundle.bundle_hash as string;

    await app.inject({
      method: 'POST',
      url: '/media/aliases',
      payload: {
        items: [
          {
            canonical_media_sku: 'AQ_MEDIA_EPSON_ENHANCED_MATTE',
            device_media_id: 'ENHANCED MATTE SENSOR',
          },
        ],
      },
    });

    const seal = await app.inject({
      method: 'POST',
      url: '/job-packages/seal',
      payload: {
        manifest: {
          job_package_version: '1.0',
          job_id: 'job_route_consume_001',
          job_version: 1,
          tenant: {
            account_id: 'acct_route',
            project_id: 'proj_route',
          },
          color_lock: {
            policy: 'locked',
            preset_id: 'AQ44_PRESET_BUNDLE_ROUTE_CONSUME',
            preset_version: 1,
            preset_hash: bundleHash,
          },
          production: {
            site_id: 'site_eagle_single_01',
            printer_class: 'AQ44',
            media_sku: 'AQ_MEDIA_EPSON_ENHANCED_MATTE',
          },
          integrity: {
            idempotency_key: 'print_job:route_consume_ord_001:line_1:v1',
          },
        },
      },
    });
    assert.equal(seal.statusCode, 201);

    const stages: Array<{ stage_name: string; key: string }> = [
      { stage_name: 'JOB_100_PACKAGE_PULL', key: 'pull:job_route_consume_001:1' },
      { stage_name: 'JOB_110_VALIDATE_AND_LOCK', key: 'lock:job_route_consume_001:1' },
      { stage_name: 'JOB_120_RENDER_DERIVATIVE', key: 'render:job_route_consume_001:1' },
    ];
    for (const stage of stages) {
      const start = await app.inject({
        method: 'POST',
        url: '/pipeline/stages/start',
        payload: {
          job_id: 'job_route_consume_001',
          job_version: 1,
          stage_name: stage.stage_name,
          idempotency_key: stage.key,
        },
      });
      assert.equal(start.statusCode, 201);
      const complete = await app.inject({
        method: 'POST',
        url: '/pipeline/stages/complete',
        payload: {
          job_id: 'job_route_consume_001',
          job_version: 1,
          stage_name: stage.stage_name,
          idempotency_key: stage.key,
        },
      });
      assert.equal(complete.statusCode, 200);
    }

    const rip = await app.inject({
      method: 'POST',
      url: '/pipeline/workers/rip-spool',
      payload: {
        job_id: 'job_route_consume_001',
        job_version: 1,
        spool_uri: fixture.spool_uri,
        spool_hash: fixture.spool_hash,
        rip_log_uri: fixture.rip_log_uri,
        worker_id: 'ripworker-consume-rt-01',
      },
    });
    assert.equal(rip.statusCode, 201);

    const select = await app.inject({
      method: 'POST',
      url: '/dispatch/select-target',
      payload: {
        job_id: 'job_route_consume_001',
        job_version: 1,
        reservation_ttl_seconds: 120,
        require_device_sensed_media: true,
        candidates: [
          {
            printer_id: 'P_AQ44_CONSUME_RT_01',
            status: 'READY',
            queue_depth: 1,
            warning_count_last_n_minutes: 0,
            sensed_media_id: 'ENHANCED MATTE SENSOR',
            calibration_age_hours: 1,
          },
        ],
      },
    });
    assert.equal(select.statusCode, 201);
    const selected = select.json().data.dispatch_selection.selected;

    const consume = await app.inject({
      method: 'POST',
      url: `/dispatch/reservations/${selected.reservation_id}/consume`,
      payload: {
        dispatch_metadata: {
          spool_hash: fixture.spool_hash,
        },
      },
    });
    assert.equal(consume.statusCode, 200);
    assert.equal(consume.json().data.reservation.status, 'consumed');
    assert.equal(consume.json().data.stage_run.stage_name, 'JOB_140_PRINT_DISPATCH');
    assert.equal(consume.json().data.stage_run.status, 'succeeded');

    const pipeline = await app.inject({
      method: 'GET',
      url: '/pipeline/job_route_consume_001/1',
    });
    assert.equal(pipeline.statusCode, 200);
    const dispatchStage = pipeline.json().data.pipeline.stages.find((row: any) => row.stage_name === 'JOB_140_PRINT_DISPATCH');
    assert.ok(dispatchStage);
    const output = dispatchStage.output_json ? JSON.parse(String(dispatchStage.output_json)) : {};
    assert.equal(output.reservation_id, selected.reservation_id);
    assert.equal(output.metadata.spool_handoff.handoff_hash, fixture.spool_hash);

    const pkg = await app.inject({ method: 'GET', url: '/job-packages/job_route_consume_001/1' });
    assert.equal(pkg.statusCode, 200);
    assert.equal(pkg.json().data.job_package.status, 'DISPATCHED');
  });

  it('correlates telemetry events into JOB_150 for a consumed reservation', async () => {
    const fixture = createDispatchFixture('route-corr-001');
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
    ).run('P_AQ44_CORR_RT_01', 'site_eagle_single_01', 'AQ', 'AQ44', 'snmp', '10.30.0.93', 24, 'device_sensed', 1);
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
      'DQ_P_AQ44_CORR_RT_01',
      'site_eagle_single_01',
      'P_AQ44_CORR_RT_01',
      'AQ',
      'AQ44',
      fixture.queue_path,
      'active',
    );

    const publishBundle = await app.inject({
      method: 'POST',
      url: '/preset-bundles',
      payload: {
        preset_id: 'AQ44_PRESET_BUNDLE_ROUTE_CORRELATE',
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
      },
    });
    assert.equal(publishBundle.statusCode, 201);
    const bundleHash = publishBundle.json().data.preset_bundle.bundle_hash as string;

    await app.inject({
      method: 'POST',
      url: '/media/aliases',
      payload: {
        items: [
          {
            canonical_media_sku: 'AQ_MEDIA_EPSON_ENHANCED_MATTE',
            device_media_id: 'ENHANCED MATTE CORR RT',
          },
        ],
      },
    });

    const seal = await app.inject({
      method: 'POST',
      url: '/job-packages/seal',
      payload: {
        manifest: {
          job_package_version: '1.0',
          job_id: 'job_route_corr_001',
          job_version: 1,
          tenant: {
            account_id: 'acct_route',
            project_id: 'proj_route',
          },
          color_lock: {
            policy: 'locked',
            preset_id: 'AQ44_PRESET_BUNDLE_ROUTE_CORRELATE',
            preset_version: 1,
            preset_hash: bundleHash,
          },
          production: {
            site_id: 'site_eagle_single_01',
            printer_class: 'AQ44',
            media_sku: 'AQ_MEDIA_EPSON_ENHANCED_MATTE',
          },
          integrity: {
            idempotency_key: 'print_job:route_corr_ord_001:line_1:v1',
          },
        },
      },
    });
    assert.equal(seal.statusCode, 201);

    const stages: Array<{ stage_name: string; key: string }> = [
      { stage_name: 'JOB_100_PACKAGE_PULL', key: 'pull:job_route_corr_001:1' },
      { stage_name: 'JOB_110_VALIDATE_AND_LOCK', key: 'lock:job_route_corr_001:1' },
      { stage_name: 'JOB_120_RENDER_DERIVATIVE', key: 'render:job_route_corr_001:1' },
    ];
    for (const stage of stages) {
      const start = await app.inject({
        method: 'POST',
        url: '/pipeline/stages/start',
        payload: {
          job_id: 'job_route_corr_001',
          job_version: 1,
          stage_name: stage.stage_name,
          idempotency_key: stage.key,
        },
      });
      assert.equal(start.statusCode, 201);
      const complete = await app.inject({
        method: 'POST',
        url: '/pipeline/stages/complete',
        payload: {
          job_id: 'job_route_corr_001',
          job_version: 1,
          stage_name: stage.stage_name,
          idempotency_key: stage.key,
        },
      });
      assert.equal(complete.statusCode, 200);
    }

    const rip = await app.inject({
      method: 'POST',
      url: '/pipeline/workers/rip-spool',
      payload: {
        job_id: 'job_route_corr_001',
        job_version: 1,
        spool_uri: fixture.spool_uri,
        spool_hash: fixture.spool_hash,
        rip_log_uri: fixture.rip_log_uri,
        worker_id: 'ripworker-corr-rt-01',
      },
    });
    assert.equal(rip.statusCode, 201);

    const select = await app.inject({
      method: 'POST',
      url: '/dispatch/select-target',
      payload: {
        job_id: 'job_route_corr_001',
        job_version: 1,
        reservation_ttl_seconds: 120,
        require_device_sensed_media: true,
        candidates: [
          {
            printer_id: 'P_AQ44_CORR_RT_01',
            status: 'READY',
            queue_depth: 0,
            warning_count_last_n_minutes: 0,
            sensed_media_id: 'ENHANCED MATTE CORR RT',
            calibration_age_hours: 1,
          },
        ],
      },
    });
    assert.equal(select.statusCode, 201);
    const selected = select.json().data.dispatch_selection.selected;

    const consume = await app.inject({
      method: 'POST',
      url: `/dispatch/reservations/${selected.reservation_id}/consume`,
      payload: {
        dispatch_metadata: {
          spool_hash: fixture.spool_hash,
        },
      },
    });
    assert.equal(consume.statusCode, 200);

    const telemetry = await app.inject({
      method: 'POST',
      url: '/telemetry/events',
      payload: {
        job_id: 'job_route_corr_001',
        job_version: 1,
        printer_id: 'P_AQ44_CORR_RT_01',
        events: [
          { type: 'PRINT_STARTED', ts: '2026-02-21T15:00:00Z', payload: { spool_hash: fixture.spool_hash } },
          { type: 'PRINT_COMPLETED', ts: '2026-02-21T15:12:00Z', payload: { spool_hash: fixture.spool_hash } },
        ],
      },
    });
    assert.equal(telemetry.statusCode, 201);
    assert.equal(telemetry.json().data.count, 2);

    const correlate = await app.inject({
      method: 'POST',
      url: '/telemetry/correlate',
      payload: {
        job_id: 'job_route_corr_001',
        job_version: 1,
        reservation_id: selected.reservation_id,
        spool_hash: fixture.spool_hash,
      },
    });
    assert.equal(correlate.statusCode, 201);
    assert.equal(correlate.json().data.correlation.correlated, true);
    assert.equal(correlate.json().data.correlation.stage_run.stage_name, 'JOB_150_TELEMETRY_CORRELATE');
    assert.equal(correlate.json().data.correlation.stage_run.status, 'succeeded');
    assert.equal(correlate.json().data.correlation.summary.event_count, 2);
    assert.ok(
      Array.isArray(correlate.json().data.correlation.artifacts)
      && correlate.json().data.correlation.artifacts.some((row: any) => row.artifact_type === 'telemetry_link'),
    );

    const pipeline = await app.inject({
      method: 'GET',
      url: '/pipeline/job_route_corr_001/1',
    });
    assert.equal(pipeline.statusCode, 200);
    const stage150 = pipeline.json().data.pipeline.stages.find((row: any) => row.stage_name === 'JOB_150_TELEMETRY_CORRELATE');
    assert.ok(stage150);
    assert.equal(stage150.status, 'succeeded');

    const qc = await app.inject({
      method: 'POST',
      url: '/qc/records',
      payload: {
        job_id: 'job_route_corr_001',
        job_version: 1,
        qc_result: 'PASS',
        reason_codes: ['QC_VISUAL_PASS'],
        notes: 'route qc after telemetry correlation',
      },
    });
    assert.equal(qc.statusCode, 201);
    assert.equal(qc.json().data.qc_record.job_id, 'job_route_corr_001');
    assert.equal(qc.json().data.qc_gate_stage.stage_name, 'JOB_160_QC_GATE');
    assert.equal(qc.json().data.qc_gate_stage.status, 'succeeded');
    assert.equal(Array.isArray(qc.json().data.warnings), true);
    assert.equal(qc.json().data.warnings.length, 0);

    const pipelineAfterQc = await app.inject({
      method: 'GET',
      url: '/pipeline/job_route_corr_001/1',
    });
    assert.equal(pipelineAfterQc.statusCode, 200);
    const stage160 = pipelineAfterQc.json().data.pipeline.stages.find((row: any) => row.stage_name === 'JOB_160_QC_GATE');
    assert.ok(stage160);
    assert.equal(stage160.status, 'succeeded');

    const closeout = await app.inject({
      method: 'POST',
      url: '/ship/closeout',
      payload: {
        job_id: 'job_route_corr_001',
        job_version: 1,
        tracking_number: '1ZROUTECORR001',
        label_uri: 'ship://labels/job_route_corr_001_v1.pdf',
        carrier: 'UPS',
        service_level: 'GROUND',
      },
    });
    assert.equal(closeout.statusCode, 201);
    assert.equal(closeout.json().data.ship_closeout.closed, true);
    assert.equal(closeout.json().data.ship_closeout.stage_run.stage_name, 'JOB_170_SHIP_CLOSEOUT');
    assert.equal(closeout.json().data.ship_closeout.stage_run.status, 'succeeded');
    assert.ok(
      closeout.json().data.ship_closeout.artifacts.some((row: any) => row.artifact_type === 'shipping_label'),
    );

    const pipelineAfterCloseout = await app.inject({
      method: 'GET',
      url: '/pipeline/job_route_corr_001/1',
    });
    assert.equal(pipelineAfterCloseout.statusCode, 200);
    const stage170 = pipelineAfterCloseout.json().data.pipeline.stages.find((row: any) => row.stage_name === 'JOB_170_SHIP_CLOSEOUT');
    assert.ok(stage170);
    assert.equal(stage170.status, 'succeeded');
  });

  it('returns 409 when telemetry correlation prerequisites are not met', async () => {
    const publishBundle = await app.inject({
      method: 'POST',
      url: '/preset-bundles',
      payload: {
        preset_id: 'AQ44_PRESET_BUNDLE_ROUTE_CORRELATE_PREREQ',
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
      },
    });
    assert.equal(publishBundle.statusCode, 201);
    const bundleHash = publishBundle.json().data.preset_bundle.bundle_hash as string;

    const seal = await app.inject({
      method: 'POST',
      url: '/job-packages/seal',
      payload: {
        manifest: {
          job_package_version: '1.0',
          job_id: 'job_route_corr_prereq_001',
          job_version: 1,
          tenant: {
            account_id: 'acct_route',
            project_id: 'proj_route',
          },
          color_lock: {
            policy: 'locked',
            preset_id: 'AQ44_PRESET_BUNDLE_ROUTE_CORRELATE_PREREQ',
            preset_version: 1,
            preset_hash: bundleHash,
          },
          production: {
            site_id: 'site_eagle_single_01',
            printer_class: 'AQ44',
            media_sku: 'AQ_MEDIA_EPSON_ENHANCED_MATTE',
          },
          integrity: {
            idempotency_key: 'print_job:route_corr_prereq_ord_001:line_1:v1',
          },
        },
      },
    });
    assert.equal(seal.statusCode, 201);

    const telemetry = await app.inject({
      method: 'POST',
      url: '/telemetry/events',
      payload: {
        job_id: 'job_route_corr_prereq_001',
        job_version: 1,
        printer_id: 'P_AQ44_CORR_RT_01',
        events: [
          { type: 'PRINT_STARTED', ts: '2026-02-21T16:00:00Z', payload: { spool_hash: 'sha256:routecorrprereq001' } },
        ],
      },
    });
    assert.equal(telemetry.statusCode, 201);

    const correlate = await app.inject({
      method: 'POST',
      url: '/telemetry/correlate',
      payload: {
        job_id: 'job_route_corr_prereq_001',
        job_version: 1,
        printer_id: 'P_AQ44_CORR_RT_01',
        spool_hash: 'sha256:routecorrprereq001',
      },
    });
    assert.equal(correlate.statusCode, 409);
    assert.equal(correlate.json().ok, false);
    assert.equal(correlate.json().error, 'TELEMETRY_CORRELATION_INCOMPLETE');
    assert.equal(correlate.json().details.correlated, false);
    assert.ok(
      correlate.json().details.warnings.some((warning: string) => warning.includes("requires 'JOB_140_PRINT_DISPATCH'")),
    );

    const closeout = await app.inject({
      method: 'POST',
      url: '/ship/closeout',
      payload: {
        job_id: 'job_route_corr_prereq_001',
        job_version: 1,
        tracking_number: '1ZROUTEBLOCK001',
      },
    });
    assert.equal(closeout.statusCode, 409);
    assert.equal(closeout.json().ok, false);
    assert.equal(closeout.json().error, 'SHIP_CLOSEOUT_INCOMPLETE');
    assert.equal(closeout.json().details.closed, false);
    assert.ok(
      closeout.json().details.warnings.some((warning: string) => warning.includes("requires 'JOB_160_QC_GATE'")),
    );
  });

  it('submits and lists QC records', async () => {
    const create = await app.inject({
      method: 'POST',
      url: '/qc/records',
      payload: {
        job_id: 'job_route_001',
        job_version: 1,
        qc_result: 'PASS',
        reason_codes: ['QC_VISUAL_PASS'],
        notes: 'route qc pass',
      },
    });
    assert.equal(create.statusCode, 201);
    assert.equal(create.json().data.qc_record.job_id, 'job_route_001');
    assert.equal(create.json().data.qc_record.qc_result, 'PASS');
    assert.equal(create.json().data.auto_exception_request, null);

    const list = await app.inject({
      method: 'GET',
      url: '/qc/records?job_id=job_route_001&job_version=1',
    });
    assert.equal(list.statusCode, 200);
    assert.ok(Array.isArray(list.json().data.records));
    assert.ok(list.json().data.records.length >= 1);
  });

  it('creates, approves, and applies exception request with reprint package', async () => {
    const create = await app.inject({
      method: 'POST',
      url: '/exceptions',
      payload: {
        job_id: 'job_route_001',
        job_version: 1,
        reason_code: 'EXC_REPRINT_QC_FAIL',
        details: {
          source: 'route-test',
        },
      },
    });
    assert.equal(create.statusCode, 201);
    const exceptionId = create.json().data.exception_request.exception_id as string;
    assert.ok(exceptionId);

    const resolve = await app.inject({
      method: 'POST',
      url: `/exceptions/${exceptionId}/resolve`,
      payload: {
        resolution: 'approved',
        apply_reprint: true,
        notes: 'approved for deterministic reprint',
      },
    });
    assert.equal(resolve.statusCode, 200);
    assert.equal(resolve.json().data.exception_request.status, 'applied');
    assert.equal(resolve.json().data.reprint_job_package.job_id, 'job_route_001');
    assert.equal(resolve.json().data.reprint_job_package.job_version, 2);

    const getReprint = await app.inject({ method: 'GET', url: '/job-packages/job_route_001/2' });
    assert.equal(getReprint.statusCode, 200);
    assert.equal(getReprint.json().data.job_package.job_version, 2);

    const list = await app.inject({
      method: 'GET',
      url: '/exceptions?job_id=job_route_001',
    });
    assert.equal(list.statusCode, 200);
    assert.ok(Array.isArray(list.json().data.exceptions));
    assert.ok(list.json().data.exceptions.length >= 1);
  });

  it('executes worker package pull and validate lock idempotently', async () => {
    const listBundle = await app.inject({ method: 'GET', url: '/preset-bundles?lane=AQ&printer_class=AQ64' });
    assert.equal(listBundle.statusCode, 200);
    const bundleRow = (
      listBundle.json().data.bundles as Array<{ preset_id: string; version: number; bundle_hash: string }>
    ).find((row) => row.preset_id === 'AQ64_PRESET_BUNDLE_STD' && Number(row.version) === 1);
    assert.ok(bundleRow);
    const bundleHash = bundleRow.bundle_hash as string;

    const seal = await app.inject({
      method: 'POST',
      url: '/job-packages/seal',
      payload: {
        manifest: {
          job_package_version: '1.0',
          job_id: 'job_route_worker_lock_001',
          job_version: 1,
          tenant: {
            account_id: 'acct_route',
            project_id: 'proj_route',
          },
          color_lock: {
            policy: 'locked',
            preset_id: 'AQ64_PRESET_BUNDLE_STD',
            preset_version: 1,
            preset_hash: bundleHash,
          },
          production: {
            site_id: 'site_eagle_single_01',
            printer_class: 'AQ64',
            target_printer_id: 'P_AQ64_01',
            media_sku: 'AQ_MEDIA_EPSON_ENHANCED_MATTE',
          },
          integrity: {
            idempotency_key: 'print_job:route_worker_lock_ord_001:line_1:v1',
          },
        },
      },
    });
    assert.equal(seal.statusCode, 201);

    const pullIdempotencyKey = 'route:pull:job_route_worker_lock_001:1';
    const pull = await app.inject({
      method: 'POST',
      url: '/pipeline/workers/package-pull',
      payload: {
        job_id: 'job_route_worker_lock_001',
        job_version: 1,
        idempotency_key: pullIdempotencyKey,
        worker_id: 'route-pull-worker-1',
        manifest_uri: 's3://arc-prod/job-packages/job_route_worker_lock_001/v1/manifest.json',
      },
    });
    assert.equal(pull.statusCode, 201);
    assert.equal(pull.json().data.package_pull.completed, true);
    assert.equal(pull.json().data.package_pull.summary.idempotent, false);
    assert.equal(pull.json().data.package_pull.stage_run.stage_name, 'JOB_100_PACKAGE_PULL');

    const pullReplay = await app.inject({
      method: 'POST',
      url: '/pipeline/workers/package-pull',
      payload: {
        job_id: 'job_route_worker_lock_001',
        job_version: 1,
        idempotency_key: pullIdempotencyKey,
        worker_id: 'route-pull-worker-1',
      },
    });
    assert.equal(pullReplay.statusCode, 201);
    assert.equal(pullReplay.json().data.package_pull.completed, true);
    assert.equal(pullReplay.json().data.package_pull.summary.idempotent, true);

    const lockIdempotencyKey = 'route:lock:job_route_worker_lock_001:1';
    const lock = await app.inject({
      method: 'POST',
      url: '/pipeline/workers/validate-lock',
      payload: {
        job_id: 'job_route_worker_lock_001',
        job_version: 1,
        idempotency_key: lockIdempotencyKey,
        worker_id: 'route-lock-worker-1',
      },
    });
    assert.equal(lock.statusCode, 201);
    assert.equal(lock.json().data.validate_lock.completed, true);
    assert.equal(lock.json().data.validate_lock.summary.idempotent, false);
    assert.equal(lock.json().data.validate_lock.stage_run.stage_name, 'JOB_110_VALIDATE_AND_LOCK');

    const lockReplay = await app.inject({
      method: 'POST',
      url: '/pipeline/workers/validate-lock',
      payload: {
        job_id: 'job_route_worker_lock_001',
        job_version: 1,
        idempotency_key: lockIdempotencyKey,
        worker_id: 'route-lock-worker-1',
      },
    });
    assert.equal(lockReplay.statusCode, 201);
    assert.equal(lockReplay.json().data.validate_lock.completed, true);
    assert.equal(lockReplay.json().data.validate_lock.summary.idempotent, true);

    const sealBlocked = await app.inject({
      method: 'POST',
      url: '/job-packages/seal',
      payload: {
        manifest: {
          job_package_version: '1.0',
          job_id: 'job_route_worker_lock_prereq_001',
          job_version: 1,
          tenant: {
            account_id: 'acct_route',
            project_id: 'proj_route',
          },
          color_lock: {
            policy: 'locked',
            preset_id: 'AQ64_PRESET_BUNDLE_STD',
            preset_version: 1,
            preset_hash: bundleHash,
          },
          production: {
            site_id: 'site_eagle_single_01',
            printer_class: 'AQ64',
            target_printer_id: 'P_AQ64_01',
            media_sku: 'AQ_MEDIA_EPSON_ENHANCED_MATTE',
          },
          integrity: {
            idempotency_key: 'print_job:route_worker_lock_prereq_ord_001:line_1:v1',
          },
        },
      },
    });
    assert.equal(sealBlocked.statusCode, 201);

    const blocked = await app.inject({
      method: 'POST',
      url: '/pipeline/workers/validate-lock',
      payload: {
        job_id: 'job_route_worker_lock_prereq_001',
        job_version: 1,
        idempotency_key: 'route:lock:job_route_worker_lock_prereq_001:1',
        worker_id: 'route-lock-worker-2',
      },
    });
    assert.equal(blocked.statusCode, 409);
    assert.equal(blocked.json().error, 'VALIDATE_LOCK_INCOMPLETE');
    assert.equal(blocked.json().details.completed, false);
    assert.ok(
      blocked.json().details.warnings.some((warning: string) => warning.includes("requires 'JOB_100_PACKAGE_PULL'")),
    );
  });

  it('executes worker exception resolution idempotently', async () => {
    const create = await app.inject({
      method: 'POST',
      url: '/exceptions',
      payload: {
        job_id: 'job_route_001',
        job_version: 1,
        reason_code: 'EXC_DAMAGE_REMAKE',
        details: {
          source: 'route-worker-exception',
        },
      },
    });
    assert.equal(create.statusCode, 201);
    const exceptionId = create.json().data.exception_request.exception_id as string;
    assert.ok(exceptionId);

    const idempotencyKey = `route:exception_resolve:${exceptionId}:approved`;
    const first = await app.inject({
      method: 'POST',
      url: '/pipeline/workers/exception-resolve',
      payload: {
        exception_id: exceptionId,
        resolution: 'approved',
        apply_reprint: false,
        worker_id: 'manager-route-worker',
        notes: 'approved via worker',
        idempotency_key: idempotencyKey,
      },
    });
    assert.equal(first.statusCode, 201);
    assert.equal(first.json().data.exception_resolution.completed, true);
    assert.equal(first.json().data.exception_resolution.summary.idempotent, false);
    assert.equal(first.json().data.exception_resolution.exception_request.status, 'approved');

    const second = await app.inject({
      method: 'POST',
      url: '/pipeline/workers/exception-resolve',
      payload: {
        exception_id: exceptionId,
        resolution: 'approved',
        apply_reprint: false,
        worker_id: 'manager-route-worker',
        idempotency_key: idempotencyKey,
      },
    });
    assert.equal(second.statusCode, 201);
    assert.equal(second.json().data.exception_resolution.completed, true);
    assert.equal(second.json().data.exception_resolution.summary.idempotent, true);
    assert.equal(second.json().data.exception_resolution.exception_request.status, 'approved');
  });

  it('executes worker exception create idempotently', async () => {
    const idempotencyKey = 'route:exception_create:job_route_001:1:EXC_MEDIA_SUBSTITUTE';
    const first = await app.inject({
      method: 'POST',
      url: '/pipeline/workers/exception-create',
      payload: {
        job_id: 'job_route_001',
        job_version: 1,
        reason_code: 'EXC_MEDIA_SUBSTITUTE',
        worker_id: 'worker-route-create-1',
        idempotency_key: idempotencyKey,
        details: {
          source: 'route-worker-create',
        },
      },
    });
    assert.equal(first.statusCode, 201);
    assert.equal(first.json().data.exception_create.completed, true);
    assert.equal(first.json().data.exception_create.summary.idempotent, false);
    assert.equal(first.json().data.exception_create.exception_request.status, 'pending');
    const exceptionId = first.json().data.exception_create.exception_request.exception_id as string;
    assert.ok(exceptionId);

    const resolve = await app.inject({
      method: 'POST',
      url: '/pipeline/workers/exception-resolve',
      payload: {
        exception_id: exceptionId,
        resolution: 'approved',
        worker_id: 'manager-route-create-1',
        idempotency_key: `route:exception_resolve:${exceptionId}:approved`,
      },
    });
    assert.equal(resolve.statusCode, 201);
    assert.equal(resolve.json().data.exception_resolution.completed, true);
    assert.equal(resolve.json().data.exception_resolution.exception_request.status, 'approved');

    const second = await app.inject({
      method: 'POST',
      url: '/pipeline/workers/exception-create',
      payload: {
        job_id: 'job_route_001',
        job_version: 1,
        reason_code: 'EXC_MEDIA_SUBSTITUTE',
        worker_id: 'worker-route-create-1',
        idempotency_key: idempotencyKey,
      },
    });
    assert.equal(second.statusCode, 201);
    assert.equal(second.json().data.exception_create.completed, true);
    assert.equal(second.json().data.exception_create.summary.idempotent, true);
    assert.equal(second.json().data.exception_create.exception_request.exception_id, exceptionId);
    assert.equal(second.json().data.exception_create.exception_request.status, 'approved');
  });
});
