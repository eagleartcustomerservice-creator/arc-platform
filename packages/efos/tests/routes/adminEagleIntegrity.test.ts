import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'crypto';
import Fastify, { type FastifyInstance } from 'fastify';
import { migrate } from '../../../../src/db/migrate.js';
import adminEagleIntegrityRoutes from '../../src/routes/adminEagleIntegrity.js';
import { EagleEfosService } from '../../src/services/eagleEfos.js';
import { errorHandler } from '../../../../src/utils/response.js';

const ACTOR_ID = `admin-eagle-${randomUUID().slice(0, 8)}`;
const TEST_SPOOL_HASH = `sha256:${'f'.repeat(64)}`;

function seedFinding(db: any, opts: {
  finding_id?: string;
  finding_type: string;
  severity: 'warn' | 'error' | 'critical';
  status?: 'open' | 'resolved' | 'ignored';
  printer_id?: string | null;
  created_at?: string;
}) {
  const findingId = opts.finding_id ?? randomUUID();
  const createdAt = opts.created_at ?? new Date().toISOString();
  db.prepare(
    `INSERT INTO eagle_integrity_findings (
      finding_id,
      finding_type,
      severity,
      site_id,
      job_id,
      job_version,
      printer_id,
      lane,
      details_json,
      status,
      created_at,
      resolved_at,
      resolved_by
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    findingId,
    opts.finding_type,
    opts.severity,
    'site_eagle_single_01',
    null,
    null,
    opts.printer_id ?? null,
    'AQ',
    '{}',
    opts.status ?? 'open',
    createdAt,
    null,
    null,
  );
  return findingId;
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

function seedDispatchQueue(db: any, printerId = 'P_AQ44_01', state: 'active' | 'paused' | 'quarantined' = 'active') {
  db.prepare(
    `INSERT OR REPLACE INTO eagle_dispatch_queues (
      dispatch_queue_id,
      site_id,
      printer_id,
      lane,
      printer_class,
      queue_path,
      state
    ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    `DQ_${printerId}`,
    'site_eagle_single_01',
    printerId,
    'AQ',
    'AQ44',
    `/eagle/dispatch/${printerId}/queue`,
    state,
  );
}

function seedClosedPackageWithoutQc(db: any, jobId = randomUUID()) {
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
    1,
    `idem:${jobId}:1`,
    'acct_test',
    'proj_test',
    'site_eagle_single_01',
    'AQ',
    'AQ44',
    'P_AQ44_01',
    'AQ_MEDIA_EPSON_ENHANCED_MATTE',
    'AQ44_PRESET_BUNDLE_STD',
    1,
    'sha256:test-bundle',
    '{}',
    `sha256:${randomUUID().replace(/-/g, '')}`,
    null,
    'CLOSED',
    ACTOR_ID,
    new Date().toISOString(),
    new Date().toISOString(),
  );
}

function seedConductorTopology(efos: EagleEfosService, printerId: string) {
  efos.upsertSiteTopology({
    site: {
      site_id: 'site_eagle_single_01',
      site_name: 'Eagle Main',
      timezone: 'America/New_York',
      status: 'active',
    },
    printers: [
      {
        printer_id: printerId,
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
        dispatch_queue_id: `DQ_${printerId}`,
        printer_id: printerId,
        lane: 'AQ',
        printer_class: 'AQ44',
        queue_path: `/eagle/dispatch/${printerId}/queue`,
        state: 'active',
      },
    ],
  });
}

function seedConductorMedia(efos: EagleEfosService, mediaSku: string, mediaAlias: string) {
  efos.upsertMediaCatalog([
    {
      canonical_media_sku: mediaSku,
      display_name: 'Epson Enhanced Matte (Conductor Test)',
      lane: 'AQ',
      allowed_printer_classes: ['AQ44'],
    },
  ]);
  efos.upsertMediaAliases([
    {
      canonical_media_sku: mediaSku,
      device_media_id: mediaAlias,
    },
  ]);
}

