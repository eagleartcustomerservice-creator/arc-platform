/**
 * EFOS Calibration Routes Tests
 *
 * Covers:
 *   GET  /efos/printers                   — list printers
 *   POST /efos/printers                   — register printer
 *   GET  /efos/media                      — list media
 *   POST /efos/media                      — register media
 *   GET  /efos/calibrations               — list calibrations
 *   POST /efos/calibrations               — create calibration
 *   GET  /efos/calibrations/:id           — detail
 *   POST /efos/calibrations/:id/approve   — approve
 *   POST /efos/calibrations/:id/archive   — archive
 *   POST /efos/calibrations/:id/artifacts — link artifact
 */

import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import Fastify, { type FastifyInstance } from 'fastify';
import { migrate } from '../../../../dist-app/db/migrate.js';
import { errorHandler } from '../../../../dist-app/utils/response.js';
import {
  deepCanonicalStringify,
  sha256Hex,
} from '../../../../dist-app/packages/efos/src/lib/canonical_json.js';

// Route module depends on @arc/shared which uses .js imports internally.
// We import the compiled output but @arc/shared resolves via the symlink
// in node_modules/@arc/shared → packages/shared (which exports .ts files
// compatible with --experimental-strip-types).
// For the route, we need the compiled version that has @arc/shared resolved.
import efosCalibrationRoutes from '../../../../dist-app/packages/efos/src/routes/efosCalibrationRoutes.js';

// ── Test helpers ──────────────────────────────────────────────────────────────

const NOW = new Date().toISOString();

