/**
 * EFOS Calibration State Routes
 *
 *   GET  /efos/calibrations                   — list calibrations (filterable)
 *   POST /efos/calibrations                   — create calibration (staged)
 *   GET  /efos/calibrations/:id               — get calibration detail + events
 *   POST /efos/calibrations/:id/approve       — approve calibration (governance gates)
 *   POST /efos/calibrations/:id/archive       — archive calibration
 *   POST /efos/calibrations/:id/artifacts     — link artifacts (evidence/outputs)
 *
 *   GET  /efos/printers                       — list printer instances
 *   POST /efos/printers                       — register printer instance
 *   GET  /efos/media                          — list media/substrates
 *   POST /efos/media                          — register media
 *
 * Calibration is the truth layer under ICC: it captures the linearization,
 * ink limits, and media settings that make a device profile real for a
 * specific printer × media × inkset combination at a point in time.
 */

import type { FastifyInstance, FastifyRequest } from 'fastify';
import { randomUUID }     from 'node:crypto';
import {
  deepCanonicalStringify,
  sha256Hex,
}                         from '../lib/canonical_json.js';
import {
  sendOk,
  sendCreated,
  sendNotFound,
  sendBadRequest,
}                         from '@arc/shared/utils/response';
import { requireCapability } from '@arc/shared/auth/guard';
import { CAPABILITIES }   from '@arc/shared/auth/capabilities';
import { appendOpsLedgerEvent } from '../lib/opsLedger.js';
import {
  approveCalibration,
  archiveCalibration,
}                         from '../efos/calibration/cal_approval.js';
import type {
  CalibrationFunctionalPayloadV1,
  CalibrationStateV1,
}                         from '../efos/cmm/types.js';
import {
  createPrinterBodySchema,
  createMediaBodySchema,
  createCalibrationBodySchema,
  listCalibrationQuerySchema,
  calibrationIdParamsSchema,
  approveCalibrationBodySchema,
  archiveCalibrationBodySchema,
  linkArtifactBodySchema,
  listPrintersQuerySchema,
  listMediaQuerySchema,
}                         from '../schemas/efosCalibration.js';

// ── Helpers ───────────────────────────────────────────────────────────────────

function actorId(request: FastifyRequest): string {
  return (request as any).actor?.person_id ?? 'system';
}

function nowIso(): string {
  return new Date().toISOString();
}

// ── Route handler ─────────────────────────────────────────────────────────────