function seedConductorRipReadyJob(opts: {
  efos: EagleEfosService;
  jobId: string;
  printerId: string;
  mediaSku: string;
  presetId: string;
  presetHash: string;
}) {
  const {
    efos,
    jobId,
    printerId,
    mediaSku,
    presetId,
    presetHash,
  } = opts;
  efos.sealJobPackage({
    job_package_version: '1.0',
    job_id: jobId,
    job_version: 1,
    tenant: { account_id: 'acct_admin_test', project_id: 'proj_admin_test' },
    color_lock: {
      policy: 'locked',
      preset_id: presetId,
      preset_version: 1,
      preset_hash: presetHash,
    },
    production: {
      site_id: 'site_eagle_single_01',
      printer_class: 'AQ44',
      target_printer_id: printerId,
      media_sku: mediaSku,
      shipping: { carrier: 'UPS', service: 'GROUND' },
    },
    integrity: { idempotency_key: `print_job:${jobId}:line_001:v1` },
  }, 'admin-test');

  const pulled = efos.executePackagePull({
    job_id: jobId,
    job_version: 1,
    idempotency_key: `pull:${jobId}:1`,
    worker_id: 'RIP_AQ44',
    manifest_uri: `/eagle/hot/RIP_AQ44/${mediaSku}/work/${jobId}.json`,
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
    spool_hash: TEST_SPOOL_HASH,
    rip_log_uri: `/eagle/cache/rip-logs/${jobId}/v1/rip.log`,
    rip_log_hash: `sha256:${'c'.repeat(64)}`,
    idempotency_key: `rip:${jobId}:1`,
    worker_id: 'RIP_AQ44',
  });
  assert.equal(ripped.completed, true);
}

