/**
 * EFOS Color Pipeline Config (CPC) Routes
 *
 *   GET  /efos/color/pipelines               — list CPCs (filterable by status)
 *   POST /efos/color/pipelines               — create CPC (staged)
 *   GET  /efos/color/pipelines/:id           — get CPC detail + events
 *   POST /efos/color/pipelines/:id/approve   — approve CPC (8 governance gates)
 *   POST /efos/color/pipelines/:id/archive   — archive CPC
 *   POST /efos/color/pipelines/:id/jobs      — create print job via CPC expansion
 *
 * Job creation via CPC expansion:
 *   Client sends { input, geometry?, transport_profile_id?, copies? }
 *   Server loads CPC → validates all dependencies → builds ColorTransformInputsV1
 *   snapshot with full CPC + channelset + profile binding → inserts job row.
 *   Worker verifies cpc_sha256 + screening_preset_sha256 on every strip call.
 */

import type { FastifyInstance, FastifyRequest } from 'fastify';
import { randomUUID } from 'node:crypto';
import { deepCanonicalStringify, sha256Hex } from '../lib/canonical_json.js';
import {
  sendOk,
  sendCreated,
  sendNotFound,
  sendBadRequest,
} from '@arc/shared/utils/response';
import { requireCapability } from '@arc/shared/auth/guard';
import { CAPABILITIES } from '@arc/shared/auth/capabilities';
import { appendOpsLedgerEvent } from '../lib/opsLedger.js';
import { approveCpc, archiveCpc } from '../efos/cpc/cpc_approval.js';
import type {
  ColorTransformInputsV1,
  CpcFunctionalPayloadV1,
  RenderingIntent,
} from '../efos/cmm/types.js';

// ── Helpers ────────────────────────────────────────────────────────────────

function actorId(request: FastifyRequest): string {
  return (request as any).actor?.person_id ?? 'system';
}

function nowIso(): string {
  return new Date().toISOString();
}

// ── Route handler ──────────────────────────────────────────────────────────

