/**
 * Eagle Print Orchestrator Route Tests
 *
 * Covers all endpoints in src/routes/eaglePrint.ts:
 *   GET    /presets              - list presets
 *   POST   /presets              - create preset
 *   POST   /icc-profiles         - create ICC profile
 *   POST   /jobs                 - create job
 *   GET    /jobs                 - list jobs
 *   GET    /jobs/:job_id         - get job detail
 *   POST   /jobs/:job_id/items   - add items
 *   POST   /jobs/:job_id/commit  - commit
 *   POST   /jobs/:job_id/impose  - impose (stub)
 *   POST   /jobs/:job_id/render  - render (stub)
 *   POST   /jobs/:job_id/submit  - submit
 *   POST   /jobs/:job_id/cancel  - cancel
 *   POST   /jobs/:job_id/qc/pass - QC pass
 *   POST   /jobs/:job_id/qc/fail - QC fail
 *   GET    /jobs/:job_id/events  - get events
 *   GET    /agent/work           - agent poll
 *   POST   /agent/work/:job_id/accept - agent accept
 *   POST   /agent/events         - agent events
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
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

const PRESET_ID = 'P9570|HAHN_PR308|HQ|REL';
const PRINTER_ID = 'P9570-01';
const ACTOR_ID = 'test-operator-1';

describe('Eagle Print Routes', () => {
  let app: FastifyInstance;
  let db: any;

  before(async () => {
    process.env.NODE_ENV = 'test';
    db = migrateInMemory();

    app = Fastify({ logger: false });
    app.decorate('db', db);

    // Create the service and decorate
    const { EaglePrintJobService } = await import('../../src/services/eaglePrintJob.js');
    app.decorate('eaglePrintJobService', new EaglePrintJobService(db, { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} }));
    const { EagleEfosService } = await import('../../src/services/eagleEfos.js');
    app.decorate('eagleEfosService', new EagleEfosService(db, { info: () => {}, warn: () => {} }));

    app.decorateRequest('actor', undefined);
    app.addHook('preHandler', async (request) => {
      (request as any).actor = {
        sub: ACTOR_ID,
        actor_person_id: ACTOR_ID,
        roles: ['operator'],
        caps: [],
        scopes: [],
        ip_ref: '127.0.0.1',
        device_ref: 'test-agent',
      };
    });

    const eaglePrintRoutes = (await import('../../src/routes/eaglePrint.js')).default;
    await app.register(eaglePrintRoutes);
    await app.ready();
  });

  after(async () => {
    await app.close();
    db.close();
  });

  const ensureEfosAq44Setup = () => {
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

    const efos = (app as any).eagleEfosService;
    let bundle = efos.listPresetBundles({ lane: 'AQ', printer_class: 'AQ44', status: 'active' })
      .find((row: any) => row.preset_id === 'AQ44_PRESET_BUNDLE_STD' && Number(row.version) === 1);

    if (!bundle) {
      efos.publishPresetBundle({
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

      bundle = efos.listPresetBundles({ lane: 'AQ', printer_class: 'AQ44', status: 'active' })
        .find((row: any) => row.preset_id === 'AQ44_PRESET_BUNDLE_STD' && Number(row.version) === 1);
    }

    efos.upsertMediaAliases([
      {
        canonical_media_sku: 'AQ_MEDIA_EPSON_ENHANCED_MATTE',
        device_media_id: 'ENHANCED MATTE',
      },
      {
        canonical_media_sku: 'AQ_MEDIA_EPSON_HOT_PRESS',
        device_media_id: 'HOT PRESS',
      },
    ]);

    return {
      bundle_hash: String(bundle.bundle_hash),
    };
  };

  const createSubmittedJob = async (printerId: string) => {
    const create = await app.inject({
      method: 'POST',
      url: '/jobs',
      payload: { printer_id: printerId, roll_width_in: 44, preset_id: PRESET_ID },
    });
    const createdJobId = create.json().data.job.eagle_print_job_id as string;

    await app.inject({
      method: 'POST',
      url: `/jobs/${createdJobId}/items`,
      payload: {
        items: [{
          derivative_asset_id: `submitted-da-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          derivative_sha256: 'a'.repeat(64),
          final_w_in: 12,
          final_h_in: 18,
        }],
      },
    });
    await app.inject({ method: 'POST', url: `/jobs/${createdJobId}/commit`, payload: {} });

    const svc = (app as any).eaglePrintJobService;
    svc.transitionStatus(createdJobId, 'IMPOSED');
    svc.transitionStatus(createdJobId, 'RENDERED');
    svc.submit(createdJobId, {
      target_print_server: 'ps-test',
      confirm_roll_width_in: 44,
      confirm_paper_loaded: true,
    });

    return createdJobId;
  };

  const sealAq44Package = (params: { job_id: string; media_sku: string; bundle_hash: string }) => {
    const efos = (app as any).eagleEfosService;
    const manifest = {
      job_package_version: '1.0',
      job_id: params.job_id,
      job_version: 1,
      tenant: {
        account_id: 'acct_route',
        project_id: 'proj_route',
      },
      color_lock: {
        policy: 'locked',
        preset_id: 'AQ44_PRESET_BUNDLE_STD',
        preset_version: 1,
        preset_hash: params.bundle_hash,
      },
      production: {
        site_id: 'site_eagle_single_01',
        printer_class: 'AQ44',
        target_printer_id: 'P_AQ44_01',
        media_sku: params.media_sku,
      },
      integrity: {
        idempotency_key: `print_job:${params.job_id}:v1`,
      },
    };
    efos.sealJobPackage(manifest, ACTOR_ID);
  };

  // ── GET /presets ──────────────────────────────────────────────

  it('GET /presets — returns seed presets', async () => {
    const res = await app.inject({ method: 'GET', url: '/presets' });
    const body = res.json();
    assert.equal(res.statusCode, 200);
    assert.equal(body.ok, true);
    assert.ok(body.data.presets.length >= 3);
  });

  // ── POST /presets ─────────────────────────────────────────────

  it('POST /presets — creates a new preset', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/presets',
      payload: {
        preset_id: 'ROUTE_TEST_PRESET_' + Date.now(),
        printer_model: 'Epson P9570',
        paper_vendor: 'TestVendor',
        paper_name: 'Test Paper',
        roll_widths_csv: '44',
        quality_mode: 'NORMAL',
        resolution_dpi: 240,
        rendering_intent: 'PERCEPTUAL',
        icc_profile_id: 'HAHN_PR308_P9570_v1',
        hotfolder_key: 'test_hf',
      },
    });
    const body = res.json();
    assert.equal(res.statusCode, 201);
    assert.equal(body.ok, true);
    assert.ok(body.data.preset.preset_id);
  });

  it('POST /presets — rejects missing required fields', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/presets',
      payload: { preset_id: 'x' },
    });
    assert.equal(res.statusCode, 400);
  });

  // ── POST /icc-profiles ───────────────────────────────────────

  it('POST /icc-profiles — creates a new ICC profile', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/icc-profiles',
      payload: {
        icc_profile_id: 'ROUTE_TEST_ICC_' + Date.now(),
        vendor: 'TestVendor',
        paper_name: 'Route Test Paper',
        printer_model: 'Epson P9570',
        profile_version: 'v1.0',
        file_sha256: 'f'.repeat(64),
      },
    });
    const body = res.json();
    assert.equal(res.statusCode, 201);
    assert.equal(body.ok, true);
  });

  // ── POST /jobs ────────────────────────────────────────────────

  let jobId: string;

  it('POST /jobs — creates a draft job', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/jobs',
      payload: {
        printer_id: PRINTER_ID,
        roll_width_in: 44,
        preset_id: PRESET_ID,
      },
    });
    const body = res.json();
    assert.equal(res.statusCode, 201);
    assert.equal(body.ok, true);
    assert.equal(body.data.job.status, 'DRAFT');
    jobId = body.data.job.eagle_print_job_id;
  });

  it('POST /jobs — rejects invalid roll_width_in', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/jobs',
      payload: {
        printer_id: PRINTER_ID,
        roll_width_in: 30, // invalid
        preset_id: PRESET_ID,
      },
    });
    assert.equal(res.statusCode, 400);
  });

  it('POST /jobs — rejects missing preset_id', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/jobs',
      payload: {
        printer_id: PRINTER_ID,
        roll_width_in: 44,
      },
    });
    assert.equal(res.statusCode, 400);
  });

  // ── GET /jobs ─────────────────────────────────────────────────

  it('GET /jobs — lists jobs', async () => {
    const res = await app.inject({ method: 'GET', url: '/jobs' });
    const body = res.json();
    assert.equal(res.statusCode, 200);
    assert.equal(body.ok, true);
    assert.ok(body.data.jobs.length >= 1);
    assert.ok(typeof body.data.total === 'number');
  });

  it('GET /jobs?status=DRAFT — filters by status', async () => {
    const res = await app.inject({ method: 'GET', url: '/jobs?status=DRAFT' });
    const body = res.json();
    assert.equal(body.ok, true);
    for (const j of body.data.jobs) {
      assert.equal(j.status, 'DRAFT');
    }
  });

  // ── GET /jobs/:job_id ─────────────────────────────────────────

  it('GET /jobs/:job_id — returns job detail', async () => {
    const res = await app.inject({ method: 'GET', url: `/jobs/${jobId}` });
    const body = res.json();
    assert.equal(res.statusCode, 200);
    assert.equal(body.ok, true);
    assert.equal(body.data.job.eagle_print_job_id, jobId);
    assert.ok(Array.isArray(body.data.items));
    assert.ok(Array.isArray(body.data.outputs));
  });

  it('GET /jobs/:job_id — 404 for missing job', async () => {
    const res = await app.inject({ method: 'GET', url: '/jobs/nonexistent' });
    const body = res.json();
    assert.equal(res.statusCode, 404);
    assert.equal(body.ok, false);
  });

  // ── POST /jobs/:job_id/items ──────────────────────────────────

  it('POST /jobs/:job_id/items — adds items', async () => {
    const res = await app.inject({
      method: 'POST',
      url: `/jobs/${jobId}/items`,
      payload: {
        items: [{
          derivative_asset_id: 'route-da-1',
          derivative_sha256: 'a'.repeat(64),
          final_w_in: 16,
          final_h_in: 20,
        }],
      },
    });
    const body = res.json();
    assert.equal(res.statusCode, 201);
    assert.equal(body.ok, true);
    assert.ok(body.data.items.length >= 1);
  });

  it('POST /jobs/:job_id/items — rejects empty items array', async () => {
    // Create a fresh job for this test
    const createRes = await app.inject({
      method: 'POST',
      url: '/jobs',
      payload: { printer_id: PRINTER_ID, roll_width_in: 44, preset_id: PRESET_ID },
    });
    const freshJobId = createRes.json().data.job.eagle_print_job_id;

    const res = await app.inject({
      method: 'POST',
      url: `/jobs/${freshJobId}/items`,
      payload: { items: [] },
    });
    assert.equal(res.statusCode, 400);
  });

  // ── POST /jobs/:job_id/commit ─────────────────────────────────

  it('POST /jobs/:job_id/commit — commits the job', async () => {
    const res = await app.inject({
      method: 'POST',
      url: `/jobs/${jobId}/commit`,
      payload: {},
    });
    const body = res.json();
    assert.equal(res.statusCode, 200);
    assert.equal(body.ok, true);
    assert.equal(body.data.job.status, 'COMMITTED');
  });

  it('POST /jobs/:job_id/commit — rejects double commit', async () => {
    const res = await app.inject({
      method: 'POST',
      url: `/jobs/${jobId}/commit`,
      payload: {},
    });
    const body = res.json();
    // Already committed → invalid transition
    assert.ok(res.statusCode >= 400);
  });

  // ── POST /jobs/:job_id/impose ─────────────────────────────────

  it('POST /jobs/:job_id/impose — imposes COMMITTED job', async () => {
    const res = await app.inject({
      method: 'POST',
      url: `/jobs/${jobId}/impose`,
      payload: { algorithm: 'MAXRECTS_BSSF' },
    });
    const body = res.json();
    assert.equal(res.statusCode, 200);
    assert.equal(body.ok, true);
    assert.ok(body.data.layout_hash);
    assert.ok(body.data.metrics);
    assert.ok(body.data.metrics.roll_length_in > 0);
    assert.ok(typeof body.data.metrics.waste_percent === 'number');
    assert.equal(body.data.job.status, 'IMPOSED');
  });

  // ── GET /jobs/:job_id/preview.svg ─────────────────────────────

  it('GET /jobs/:job_id/preview.svg — returns SVG after impose', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `/jobs/${jobId}/preview.svg`,
    });
    assert.equal(res.statusCode, 200);
    assert.equal(res.headers['content-type'], 'image/svg+xml');
    assert.ok(res.payload.startsWith('<svg'));
  });

  it('GET /jobs/:job_id/preview.svg — 404 before impose', async () => {
    // Create a fresh job that hasn't been imposed
    const create = await app.inject({
      method: 'POST',
      url: '/jobs',
      payload: { printer_id: PRINTER_ID, roll_width_in: 44, preset_id: PRESET_ID },
    });
    const freshId = create.json().data.job.eagle_print_job_id;
    const res = await app.inject({
      method: 'GET',
      url: `/jobs/${freshId}/preview.svg`,
    });
    assert.equal(res.statusCode, 404);
  });

  // ── POST /jobs/:job_id/cancel ─────────────────────────────────

  it('POST /jobs/:job_id/cancel — cancels job from COMMITTED', async () => {
    // Create + commit + cancel a fresh job
    const create = await app.inject({
      method: 'POST',
      url: '/jobs',
      payload: { printer_id: PRINTER_ID, roll_width_in: 44, preset_id: PRESET_ID },
    });
    const freshId = create.json().data.job.eagle_print_job_id;

    await app.inject({
      method: 'POST',
      url: `/jobs/${freshId}/items`,
      payload: { items: [{ derivative_asset_id: 'cancel-da', derivative_sha256: 'z'.repeat(64), final_w_in: 10, final_h_in: 14 }] },
    });

    await app.inject({
      method: 'POST',
      url: `/jobs/${freshId}/commit`,
      payload: {},
    });

    const res = await app.inject({
      method: 'POST',
      url: `/jobs/${freshId}/cancel`,
      payload: { reason: 'testing cancel route' },
    });
    const body = res.json();
    assert.equal(res.statusCode, 200);
    assert.equal(body.ok, true);
    assert.equal(body.data.job.status, 'CANCELED');
  });

  // ── QC routes ─────────────────────────────────────────────────

  it('POST /jobs/:job_id/qc/pass — transitions to CLOSED', async () => {
    // Need a job in QC state
    const create = await app.inject({
      method: 'POST',
      url: '/jobs',
      payload: { printer_id: PRINTER_ID, roll_width_in: 44, preset_id: PRESET_ID },
    });
    const qcJobId = create.json().data.job.eagle_print_job_id;

    await app.inject({
      method: 'POST',
      url: `/jobs/${qcJobId}/items`,
      payload: { items: [{ derivative_asset_id: 'qc-da', derivative_sha256: 'q'.repeat(64), final_w_in: 12, final_h_in: 18 }] },
    });
    await app.inject({ method: 'POST', url: `/jobs/${qcJobId}/commit`, payload: {} });

    // Manually advance via service (commit already done, need IMPOSED → RENDERED → SUBMITTED → SPOOLING → PRINTING → QC)
    const svc = (app as any).eaglePrintJobService;
    svc.transitionStatus(qcJobId, 'IMPOSED');
    svc.transitionStatus(qcJobId, 'RENDERED');
    svc.submit(qcJobId, { target_print_server: 'ps1', confirm_roll_width_in: 44, confirm_paper_loaded: true });
    svc.acceptWork(qcJobId, 'agent-1');
    svc.transitionStatus(qcJobId, 'PRINTING');
    svc.transitionStatus(qcJobId, 'QC');

    const res = await app.inject({
      method: 'POST',
      url: `/jobs/${qcJobId}/qc/pass`,
      payload: { notes: 'looks great' },
    });
    const body = res.json();
    assert.equal(res.statusCode, 200);
    assert.equal(body.ok, true);
    assert.equal(body.data.job.status, 'CLOSED');
  });

  it('POST /jobs/:job_id/qc/fail — transitions to FAILED', async () => {
    const create = await app.inject({
      method: 'POST',
      url: '/jobs',
      payload: { printer_id: PRINTER_ID, roll_width_in: 44, preset_id: PRESET_ID },
    });
    const failJobId = create.json().data.job.eagle_print_job_id;

    await app.inject({
      method: 'POST',
      url: `/jobs/${failJobId}/items`,
      payload: { items: [{ derivative_asset_id: 'qcfail-da', derivative_sha256: 'r'.repeat(64), final_w_in: 12, final_h_in: 18 }] },
    });
    await app.inject({ method: 'POST', url: `/jobs/${failJobId}/commit`, payload: {} });

    const svc = (app as any).eaglePrintJobService;
    svc.transitionStatus(failJobId, 'IMPOSED');
    svc.transitionStatus(failJobId, 'RENDERED');
    svc.submit(failJobId, { target_print_server: 'ps1', confirm_roll_width_in: 44, confirm_paper_loaded: true });
    svc.acceptWork(failJobId, 'agent-1');
    svc.transitionStatus(failJobId, 'PRINTING');
    svc.transitionStatus(failJobId, 'QC');

    const res = await app.inject({
      method: 'POST',
      url: `/jobs/${failJobId}/qc/fail`,
      payload: { reason: 'color shift detected', action: 'REPRINT' },
    });
    const body = res.json();
    assert.equal(res.statusCode, 200);
    assert.equal(body.ok, true);
    assert.equal(body.data.job.status, 'FAILED');
  });

  it('POST /jobs/:job_id/qc/pass — writes EFOS QC record and closes immutable package', async () => {
    const { bundle_hash } = ensureEfosAq44Setup();
    const efos = (app as any).eagleEfosService;
    const svc = (app as any).eaglePrintJobService;

    const jobId = await createSubmittedJob('P_AQ44_01');
    sealAq44Package({
      job_id: jobId,
      media_sku: 'AQ_MEDIA_EPSON_ENHANCED_MATTE',
      bundle_hash,
    });

    svc.acceptWork(jobId, 'qc-agent-pass');
    svc.transitionStatus(jobId, 'PRINTING');
    svc.transitionStatus(jobId, 'QC');
    efos.markJobPackageStatus(jobId, 1, 'QC');

    const res = await app.inject({
      method: 'POST',
      url: `/jobs/${jobId}/qc/pass`,
      payload: {
        efos_job_version: 1,
        reason_codes: ['QC_VISUAL_PASS'],
        notes: 'clean pass',
      },
    });

    assert.equal(res.statusCode, 200);
    assert.equal(res.json().data.job.status, 'CLOSED');
    assert.equal(res.json().data.qc_record.qc_result, 'PASS');
    assert.equal(res.json().data.auto_exception_request, null);
    assert.equal(efos.getJobPackage(jobId, 1).status, 'CLOSED');

    const qcRow = db.prepare(
      `SELECT qc_result, notes
       FROM eagle_qc_records
       WHERE job_id = ?
       ORDER BY created_at DESC
       LIMIT 1`,
    ).get(jobId) as any;
    assert.equal(qcRow.qc_result, 'PASS');
    assert.equal(qcRow.notes, 'clean pass');
  });

  it('POST /jobs/:job_id/qc/fail — creates EFOS reprint exception when action=REPRINT', async () => {
    const { bundle_hash } = ensureEfosAq44Setup();
    const efos = (app as any).eagleEfosService;
    const svc = (app as any).eaglePrintJobService;

    const jobId = await createSubmittedJob('P_AQ44_01');
    sealAq44Package({
      job_id: jobId,
      media_sku: 'AQ_MEDIA_EPSON_ENHANCED_MATTE',
      bundle_hash,
    });

    svc.acceptWork(jobId, 'qc-agent-fail');
    svc.transitionStatus(jobId, 'PRINTING');
    svc.transitionStatus(jobId, 'QC');
    efos.markJobPackageStatus(jobId, 1, 'QC');

    const res = await app.inject({
      method: 'POST',
      url: `/jobs/${jobId}/qc/fail`,
      payload: {
        efos_job_version: 1,
        reason: 'banding detected',
        reason_codes: ['QC_BANDING'],
        action: 'REPRINT',
        notes: 'visible in dark gradients',
      },
    });

    assert.equal(res.statusCode, 200);
    assert.equal(res.json().data.job.status, 'FAILED');
    assert.equal(res.json().data.qc_record.qc_result, 'FAIL');
    assert.equal(res.json().data.exception_request.reason_code, 'EXC_REPRINT_QC_FAIL');
    assert.equal(res.json().data.exception_request.status, 'pending');
    assert.equal(efos.getJobPackage(jobId, 1).status, 'FAILED');

    const exRow = db.prepare(
      `SELECT reason_code, status
       FROM eagle_exception_requests
       WHERE job_id = ?
       ORDER BY created_at DESC
       LIMIT 1`,
    ).get(jobId) as any;
    assert.equal(exRow.reason_code, 'EXC_REPRINT_QC_FAIL');
    assert.equal(exRow.status, 'pending');
  });

  // ── GET /jobs/:job_id/events ──────────────────────────────────

  it('GET /jobs/:job_id/events — returns events', async () => {
    const res = await app.inject({ method: 'GET', url: `/jobs/${jobId}/events` });
    const body = res.json();
    assert.equal(res.statusCode, 200);
    assert.equal(body.ok, true);
    assert.ok(body.data.events.length >= 1);
  });

  it('GET /jobs/:job_id/events — 404 for missing job', async () => {
    const res = await app.inject({ method: 'GET', url: '/jobs/nonexistent/events' });
    const body = res.json();
    assert.equal(res.statusCode, 404);
  });

  // ── Agent routes ──────────────────────────────────────────────

  it('GET /agent/work — returns null when no work', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/agent/work?printer_id=no-such-printer',
    });
    const body = res.json();
    assert.equal(res.statusCode, 200);
    assert.equal(body.ok, true);
    assert.equal(body.data.job, null);
  });

  it('GET /agent/work — skips EFOS-blocked jobs and returns next eligible submitted job', async () => {
    const { bundle_hash } = ensureEfosAq44Setup();
    const blockedJobId = await createSubmittedJob('P_AQ44_01');
    const eligibleJobId = await createSubmittedJob('P_AQ44_01');

    sealAq44Package({
      job_id: blockedJobId,
      media_sku: 'AQ_MEDIA_EPSON_HOT_PRESS',
      bundle_hash,
    });
    sealAq44Package({
      job_id: eligibleJobId,
      media_sku: 'AQ_MEDIA_EPSON_ENHANCED_MATTE',
      bundle_hash,
    });

    const res = await app.inject({
      method: 'GET',
      url: '/agent/work?printer_id=P_AQ44_01&require_device_sensed_media=true&sensed_media_id=Enhanced%20Matte&calibration_age_hours=2&efos_job_version=1',
    });
    const body = res.json();
    assert.equal(res.statusCode, 200);
    assert.equal(body.ok, true);
    assert.equal(body.data.job.eagle_print_job_id, eligibleJobId);
    assert.ok(Array.isArray(body.data.gate_blocked_jobs));
    assert.ok(body.data.gate_blocked_jobs.length >= 1);
    assert.equal(body.data.gate_blocked_jobs[0].job_id, blockedJobId);
    assert.ok(body.data.gate_blocked_jobs[0].errors.some((msg: string) => msg.includes('media mismatch')));
  });

  it('POST /agent/work/:job_id/accept — rejects non-SUBMITTED job', async () => {
    const create = await app.inject({
      method: 'POST',
      url: '/jobs',
      payload: { printer_id: PRINTER_ID, roll_width_in: 44, preset_id: PRESET_ID },
    });
    const draftId = create.json().data.job.eagle_print_job_id;

    const res = await app.inject({
      method: 'POST',
      url: `/agent/work/${draftId}/accept`,
    });
    assert.ok(res.statusCode >= 400);
  });

  it('POST /agent/events — processes agent events', async () => {
    // Create a SUBMITTED job
    const create = await app.inject({
      method: 'POST',
      url: '/jobs',
      payload: { printer_id: PRINTER_ID, roll_width_in: 44, preset_id: PRESET_ID },
    });
    const evtJobId = create.json().data.job.eagle_print_job_id;

    await app.inject({
      method: 'POST',
      url: `/jobs/${evtJobId}/items`,
      payload: { items: [{ derivative_asset_id: 'evt-da', derivative_sha256: 's'.repeat(64), final_w_in: 14, final_h_in: 20 }] },
    });
    await app.inject({ method: 'POST', url: `/jobs/${evtJobId}/commit`, payload: {} });

    const svc = (app as any).eaglePrintJobService;
    svc.transitionStatus(evtJobId, 'IMPOSED');
    svc.transitionStatus(evtJobId, 'RENDERED');
    svc.submit(evtJobId, { target_print_server: 'ps1', confirm_roll_width_in: 44, confirm_paper_loaded: true });
    svc.acceptWork(evtJobId, 'agent-1');

    const res = await app.inject({
      method: 'POST',
      url: '/agent/events',
      payload: {
        eagle_print_job_id: evtJobId,
        events: [
          { type: 'PRINT_START', ts: new Date().toISOString() },
        ],
      },
    });
    const body = res.json();
    assert.equal(res.statusCode, 200);
    assert.equal(body.ok, true);
    assert.equal(body.data.job.status, 'PRINTING');

    const telemetryRows = db.prepare(
      `SELECT event_type, severity
       FROM eagle_telemetry_events
       WHERE job_id = ?
       ORDER BY created_at ASC`,
    ).all(evtJobId);
    assert.ok(telemetryRows.length >= 1);
    assert.equal(telemetryRows[0].event_type, 'PRINT_START');
    assert.equal(telemetryRows[0].severity, 'info');
  });

  it('POST /agent/events — syncs EFOS package status from telemetry event types', async () => {
    const { bundle_hash } = ensureEfosAq44Setup();
    const efos = (app as any).eagleEfosService;
    const svc = (app as any).eaglePrintJobService;

    const startEndJobId = await createSubmittedJob('P_AQ44_01');
    sealAq44Package({
      job_id: startEndJobId,
      media_sku: 'AQ_MEDIA_EPSON_ENHANCED_MATTE',
      bundle_hash,
    });
    svc.acceptWork(startEndJobId, 'agent-status-sync');
    efos.markJobPackageStatus(startEndJobId, 1, 'DISPATCHED');

    const startRes = await app.inject({
      method: 'POST',
      url: '/agent/events',
      payload: {
        eagle_print_job_id: startEndJobId,
        efos_job_version: 1,
        events: [{ type: 'PRINT_START', ts: new Date().toISOString() }],
      },
    });
    assert.equal(startRes.statusCode, 200);
    assert.equal(startRes.json().data.job.status, 'PRINTING');
    assert.equal(startRes.json().data.efos_package_status, 'PRINTING');
    assert.equal(efos.getJobPackage(startEndJobId, 1).status, 'PRINTING');
    const startTelemetry = db.prepare(
      `SELECT event_type, severity
       FROM eagle_telemetry_events
       WHERE job_id = ? AND event_type = 'PRINT_START'`,
    ).all(startEndJobId);
    assert.equal(startTelemetry.length, 1);
    assert.equal(startTelemetry[0].severity, 'info');

    const endRes = await app.inject({
      method: 'POST',
      url: '/agent/events',
      payload: {
        eagle_print_job_id: startEndJobId,
        efos_job_version: 1,
        events: [{ type: 'PRINT_END', ts: new Date().toISOString() }],
      },
    });
    assert.equal(endRes.statusCode, 200);
    assert.equal(endRes.json().data.job.status, 'QC');
    assert.equal(endRes.json().data.efos_package_status, 'QC');
    assert.equal(efos.getJobPackage(startEndJobId, 1).status, 'QC');
    const endTelemetry = db.prepare(
      `SELECT event_type, severity
       FROM eagle_telemetry_events
       WHERE job_id = ? AND event_type = 'PRINT_END'`,
    ).all(startEndJobId);
    assert.equal(endTelemetry.length, 1);
    assert.equal(endTelemetry[0].severity, 'info');

    const errorJobId = await createSubmittedJob('P_AQ44_01');
    sealAq44Package({
      job_id: errorJobId,
      media_sku: 'AQ_MEDIA_EPSON_ENHANCED_MATTE',
      bundle_hash,
    });
    svc.acceptWork(errorJobId, 'agent-status-sync');
    efos.markJobPackageStatus(errorJobId, 1, 'DISPATCHED');

    const errorRes = await app.inject({
      method: 'POST',
      url: '/agent/events',
      payload: {
        eagle_print_job_id: errorJobId,
        efos_job_version: 1,
        events: [{ type: 'ERROR', ts: new Date().toISOString(), payload: { code: 'E1234' } }],
      },
    });
    assert.equal(errorRes.statusCode, 200);
    assert.equal(errorRes.json().data.job.status, 'FAILED');
    assert.equal(errorRes.json().data.efos_package_status, 'FAILED');
    assert.equal(efos.getJobPackage(errorJobId, 1).status, 'FAILED');
    const errorTelemetry = db.prepare(
      `SELECT event_type, severity
       FROM eagle_telemetry_events
       WHERE job_id = ? AND event_type = 'ERROR'`,
    ).all(errorJobId);
    assert.equal(errorTelemetry.length, 1);
    assert.equal(errorTelemetry[0].severity, 'error');
  });

  // ── Submit route ──────────────────────────────────────────────

  it('POST /jobs/:job_id/submit — submits RENDERED job', async () => {
    const create = await app.inject({
      method: 'POST',
      url: '/jobs',
      payload: { printer_id: PRINTER_ID, roll_width_in: 44, preset_id: PRESET_ID },
    });
    const subJobId = create.json().data.job.eagle_print_job_id;

    await app.inject({
      method: 'POST',
      url: `/jobs/${subJobId}/items`,
      payload: { items: [{ derivative_asset_id: 'sub-da', derivative_sha256: 't'.repeat(64), final_w_in: 16, final_h_in: 20 }] },
    });
    await app.inject({ method: 'POST', url: `/jobs/${subJobId}/commit`, payload: {} });

    const svc = (app as any).eaglePrintJobService;
    svc.transitionStatus(subJobId, 'IMPOSED');
    svc.transitionStatus(subJobId, 'RENDERED');

    const res = await app.inject({
      method: 'POST',
      url: `/jobs/${subJobId}/submit`,
      payload: {
        target_print_server: 'ps-route-test',
        confirm_roll_width_in: 44,
        confirm_paper_loaded: true,
      },
    });
    const body = res.json();
    assert.equal(res.statusCode, 200);
    assert.equal(body.ok, true);
    assert.equal(body.data.job.status, 'SUBMITTED');
  });

  // ── Render route ─────────────────────────────────────────────

  it('POST /jobs/:job_id/render — transitions IMPOSED → RENDERED', async () => {
    const create = await app.inject({
      method: 'POST',
      url: '/jobs',
      payload: { printer_id: PRINTER_ID, roll_width_in: 44, preset_id: PRESET_ID },
    });
    const renJobId = create.json().data.job.eagle_print_job_id;

    await app.inject({
      method: 'POST',
      url: `/jobs/${renJobId}/items`,
      payload: { items: [{ derivative_asset_id: 'ren-da', derivative_sha256: 'u'.repeat(64), final_w_in: 16, final_h_in: 20 }] },
    });
    await app.inject({ method: 'POST', url: `/jobs/${renJobId}/commit`, payload: {} });

    // Run impose to set layout plan (required by render route)
    await app.inject({
      method: 'POST',
      url: `/jobs/${renJobId}/impose`,
      payload: { algorithm: 'MAXRECTS_BSSF' },
    });

    const res = await app.inject({
      method: 'POST',
      url: `/jobs/${renJobId}/render`,
    });
    const body = res.json();
    assert.equal(res.statusCode, 200);
    assert.equal(body.ok, true);
    assert.equal(body.data.job.status, 'RENDERED');
  });

  it('POST /jobs/:job_id/render — rejects non-IMPOSED job', async () => {
    const create = await app.inject({
      method: 'POST',
      url: '/jobs',
      payload: { printer_id: PRINTER_ID, roll_width_in: 44, preset_id: PRESET_ID },
    });
    const badId = create.json().data.job.eagle_print_job_id;

    const res = await app.inject({
      method: 'POST',
      url: `/jobs/${badId}/render`,
    });
    assert.equal(res.statusCode, 409);
  });
});