describe('Admin Eagle Integrity Routes', () => {
  let app: FastifyInstance;
  let db: any;

  before(async () => {
    process.env.NODE_ENV = 'test';
    db = migrate();
    db.pragma('foreign_keys = OFF');

    app = Fastify({ logger: false });
    app.decorate('db', db);
    app.decorate('eagleEfosService', new EagleEfosService(db, { info: () => {}, warn: () => {} }));

    app.decorateRequest('actor', undefined);
    app.addHook('preHandler', async (request) => {
      if ((request as any).actor) return;
      (request as any).actor = {
        actor_person_id: ACTOR_ID,
        sub: ACTOR_ID,
        roles: ['admin'],
        caps: ['cap:eagle.print_jobs.read', 'cap:eagle.print_jobs.manage'],
      };
    });

    app.setErrorHandler(errorHandler);
    await app.register(adminEagleIntegrityRoutes);
    await app.ready();
  });

  after(async () => {
    await app.close();
    db.close();
  });

  it('GET /admin/eagle/integrity-findings filters by status + severity', async () => {
    const criticalOpenId = seedFinding(db, {
      finding_type: 'MISSING_QC_RECORD',
      severity: 'critical',
      status: 'open',
    });
    seedFinding(db, {
      finding_type: 'QUEUE_BACKLOG_SLO_BREACH',
      severity: 'warn',
      status: 'open',
    });
    seedFinding(db, {
      finding_type: 'SPOOL_HASH_DRIFT',
      severity: 'critical',
      status: 'resolved',
    });

    const res = await app.inject({
      method: 'GET',
      url: '/admin/eagle/integrity-findings?status=open&severity=critical&limit=20&offset=0',
    });

    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.ok(Array.isArray(body.data.findings));
    assert.equal(body.data.total, 1);
    assert.equal(body.data.findings[0].finding_id, criticalOpenId);
  });

  it('POST /admin/eagle/integrity-findings/:finding_id/resolve marks finding resolved', async () => {
    const findingId = seedFinding(db, {
      finding_type: 'MISSING_TELEMETRY_CORRELATION',
      severity: 'error',
      status: 'open',
    });

    const res = await app.inject({
      method: 'POST',
      url: `/admin/eagle/integrity-findings/${findingId}/resolve`,
      payload: {
        resolution: 'resolved',
        notes: 'Telemetry backfill completed',
      },
    });

    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.equal(body.data.finding.finding_id, findingId);
    assert.equal(body.data.finding.status, 'resolved');
    assert.equal(body.data.finding.resolved_by, ACTOR_ID);
    assert.ok(body.data.finding.resolved_at);

    const persisted = db.prepare(
      'SELECT status, resolved_by, details_json FROM eagle_integrity_findings WHERE finding_id = ?',
    ).get(findingId) as { status: string; resolved_by: string; details_json: string };
    assert.equal(persisted.status, 'resolved');
    assert.equal(persisted.resolved_by, ACTOR_ID);
    const details = JSON.parse(persisted.details_json || '{}');
    assert.equal(details.resolution_notes, 'Telemetry backfill completed');
  });

  it('POST /admin/eagle/integrity-findings/:finding_id/resolve can release quarantined queues', async () => {
    const printerId = 'P_AQ44_REL_01';
    seedPrinter(db, printerId);
    seedDispatchQueue(db, printerId, 'quarantined');
    const findingId = seedFinding(db, {
      finding_type: 'PRINTER_HIGH_ERROR_RATE',
      severity: 'critical',
      status: 'open',
      printer_id: printerId,
      created_at: new Date(Date.now() - (2 * 60 * 60 * 1000)).toISOString(),
    });

    const res = await app.inject({
      method: 'POST',
      url: `/admin/eagle/integrity-findings/${findingId}/resolve`,
      payload: {
        resolution: 'resolved',
        release_quarantine: true,
        cooldown_minutes: 30,
        notes: 'Error condition cleared',
      },
    });

    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.equal(body.data.finding.status, 'resolved');

    const finding = db.prepare(
      'SELECT details_json FROM eagle_integrity_findings WHERE finding_id = ?',
    ).get(findingId) as { details_json: string } | undefined;
    const details = JSON.parse(String(finding?.details_json || '{}'));
    assert.equal(details.quarantine_release.requested, true);
    assert.equal(details.quarantine_release.printer_id, printerId);
    assert.equal(details.quarantine_release.queues_released, 1);

    const queue = db.prepare(
      'SELECT state FROM eagle_dispatch_queues WHERE printer_id = ?',
    ).get(printerId) as { state: string } | undefined;
    assert.equal(queue?.state, 'active');
  });

  it('POST /admin/eagle/integrity-findings/:finding_id/resolve blocks release when cooldown is not met', async () => {
    const printerId = 'P_AQ44_REL_BLOCK_01';
    seedPrinter(db, printerId);
    seedDispatchQueue(db, printerId, 'quarantined');
    const findingId = seedFinding(db, {
      finding_type: 'CROSS_LANE_TELEMETRY_MISMATCH',
      severity: 'critical',
      status: 'open',
      printer_id: printerId,
      created_at: new Date().toISOString(),
    });

    const res = await app.inject({
      method: 'POST',
      url: `/admin/eagle/integrity-findings/${findingId}/resolve`,
      payload: {
        resolution: 'resolved',
        release_quarantine: true,
        cooldown_minutes: 60,
      },
    });

    assert.equal(res.statusCode, 409);
    const body = res.json();
    assert.equal(body.ok, false);
    assert.equal(body.error, 'CONFLICT');

    const queue = db.prepare(
      'SELECT state FROM eagle_dispatch_queues WHERE printer_id = ?',
    ).get(printerId) as { state: string } | undefined;
    assert.equal(queue?.state, 'quarantined');

    const finding = db.prepare(
      'SELECT status FROM eagle_integrity_findings WHERE finding_id = ?',
    ).get(findingId) as { status: string } | undefined;
    assert.equal(finding?.status, 'open');
  });

  it('POST /admin/eagle/integrity-findings/:finding_id/resolve returns 404 for unknown finding', async () => {
    const res = await app.inject({
      method: 'POST',
      url: `/admin/eagle/integrity-findings/${randomUUID()}/resolve`,
      payload: {
        resolution: 'resolved',
      },
    });
    assert.equal(res.statusCode, 404);
    const body = res.json();
    assert.equal(body.ok, false);
    assert.equal(body.error, 'NOT_FOUND');
  });

  it('POST /admin/eagle/integrity-sweep/run executes sweep and returns summary', async () => {
    seedPrinter(db, 'P_AQ44_01');
    seedClosedPackageWithoutQc(db, `job-sweep-${randomUUID().slice(0, 8)}`);

    const res = await app.inject({
      method: 'POST',
      url: '/admin/eagle/integrity-sweep/run',
    });

    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.ok(body.data.sweep.checksRun >= 6);
    assert.ok(body.data.sweep.findingsRaised >= 1);

    const countRow = db.prepare(
      `SELECT COUNT(*) AS cnt
       FROM eagle_integrity_findings
       WHERE finding_type = 'MISSING_QC_RECORD'
         AND status = 'open'`,
    ).get() as { cnt: number };
    assert.ok((countRow?.cnt ?? 0) >= 1);
  });

  it('POST /admin/eagle/pipeline-conductor/run supports dry_run without mutating stages', async () => {
    const efos = (app as any).eagleEfosService as EagleEfosService;
    const suffix = randomUUID().slice(0, 8).toUpperCase();
    const printerId = `P_AQ44_DRY_${suffix}`;
    const mediaSku = `AQ_MEDIA_EPSON_ENHANCED_MATTE_DRY_${suffix}`;
    const mediaAlias = `ENHANCED MATTE SENSOR DRY ${suffix}`;
    const presetId = `AQ44_PRESET_BUNDLE_DRY_${suffix}`;
    const jobId = `job-admin-dry-${suffix.toLowerCase()}`;

    seedConductorTopology(efos, printerId);
    seedConductorMedia(efos, mediaSku, mediaAlias);

    const bundle = efos.publishPresetBundle({
      preset_id: presetId,
      lane: 'AQ',
      printer_class: 'AQ44',
      version: 1,
      allowed_media_skus: [mediaSku],
      onyx_profile_map: {
        [mediaSku]: `ONYX_PROFILE_AQ44_DRY_${suffix}_V1`,
      },
      color_lock: {
        policy: 'locked',
        working_space: 'AdobeRGB1998',
        rendering_intent: 'relative_colorimetric',
        black_point_compensation: true,
      },
    });

    seedConductorRipReadyJob({
      efos,
      jobId,
      printerId,
      mediaSku,
      presetId,
      presetHash: bundle.bundle_hash,
    });

    const res = await app.inject({
      method: 'POST',
      url: '/admin/eagle/pipeline-conductor/run',
      payload: {
        dry_run: true,
        run_hotfolder: false,
        run_dispatch: true,
        run_telemetry: true,
        run_qc: true,
        run_ship: true,
        telemetry_dispatch_grace_minutes: 0,
      },
    });

    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.equal(body.data.pipeline.dry_run, true);
    assert.equal(body.data.pipeline.errors, 0);
    assert.ok(Number(body.data.pipeline.dispatch?.pending ?? 0) >= 1);

    const pipeline = efos.getPipelineState(jobId, 1);
    const stageNames = pipeline.stages.map((row: any) => row.stage_name);
    assert.ok(!stageNames.includes('JOB_140_PRINT_DISPATCH'));
    assert.ok(!stageNames.includes('JOB_170_SHIP_CLOSEOUT'));

    const pkg = efos.getJobPackage(jobId, 1) as { status: string } | undefined;
    assert.notEqual(pkg?.status, 'CLOSED');
  });

  it('POST /admin/eagle/pipeline-conductor/run executes selected stages and closes job', async () => {
    const efos = (app as any).eagleEfosService as EagleEfosService;
    const suffix = randomUUID().slice(0, 8).toUpperCase();
    const printerId = `P_AQ44_PIPE_${suffix}`;
    const mediaSku = `AQ_MEDIA_EPSON_ENHANCED_MATTE_${suffix}`;
    const mediaAlias = `ENHANCED MATTE SENSOR ${suffix}`;
    const presetId = `AQ44_PRESET_BUNDLE_ADMIN_${suffix}`;
    const jobId = `job-admin-pipe-${suffix.toLowerCase()}`;

    seedConductorTopology(efos, printerId);
    seedConductorMedia(efos, mediaSku, mediaAlias);

    const bundle = efos.publishPresetBundle({
      preset_id: presetId,
      lane: 'AQ',
      printer_class: 'AQ44',
      version: 1,
      allowed_media_skus: [mediaSku],
      onyx_profile_map: {
        [mediaSku]: `ONYX_PROFILE_AQ44_${suffix}_V1`,
      },
      color_lock: {
        policy: 'locked',
        working_space: 'AdobeRGB1998',
        rendering_intent: 'relative_colorimetric',
        black_point_compensation: true,
      },
    });

    seedConductorRipReadyJob({
      efos,
      jobId,
      printerId,
      mediaSku,
      presetId,
      presetHash: bundle.bundle_hash,
    });

    efos.appendTelemetryEvents({
      job_id: jobId,
      job_version: 1,
      printer_id: printerId,
      events: [
        { type: 'CALIBRATION', ts: '2026-02-21T10:00:00Z', payload: { sensed_media_id: mediaAlias } },
        { type: 'PRINT_STARTED', ts: '2026-02-21T10:02:00Z', payload: { spool_hash: TEST_SPOOL_HASH } },
        { type: 'PRINT_COMPLETED', ts: '2026-02-21T10:11:00Z', payload: { spool_hash: TEST_SPOOL_HASH } },
      ],
    });

    const res = await app.inject({
      method: 'POST',
      url: '/admin/eagle/pipeline-conductor/run',
      payload: {
        worker_id: `admin-run-${suffix}`,
        run_hotfolder: false,
        run_dispatch: true,
        run_telemetry: true,
        run_qc: true,
        run_ship: true,
        telemetry_dispatch_grace_minutes: 0,
      },
    });

    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.equal(body.data.pipeline.errors, 0);
    assert.equal(Number(body.data.pipeline.dispatch?.dispatched ?? 0), 1);
    assert.equal(Number(body.data.pipeline.telemetry?.correlated ?? 0), 1);
    assert.equal(Number(body.data.pipeline.qc?.passed ?? 0), 1);
    assert.equal(Number(body.data.pipeline.ship?.closed ?? 0), 1);

    const pkg = efos.getJobPackage(jobId, 1) as { status: string } | undefined;
    assert.equal(pkg?.status, 'CLOSED');
  });
});
