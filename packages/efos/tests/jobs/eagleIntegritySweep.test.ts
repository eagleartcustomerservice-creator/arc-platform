import { describe, it, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'crypto';
import { migrate } from '../../../../src/db/migrate.js';
import { EagleIntegritySweep } from '../../src/jobs/eagleIntegritySweep.js';

const silentLogger = {
  info: () => {},
  warn: () => {},
  error: () => {},
  debug: () => {},
  fatal: () => {},
};

function setup() {
  process.env.NODE_ENV = 'test';
  const db = migrate();
  db.pragma('foreign_keys = OFF');
  const sweep = new EagleIntegritySweep(db, silentLogger);
  return { db, sweep };
}

function seedPrinter(db: any, printerId = 'P_AQ44_01') {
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
    printerId,
    'site_eagle_single_01',
    'AQ',
    'AQ44',
    'snmp',
    '10.30.0.41',
    24,
    'device_sensed',
    1,
  );
}

function seedDispatchQueue(db: any, printerId = 'P_AQ44_01', queueId = `DQ_${printerId}`) {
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
    queueId,
    'site_eagle_single_01',
    printerId,
    'AQ',
    'AQ44',
    `/eagle/dispatch/${printerId}/queue`,
    'active',
  );
}

function seedJobPackage(
  db: any,
  opts: {
    jobId?: string;
    jobVersion?: number;
    status?: string;
    lane?: 'AQ' | 'SOL';
    printerClass?: 'AQ44' | 'AQ64' | 'SOL64';
    printerId?: string | null;
    mediaSku?: string;
    createdAt?: string;
  } = {},
) {
  const jobId = opts.jobId ?? randomUUID();
  const jobVersion = opts.jobVersion ?? 1;
  const lane = opts.lane ?? 'AQ';
  const printerClass = opts.printerClass ?? 'AQ44';
  const printerId = opts.printerId ?? 'P_AQ44_01';
  const mediaSku = opts.mediaSku ?? 'AQ_MEDIA_EPSON_ENHANCED_MATTE';
  const createdAt = opts.createdAt ?? new Date().toISOString();

  db.prepare(
    `INSERT INTO eagle_job_packages (
      eagle_job_package_id,
      job_id,
      job_version,
      idempotency_key,
      account_id,
      project_id,
      site_id,
      lane,
      printer_class,
      target_printer_id,
      media_sku,
      preset_id,
      preset_version,
      preset_hash,
      manifest_json,
      manifest_hash,
      manifest_signature,
      status,
      created_by,
      created_at,
      updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    randomUUID(),
    jobId,
    jobVersion,
    `idem:${jobId}:${jobVersion}`,
    'acct_test',
    'proj_test',
    'site_eagle_single_01',
    lane,
    printerClass,
    printerId,
    mediaSku,
    'AQ44_PRESET_BUNDLE_STD',
    1,
    'sha256:test-bundle',
    '{}',
    `sha256:${randomUUID().replace(/-/g, '')}`,
    null,
    opts.status ?? 'SEALED',
    'tester',
    createdAt,
    createdAt,
  );

  return { jobId, jobVersion };
}

function seedTelemetry(
  db: any,
  opts: {
    jobId?: string | null;
    jobVersion?: number | null;
    printerId?: string | null;
    lane?: 'AQ' | 'SOL' | null;
    printerClass?: 'AQ44' | 'AQ64' | 'SOL64' | null;
    severity?: 'info' | 'warn' | 'error' | 'critical';
    eventType?: string;
    spoolHash?: string | null;
    eventTs?: string;
  } = {},
) {
  db.prepare(
    `INSERT INTO eagle_telemetry_events (
      telemetry_event_id,
      site_id,
      printer_id,
      lane,
      printer_class,
      job_id,
      job_version,
      spool_hash,
      event_type,
      severity,
      event_ts,
      payload_json,
      raw_payload_ref,
      created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    randomUUID(),
    'site_eagle_single_01',
    opts.printerId ?? 'P_AQ44_01',
    opts.lane ?? 'AQ',
    opts.printerClass ?? 'AQ44',
    opts.jobId ?? null,
    opts.jobVersion ?? null,
    opts.spoolHash ?? null,
    opts.eventType ?? 'PRINT_START',
    opts.severity ?? 'info',
    opts.eventTs ?? new Date().toISOString(),
    '{}',
    null,
    new Date().toISOString(),
  );
}

function seedSubmittedPrintJob(db: any, jobId: string, createdAt: string, printerId = 'P_AQ44_01') {
  db.prepare(
    `INSERT INTO eagle_print_jobs (
      eagle_print_job_id,
      status,
      priority,
      printer_id,
      roll_width_in,
      preset_id,
      allow_rotate_90,
      gutter_in,
      edge_margin_in,
      crop_marks_required,
      labels_required,
      label_font,
      label_font_size_pt,
      label_zone_h_in,
      output_format,
      render_dpi,
      include_header_strip,
      header_strip_h_in,
      idempotency_key,
      layout_hash,
      output_hash,
      layout_plan_json,
      created_by,
      claimed_by,
      created_at,
      claimed_at,
      updated_at
    ) VALUES (?, 'SUBMITTED', 0, ?, 44, ?, 1, 0.25, 0.5, 1, 1, 'Helvetica', 10, 0.5, 'TIFF', 300, 0, 0, ?, NULL, NULL, NULL, 'tester', NULL, ?, NULL, ?)`,
  ).run(
    jobId,
    printerId,
    'P9570|HAHN_PR308|HQ|REL',
    `idem:print:${jobId}`,
    createdAt,
    createdAt,
  );
}

function seedStageRun(
  db: any,
  opts: {
    jobId: string;
    jobVersion?: number;
    stageName: string;
    workerId?: string | null;
    status?: 'started' | 'succeeded' | 'failed' | 'skipped';
  },
) {
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO eagle_job_stage_runs (
      stage_run_id,
      job_id,
      job_version,
      stage_name,
      attempt_no,
      idempotency_key,
      worker_id,
      status,
      input_json,
      output_json,
      error_code,
      error_message,
      started_at,
      finished_at,
      created_at,
      updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    randomUUID(),
    opts.jobId,
    opts.jobVersion ?? 1,
    opts.stageName,
    1,
    `idem:stage:${opts.stageName}:${opts.jobId}:${opts.jobVersion ?? 1}`,
    opts.workerId ?? null,
    opts.status ?? 'succeeded',
    '{}',
    '{}',
    null,
    null,
    now,
    now,
    now,
    now,
  );
}

function countOpenFindings(db: any, findingType?: string): number {
  if (findingType) {
    const row = db.prepare(
      `SELECT COUNT(*) as cnt
       FROM eagle_integrity_findings
       WHERE status = 'open'
         AND finding_type = ?`,
    ).get(findingType) as { cnt: number };
    return row?.cnt ?? 0;
  }
  const row = db.prepare(
    `SELECT COUNT(*) as cnt
     FROM eagle_integrity_findings
     WHERE status = 'open'`,
  ).get() as { cnt: number };
  return row?.cnt ?? 0;
}

describe('EagleIntegritySweep', () => {
  let activeSweep: EagleIntegritySweep | null = null;

  after(() => {
    if (activeSweep) {
      activeSweep.stop();
      activeSweep = null;
    }
  });

  it('start() and stop() run without errors', () => {
    const { db, sweep } = setup();
    activeSweep = sweep;
    sweep.start();
    sweep.stop();
    activeSweep = null;
    db.close();
  });

  it('run() returns clean result with no findings on empty EFOS state', async () => {
    const { db, sweep } = setup();
    const result = await sweep.run();
    assert.equal(result.checksRun, 7);
    assert.equal(result.findingsRaised, 0);
    assert.equal(result.queuesQuarantined, 0);
    assert.deepEqual(result.quarantinedPrinters, []);
    assert.equal(result.issues.length, 0);
    db.close();
  });

  it('creates MISSING_QC_RECORD finding for closed package without QC row', async () => {
    const { db, sweep } = setup();
    seedPrinter(db);
    seedJobPackage(db, { status: 'CLOSED' });

    const result = await sweep.run();
    assert.ok(result.findingsRaised >= 1);
    assert.equal(countOpenFindings(db, 'MISSING_QC_RECORD'), 1);
    db.close();
  });

  it('creates MISSING_TELEMETRY_CORRELATION and dedupes on repeated runs', async () => {
    const { db, sweep } = setup();
    seedPrinter(db);
    seedJobPackage(db, { status: 'DISPATCHED' });

    const first = await sweep.run();
    const second = await sweep.run();

    assert.ok(first.findingsRaised >= 1);
    assert.ok(second.findingsRaised <= first.findingsRaised);
    assert.equal(countOpenFindings(db, 'MISSING_TELEMETRY_CORRELATION'), 1);
    db.close();
  });

  it('flags MISSING_TELEMETRY_CORRELATION when telemetry events exist but JOB_150 is missing', async () => {
    const { db, sweep } = setup();
    seedPrinter(db);
    const seeded = seedJobPackage(db, { status: 'QC' });
    seedTelemetry(db, {
      jobId: seeded.jobId,
      jobVersion: seeded.jobVersion,
      eventType: 'PRINT_COMPLETED',
      severity: 'info',
      spoolHash: 'sha256:stage150-missing',
    });

    await sweep.run();
    assert.equal(countOpenFindings(db, 'MISSING_TELEMETRY_CORRELATION'), 1);
    db.close();
  });

  it('creates SPOOL_HASH_DRIFT finding when same job version has multiple spool hashes', async () => {
    const { db, sweep } = setup();
    seedPrinter(db);
    const seeded = seedJobPackage(db, { status: 'PRINTING' });
    seedTelemetry(db, {
      jobId: seeded.jobId,
      jobVersion: seeded.jobVersion,
      eventType: 'PRINT_START',
      spoolHash: 'sha256:spool-a',
    });
    seedTelemetry(db, {
      jobId: seeded.jobId,
      jobVersion: seeded.jobVersion,
      eventType: 'PRINT_END',
      spoolHash: 'sha256:spool-b',
    });

    await sweep.run();
    assert.equal(countOpenFindings(db, 'SPOOL_HASH_DRIFT'), 1);
    db.close();
  });

  it('creates CROSS_LANE_TELEMETRY_MISMATCH for telemetry lane contamination', async () => {
    const { db, sweep } = setup();
    seedPrinter(db);
    seedDispatchQueue(db, 'P_AQ44_01');
    const seeded = seedJobPackage(db, { status: 'PRINTING', lane: 'AQ' });
    seedTelemetry(db, {
      jobId: seeded.jobId,
      jobVersion: seeded.jobVersion,
      lane: 'SOL',
      printerClass: 'AQ44',
      eventType: 'PRINT_START',
      severity: 'info',
    });

    const result = await sweep.run();
    assert.equal(countOpenFindings(db, 'CROSS_LANE_TELEMETRY_MISMATCH'), 1);
    assert.ok(result.queuesQuarantined >= 1);
    assert.ok(result.quarantinedPrinters.includes('P_AQ44_01'));
    const queue = db.prepare(
      `SELECT state
       FROM eagle_dispatch_queues
       WHERE printer_id = ?`,
    ).get('P_AQ44_01') as { state: string } | undefined;
    assert.equal(queue?.state, 'quarantined');
    db.close();
  });

  it('creates CROSS_LANE_RIP_QUEUE_MISMATCH for rip stage lane contamination', async () => {
    const { db, sweep } = setup();
    seedPrinter(db);
    seedDispatchQueue(db, 'P_AQ44_01');
    const seeded = seedJobPackage(db, { status: 'VALIDATED', lane: 'AQ' });
    seedStageRun(db, {
      jobId: seeded.jobId,
      jobVersion: seeded.jobVersion,
      stageName: 'JOB_130_RIP_SPOOL',
      workerId: 'RIP_SOL64',
      status: 'succeeded',
    });

    const result = await sweep.run();
    assert.equal(countOpenFindings(db, 'CROSS_LANE_RIP_QUEUE_MISMATCH'), 1);
    assert.ok(result.queuesQuarantined >= 1);
    assert.ok(result.quarantinedPrinters.includes('P_AQ44_01'));
    const queue = db.prepare(
      `SELECT state
       FROM eagle_dispatch_queues
       WHERE printer_id = ?`,
    ).get('P_AQ44_01') as { state: string } | undefined;
    assert.equal(queue?.state, 'quarantined');
    db.close();
  });

  it('creates PRINTER_HIGH_ERROR_RATE and QUEUE_BACKLOG_SLO_BREACH findings', async () => {
    const { db, sweep } = setup();
    seedPrinter(db);

    const now = Date.now();
    const recentTs = new Date(now - 5 * 60 * 1000).toISOString();
    for (let i = 0; i < 18; i++) {
      seedTelemetry(db, { eventTs: recentTs, severity: 'info', eventType: 'PRINT_START' });
    }
    for (let i = 0; i < 2; i++) {
      seedTelemetry(db, { eventTs: recentTs, severity: 'warn', eventType: 'WARNING' });
    }

    const backlogJobId = randomUUID();
    seedJobPackage(db, { jobId: backlogJobId, status: 'DISPATCHED' });
    seedSubmittedPrintJob(db, backlogJobId, new Date(now - 45 * 60 * 1000).toISOString());

    await sweep.run();
    assert.equal(countOpenFindings(db, 'PRINTER_HIGH_ERROR_RATE'), 1);
    assert.equal(countOpenFindings(db, 'QUEUE_BACKLOG_SLO_BREACH'), 1);
    db.close();
  });

  it('quarantines dispatch queues for printers with critical error-rate findings', async () => {
    const { db, sweep } = setup();
    seedPrinter(db, 'P_AQ44_CRIT_01');
    seedDispatchQueue(db, 'P_AQ44_CRIT_01', 'DQ_P_AQ44_CRIT_01');

    const now = Date.now();
    const recentTs = new Date(now - 3 * 60 * 1000).toISOString();
    for (let i = 0; i < 6; i++) {
      seedTelemetry(db, {
        printerId: 'P_AQ44_CRIT_01',
        eventTs: recentTs,
        severity: 'info',
        eventType: 'PRINT_START',
      });
    }
    for (let i = 0; i < 2; i++) {
      seedTelemetry(db, {
        printerId: 'P_AQ44_CRIT_01',
        eventTs: recentTs,
        severity: 'critical',
        eventType: 'ERROR',
      });
    }

    const result = await sweep.run();
    assert.equal(countOpenFindings(db, 'PRINTER_HIGH_ERROR_RATE'), 1);
    assert.ok(result.queuesQuarantined >= 1);
    assert.ok(result.quarantinedPrinters.includes('P_AQ44_CRIT_01'));

    const queue = db.prepare(
      `SELECT state
       FROM eagle_dispatch_queues
       WHERE dispatch_queue_id = ?`,
    ).get('DQ_P_AQ44_CRIT_01') as { state: string } | undefined;
    assert.equal(queue?.state, 'quarantined');
    db.close();
  });
});
