import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, rmSync, writeFileSync, existsSync, mkdtempSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';
import { migrate } from '../../../../src/db/migrate.js';
import { EagleHotfolderIngestionWorker } from '../../src/jobs/eagleHotfolderIngestion.js';
import { EagleEfosService } from '../../src/services/eagleEfos.js';

const silentLogger = {
  info: () => {},
  warn: () => {},
  error: () => {},
};

describe('EagleHotfolderIngestionWorker', () => {
  it('moves valid inbound manifests to work and rejected manifests to fail', async () => {
    process.env.NODE_ENV = 'test';
    const db = migrate();
    db.pragma('foreign_keys = OFF');

    const efos = new EagleEfosService(db, silentLogger);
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

    const bundle = efos.publishPresetBundle({
      preset_id: 'AQ44_PRESET_BUNDLE_HOTFOLDER',
      lane: 'AQ',
      printer_class: 'AQ44',
      version: 1,
      allowed_media_skus: [
        'AQ_MEDIA_EPSON_ENHANCED_MATTE',
      ],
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

    const hotRoot = mkdtempSync(join(tmpdir(), 'eagle-hotfolder-test-'));
    const inboundDir = join(hotRoot, 'RIP_AQ44', 'AQ_MEDIA_EPSON_ENHANCED_MATTE', 'inbound');
    mkdirSync(inboundDir, { recursive: true });

    const manifestAccepted = {
      job_package_version: '1.0',
      job_id: 'job_hot_worker_001',
      job_version: 1,
      tenant: { account_id: 'acct_test', project_id: 'proj_test' },
      color_lock: {
        policy: 'locked',
        preset_id: 'AQ44_PRESET_BUNDLE_HOTFOLDER',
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
        idempotency_key: 'print_job:hot_worker_ord_001:line_1:v1',
      },
    };
    const acceptedName = `job_hot_worker_001__v1__${bundle.bundle_hash}__AQ44__AQ_MEDIA_EPSON_ENHANCED_MATTE.json`;
    writeFileSync(join(inboundDir, acceptedName), JSON.stringify(manifestAccepted), 'utf8');

    const manifestRejected = {
      ...manifestAccepted,
      job_id: 'job_hot_worker_002',
      integrity: {
        idempotency_key: 'print_job:hot_worker_ord_002:line_1:v1',
      },
    };
    const rejectedName = `job_hot_worker_002__v1__${bundle.bundle_hash}__AQ44__AQ_MEDIA_EPSON_COLD_PRESS.json`;
    writeFileSync(join(inboundDir, rejectedName), JSON.stringify(manifestRejected), 'utf8');

    const worker = new EagleHotfolderIngestionWorker(db, silentLogger, {
      hotfolder_root: hotRoot,
    });

    const summary = await worker.run();
    assert.equal(summary.scanned, 2);
    assert.equal(summary.accepted, 1);
    assert.equal(summary.rejected, 1);
    assert.equal(summary.errors, 0);

    const acceptedOutPath = join(hotRoot, 'RIP_AQ44', 'AQ_MEDIA_EPSON_ENHANCED_MATTE', 'out', acceptedName);
    const rejectedFailPath = join(hotRoot, 'RIP_AQ44', 'AQ_MEDIA_EPSON_ENHANCED_MATTE', 'fail', rejectedName);
    assert.equal(existsSync(acceptedOutPath), true);
    assert.equal(existsSync(rejectedFailPath), true);

    const stageRows = db.prepare(
      `SELECT stage_name, status
       FROM eagle_job_stage_runs
       WHERE job_id = 'job_hot_worker_001'
       ORDER BY created_at ASC`,
    ).all() as Array<{ stage_name: string; status: string }>;
    assert.ok(stageRows.some((row) => row.stage_name === 'JOB_100_PACKAGE_PULL' && row.status === 'succeeded'));
    assert.ok(stageRows.some((row) => row.stage_name === 'JOB_110_VALIDATE_AND_LOCK' && row.status === 'succeeded'));
    assert.ok(stageRows.some((row) => row.stage_name === 'JOB_120_RENDER_DERIVATIVE' && row.status === 'succeeded'));
    assert.ok(stageRows.some((row) => row.stage_name === 'JOB_130_RIP_SPOOL' && row.status === 'succeeded'));

    rmSync(hotRoot, { recursive: true, force: true });
    db.close();
  });
});