export default async function efosCalibrationRoutes(fastify: FastifyInstance) {
  const db = (fastify as any).db;

  // ══════════════════════════════════════════════════════════════════════════
  //  Printer instance registry
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * GET /efos/printers
   * List printer instances, optionally filtered by status.
   */
  fastify.get(
    '/efos/printers',
    { preHandler: [requireCapability(CAPABILITIES.EFOS_CALIBRATION_READ)], schema: { querystring: listPrintersQuerySchema } },
    async (request: FastifyRequest, reply) => {
      const q = (request.query as any);
      const status = q.status as string | undefined;
      const vendor = q.vendor as string | undefined;

      let sql = `SELECT * FROM efos_printers WHERE 1=1`;
      const params: unknown[] = [];
      if (status)  { sql += ` AND status = ?`;  params.push(status); }
      if (vendor)  { sql += ` AND vendor = ?`;  params.push(vendor); }
      sql += ` ORDER BY vendor, model, created_at DESC`;

      const rows = db.prepare(sql).all(...params);
      return sendOk(reply, { printers: rows });
    },
  );

  /**
   * POST /efos/printers
   * Register a new printer instance.
   */
  fastify.post(
    '/efos/printers',
    { preHandler: [requireCapability(CAPABILITIES.EFOS_CALIBRATION_ADMIN)], schema: { body: createPrinterBodySchema } },
    async (request: FastifyRequest, reply) => {
      const body  = request.body as Record<string, unknown>;
      const actor = actorId(request);

      if (!body.vendor || !body.model) {
        return sendBadRequest(reply, 'vendor and model are required.');
      }

      const printer_id = `prn_${randomUUID()}`;
      const now = nowIso();

      db.prepare(`
        INSERT INTO efos_printers
          (printer_id, status, vendor, model, serial, location, notes, created_at, updated_at)
        VALUES (?, 'active', ?, ?, ?, ?, ?, ?, ?)
      `).run(
        printer_id,
        body.vendor,
        body.model,
        body.serial ?? null,
        body.location ?? null,
        body.notes ?? null,
        now, now,
      );

      appendOpsLedgerEvent(db, {
        kind: 'calibration.printer_registered',
        ref_type: 'printer',
        ref_id: printer_id,
        source: { endpoint: 'POST /efos/printers', actor },
      });

      return sendCreated(reply, {
        printer_id,
        vendor: body.vendor,
        model:  body.model,
        status: 'active',
        created_at: now,
      });
    },
  );

  // ══════════════════════════════════════════════════════════════════════════
  //  Media / substrate registry
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * GET /efos/media
   */
  fastify.get(
    '/efos/media',
    { preHandler: [requireCapability(CAPABILITIES.EFOS_CALIBRATION_READ)], schema: { querystring: listMediaQuerySchema } },
    async (request: FastifyRequest, reply) => {
      const q = (request.query as any);
      const status = q.status as string | undefined;

      let sql = `SELECT * FROM efos_media WHERE 1=1`;
      const params: unknown[] = [];
      if (status) { sql += ` AND status = ?`; params.push(status); }
      sql += ` ORDER BY brand, name, created_at DESC`;

      const rows = db.prepare(sql).all(...params);
      return sendOk(reply, { media: rows });
    },
  );

  /**
   * POST /efos/media
   */
  fastify.post(
    '/efos/media',
    { preHandler: [requireCapability(CAPABILITIES.EFOS_CALIBRATION_ADMIN)], schema: { body: createMediaBodySchema } },
    async (request: FastifyRequest, reply) => {
      const body  = request.body as Record<string, unknown>;
      const actor = actorId(request);

      if (!body.brand || !body.name) {
        return sendBadRequest(reply, 'brand and name are required.');
      }

      const media_id = `med_${randomUUID()}`;
      const now = nowIso();

      db.prepare(`
        INSERT INTO efos_media
          (media_id, status, brand, name, surface, thickness_mm, notes, created_at, updated_at)
        VALUES (?, 'active', ?, ?, ?, ?, ?, ?, ?)
      `).run(
        media_id,
        body.brand, body.name,
        body.surface ?? null,
        body.thickness_mm ?? null,
        body.notes ?? null,
        now, now,
      );

      appendOpsLedgerEvent(db, {
        kind: 'calibration.media_registered',
        ref_type: 'media',
        ref_id: media_id,
        source: { endpoint: 'POST /efos/media', actor },
      });

      return sendCreated(reply, { media_id, brand: body.brand, name: body.name, status: 'active', created_at: now });
    },
  );

  // ══════════════════════════════════════════════════════════════════════════
  //  Calibration State CRUD
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * GET /efos/calibrations
   * List calibration states, optionally filtered by status/printer/media.
   */
  fastify.get(
    '/efos/calibrations',
    { preHandler: [requireCapability(CAPABILITIES.EFOS_CALIBRATION_READ)], schema: { querystring: listCalibrationQuerySchema } },
    async (request: FastifyRequest, reply) => {
      const q = (request.query as any);
      const status     = q.status     as string | undefined;
      const printer_id = q.printer_id as string | undefined;
      const media_id   = q.media_id   as string | undefined;
      const family     = q.printer_family as string | undefined;
      const limit      = Math.min(parseInt(q.limit ?? '100', 10), 500);

      let sql = `SELECT * FROM efos_calibration_states WHERE 1=1`;
      const params: unknown[] = [];

      if (status)     { sql += ` AND status = ?`;         params.push(status); }
      if (printer_id) { sql += ` AND printer_id = ?`;     params.push(printer_id); }
      if (media_id)   { sql += ` AND media_id = ?`;       params.push(media_id); }
      if (family)     { sql += ` AND printer_family = ?`; params.push(family); }

      sql += ` ORDER BY updated_at DESC LIMIT ?`;
      params.push(limit);

      const rows = db.prepare(sql).all(...params);
      return sendOk(reply, { calibrations: rows, count: rows.length });
    },
  );

  /**
   * POST /efos/calibrations
   * Create a new CalibrationState in "staged" status.
   *
   * Body:
   *   printer_id, media_id, printer_family, ink_set
   *   channelset_id (must exist and be approved, or at least exist)
   *   linearization: { method: 'curves_v1', curves: [...] }
   *   ink_limits: { method: 'tac_v1', per_channel_max: {...}, total_ink_max?: N }
   *   media_settings: { resolution_dpi, bidirectional, feed_adjust?, platen_gap? }
   *   device_profile_sha256?: string   (optional)
   *   seed?: string
   *   evidence: { measured_at, measurement_device?, measurement_conditions?, artifacts?: [] }
   */
  fastify.post(
    '/efos/calibrations',
    { preHandler: [requireCapability(CAPABILITIES.EFOS_CALIBRATION_ADMIN)], schema: { body: createCalibrationBodySchema } },
    async (request: FastifyRequest, reply) => {
      const body  = request.body as Record<string, unknown>;
      const actor = actorId(request);

      // ── Required fields ────────────────────────────────────────────
      const requiredFields = ['printer_id', 'media_id', 'printer_family', 'ink_set', 'channelset_id',
                               'linearization', 'ink_limits', 'media_settings'];
      for (const f of requiredFields) {
        if (!body[f]) {
          return sendBadRequest(reply, `Missing required field: ${f}`);
        }
      }

      // ── Validate channelset exists ──────────────────────────────────
      const csRow = db.prepare(`
        SELECT channelset_id, status, channelset_sha256, channelset_json
        FROM efos_channelsets
        WHERE channelset_id = ?
        LIMIT 1
      `).get(body.channelset_id) as {
        channelset_id: string;
        status: string;
        channelset_sha256: string;
        channelset_json: string;
      } | undefined;

      if (!csRow) {
        reply.status(422);
        return reply.send({
          ok: false,
          error: { code: 'calibration.channelset_not_found', message: `ChannelSet "${body.channelset_id}" not found.` },
        });
      }

      // ── Derive channel_keys + out_channels from channelset ──────────
      let channelsetParsed: { ordered_channels?: string[] };
      try {
        channelsetParsed = JSON.parse(csRow.channelset_json) as { ordered_channels?: string[] };
      } catch {
        reply.status(500);
        return reply.send({
          ok: false,
          error: { code: 'calibration.channelset_json_invalid', message: 'Stored channelset_json is invalid.' },
        });
      }

      const channel_keys = channelsetParsed.ordered_channels ?? [];
      const out_channels = channel_keys.length;
      if (out_channels < 1) {
        reply.status(422);
        return reply.send({
          ok: false,
          error: { code: 'calibration.channelset_empty', message: 'ChannelSet has no ordered_channels.' },
        });
      }

      // ── Build canonical functional payload ──────────────────────────
      const functional: CalibrationFunctionalPayloadV1 = {
        schema_version:  1,
        printer_id:      body.printer_id as string,
        media_id:        body.media_id   as string,
        printer_family:  body.printer_family as string,
        ink_set:         body.ink_set    as string,
        channelset_ref: {
          channelset_id:    csRow.channelset_id,
          channelset_sha256: csRow.channelset_sha256,
        },
        channel_keys,
        out_channels,
        linearization:   body.linearization   as CalibrationFunctionalPayloadV1['linearization'],
        ink_limits:      body.ink_limits       as CalibrationFunctionalPayloadV1['ink_limits'],
        media_settings:  body.media_settings   as CalibrationFunctionalPayloadV1['media_settings'],
        device_profile_sha256: (body.device_profile_sha256 as string | null | undefined) ?? null,
        seed:            (body.seed as string | null | undefined) ?? null,
      };

      const cal_sha256 = sha256Hex(deepCanonicalStringify(functional));

      // ── Duplicate check ─────────────────────────────────────────────
      const existing = db.prepare(
        `SELECT cal_id, status FROM efos_calibration_states WHERE cal_sha256 = ? LIMIT 1`,
      ).get(cal_sha256) as { cal_id: string; status: string } | undefined;

      if (existing) {
        reply.status(409);
        return reply.send({
          ok: false,
          error: {
            code:    'calibration.duplicate_sha256',
            message: `A CalibrationState with cal_sha256 ${cal_sha256.slice(0, 16)}… already exists (${existing.cal_id}, status=${existing.status}).`,
            existing_id: existing.cal_id,
            existing_status: existing.status,
          },
        });
      }

      // ── Build full CalibrationStateV1 JSON ──────────────────────────
      const evidence = (body.evidence ?? { measured_at: nowIso(), measurement_device: null, measurement_conditions: null, artifacts: [] }) as CalibrationStateV1['evidence'];

      const cal_id = `cal_${randomUUID()}`;
      const now    = nowIso();

      const calDoc: CalibrationStateV1 = {
        schema_version: 1,
        status:         'staged',
        cal_id,
        cal_sha256,
        functional,
        evidence,
        created_at:  now,
        updated_at:  now,
      };

      // ── Insert row ──────────────────────────────────────────────────
      db.prepare(`
        INSERT INTO efos_calibration_states (
          cal_id, status, cal_sha256, cal_json,
          printer_id, media_id, printer_family, ink_set,
          channelset_id, channelset_sha256, device_profile_sha256,
          measurement_device, measurement_conditions_json,
          created_at, updated_at
        ) VALUES (
          ?, 'staged', ?, ?,
          ?, ?, ?, ?,
          ?, ?, ?,
          ?, ?,
          ?, ?
        )
      `).run(
        cal_id, cal_sha256, JSON.stringify(calDoc),
        functional.printer_id, functional.media_id,
        functional.printer_family, functional.ink_set,
        csRow.channelset_id, csRow.channelset_sha256,
        functional.device_profile_sha256 ?? null,
        evidence.measurement_device ?? null,
        evidence.measurement_conditions ? JSON.stringify(evidence.measurement_conditions) : null,
        now, now,
      );

      // ── Write created event ─────────────────────────────────────────
      db.prepare(`
        INSERT INTO efos_calibration_events
          (event_id, cal_id, cal_sha256, event_type, event_json, actor_id, created_at)
        VALUES (?, ?, ?, 'created', ?, ?, ?)
      `).run(
        `cale_${randomUUID()}`,
        cal_id, cal_sha256,
        JSON.stringify({ created_by: actor, printer_id: functional.printer_id, media_id: functional.media_id }),
        actor, now,
      );

      appendOpsLedgerEvent(db, {
        kind:     'calibration.created',
        ref_type: 'calibration',
        ref_id:   cal_id,
        source:   { endpoint: 'POST /efos/calibrations', actor },
      });

      return sendCreated(reply, {
        cal_id,
        cal_sha256,
        status: 'staged',
        printer_id:    functional.printer_id,
        media_id:      functional.media_id,
        printer_family: functional.printer_family,
        ink_set:       functional.ink_set,
        channelset_id: csRow.channelset_id,
        out_channels,
        channel_keys,
        created_at: now,
      });
    },
  );

  /**
   * GET /efos/calibrations/:id
   * Fetch full CalibrationState detail + events.
   */
  fastify.get(
    '/efos/calibrations/:id',
    { preHandler: [requireCapability(CAPABILITIES.EFOS_CALIBRATION_READ)], schema: { params: calibrationIdParamsSchema } },
    async (request: FastifyRequest, reply) => {
      const { id } = request.params as { id: string };

      const row = db.prepare(`
        SELECT * FROM efos_calibration_states WHERE cal_id = ? LIMIT 1
      `).get(id) as Record<string, unknown> | undefined;

      if (!row) {
        return sendNotFound(reply, `CalibrationState "${id}" not found.`);
      }

      // Parse stored JSON for the functional payload
      let calDoc: Partial<CalibrationStateV1> = {};
      try {
        calDoc = JSON.parse(row.cal_json as string) as CalibrationStateV1;
      } catch {
        /* best-effort */
      }

      // Load linked artifacts
      const artifacts = db.prepare(`
        SELECT * FROM efos_calibration_artifacts WHERE cal_id = ? ORDER BY created_at DESC
      `).all(id);

      // Load events
      const events = db.prepare(`
        SELECT event_id, event_type, actor_id, created_at,
               json(event_json) AS payload_json
        FROM efos_calibration_events
        WHERE cal_id = ? ORDER BY created_at ASC
      `).all(id) as Array<Record<string, unknown>>;

      const eventsMapped = events.map(e => ({
        event_id:  e.event_id,
        event_type: e.event_type,
        actor_id:  e.actor_id,
        created_at: e.created_at,
        payload:   e.payload_json ? JSON.parse(e.payload_json as string) : null,
      }));

      return sendOk(reply, {
        calibration: {
          ...row,
          functional: calDoc.functional ?? null,
          evidence:   calDoc.evidence   ?? null,
        },
        artifacts,
        events: eventsMapped,
      });
    },
  );

  /**
   * POST /efos/calibrations/:id/approve
   * Approve a staged CalibrationState through governance gates.
   */
  fastify.post(
    '/efos/calibrations/:id/approve',
    { preHandler: [requireCapability(CAPABILITIES.EFOS_CALIBRATION_APPROVE)], schema: { params: calibrationIdParamsSchema, body: approveCalibrationBodySchema } },
    async (request: FastifyRequest, reply) => {
      const { id }  = request.params as { id: string };
      const body    = request.body as Record<string, unknown>;
      const actor   = actorId(request);

      try {
        const result = await approveCalibration(db, {
          cal_id:   id,
          admin_id: actor,
          note:     (body.note as string | undefined) ?? null,
        });

        if (result.already_approved) {
          return sendOk(reply, { ...result, message: 'Calibration was already approved (idempotent).' });
        }

        appendOpsLedgerEvent(db, {
          kind:     'calibration.approved',
          ref_type: 'calibration',
          ref_id:   id,
          source:   { endpoint: 'POST /efos/calibrations/:id/approve', actor },
        });

        return sendOk(reply, result);
      } catch (e: unknown) {
        const code = (e instanceof Error) ? e.message : 'calibration.approval_failed';
        const httpStatus =
          code === 'calibration.not_found'                  ? 404 :
          code === 'calibration.archived'                   ? 422 :
          code.startsWith('calibration.channelset_not_')   ? 422 :
          code.startsWith('calibration.device_profile_not_') ? 422 :
          code === 'calibration.sha256_mismatch'            ? 500 :
          code === 'calibration.json_invalid'               ? 500 :
          500;

        reply.status(httpStatus);
        return reply.send({ ok: false, error: { code, message: code } });
      }
    },
  );

  /**
   * POST /efos/calibrations/:id/archive
   */
  fastify.post(
    '/efos/calibrations/:id/archive',
    { preHandler: [requireCapability(CAPABILITIES.EFOS_CALIBRATION_ADMIN)], schema: { params: calibrationIdParamsSchema, body: archiveCalibrationBodySchema } },
    async (request: FastifyRequest, reply) => {
      const { id } = request.params as { id: string };
      const body   = request.body as Record<string, unknown>;
      const actor  = actorId(request);

      try {
        archiveCalibration(db, id, actor, (body.note as string | undefined) ?? null);
      } catch (e: unknown) {
        const code = (e instanceof Error) ? e.message : 'calibration.archive_failed';
        reply.status(code === 'calibration.not_found' ? 404 : 500);
        return reply.send({ ok: false, error: { code, message: code } });
      }

      appendOpsLedgerEvent(db, {
        kind:     'calibration.archived',
        ref_type: 'calibration',
        ref_id:   id,
        source:   { endpoint: 'POST /efos/calibrations/:id/archive', actor },
      });

      return sendOk(reply, { ok: true, cal_id: id, status: 'archived' });
    },
  );

  /**
   * POST /efos/calibrations/:id/artifacts
   * Link an existing artifact (evidence, LUT, report, etc.) to a calibration.
   *
   * Body: { artifact_id, role, sha256, size_bytes, label? }
   */
  fastify.post(
    '/efos/calibrations/:id/artifacts',
    { preHandler: [requireCapability(CAPABILITIES.EFOS_CALIBRATION_ADMIN)], schema: { params: calibrationIdParamsSchema, body: linkArtifactBodySchema } },
    async (request: FastifyRequest, reply) => {
      const { id } = request.params as { id: string };
      const body   = request.body as Record<string, unknown>;
      const actor  = actorId(request);

      if (!body.artifact_id || !body.role || !body.sha256 || body.size_bytes === undefined) {
        return sendBadRequest(reply, 'artifact_id, role, sha256, and size_bytes are required.');
      }

      // Confirm cal exists
      const cal = db.prepare(`SELECT cal_id FROM efos_calibration_states WHERE cal_id = ? LIMIT 1`).get(id);
      if (!cal) {
        return sendNotFound(reply, `CalibrationState "${id}" not found.`);
      }

      const link_id = `calart_${randomUUID()}`;
      const now     = nowIso();

      const validRoles = ['linearization_curves', 'ink_limits', 'chart_measurements', 'report_pdf', 'lut'];
      if (!validRoles.includes(body.role as string)) {
        return sendBadRequest(reply, `Invalid role "${body.role}". Must be one of: ${validRoles.join(', ')}.`);
      }

      db.prepare(`
        INSERT INTO efos_calibration_artifacts
          (link_id, cal_id, artifact_id, role, sha256, size_bytes, label, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        link_id, id,
        body.artifact_id, body.role,
        body.sha256, body.size_bytes,
        body.label ?? null,
        now,
      );

      appendOpsLedgerEvent(db, {
        kind:     'calibration.artifact_linked',
        ref_type: 'calibration',
        ref_id:   id,
        source:   { endpoint: 'POST /efos/calibrations/:id/artifacts', actor },
      });

      return sendCreated(reply, {
        link_id,
        cal_id:      id,
        artifact_id: body.artifact_id,
        role:        body.role,
        sha256:      body.sha256,
        size_bytes:  body.size_bytes,
        created_at:  now,
      });
    },
  );
}