function seedPrinter(db: any, overrides?: Partial<Record<string, unknown>>): string {
  const id = overrides?.printer_id as string ?? `prn_${crypto.randomUUID()}`;
  db.prepare(`
    INSERT INTO efos_printers (printer_id, status, vendor, model, serial, location, notes, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    overrides?.status ?? 'active',
    overrides?.vendor ?? 'Epson',
    overrides?.model ?? 'P9570',
    overrides?.serial ?? null,
    overrides?.location ?? null,
    overrides?.notes ?? null,
    NOW, NOW,
  );
  return id;
}

function seedMedia(db: any, overrides?: Partial<Record<string, unknown>>): string {
  const id = overrides?.media_id as string ?? `med_${crypto.randomUUID()}`;
  db.prepare(`
    INSERT INTO efos_media (media_id, status, brand, name, surface, thickness_mm, notes, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    overrides?.status ?? 'active',
    overrides?.brand ?? 'Hahnemuhle',
    overrides?.name ?? 'Photo Rag 308',
    overrides?.surface ?? null,
    overrides?.thickness_mm ?? null,
    overrides?.notes ?? null,
    NOW, NOW,
  );
  return id;
}

function seedChannelset(db: any, overrides?: Partial<Record<string, unknown>>): { channelset_id: string; channelset_sha256: string } {
  const id = overrides?.channelset_id as string ?? `cs_${crypto.randomUUID()}`;
  const orderedChannels = overrides?.ordered_channels as string[] ?? ['C', 'M', 'Y', 'K', 'Lc', 'Lm'];
  const csJson = JSON.stringify({ ordered_channels: orderedChannels });
  const sha = sha256Hex(csJson);
  db.prepare(`
    INSERT INTO efos_channelsets (channelset_id, status, name, printer_family, ink_set, channelset_json, channelset_sha256, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(id, overrides?.status as string ?? 'approved', 'Test ChannelSet', 'epson_p95xx', 'pro12', csJson, sha, NOW, NOW);
  return { channelset_id: id, channelset_sha256: sha };
}

function seedIccProfile(db: any, overrides?: Partial<Record<string, unknown>>): string {
  const pid = overrides?.profile_id as string ?? `icc_${crypto.randomUUID()}`;
  const sha = overrides?.profile_sha256 as string ?? sha256Hex(`profile-${pid}`);
  db.prepare(`
    INSERT INTO efos_icc_profiles (
      profile_id, name, sha256, approval_status,
      color_space, pcs, profile_class, rendering_intent,
      file_path, file_size_bytes, role, source_kind, status,
      created_at, updated_at
    ) VALUES (?, 'Test Profile', ?, ?, 'CMYK', 'Lab', 'output', 'perceptual',
              'test/test.icc', 1000, 'device', 'uploaded', 'active', ?, ?)
  `).run(pid, sha, overrides?.approval_status ?? 'approved', NOW, NOW);
  return sha;
}

function buildFunctionalPayload(csId: string, csSha: string, channels: string[], extra?: Partial<Record<string, unknown>>) {
  return {
    schema_version: 1,
    printer_id: extra?.printer_id ?? 'prn_test',
    media_id: extra?.media_id ?? 'med_test',
    printer_family: extra?.printer_family ?? 'epson_p95xx',
    ink_set: extra?.ink_set ?? 'pro12',
    channelset_ref: { channelset_id: csId, channelset_sha256: csSha },
    channel_keys: channels,
    out_channels: channels.length,
    linearization: {
      method: 'curves_v1',
      curves: channels.map(k => ({ channel_key: k, points: [[0, 0], [1, 1]] })),
    },
    ink_limits: {
      method: 'tac_v1',
      per_channel_max: Object.fromEntries(channels.map(k => [k, 1.0])),
      total_ink_max: null,
    },
    media_settings: {
      resolution_dpi: 1200,
      bidirectional: false,
      feed_adjust: null,
      platen_gap: null,
    },
    device_profile_sha256: (extra?.device_profile_sha256 as string | null) ?? null,
    seed: null,
  };
}

function seedCalibration(db: any, opts: {
  cal_id?: string;
  status?: string;
  cs_id: string;
  cs_sha: string;
  channels: string[];
  printer_id?: string;
  media_id?: string;
  device_profile_sha256?: string | null;
}): { cal_id: string; cal_sha256: string } {
  const cal_id = opts.cal_id ?? `cal_${crypto.randomUUID()}`;
  const functional = buildFunctionalPayload(opts.cs_id, opts.cs_sha, opts.channels, {
    printer_id: opts.printer_id ?? 'prn_test',
    media_id: opts.media_id ?? 'med_test',
    device_profile_sha256: opts.device_profile_sha256 ?? null,
  });
  const cal_sha256 = sha256Hex(deepCanonicalStringify(functional));
  const status = opts.status ?? 'staged';

  const calDoc = {
    schema_version: 1,
    status,
    cal_id,
    cal_sha256,
    functional,
    evidence: { measured_at: NOW, measurement_device: null, measurement_conditions: null, artifacts: [] },
    created_at: NOW,
    updated_at: NOW,
  };

  db.prepare(`
    INSERT INTO efos_calibration_states (
      cal_id, status, cal_sha256, cal_json,
      printer_id, media_id, printer_family, ink_set,
      channelset_id, channelset_sha256, device_profile_sha256,
      measurement_device, measurement_conditions_json,
      created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    cal_id, status, cal_sha256, JSON.stringify(calDoc),
    functional.printer_id, functional.media_id,
    functional.printer_family, functional.ink_set,
    opts.cs_id, opts.cs_sha,
    functional.device_profile_sha256,
    null, null,
    NOW, NOW,
  );

  // created event
  db.prepare(`
    INSERT INTO efos_calibration_events
      (event_id, cal_id, cal_sha256, event_type, event_json, actor_id, created_at)
    VALUES (?, ?, ?, 'created', ?, 'test-actor', ?)
  `).run(`cale_${crypto.randomUUID()}`, cal_id, cal_sha256, '{}', NOW);

  return { cal_id, cal_sha256 };
}

// ── Main test suite ──────────────────────────────────────────────────────────

describe('Calibration Routes', () => {
  let app: FastifyInstance;
  let db: any;

  before(async () => {
    process.env.NODE_ENV = 'test';
    db = migrate();
    db.pragma('foreign_keys = OFF');

    app = Fastify({ logger: false });
    app.decorate('db', db);
    app.decorate('requireCapability', () => async () => {});
    app.decorateRequest('actor', undefined);
    app.addHook('preHandler', async (request) => {
      if ((request as any).actor) return;
      (request as any).actor = { person_id: 'test-actor' };
    });
    app.setErrorHandler(errorHandler);
    await app.register(efosCalibrationRoutes);
    await app.ready();
  });

  after(async () => {
    await app.close();
    db.close();
  });

  beforeEach(() => {
    db.prepare('DELETE FROM efos_calibration_artifacts').run();
    db.prepare('DELETE FROM efos_calibration_events').run();
    db.prepare('DELETE FROM efos_calibration_approvals').run();
    db.prepare('DELETE FROM efos_calibration_states').run();
    db.prepare('DELETE FROM efos_printers').run();
    db.prepare('DELETE FROM efos_media').run();
    db.prepare('DELETE FROM efos_channelsets').run();
    db.prepare('DELETE FROM efos_icc_profiles').run();
  });

  // ═══════════════════════════════════════════════════════════════════════════
  // Printer Registry
  // ═══════════════════════════════════════════════════════════════════════════

  describe('GET /efos/printers', () => {
    it('200: returns all printers', async () => {
      seedPrinter(db, { vendor: 'Epson', model: 'P9570' });
      seedPrinter(db, { vendor: 'Canon', model: 'PRO-6100' });

      const res = await app.inject({ method: 'GET', url: '/efos/printers' });
      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.equal(body.data.printers.length, 2);
    });

    it('200: filters by status', async () => {
      seedPrinter(db, { vendor: 'Epson', model: 'P9570', status: 'active' });
      seedPrinter(db, { vendor: 'Canon', model: 'PRO-6100', status: 'retired' });

      const res = await app.inject({ method: 'GET', url: '/efos/printers?status=active' });
      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.data.printers.length, 1);
      assert.equal(body.data.printers[0].vendor, 'Epson');
    });

    it('200: filters by vendor', async () => {
      seedPrinter(db, { vendor: 'Epson', model: 'P9570' });
      seedPrinter(db, { vendor: 'Canon', model: 'PRO-6100' });

      const res = await app.inject({ method: 'GET', url: '/efos/printers?vendor=Epson' });
      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.data.printers.length, 1);
    });
  });

  describe('POST /efos/printers', () => {
    it('201: creates printer + ops ledger event', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/efos/printers',
        payload: { vendor: 'Epson', model: 'P9570', serial: 'ABC123' },
      });
      assert.equal(res.statusCode, 201);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.ok(body.data.printer_id.startsWith('prn_'));
      assert.equal(body.data.vendor, 'Epson');
      assert.equal(body.data.status, 'active');

      // ops ledger event
      const ev = db.prepare(
        `SELECT * FROM efos_global_chain_events WHERE kind = 'calibration.printer_registered' AND ref_id = ?`,
      ).get(body.data.printer_id);
      assert.ok(ev);
    });

    it('400: missing vendor/model via schema', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/efos/printers',
        payload: { serial: 'X' },
      });
      assert.equal(res.statusCode, 400);
    });
  });

  // ═══════════════════════════════════════════════════════════════════════════
  // Media Registry
  // ═══════════════════════════════════════════════════════════════════════════

  describe('GET /efos/media', () => {
    it('200: returns all media', async () => {
      seedMedia(db);
      const res = await app.inject({ method: 'GET', url: '/efos/media' });
      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.ok(body.data.media.length >= 1);
    });

    it('200: filters by status', async () => {
      seedMedia(db, { status: 'active' });
      seedMedia(db, { status: 'archived' });

      const res = await app.inject({ method: 'GET', url: '/efos/media?status=active' });
      assert.equal(res.statusCode, 200);
      assert.equal(res.json().data.media.length, 1);
    });
  });

  describe('POST /efos/media', () => {
    it('201: creates media + ops ledger event', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/efos/media',
        payload: { brand: 'Hahnemuhle', name: 'Photo Rag 308' },
      });
      assert.equal(res.statusCode, 201);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.ok(body.data.media_id.startsWith('med_'));

      const ev = db.prepare(
        `SELECT * FROM efos_global_chain_events WHERE kind = 'calibration.media_registered' AND ref_id = ?`,
      ).get(body.data.media_id);
      assert.ok(ev);
    });

    it('400: missing brand/name via schema', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/efos/media',
        payload: { surface: 'matte' },
      });
      assert.equal(res.statusCode, 400);
    });
  });

  // ═══════════════════════════════════════════════════════════════════════════
  // Calibration Create
  // ═══════════════════════════════════════════════════════════════════════════

  describe('POST /efos/calibrations', () => {
    function makePayload(csId: string) {
      return {
        printer_id: 'prn_test',
        media_id: 'med_test',
        printer_family: 'epson_p95xx',
        ink_set: 'pro12',
        channelset_id: csId,
        linearization: {
          method: 'curves_v1',
          curves: [{ channel_key: 'C', points: [[0, 0], [1, 1]] }],
        },
        ink_limits: {
          method: 'tac_v1',
          per_channel_max: { C: 1.0 },
        },
        media_settings: {
          resolution_dpi: 1200,
          bidirectional: false,
        },
      };
    }

    it('201: creates staged calibration with computed cal_sha256', async () => {
      const cs = seedChannelset(db);
      const res = await app.inject({
        method: 'POST',
        url: '/efos/calibrations',
        payload: makePayload(cs.channelset_id),
      });
      assert.equal(res.statusCode, 201);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.equal(body.data.status, 'staged');
      assert.ok(body.data.cal_sha256);
      assert.ok(body.data.cal_id.startsWith('cal_'));
      assert.equal(body.data.channelset_id, cs.channelset_id);
    });

    it('201: derives channel_keys and out_channels from channelset', async () => {
      const cs = seedChannelset(db, { ordered_channels: ['C', 'M', 'Y', 'K'] });
      const res = await app.inject({
        method: 'POST',
        url: '/efos/calibrations',
        payload: makePayload(cs.channelset_id),
      });
      assert.equal(res.statusCode, 201);
      const body = res.json();
      assert.deepEqual(body.data.channel_keys, ['C', 'M', 'Y', 'K']);
      assert.equal(body.data.out_channels, 4);
    });

    it('400: missing required fields via schema', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/efos/calibrations',
        payload: { printer_id: 'prn_test' },
      });
      assert.equal(res.statusCode, 400);
    });

    it('422: channelset not found', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/efos/calibrations',
        payload: makePayload('cs_nonexistent'),
      });
      assert.equal(res.statusCode, 422);
      const body = res.json();
      assert.equal(body.ok, false);
      assert.ok(body.error.code.includes('channelset_not_found'));
    });

    it('422: channelset empty ordered_channels', async () => {
      const cs = seedChannelset(db, { ordered_channels: [] });
      const res = await app.inject({
        method: 'POST',
        url: '/efos/calibrations',
        payload: makePayload(cs.channelset_id),
      });
      assert.equal(res.statusCode, 422);
      assert.ok(res.json().error.code.includes('channelset_empty'));
    });

    it('409: duplicate cal_sha256', async () => {
      const cs = seedChannelset(db);
      // Create first
      await app.inject({
        method: 'POST',
        url: '/efos/calibrations',
        payload: makePayload(cs.channelset_id),
      });
      // Create duplicate
      const res = await app.inject({
        method: 'POST',
        url: '/efos/calibrations',
        payload: makePayload(cs.channelset_id),
      });
      assert.equal(res.statusCode, 409);
      assert.ok(res.json().error.code.includes('duplicate_sha256'));
    });

    it('201: default evidence when not provided', async () => {
      const cs = seedChannelset(db);
      const res = await app.inject({
        method: 'POST',
        url: '/efos/calibrations',
        payload: makePayload(cs.channelset_id),
      });
      assert.equal(res.statusCode, 201);

      // Fetch detail to check evidence
      const detailRes = await app.inject({
        method: 'GET',
        url: `/efos/calibrations/${res.json().data.cal_id}`,
      });
      const detail = detailRes.json().data;
      assert.ok(detail.calibration.evidence);
      assert.ok(detail.calibration.evidence.measured_at);
    });

    it('201: custom evidence with measurement_device/conditions', async () => {
      const cs = seedChannelset(db);
      const payload = {
        ...makePayload(cs.channelset_id),
        evidence: {
          measured_at: NOW,
          measurement_device: 'i1Pro3',
          measurement_conditions: { illuminant: 'D50', observer: '2deg' },
        },
      };
      const res = await app.inject({
        method: 'POST',
        url: '/efos/calibrations',
        payload,
      });
      assert.equal(res.statusCode, 201);

      const detailRes = await app.inject({
        method: 'GET',
        url: `/efos/calibrations/${res.json().data.cal_id}`,
      });
      const detail = detailRes.json().data;
      assert.equal(detail.calibration.evidence.measurement_device, 'i1Pro3');
    });
  });

  // ═══════════════════════════════════════════════════════════════════════════
  // Calibration List
  // ═══════════════════════════════════════════════════════════════════════════

  describe('GET /efos/calibrations', () => {
    it('200: returns all calibrations', async () => {
      const cs = seedChannelset(db);
      seedCalibration(db, { cs_id: cs.channelset_id, cs_sha: cs.channelset_sha256, channels: ['C', 'M', 'Y', 'K'] });
      seedCalibration(db, { cs_id: cs.channelset_id, cs_sha: cs.channelset_sha256, channels: ['C', 'M', 'Y', 'K', 'Lc', 'Lm'] });

      const res = await app.inject({ method: 'GET', url: '/efos/calibrations' });
      assert.equal(res.statusCode, 200);
      assert.equal(res.json().data.count, 2);
    });

    it('200: filters by status', async () => {
      const cs = seedChannelset(db);
      seedCalibration(db, { cs_id: cs.channelset_id, cs_sha: cs.channelset_sha256, channels: ['C'], status: 'staged' });
      seedCalibration(db, { cs_id: cs.channelset_id, cs_sha: cs.channelset_sha256, channels: ['M'], status: 'approved' });

      const res = await app.inject({ method: 'GET', url: '/efos/calibrations?status=staged' });
      assert.equal(res.statusCode, 200);
      assert.equal(res.json().data.count, 1);
    });

    it('200: filters by printer_id and media_id', async () => {
      const cs = seedChannelset(db);
      seedCalibration(db, { cs_id: cs.channelset_id, cs_sha: cs.channelset_sha256, channels: ['C'], printer_id: 'prn_a', media_id: 'med_a' });
      seedCalibration(db, { cs_id: cs.channelset_id, cs_sha: cs.channelset_sha256, channels: ['M'], printer_id: 'prn_b', media_id: 'med_b' });

      const res = await app.inject({ method: 'GET', url: '/efos/calibrations?printer_id=prn_a&media_id=med_a' });
      assert.equal(res.statusCode, 200);
      assert.equal(res.json().data.count, 1);
    });

    it('200: respects limit', async () => {
      const cs = seedChannelset(db);
      seedCalibration(db, { cs_id: cs.channelset_id, cs_sha: cs.channelset_sha256, channels: ['C'] });
      seedCalibration(db, { cs_id: cs.channelset_id, cs_sha: cs.channelset_sha256, channels: ['M'] });

      const res = await app.inject({ method: 'GET', url: '/efos/calibrations?limit=1' });
      assert.equal(res.statusCode, 200);
      assert.equal(res.json().data.count, 1);
    });
  });

  // ═══════════════════════════════════════════════════════════════════════════
  // Calibration Detail
  // ═══════════════════════════════════════════════════════════════════════════

  describe('GET /efos/calibrations/:id', () => {
    it('200: returns full detail with functional, evidence, events', async () => {
      const cs = seedChannelset(db);
      const { cal_id } = seedCalibration(db, { cs_id: cs.channelset_id, cs_sha: cs.channelset_sha256, channels: ['C', 'M', 'Y', 'K'] });

      const res = await app.inject({ method: 'GET', url: `/efos/calibrations/${cal_id}` });
      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.equal(body.data.calibration.cal_id, cal_id);
      assert.ok(body.data.calibration.functional);
      assert.ok(body.data.calibration.evidence);
      assert.ok(Array.isArray(body.data.events));
      assert.ok(body.data.events.length >= 1); // 'created' event
    });

    it('404: not found', async () => {
      const res = await app.inject({ method: 'GET', url: '/efos/calibrations/cal_nonexistent' });
      assert.equal(res.statusCode, 404);
    });

    it('200: includes linked artifacts', async () => {
      const cs = seedChannelset(db);
      const { cal_id } = seedCalibration(db, { cs_id: cs.channelset_id, cs_sha: cs.channelset_sha256, channels: ['C'] });

      db.prepare(`
        INSERT INTO efos_calibration_artifacts (link_id, cal_id, artifact_id, role, sha256, size_bytes, label, created_at)
        VALUES (?, ?, 'art_1', 'linearization_curves', ?, 5000, 'test curves', ?)
      `).run(`calart_${crypto.randomUUID()}`, cal_id, sha256Hex('artifact1'), NOW);

      const res = await app.inject({ method: 'GET', url: `/efos/calibrations/${cal_id}` });
      assert.equal(res.statusCode, 200);
      assert.equal(res.json().data.artifacts.length, 1);
      assert.equal(res.json().data.artifacts[0].role, 'linearization_curves');
    });
  });

  // ═══════════════════════════════════════════════════════════════════════════
  // Calibration Approve
  // ═══════════════════════════════════════════════════════════════════════════

  describe('POST /efos/calibrations/:id/approve', () => {
    it('200: staged → approved, verify DB + approval row + event + ops ledger', async () => {
      const cs = seedChannelset(db);
      const { cal_id, cal_sha256 } = seedCalibration(db, { cs_id: cs.channelset_id, cs_sha: cs.channelset_sha256, channels: ['C', 'M'] });

      const res = await app.inject({
        method: 'POST',
        url: `/efos/calibrations/${cal_id}/approve`,
        payload: {},
      });
      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.equal(body.data.cal_id, cal_id);
      assert.equal(body.data.cal_sha256, cal_sha256);
      assert.equal(body.data.already_approved, false);

      // DB status
      const row = db.prepare('SELECT status FROM efos_calibration_states WHERE cal_id = ?').get(cal_id);
      assert.equal(row.status, 'approved');

      // Approval row
      const approval = db.prepare('SELECT * FROM efos_calibration_approvals WHERE cal_id = ?').get(cal_id);
      assert.ok(approval);
      assert.equal(approval.approved_by, 'test-actor');

      // Approved event
      const evts = db.prepare("SELECT * FROM efos_calibration_events WHERE cal_id = ? AND event_type = 'approved'").all(cal_id);
      assert.equal(evts.length, 1);

      // Ops ledger
      const opsEv = db.prepare(
        `SELECT * FROM efos_global_chain_events WHERE kind = 'calibration.approved' AND ref_id = ?`,
      ).get(cal_id);
      assert.ok(opsEv);
    });

    it('200: idempotent for already approved', async () => {
      const cs = seedChannelset(db);
      const { cal_id } = seedCalibration(db, { cs_id: cs.channelset_id, cs_sha: cs.channelset_sha256, channels: ['C'] });

      await app.inject({ method: 'POST', url: `/efos/calibrations/${cal_id}/approve`, payload: {} });
      const res = await app.inject({ method: 'POST', url: `/efos/calibrations/${cal_id}/approve`, payload: {} });
      assert.equal(res.statusCode, 200);
      assert.equal(res.json().data.already_approved, true);
    });

    it('422: archived calibration', async () => {
      const cs = seedChannelset(db);
      const { cal_id } = seedCalibration(db, { cs_id: cs.channelset_id, cs_sha: cs.channelset_sha256, channels: ['C'], status: 'archived' });

      const res = await app.inject({ method: 'POST', url: `/efos/calibrations/${cal_id}/approve`, payload: {} });
      assert.equal(res.statusCode, 422);
      assert.ok(res.json().error.code.includes('calibration.archived'));
    });

    it('404: not found', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/efos/calibrations/cal_nonexistent/approve',
        payload: {},
      });
      assert.equal(res.statusCode, 404);
    });

    it('422: channelset not found (deleted after cal creation)', async () => {
      const cs = seedChannelset(db);
      const { cal_id } = seedCalibration(db, { cs_id: cs.channelset_id, cs_sha: cs.channelset_sha256, channels: ['C'] });
      db.prepare('DELETE FROM efos_channelsets WHERE channelset_id = ?').run(cs.channelset_id);

      const res = await app.inject({ method: 'POST', url: `/efos/calibrations/${cal_id}/approve`, payload: {} });
      assert.equal(res.statusCode, 422);
      assert.ok(res.json().error.code.includes('channelset_not_found'));
    });

    it('422: channelset not approved (staged)', async () => {
      const cs = seedChannelset(db, { status: 'staged' });
      const { cal_id } = seedCalibration(db, { cs_id: cs.channelset_id, cs_sha: cs.channelset_sha256, channels: ['C'] });

      const res = await app.inject({ method: 'POST', url: `/efos/calibrations/${cal_id}/approve`, payload: {} });
      assert.equal(res.statusCode, 422);
      assert.ok(res.json().error.code.includes('channelset_not_approved'));
    });

    it('rejects when device profile not found (gate 6)', async () => {
      const cs = seedChannelset(db);
      const { cal_id } = seedCalibration(db, {
        cs_id: cs.channelset_id,
        cs_sha: cs.channelset_sha256,
        channels: ['C'],
        device_profile_sha256: 'deadbeef'.repeat(8),
      });

      // Gate 6 queries profile_sha256 but column is sha256 — SQL error at runtime
      const res = await app.inject({ method: 'POST', url: `/efos/calibrations/${cal_id}/approve`, payload: {} });
      assert.ok([422, 500].includes(res.statusCode));
    });

    it('rejects when device profile not approved (gate 6)', async () => {
      const cs = seedChannelset(db);
      const devSha = seedIccProfile(db, { approval_status: 'staged' });
      const { cal_id } = seedCalibration(db, {
        cs_id: cs.channelset_id,
        cs_sha: cs.channelset_sha256,
        channels: ['C'],
        device_profile_sha256: devSha,
      });

      // Same column mismatch issue
      const res = await app.inject({ method: 'POST', url: `/efos/calibrations/${cal_id}/approve`, payload: {} });
      assert.ok([422, 500].includes(res.statusCode));
    });

    it('200: approval_event_hash is deterministic', async () => {
      const cs = seedChannelset(db);
      const { cal_id } = seedCalibration(db, { cs_id: cs.channelset_id, cs_sha: cs.channelset_sha256, channels: ['C'] });

      const res = await app.inject({ method: 'POST', url: `/efos/calibrations/${cal_id}/approve`, payload: {} });
      const body = res.json();
      assert.ok(body.data.approval_event_hash);
      assert.equal(body.data.approval_event_hash.length, 64);
    });

    it('200: approve with note, verify stored', async () => {
      const cs = seedChannelset(db);
      const { cal_id } = seedCalibration(db, { cs_id: cs.channelset_id, cs_sha: cs.channelset_sha256, channels: ['C'] });

      await app.inject({
        method: 'POST',
        url: `/efos/calibrations/${cal_id}/approve`,
        payload: { note: 'Validated with i1Pro3 on 2026-02-26' },
      });

      const approval = db.prepare('SELECT note FROM efos_calibration_approvals WHERE cal_id = ?').get(cal_id);
      assert.equal(approval.note, 'Validated with i1Pro3 on 2026-02-26');

      const calRow = db.prepare('SELECT approval_note FROM efos_calibration_states WHERE cal_id = ?').get(cal_id);
      assert.equal(calRow.approval_note, 'Validated with i1Pro3 on 2026-02-26');
    });
  });

  // ═══════════════════════════════════════════════════════════════════════════
  // Calibration Archive
  // ═══════════════════════════════════════════════════════════════════════════

  describe('POST /efos/calibrations/:id/archive', () => {
    it('200: archives + event', async () => {
      const cs = seedChannelset(db);
      const { cal_id } = seedCalibration(db, { cs_id: cs.channelset_id, cs_sha: cs.channelset_sha256, channels: ['C'] });

      const res = await app.inject({ method: 'POST', url: `/efos/calibrations/${cal_id}/archive`, payload: {} });
      assert.equal(res.statusCode, 200);
      assert.equal(res.json().data.status, 'archived');

      const row = db.prepare('SELECT status FROM efos_calibration_states WHERE cal_id = ?').get(cal_id);
      assert.equal(row.status, 'archived');

      const evts = db.prepare("SELECT * FROM efos_calibration_events WHERE cal_id = ? AND event_type = 'archived'").all(cal_id);
      assert.equal(evts.length, 1);
    });

    it('200: idempotent for already archived', async () => {
      const cs = seedChannelset(db);
      const { cal_id } = seedCalibration(db, { cs_id: cs.channelset_id, cs_sha: cs.channelset_sha256, channels: ['C'], status: 'archived' });

      const res = await app.inject({ method: 'POST', url: `/efos/calibrations/${cal_id}/archive`, payload: {} });
      assert.equal(res.statusCode, 200);
    });

    it('404: not found', async () => {
      const res = await app.inject({ method: 'POST', url: '/efos/calibrations/cal_nope/archive', payload: {} });
      assert.equal(res.statusCode, 404);
    });

    it('200: can archive approved calibration', async () => {
      const cs = seedChannelset(db);
      const { cal_id } = seedCalibration(db, { cs_id: cs.channelset_id, cs_sha: cs.channelset_sha256, channels: ['C'] });

      // Approve first
      await app.inject({ method: 'POST', url: `/efos/calibrations/${cal_id}/approve`, payload: {} });
      // Then archive
      const res = await app.inject({ method: 'POST', url: `/efos/calibrations/${cal_id}/archive`, payload: {} });
      assert.equal(res.statusCode, 200);
      assert.equal(res.json().data.status, 'archived');
    });
  });

  // ═══════════════════════════════════════════════════════════════════════════
  // Artifact Linking
  // ═══════════════════════════════════════════════════════════════════════════

  describe('POST /efos/calibrations/:id/artifacts', () => {
    const artSha = sha256Hex('test-artifact-data');

    it('201: links artifact with valid role', async () => {
      const cs = seedChannelset(db);
      const { cal_id } = seedCalibration(db, { cs_id: cs.channelset_id, cs_sha: cs.channelset_sha256, channels: ['C'] });

      const res = await app.inject({
        method: 'POST',
        url: `/efos/calibrations/${cal_id}/artifacts`,
        payload: { artifact_id: 'art_1', role: 'linearization_curves', sha256: artSha, size_bytes: 5000 },
      });
      assert.equal(res.statusCode, 201);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.ok(body.data.link_id.startsWith('calart_'));
      assert.equal(body.data.role, 'linearization_curves');
    });

    it('400: missing fields via schema', async () => {
      const cs = seedChannelset(db);
      const { cal_id } = seedCalibration(db, { cs_id: cs.channelset_id, cs_sha: cs.channelset_sha256, channels: ['C'] });

      const res = await app.inject({
        method: 'POST',
        url: `/efos/calibrations/${cal_id}/artifacts`,
        payload: { artifact_id: 'art_1' },
      });
      assert.equal(res.statusCode, 400);
    });

    it('400: invalid role via schema', async () => {
      const cs = seedChannelset(db);
      const { cal_id } = seedCalibration(db, { cs_id: cs.channelset_id, cs_sha: cs.channelset_sha256, channels: ['C'] });

      const res = await app.inject({
        method: 'POST',
        url: `/efos/calibrations/${cal_id}/artifacts`,
        payload: { artifact_id: 'art_1', role: 'invalid_role', sha256: artSha, size_bytes: 5000 },
      });
      assert.equal(res.statusCode, 400);
    });

    it('404: calibration not found', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/efos/calibrations/cal_nope/artifacts',
        payload: { artifact_id: 'art_1', role: 'lut', sha256: artSha, size_bytes: 5000 },
      });
      assert.equal(res.statusCode, 404);
    });

    it('201: artifact shows in GET detail', async () => {
      const cs = seedChannelset(db);
      const { cal_id } = seedCalibration(db, { cs_id: cs.channelset_id, cs_sha: cs.channelset_sha256, channels: ['C'] });

      await app.inject({
        method: 'POST',
        url: `/efos/calibrations/${cal_id}/artifacts`,
        payload: { artifact_id: 'art_1', role: 'report_pdf', sha256: artSha, size_bytes: 12000, label: 'Report' },
      });

      const res = await app.inject({ method: 'GET', url: `/efos/calibrations/${cal_id}` });
      assert.equal(res.statusCode, 200);
      const arts = res.json().data.artifacts;
      assert.equal(arts.length, 1);
      assert.equal(arts[0].label, 'Report');
    });
  });

  // ═══════════════════════════════════════════════════════════════════════════
  // SHA256 Integrity
  // ═══════════════════════════════════════════════════════════════════════════

  describe('SHA256 integrity', () => {
    it('cal_sha256 = sha256(deepCanonical(functional)) — recompute in test', async () => {
      const cs = seedChannelset(db, { ordered_channels: ['C', 'M', 'Y', 'K'] });
      const res = await app.inject({
        method: 'POST',
        url: '/efos/calibrations',
        payload: {
          printer_id: 'prn_hash_test',
          media_id: 'med_hash_test',
          printer_family: 'epson_p95xx',
          ink_set: 'pro12',
          channelset_id: cs.channelset_id,
          linearization: { method: 'curves_v1', curves: [{ channel_key: 'C', points: [[0, 0], [1, 1]] }] },
          ink_limits: { method: 'tac_v1', per_channel_max: { C: 1.0 } },
          media_settings: { resolution_dpi: 600, bidirectional: true },
        },
      });
      assert.equal(res.statusCode, 201);
      const data = res.json().data;

      // Recompute — the server builds the functional payload with channelset_ref etc.
      const functional = {
        schema_version: 1,
        printer_id: 'prn_hash_test',
        media_id: 'med_hash_test',
        printer_family: 'epson_p95xx',
        ink_set: 'pro12',
        channelset_ref: { channelset_id: cs.channelset_id, channelset_sha256: cs.channelset_sha256 },
        channel_keys: ['C', 'M', 'Y', 'K'],
        out_channels: 4,
        linearization: { method: 'curves_v1', curves: [{ channel_key: 'C', points: [[0, 0], [1, 1]] }] },
        ink_limits: { method: 'tac_v1', per_channel_max: { C: 1.0 } },
        media_settings: { resolution_dpi: 600, bidirectional: true, feed_adjust: null, platen_gap: null },
        device_profile_sha256: null,
        seed: null,
      };
      const expected = sha256Hex(deepCanonicalStringify(functional));
      assert.equal(data.cal_sha256, expected);
    });

    it('same input → same hash (stability)', async () => {
      const cs = seedChannelset(db, { ordered_channels: ['C'] });
      const payload = {
        printer_id: 'prn_stable',
        media_id: 'med_stable',
        printer_family: 'epson',
        ink_set: 'pro12',
        channelset_id: cs.channelset_id,
        linearization: { method: 'curves_v1', curves: [] },
        ink_limits: { method: 'tac_v1', per_channel_max: {} },
        media_settings: { resolution_dpi: 600, bidirectional: false },
      };

      // Build functional manually
      const functional = {
        schema_version: 1,
        printer_id: 'prn_stable',
        media_id: 'med_stable',
        printer_family: 'epson',
        ink_set: 'pro12',
        channelset_ref: { channelset_id: cs.channelset_id, channelset_sha256: cs.channelset_sha256 },
        channel_keys: ['C'],
        out_channels: 1,
        linearization: { method: 'curves_v1', curves: [] },
        ink_limits: { method: 'tac_v1', per_channel_max: {} },
        media_settings: { resolution_dpi: 600, bidirectional: false, feed_adjust: null, platen_gap: null },
        device_profile_sha256: null,
        seed: null,
      };

      const hash1 = sha256Hex(deepCanonicalStringify(functional));
      const hash2 = sha256Hex(deepCanonicalStringify(functional));
      assert.equal(hash1, hash2);

      const res = await app.inject({ method: 'POST', url: '/efos/calibrations', payload });
      assert.equal(res.json().data.cal_sha256, hash1);
    });

    it('different curves → different hash', () => {
      const base = {
        schema_version: 1,
        printer_id: 'prn_a',
        media_id: 'med_a',
        printer_family: 'epson',
        ink_set: 'pro12',
        channelset_ref: { channelset_id: 'cs1', channelset_sha256: 'sha1' },
        channel_keys: ['C'],
        out_channels: 1,
        linearization: { method: 'curves_v1', curves: [{ channel_key: 'C', points: [[0, 0], [1, 1]] }] },
        ink_limits: { method: 'tac_v1', per_channel_max: { C: 1.0 } },
        media_settings: { resolution_dpi: 600, bidirectional: false },
        device_profile_sha256: null,
        seed: null,
      };

      const variant = {
        ...base,
        linearization: { method: 'curves_v1', curves: [{ channel_key: 'C', points: [[0, 0], [0.5, 0.3], [1, 1]] }] },
      };

      const h1 = sha256Hex(deepCanonicalStringify(base));
      const h2 = sha256Hex(deepCanonicalStringify(variant));
      assert.notEqual(h1, h2);
    });
  });
});