export default async function efosCpcRoutes(fastify: FastifyInstance) {
  const db = (fastify as any).db;

  // ────────────────────────────────────────────────────────────────────
  // GET /efos/color/pipelines  — list CPCs
  // ────────────────────────────────────────────────────────────────────
  fastify.get(
    '/efos/color/pipelines',
    { preHandler: [requireCapability(CAPABILITIES.EFOS_COLOR_PIPELINE_READ)] },
    async (request, reply) => {
      const q = request.query as Record<string, string>;
      const status = q.status ?? '';

      const WHERE =
        status === 'staged'   ? `WHERE status = 'staged'` :
        status === 'approved' ? `WHERE status = 'approved'` :
        status === 'archived' ? `WHERE status = 'archived'` :
        `WHERE status IN ('staged', 'approved')`;

      const rows = db.prepare(`
        SELECT cpc_id, status, name, description,
               cpc_sha256,
               source_profile_sha256, device_profile_sha256, device_link_profile_sha256,
               channelset_id, channelset_sha256,
               screening_preset_id, screening_preset_sha256,
               intent, bpc, adaptation, transport_profile_id,
               approved_at, approved_by, approval_note, approval_attestation_id,
               created_by, created_at, updated_at
        FROM efos_color_pipeline_configs
        ${WHERE}
        ORDER BY updated_at DESC
        LIMIT 200
      `).all() as any[];

      return sendOk(reply, { pipelines: rows, total: rows.length });
    },
  );

  // ────────────────────────────────────────────────────────────────────
  // POST /efos/color/pipelines  — create CPC (staged)
  // ────────────────────────────────────────────────────────────────────
  fastify.post(
    '/efos/color/pipelines',
    { preHandler: [requireCapability(CAPABILITIES.EFOS_COLOR_PIPELINE_ADMIN)] },
    async (request, reply) => {
      const body = request.body as {
        name:        string;
        description?: string | null;
        transform: {
          source_profile_sha256:         string;
          device_profile_sha256:         string;
          device_link_profile_sha256?:   string | null;
          intent:                        string;
          black_point_compensation:      boolean;
          white_point_adaptation?:       string;
          channelset_ref: {
            channelset_id:    string;
            channelset_sha256: string;
          };
        };
        screening: {
          dither_mode: string;
          params_json?: Record<string, unknown>;
        };
        transport_profile_id?: string | null;
        calibration?: { cal_id?: string } | null;
      };

      if (!body.name?.trim()) {
        return sendBadRequest(reply, 'name is required');
      }
      if (!body.transform?.source_profile_sha256 || !body.transform?.device_profile_sha256) {
        return sendBadRequest(reply, 'transform.source_profile_sha256 and device_profile_sha256 are required');
      }
      if (!body.transform?.channelset_ref?.channelset_id) {
        return sendBadRequest(reply, 'transform.channelset_ref.channelset_id is required');
      }
      if (!body.screening?.dither_mode) {
        return sendBadRequest(reply, 'screening.dither_mode is required');
      }

      const actor = actorId(request);
      const now   = nowIso();

      // Build canonical functional payload (this is what gets hashed)
      const screeningParams = body.screening.params_json ?? {};
      const presetSha256 = sha256Hex(
        deepCanonicalStringify({
          dither_mode: body.screening.dither_mode,
          params_json: screeningParams,
        }),
      );

      const functionalPayload: CpcFunctionalPayloadV1 = {
        schema_version: 1,
        transform: {
          source_profile_sha256:        body.transform.source_profile_sha256,
          device_profile_sha256:        body.transform.device_profile_sha256,
          device_link_profile_sha256:   body.transform.device_link_profile_sha256 ?? null,
          intent:                       body.transform.intent as RenderingIntent,
          black_point_compensation:     Boolean(body.transform.black_point_compensation),
          white_point_adaptation:       (body.transform.white_point_adaptation ?? 'bradford') as 'bradford' | 'cat02' | 'none',
          channelset_ref: {
            channelset_id:    body.transform.channelset_ref.channelset_id,
            channelset_sha256: body.transform.channelset_ref.channelset_sha256,
          },
        },
        screening: {
          preset_id:    `sp_${randomUUID()}`,
          preset_sha256: presetSha256,
          dither_mode:  body.screening.dither_mode as 'error_diffusion' | 'ordered' | 'none',
          params_json:  screeningParams,
        },
        transport_profile_id: body.transport_profile_id ?? null,
        // Optional calibration binding (included in hash — changing it = new CPC)
        calibration: (() => {
          if (!body.calibration?.cal_id) return null;
          // Look up cal_sha256 from the registry (client must not supply the hash)
          const calRow = db.prepare(
            `SELECT cal_sha256 FROM efos_calibration_states WHERE cal_id = ? LIMIT 1`,
          ).get(body.calibration.cal_id) as { cal_sha256: string } | undefined;
          if (!calRow) return null; // will be caught by approval gate
          return { cal_id: body.calibration.cal_id as string, cal_sha256: calRow.cal_sha256 };
        })(),
      };

      const cpc_sha256  = sha256Hex(deepCanonicalStringify(functionalPayload));
      const cpc_json    = deepCanonicalStringify(functionalPayload);
      const cpc_id      = `cpc_${randomUUID()}`;

      // Conflict guard: same functional payload already exists
      const existing = db.prepare(
        `SELECT cpc_id, status FROM efos_color_pipeline_configs WHERE cpc_sha256 = ? LIMIT 1`,
      ).get(cpc_sha256) as { cpc_id: string; status: string } | undefined;

      if (existing) {
        reply.status(409);
        return reply.send({
          ok: false,
          error: {
            code:       'color.cpc_duplicate',
            message:    `A CPC with the same functional payload already exists (${existing.cpc_id}, status=${existing.status}).`,
            cpc_id:     existing.cpc_id,
            cpc_sha256,
          },
        });
      }

      db.transaction(() => {
        db.prepare(`
          INSERT INTO efos_color_pipeline_configs (
            cpc_id, status, name, description,
            cpc_sha256, cpc_json,
            source_profile_sha256, device_profile_sha256, device_link_profile_sha256,
            channelset_id, channelset_sha256,
            screening_preset_id, screening_preset_sha256,
            intent, bpc, adaptation,
            transport_profile_id,
            calibration_json,
            created_by, created_at, updated_at
          ) VALUES (
            ?, 'staged', ?, ?,
            ?, ?,
            ?, ?, ?,
            ?, ?,
            ?, ?,
            ?, ?, ?,
            ?,
            ?,
            ?, ?, ?
          )
        `).run(
          cpc_id,
          body.name.trim(),
          body.description ?? null,
          cpc_sha256,
          cpc_json,
          functionalPayload.transform.source_profile_sha256,
          functionalPayload.transform.device_profile_sha256,
          functionalPayload.transform.device_link_profile_sha256 ?? null,
          functionalPayload.transform.channelset_ref.channelset_id,
          functionalPayload.transform.channelset_ref.channelset_sha256,
          functionalPayload.screening.preset_id,
          functionalPayload.screening.preset_sha256,
          String(functionalPayload.transform.intent),
          functionalPayload.transform.black_point_compensation ? 1 : 0,
          functionalPayload.transform.white_point_adaptation,
          functionalPayload.transport_profile_id,
          functionalPayload.calibration ? JSON.stringify(functionalPayload.calibration) : null,
          actor, now, now,
        );

        db.prepare(`
          INSERT INTO efos_cpc_events
            (event_id, cpc_id, cpc_sha256, event_type, event_json, actor_id, created_at)
          VALUES (?, ?, ?, 'created', ?, ?, ?)
        `).run(
          `ce_${randomUUID()}`,
          cpc_id,
          cpc_sha256,
          JSON.stringify({ created_by: actor }),
          actor,
          now,
        );
      })();

      appendOpsLedgerEvent(db, {
        kind:     'cpc.created',
        ref_type: 'color_pipeline_config',
        ref_id:   cpc_id,
        source:   { endpoint: 'POST /efos/color/pipelines', actor },
      });

      return sendCreated(reply, {
        cpc_id,
        status:     'staged',
        cpc_sha256,
        screening_preset_id:     functionalPayload.screening.preset_id,
        screening_preset_sha256: functionalPayload.screening.preset_sha256,
        created_at: now,
      });
    },
  );

  // ────────────────────────────────────────────────────────────────────
  // GET /efos/color/pipelines/:id  — CPC detail + events
  // ────────────────────────────────────────────────────────────────────
  fastify.get(
    '/efos/color/pipelines/:id',
    { preHandler: [requireCapability(CAPABILITIES.EFOS_COLOR_PIPELINE_READ)] },
    async (request, reply) => {
      const { id } = request.params as { id: string };

      const row = db.prepare(`
        SELECT cpc_id, status, name, description,
               cpc_sha256, cpc_json,
               source_profile_sha256, device_profile_sha256, device_link_profile_sha256,
               channelset_id, channelset_sha256,
               screening_preset_id, screening_preset_sha256,
               intent, bpc, adaptation, transport_profile_id,
               approved_at, approved_by, approval_note, approval_attestation_id,
               created_by, created_at, updated_at
        FROM efos_color_pipeline_configs
        WHERE cpc_id = ?
        LIMIT 1
      `).get(id) as any | undefined;

      if (!row) {
        return sendNotFound(reply, `Color Pipeline Config "${id}" not found`);
      }

      const events = db.prepare(`
        SELECT event_id, event_type, event_json, actor_id, created_at
        FROM efos_cpc_events
        WHERE cpc_id = ?
        ORDER BY created_at DESC
        LIMIT 50
      `).all(id) as any[];

      let functional_payload: CpcFunctionalPayloadV1 | null = null;
      try {
        functional_payload = JSON.parse(row.cpc_json) as CpcFunctionalPayloadV1;
      } catch {
        // non-fatal
      }

      return sendOk(reply, {
        ...row,
        cpc_json: undefined,
        functional_payload,
        events,
      });
    },
  );

  // ────────────────────────────────────────────────────────────────────
  // POST /efos/color/pipelines/:id/approve
  // ────────────────────────────────────────────────────────────────────
  fastify.post(
    '/efos/color/pipelines/:id/approve',
    { preHandler: [requireCapability(CAPABILITIES.EFOS_COLOR_PIPELINE_APPROVE)] },
    async (request, reply) => {
      const { id }  = request.params as { id: string };
      const body    = request.body as { note?: string | null } | undefined;
      const actor   = actorId(request);

      const attestFn = (fastify as any).attestJson as
        | ((args: { kind: string; canonical_json: string; sha256: string }) => string)
        | undefined;

      try {
        const result = await approveCpc(db, {
          cpc_id:   id,
          admin_id: actor,
          note:     body?.note ?? null,
          attestFn,
        });

        appendOpsLedgerEvent(db, {
          kind:     'cpc.approved',
          ref_type: 'color_pipeline_config',
          ref_id:   id,
          source:   { endpoint: 'POST /efos/color/pipelines/:id/approve', actor },
        });

        return sendOk(reply, result);
      } catch (err: any) {
        const code = err.message ?? 'color.cpc_approve_failed';
        if (code === 'color.cpc_not_found') return sendNotFound(reply, `CPC "${id}" not found`);
        reply.status(422);
        return reply.send({ ok: false, error: { code, message: `CPC approval failed: ${code}` } });
      }
    },
  );

  // ────────────────────────────────────────────────────────────────────
  // POST /efos/color/pipelines/:id/archive
  // ────────────────────────────────────────────────────────────────────
  fastify.post(
    '/efos/color/pipelines/:id/archive',
    { preHandler: [requireCapability(CAPABILITIES.EFOS_COLOR_PIPELINE_ADMIN)] },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const body   = request.body as { note?: string | null } | undefined;
      const actor  = actorId(request);

      try {
        archiveCpc(db, id, actor, body?.note ?? null);

        appendOpsLedgerEvent(db, {
          kind:     'cpc.archived',
          ref_type: 'color_pipeline_config',
          ref_id:   id,
          source:   { endpoint: 'POST /efos/color/pipelines/:id/archive', actor },
        });

        return sendOk(reply, { ok: true, cpc_id: id, status: 'archived' });
      } catch (err: any) {
        const code = err.message ?? 'color.cpc_archive_failed';
        if (code === 'color.cpc_not_found') return sendNotFound(reply, `CPC "${id}" not found`);
        reply.status(422);
        return reply.send({ ok: false, error: { code, message: `CPC archive failed: ${code}` } });
      }
    },
  );

  // ────────────────────────────────────────────────────────────────────
  // POST /efos/color/pipelines/:id/jobs  — CPC-based job creation
  //
  //  This is the operator-grade job creation path.
  //  The client selects a single approved CPC ID; the server expands
  //  it into a fully-qualified, immutable ColorTransformInputsV1 snapshot:
  //
  //    CPC row → load dependency rows (profiles + channelset)
  //            → build ColorTransformInputsV1 with cpc_ref block
  //            → hash → transform_spec_sha256
  //            → insert efos_print_jobs with cpc_id + cpc_sha256
  //
  //  Gates:
  //    ① CPC exists and status = 'approved'
  //    ② CPC has approved_at + approved_by metadata
  //    ③ source ICC profile is approved
  //    ④ device ICC profile is approved
  //    ⑤ ChannelSet is approved
  //    ⑥ CPC JSON parses and channelset_json parses
  //
  //  Error codes:
  //    color.cpc_not_found
  //    color.cpc_not_approved
  //    color.cpc_approval_missing
  //    color.cpc_source_profile_not_found / not_approved
  //    color.cpc_device_profile_not_found / not_approved
  //    color.cpc_channelset_not_found / not_approved
  // ────────────────────────────────────────────────────────────────────
  fastify.post(
    '/efos/color/pipelines/:id/jobs',
    { preHandler: [requireCapability(CAPABILITIES.EFOS_RIP_JOBS_CREATE)] },
    async (request, reply) => {
      const { id: cpc_id } = request.params as { id: string };
      const body = request.body as {
        input: {
          asset_id?:              string | null;
          input_sha256?:          string | null;
          source_profile_hint?:   string | null;
        };
        title?:                   string | null;
        transport_profile_id?:    string | null;
        copies?:                  number;
      };
      const actor = actorId(request);

      // ── ① Load + gate CPC ─────────────────────────────────────────
      const cpcRow = db.prepare(`
        SELECT cpc_id, status, cpc_sha256, cpc_json,
               source_profile_sha256, device_profile_sha256, device_link_profile_sha256,
               channelset_id, channelset_sha256,
               screening_preset_id, screening_preset_sha256,
               intent, bpc, adaptation,
               calibration_json,
               approved_at, approved_by, approval_attestation_id
        FROM efos_color_pipeline_configs
        WHERE cpc_id = ?
        LIMIT 1
      `).get(cpc_id) as {
        cpc_id:                      string;
        status:                      string;
        cpc_sha256:                  string;
        cpc_json:                    string;
        source_profile_sha256:       string;
        device_profile_sha256:       string;
        device_link_profile_sha256:  string | null;
        channelset_id:               string;
        channelset_sha256:           string;
        screening_preset_id:         string;
        screening_preset_sha256:     string;
        intent:                      string;
        bpc:                         number;
        adaptation:                  string;
        calibration_json:            string | null;
        approved_at:                 string | null;
        approved_by:                 string | null;
        approval_attestation_id:     string | null;
      } | undefined;

      if (!cpcRow) {
        return sendNotFound(reply, `Color Pipeline Config "${cpc_id}" not found`);
      }
      if (cpcRow.status !== 'approved') {
        reply.status(422);
        return reply.send({
          ok: false,
          error: {
            code:    'color.cpc_not_approved',
            message: `CPC "${cpc_id}" has status="${cpcRow.status}". Only approved CPCs may be used for job creation.`,
          },
        });
      }
      if (!cpcRow.approved_at || !cpcRow.approved_by) {
        reply.status(422);
        return reply.send({
          ok: false,
          error: {
            code:    'color.cpc_approval_missing',
            message: `CPC "${cpc_id}" is marked approved but is missing approval metadata. Contact an admin to re-approve.`,
          },
        });
      }

      // ── ② Parse CPC functional payload ───────────────────────────
      let cpcPayload: CpcFunctionalPayloadV1;
      try {
        cpcPayload = JSON.parse(cpcRow.cpc_json) as CpcFunctionalPayloadV1;
      } catch {
        reply.status(500);
        return reply.send({
          ok: false,
          error: { code: 'color.cpc_json_invalid', message: 'Stored CPC JSON is invalid.' },
        });
      }

      // ── ③ Source ICC profile ─────────────────────────────────────
      const srcProfile = db.prepare(`
        SELECT profile_id, profile_sha256, approval_status, label
        FROM efos_icc_profiles
        WHERE profile_sha256 = ?
        LIMIT 1
      `).get(cpcRow.source_profile_sha256) as {
        profile_id: string;
        profile_sha256: string;
        approval_status: string;
        label: string;
      } | undefined;

      if (!srcProfile) {
        reply.status(422);
        return reply.send({
          ok: false,
          error: {
            code:    'color.cpc_source_profile_not_found',
            message: `Source ICC profile sha256="${cpcRow.source_profile_sha256.slice(0, 16)}…" referenced by CPC not found.`,
          },
        });
      }
      if (srcProfile.approval_status !== 'approved') {
        reply.status(422);
        return reply.send({
          ok: false,
          error: {
            code:    'color.cpc_source_profile_not_approved',
            message: `Source ICC profile "${srcProfile.profile_id}" has approval_status="${srcProfile.approval_status}".`,
          },
        });
      }

      // ── ④ Device ICC profile ─────────────────────────────────────
      const devProfile = db.prepare(`
        SELECT profile_id, profile_sha256, approval_status, label
        FROM efos_icc_profiles
        WHERE profile_sha256 = ?
        LIMIT 1
      `).get(cpcRow.device_profile_sha256) as {
        profile_id: string;
        profile_sha256: string;
        approval_status: string;
        label: string;
      } | undefined;

      if (!devProfile) {
        reply.status(422);
        return reply.send({
          ok: false,
          error: {
            code:    'color.cpc_device_profile_not_found',
            message: `Device ICC profile sha256="${cpcRow.device_profile_sha256.slice(0, 16)}…" referenced by CPC not found.`,
          },
        });
      }
      if (devProfile.approval_status !== 'approved') {
        reply.status(422);
        return reply.send({
          ok: false,
          error: {
            code:    'color.cpc_device_profile_not_approved',
            message: `Device ICC profile "${devProfile.profile_id}" has approval_status="${devProfile.approval_status}".`,
          },
        });
      }

      // ── ⑤ ChannelSet ─────────────────────────────────────────────
      const csRow = db.prepare(`
        SELECT channelset_id, status, channelset_sha256, channelset_json,
               approved_at, approved_by, approval_attestation_id
        FROM efos_channelsets
        WHERE channelset_id = ?
        LIMIT 1
      `).get(cpcRow.channelset_id) as {
        channelset_id:           string;
        status:                  string;
        channelset_sha256:       string;
        channelset_json:         string;
        approved_at:             string | null;
        approved_by:             string | null;
        approval_attestation_id: string | null;
      } | undefined;

      if (!csRow) {
        reply.status(422);
        return reply.send({
          ok: false,
          error: {
            code:    'color.cpc_channelset_not_found',
            message: `ChannelSet "${cpcRow.channelset_id}" referenced by CPC not found.`,
          },
        });
      }
      if (csRow.status !== 'approved') {
        reply.status(422);
        return reply.send({
          ok: false,
          error: {
            code:    'color.cpc_channelset_not_approved',
            message: `ChannelSet "${cpcRow.channelset_id}" has status="${csRow.status}". It must be approved before this CPC can be used.`,
          },
        });
      }

      // ── ⑥ Derive channel keys from ChannelSet ───────────────────
      let channelsetParsed: { ordered_channels?: string[] };
      try {
        channelsetParsed = JSON.parse(csRow.channelset_json) as { ordered_channels?: string[] };
      } catch {
        reply.status(500);
        return reply.send({
          ok: false,
          error: { code: 'color.cpc_channelset_json_invalid', message: 'Stored channelset_json is invalid.' },
        });
      }

      const channel_keys: string[] = channelsetParsed.ordered_channels ?? [];
      const out_channels = channel_keys.length;
      if (out_channels < 1) {
        reply.status(422);
        return reply.send({
          ok: false,
          error: { code: 'color.cpc_channelset_empty', message: 'ChannelSet has no ordered_channels.' },
        });
      }

      // ── ⑧ Calibration binding (optional, policy-gated) ──────────────────────
      //    If the CPC references a calibration, load its row and snapshot
      //    the approval metadata into calibration_ref.  If the calibration is
      //    not approved, reject immediately.
      type CalRefForSnapshot = NonNullable<ColorTransformInputsV1['calibration_ref']>;
      let calibrationRef: CalRefForSnapshot | null = null;
      let calIdForJob:    string | null = null;
      let calShaForJob:   string | null = null;

      if (cpcRow.calibration_json) {
        let calBinding: { cal_id: string; cal_sha256: string } | null = null;
        try {
          calBinding = JSON.parse(cpcRow.calibration_json) as { cal_id: string; cal_sha256: string };
        } catch { /* ignore */ }

        if (calBinding?.cal_id) {
          const calRow = db.prepare(`
            SELECT cal_id, status, cal_sha256,
                   printer_id, media_id,
                   approved_at, approved_by, approval_attestation_id
            FROM efos_calibration_states
            WHERE cal_id = ?
            LIMIT 1
          `).get(calBinding.cal_id) as {
            cal_id:                  string;
            status:                  string;
            cal_sha256:              string;
            printer_id:              string;
            media_id:                string;
            approved_at:             string | null;
            approved_by:             string | null;
            approval_attestation_id: string | null;
          } | undefined;

          if (!calRow) {
            reply.status(422);
            return reply.send({
              ok: false,
              error: {
                code:    'color.cpc_calibration_not_found',
                message: `CalibrationState "${calBinding.cal_id}" referenced by CPC not found.`,
              },
            });
          }
          if (calRow.status !== 'approved') {
            reply.status(422);
            return reply.send({
              ok: false,
              error: {
                code:    'color.cpc_calibration_not_approved',
                message: `CalibrationState "${calRow.cal_id}" has status="${calRow.status}". It must be approved before this CPC can be used.`,
              },
            });
          }
          // Verify cal_sha256 hasn’t drifted from what was stored at CPC creation
          if (calRow.cal_sha256 !== calBinding.cal_sha256) {
            reply.status(500);
            return reply.send({
              ok: false,
              error: {
                code:    'color.cpc_calibration_sha256_drift',
                message: `CalibrationState cal_sha256 has drifted from CPC binding. Contact an admin.`,
              },
            });
          }

          calibrationRef = {
            cal_id:                  calRow.cal_id,
            cal_sha256:              calRow.cal_sha256,
            approved_at:             calRow.approved_at!,
            approved_by:             calRow.approved_by!,
            approval_attestation_id: calRow.approval_attestation_id ?? null,
            printer_id:              calRow.printer_id,
            media_id:                calRow.media_id,
          };
          calIdForJob  = calRow.cal_id;
          calShaForJob = calRow.cal_sha256;
        }
      }

      // ── Build server-authoritative ColorTransformInputsV1 snapshot ─
      //    This is the immutable, hashed record that the worker uses.
      //    cpc_ref pins the CPC governance metadata for forensic traceability.
      const color_transform_inputs: ColorTransformInputsV1 = {
        schema_version:             1,
        source_profile_sha256:      cpcRow.source_profile_sha256,
        device_profile_sha256:      cpcRow.device_profile_sha256,
        device_link_profile_sha256: cpcRow.device_link_profile_sha256 ?? null,
        intent:                     cpcRow.intent as ColorTransformInputsV1['intent'],
        black_point_compensation:   Boolean(cpcRow.bpc),
        white_point_adaptation:     cpcRow.adaptation as 'bradford' | 'cat02' | 'none',
        channelset_ref: {
          channelset_id:           csRow.channelset_id,
          channelset_sha256:       csRow.channelset_sha256,
          approved_at:             csRow.approved_at!,
          approved_by:             csRow.approved_by!,
          approval_attestation_id: csRow.approval_attestation_id ?? null,
        },
        out_channels,
        channel_keys,
        cpc_ref: {
          cpc_id:                  cpcRow.cpc_id,
          cpc_sha256:              cpcRow.cpc_sha256,
          approved_at:             cpcRow.approved_at!,
          approved_by:             cpcRow.approved_by!,
          approval_attestation_id: cpcRow.approval_attestation_id ?? null,
          screening_preset_sha256: cpcRow.screening_preset_sha256,
        },
        calibration_ref: calibrationRef,
      };

      const color_transform_inputs_json = deepCanonicalStringify(color_transform_inputs);
      const transform_spec_sha256       = sha256Hex(color_transform_inputs_json);

      // ── Insert job row ─────────────────────────────────────────────
      const jobId      = `pj_${randomUUID()}`;
      const now        = nowIso();
      const inputSha   = body.input?.input_sha256 ?? sha256Hex(`cpc-job:${jobId}`);
      const jobTitle   = body.title ?? `CPC job: ${cpcRow.cpc_id.slice(0, 12)} @ ${now}`;

      db.prepare(`
        INSERT INTO efos_print_jobs (
          job_id, input_sha256, job_spec_hash,
          dpi_x, dpi_y, width_px, height_px,
          screening_version, engine_build_id,
          policy_hash, status,
          title, input_asset_id,
          channelset_id, channelset_sha256,
          transform_spec_sha256, color_transform_inputs_json,
          out_channels, channel_keys_json,
          cpc_id, cpc_sha256,
          cal_id, cal_sha256,
          created_by, created_at, updated_at
        ) VALUES (
          ?, ?, ?,
          600, 600, 1, 1,
          ?, 'cpc_expansion',
          '', 'queued',
          ?, ?,
          ?, ?,
          ?, ?,
          ?, ?,
          ?, ?,
          ?, ?,
          ?, ?, ?
        )
      `).run(
        jobId,
        inputSha,
        cpcRow.cpc_sha256,
        `${cpcPayload.screening.dither_mode}:${cpcPayload.screening.preset_sha256.slice(0, 8)}`,
        jobTitle,
        body.input?.asset_id ?? null,
        cpcRow.channelset_id,
        cpcRow.channelset_sha256,
        transform_spec_sha256,
        color_transform_inputs_json,
        out_channels,
        JSON.stringify(channel_keys),
        cpcRow.cpc_id,
        cpcRow.cpc_sha256,
        calIdForJob,
        calShaForJob,
        actor, now, now,
      );

      appendOpsLedgerEvent(db, {
        kind:     'print_job.created',
        ref_type: 'print_job',
        ref_id:   jobId,
        source:   { endpoint: 'POST /efos/color/pipelines/:id/jobs', actor },
      });

      return sendCreated(reply, {
        job_id:                   jobId,
        cpc_id:                   cpcRow.cpc_id,
        cpc_sha256:               cpcRow.cpc_sha256,
        transform_spec_sha256,
        out_channels,
        channel_keys,
        screening_preset_sha256:  cpcRow.screening_preset_sha256,
        status:                   'queued',
        created_at:               now,
      });
    },
  );
}
