/**
 * EFOS Aqueous & Solvent Print Jobs v1 — Sealed Execution Routes
 *
 * These routes serve the AQUEOUS (AQ) and SOLVENT (SOL) print lanes only.
 * NOT for sublimation — see sublimation routes for dye-sub workflows.
 *
 *   GET  /efos/color/policies/active           — active policy + parsed fields
 *   GET  /efos/color/icc/profiles/approved     — approved ICC profiles (filterable)
 *   POST /efos/print/jobs                      — create job with 8-gate enforcement
 *   GET  /efos/print/jobs                      — list jobs
 *   GET  /efos/print/jobs/:job_id              — job detail
 *
 * A print job cannot exist without:
 *   • An explicit, policy-bound, sha-locked TransformSpec v1
 *   • An approved dest ICC profile whose sha matches the plan
 *   • The policy SHA matching the active policy SHA (no silent drift)
 *   • A deterministic screening seed
 */

import type { FastifyInstance, FastifyRequest } from 'fastify';
import { randomUUID } from 'node:crypto';
import { canonicalStringify, deepCanonicalStringify, sha256Hex } from '../lib/canonical_json.js';
import {
  sendOk,
  sendCreated,
  sendNotFound,
  sendBadRequest,
  sendForbidden,
} from '@arc/shared/utils/response';
import { requireCapability } from '@arc/shared/auth/guard';
import { CAPABILITIES } from '@arc/shared/auth/capabilities';
import { appendOpsLedgerEvent } from '../lib/opsLedger.js';
import {
  validateCreatePrintJobV1,
} from '../schemas/efosTransformSpecV1.js';
import type { ColorTransformInputsV1 } from '../efos/cmm/types.js';

// ── Helpers ────────────────────────────────────────────────────────────────

function actorId(request: FastifyRequest): string {
  return (request as any).actor?.person_id ?? 'system';
}

function nowIso(): string {
  return new Date().toISOString();
}

// Maps TransformSpec v1 intent → DB canonical long form (CHECK constraint)
// Accepts both legacy short names and new full-form names (v1.1+)
const INTENT_DB_LONG: Record<string, string> = {
  // Legacy short names
  relative:               'relative_colorimetric',
  absolute:               'absolute_colorimetric',
  perceptual:             'perceptual',
  saturation:             'saturation',
  // Full names (new schema)
  relative_colorimetric:  'relative_colorimetric',
  absolute_colorimetric:  'absolute_colorimetric',
};

// Maps TransformSpec v1 named source space → DB canonical label
const SPACE_DB_LABEL: Record<string, string> = {
  srgb:           'sRGB',
  adobe_rgb_1998: 'AdobeRGB1998',
  prophoto_rgb:   'ProPhotoRGB',
};

// ── Policy enforcement ─────────────────────────────────────────────────────

interface PolicyViolation {
  code: string;
  message: string;
}

function policyEnforce(policy: any, ts: any): PolicyViolation | null {
  // ① Policy id match
  if (ts.policy_ref.policy_id !== policy.policy_id) {
    return {
      code:    'policy_id_mismatch',
      message: `TransformSpec policy_ref.policy_id (${ts.policy_ref.policy_id}) does not match active policy (${policy.policy_id})`,
    };
  }

  // ② Policy SHA match (no silent drift)
  if (ts.policy_ref.policy_sha256 !== policy.policy_hash) {
    return {
      code:    'policy_sha_mismatch',
      message: 'TransformSpec policy_ref.policy_sha256 does not match the active policy sha. Re-obtain the policy and re-seal your spec.',
    };
  }

  // ③ Source space — named path
  const src = ts.color.source_profile;
  if (src.kind === 'named') {
    const dbLabel  = SPACE_DB_LABEL[src.named] ?? src.named;
    const allowed: string[] = JSON.parse(policy.allowed_source_spaces_json ?? '[]');
    if (!allowed.includes(dbLabel)) {
      return {
        code:    'source_space_not_allowed',
        message: `Source space "${src.named}" (${dbLabel}) is not in the policy's allowed_source_spaces: [${allowed.join(', ')}]`,
      };
    }
  } else {
    // embedded path — policy must permit untagged/embedded source
    if (!policy.allow_untagged_source) {
      return {
        code:    'untagged_not_allowed',
        message: 'The active policy does not permit embedded/untagged source profiles.',
      };
    }
    if (!src.embedded_icc_sha256) {
      return {
        code:    'embedded_sha_missing',
        message: 'source_profile.kind is "embedded" but embedded_icc_sha256 is absent.',
      };
    }
  }

  // ④ Rendering intent — saturation special gate
  const intent = ts.color.intent;
  if (intent === 'saturation') {
    if (!policy.allow_saturation_intent) {
      return {
        code:    'saturation_intent_not_allowed',
        message: 'The active policy does not permit the saturation rendering intent.',
      };
    }
  } else {
    const dbIntent   = INTENT_DB_LONG[intent] ?? intent;
    const allowedInt: string[] = JSON.parse(policy.allowed_intents_json ?? '[]');
    if (!allowedInt.includes(dbIntent)) {
      return {
        code:    'intent_not_allowed',
        message: `Rendering intent "${intent}" (${dbIntent}) is not in the policy's allowed_intents: [${allowedInt.join(', ')}]`,
      };
    }
  }

  // ⑤ BPC check — if policy default_bpc = 1, only allow bpc = true (advisory)
  // (Policy can restrict but not force BPC off; this is a soft advisory check)
  if (policy.default_bpc === 1 && ts.color.black_point_compensation === false) {
    // Allow with a note — BPC mismatch is advisory, not a hard block.
    // If you want a hard block, return violation here.
  }

  return null;
}

// ── Route plugin ───────────────────────────────────────────────────────────

export default async function efosPrintJobsRoutes(fastify: FastifyInstance) {
  const db = (fastify as any).db;

  // ────────────────────────────────────────────────────────────────────────
  // GET /efos/color/policies/active
  //   Returns the single active color policy with pre-parsed arrays so the
  //   UI can drive dropdown filtering.
  // ────────────────────────────────────────────────────────────────────────
  fastify.get(
    '/efos/color/policies/active',
    { preHandler: [requireCapability(CAPABILITIES.EFOS_COLOR_POLICY_READ)] },
    async (request, reply) => {
      const row = db.prepare(`
        SELECT policy_id, label, policy_hash, status,
               allowed_source_spaces_json, allowed_intents_json,
               allow_saturation_intent, allow_untagged_source,
               default_intent, default_bpc,
               activated_at, created_at
        FROM efos_color_policies
        WHERE status = 'active'
        ORDER BY activated_at DESC
        LIMIT 1
      `).get() as any | undefined;

      if (!row) {
        return sendNotFound(reply, 'No active color policy found');
      }

      return sendOk(reply, {
        policy_id:              row.policy_id,
        label:                  row.label ?? '',
        policy_hash:            row.policy_hash,
        status:                 row.status,
        allowed_source_spaces:  safeParseJson<string[]>(row.allowed_source_spaces_json, []),
        allowed_intents:        safeParseJson<string[]>(row.allowed_intents_json, []),
        allow_saturation_intent: Boolean(row.allow_saturation_intent),
        allow_untagged_source:   Boolean(row.allow_untagged_source),
        default_intent:         row.default_intent ?? null,
        default_bpc:            Boolean(row.default_bpc),
        activated_at:           row.activated_at ?? null,
        created_at:             row.created_at,
      });
    },
  );

  // ────────────────────────────────────────────────────────────────────────
  // GET /efos/color/icc/profiles/approved
  //   Query params: printer_family, media_sku, mode_key (all optional filters)
  // ────────────────────────────────────────────────────────────────────────
  fastify.get(
    '/efos/color/icc/profiles/approved',
    { preHandler: [requireCapability(CAPABILITIES.EFOS_ICC_REGISTRY_READ)] },
    async (request, reply) => {
      const q = request.query as Record<string, string>;

      let sql = `
        SELECT profile_id    AS icc_profile_id,
               label         AS name,
               profile_sha256 AS icc_sha256,
               printer_family,
               media_sku,
               mode_key,
               ink_set,
               approval_status,
               approved_at
        FROM efos_icc_profiles
        WHERE approval_status = 'approved'
      `;
      const params: string[] = [];

      if (q.printer_family) {
        sql += ` AND printer_family = ?`;
        params.push(q.printer_family);
      }
      if (q.media_sku) {
        sql += ` AND media_sku = ?`;
        params.push(q.media_sku);
      }
      if (q.mode_key) {
        sql += ` AND mode_key = ?`;
        params.push(q.mode_key);
      }

      sql += ` ORDER BY label ASC`;

      const rows = db.prepare(sql).all(...params) as any[];

      return sendOk(reply, { profiles: rows, total: rows.length });
    },
  );

  // ────────────────────────────────────────────────────────────────────────
  // POST /efos/print/jobs
  //   Creates a print job with full 9-gate enforcement:
  //     1  Schema validation (Ajv)
  //     2  Active policy lookup
  //     3  Policy id + SHA binding check
  //     4  Source space check
  //     5  Rendering intent check
  //     6  Dest ICC approval check
  //     7  Dest ICC SHA match
  //     8  Canonical v1 hash + TransformSpec dedup + snapshot + ledger event
  //     9  ChannelSet ref validation (id + sha + active status)
  // ────────────────────────────────────────────────────────────────────────
  fastify.post(
    '/efos/print/jobs',
    { preHandler: [requireCapability(CAPABILITIES.EFOS_PRINT_JOB_CREATE)] },
    async (request, reply) => {
      const body = request.body as any;

      // ① Schema validation
      if (!validateCreatePrintJobV1(body)) {
        return sendBadRequest(
          reply,
          'Invalid CreatePrintJobV1 payload',
          validateCreatePrintJobV1.errors,
        );
      }

      const ts    = body.transform_spec;
      const actor = actorId(request);

      // ② Fetch active policy
      const policy = db.prepare(`
        SELECT policy_id, label, policy_hash,
               allowed_source_spaces_json, allowed_intents_json,
               allow_saturation_intent, allow_untagged_source,
               default_intent, default_bpc
        FROM efos_color_policies
        WHERE status = 'active'
        ORDER BY activated_at DESC
        LIMIT 1
      `).get() as any | undefined;

      if (!policy) {
        return sendForbidden(reply, 'No active color policy. Cannot create print jobs without an active policy.');
      }

      // ③–⑤ Policy enforcement (id, SHA, source space, intent)
      const violation = policyEnforce(policy, ts);
      if (violation) {
        reply.status(422);
        return reply.send({ ok: false, error: { code: `color.${violation.code}`, message: violation.message } });
      }

      // ⑥ Dest ICC profile — must exist and be approved
      const destProfileId = ts.color.dest_profile.icc_profile_id;
      const iccRow = db.prepare(`
        SELECT profile_id, profile_sha256, approval_status, label
        FROM efos_icc_profiles
        WHERE profile_id = ?
      `).get(destProfileId) as any | undefined;

      if (!iccRow) {
        return sendNotFound(reply, `Dest ICC profile "${destProfileId}" not found`);
      }
      if (iccRow.approval_status !== 'approved') {
        reply.status(422);
        return reply.send({
          ok: false,
          error: {
            code:    'color.dest_icc_not_approved',
            message: `Dest ICC profile "${destProfileId}" has approval_status="${iccRow.approval_status}". Only approved profiles may be used.`,
          },
        });
      }

      // ⑦ Dest ICC SHA match
      if (iccRow.profile_sha256 !== ts.color.dest_profile.icc_sha256) {
        reply.status(422);
        return reply.send({
          ok: false,
          error: {
            code:    'color.dest_icc_sha_mismatch',
            message: `Dest ICC icc_sha256 in your TransformSpec (${ts.color.dest_profile.icc_sha256.slice(0, 16)}…) does not match the stored profile_sha256 (${iccRow.profile_sha256.slice(0, 16)}…).`,
          },
        });
      }

      // ⑨ ChannelSet ref — now carried inside ts.color.channelset_ref
      //    Validates: exists, active, sha match; derives out_channels + channel_keys;
      //    builds server-authoritative color_transform_inputs snapshot.
      const csRef = ts.color.channelset_ref as { channelset_id: string; channelset_sha256: string };

      const csRow = db.prepare(`
        SELECT channelset_id, status, channelset_sha256, channelset_json,
               approved_at, approved_by, approval_attestation_id
        FROM efos_channelsets
        WHERE channelset_id = ?
      `).get(csRef.channelset_id) as {
        channelset_id:           string;
        status:                  string;
        channelset_sha256:       string;
        channelset_json:         string;
        approved_at:             string | null;
        approved_by:             string | null;
        approval_attestation_id: string | null;
      } | undefined;

      if (!csRow) {
        return sendNotFound(reply, `ChannelSet "${csRef.channelset_id}" not found`);
      }
      if (csRow.status !== 'approved') {
        reply.status(422);
        return reply.send({
          ok: false,
          error: {
            code:    'channelset.not_approved',
            message: `ChannelSet "${csRef.channelset_id}" has status="${csRow.status}". ` +
                     `Only approved channelsets may be referenced in new jobs. ` +
                     `An admin must approve the channelset before it can be used in production.`,
          },
        });
      }
      if (!csRow.approved_at || !csRow.approved_by) {
        reply.status(422);
        return reply.send({
          ok: false,
          error: {
            code:    'channelset.approval_missing',
            message: `ChannelSet "${csRef.channelset_id}" is marked approved but is missing approval metadata. ` +
                     `Contact an admin to re-approve the channelset.`,
          },
        });
      }
      if (csRow.channelset_sha256 !== csRef.channelset_sha256) {
        reply.status(422);
        return reply.send({
          ok: false,
          error: {
            code:    'channelset.sha_mismatch',
            message: `channelset_ref.channelset_sha256 (${csRef.channelset_sha256.slice(0, 16)}…) does not match stored sha256 (${csRow.channelset_sha256.slice(0, 16)}…). Re-fetch the channelset and re-seal your request.`,
          },
        });
      }

      // Derive out_channels + channel_keys from channelset row (never trust client)
      let channelsetParsed: { ordered_channels?: string[] };
      try {
        channelsetParsed = JSON.parse(csRow.channelset_json) as { ordered_channels?: string[] };
      } catch {
        reply.status(500);
        return reply.send({ ok: false, error: { code: 'channelset.json_invalid', message: 'Stored channelset_json is not valid JSON.' } });
      }
      const channel_keys: string[] = channelsetParsed.ordered_channels ?? [];
      const out_channels = channel_keys.length;
      if (out_channels < 1) {
        reply.status(422);
        return reply.send({ ok: false, error: { code: 'channelset.empty', message: 'ChannelSet has no ordered_channels.' } });
      }

      const v1sha = sha256Hex(canonicalStringify(ts));

      // Derive source_profile_sha256 for the transform spec row
      const srcSha =
        ts.color.source_profile.kind === 'named'
          ? sha256Hex(`named:${ts.color.source_profile.named}`)
          : ts.color.source_profile.embedded_icc_sha256!;

      const dbIntent = INTENT_DB_LONG[ts.color.intent] ?? ts.color.intent;

      // Build server-authoritative color transform inputs (the CMM snapshot)
      const color_transform_inputs: ColorTransformInputsV1 = {
        schema_version:             1,
        source_profile_sha256:      srcSha,
        device_profile_sha256:      iccRow.profile_sha256,
        device_link_profile_sha256: (ts.color.device_link_profile_sha256 as string | null | undefined) ?? null,
        intent:                     dbIntent as ColorTransformInputsV1['intent'],
        black_point_compensation:   Boolean(ts.color.black_point_compensation),
        white_point_adaptation:     (ts.color.white_point_adaptation ?? 'bradford') as 'bradford' | 'cat02' | 'none',
        channelset_ref: {
          channelset_id:           csRef.channelset_id,
          channelset_sha256:       csRef.channelset_sha256,
          approved_at:             csRow.approved_at!,
          approved_by:             csRow.approved_by!,
          approval_attestation_id: csRow.approval_attestation_id ?? null,
        },
        out_channels,
        channel_keys,
      };

      // transform_spec_sha256 = the worker cache key + immutability anchor
      const color_transform_inputs_json = deepCanonicalStringify(color_transform_inputs);
      const transform_spec_sha256       = sha256Hex(color_transform_inputs_json);

      // Dedup: reuse existing TransformSpec row if already snapshotted
      let existingSpec = db.prepare(`
        SELECT spec_id FROM efos_transform_specs
        WHERE transform_spec_v1_sha256 = ?
      `).get(v1sha) as { spec_id: string } | undefined;

      let specId: string;

      const insertSpec = db.transaction(() => {
        if (existingSpec) {
          specId = existingSpec.spec_id;
          return;
        }

        specId = `ts_${randomUUID()}`;
        const now = nowIso();
        const specLabel = `v1:${ts.color.use_case}:${v1sha.slice(0, 8)}`;

        db.prepare(`
          INSERT INTO efos_transform_specs (
            spec_id, label, version,
            source_profile_sha256, dest_profile_id, dest_profile_sha256,
            intent, bpc, cmm_engine, cmm_engine_version,
            dither_mode, dither_seed,
            policy_id, spec_hash,
            transform_spec_v1_json, transform_spec_v1_sha256,
            policy_sha256, source_profile_key, use_case,
            engine_rip, engine_rip_version,
            status, created_by, created_at, updated_at
          ) VALUES (
            ?, ?, 1,
            ?, ?, ?,
            ?, ?, 'efos_cmm', ?,
            ?, ?,
            ?, ?,
            ?, ?,
            ?, ?, ?,
            ?, ?,
            'active', ?, ?, ?
          )
        `).run(
          specId, specLabel,
          srcSha, destProfileId, iccRow.profile_sha256,
          dbIntent, ts.color.black_point_compensation ? 1 : 0, ts.engine.cmm_version,
          ts.screening.mode, ts.screening.seed,
          ts.policy_ref.policy_id, v1sha,
          JSON.stringify(ts), v1sha,
          ts.policy_ref.policy_sha256,
          ts.color.source_profile.kind === 'named' ? ts.color.source_profile.named : 'embedded',
          ts.color.use_case,
          ts.engine.rip_engine, ts.engine.rip_version,
          actor, now, now,
        );
      });

      insertSpec();

      // Create the print job row
      const jobId  = `pj_${randomUUID()}`;
      const now    = nowIso();
      const screeningVersion = `${ts.screening.mode}:${ts.screening.seed}`;

      db.prepare(`
        INSERT INTO efos_print_jobs (
          job_id, input_sha256, job_spec_hash,
          dpi_x, dpi_y, width_px, height_px,
          screening_version, engine_build_id,
          policy_hash, status,
          title, input_asset_id,
          printer_family, media_sku, mode_key,
          dest_icc_profile_id, transform_spec_v1_sha256,
          channelset_id, channelset_sha256,
          transform_spec_sha256, color_transform_inputs_json,
          out_channels, channel_keys_json,
          created_by, created_at, updated_at
        ) VALUES (
          ?, ?, ?,
          600, 600, 1, 1,
          ?, ?,
          ?, 'queued',
          ?, ?,
          ?, ?, ?,
          ?, ?,
          ?, ?,
          ?, ?,
          ?, ?,
          ?, ?, ?
        )
      `).run(
        jobId, body.input.input_sha256, v1sha,
        screeningVersion, ts.engine.rip_version,
        policy.policy_hash,
        body.title, body.input.asset_id,
        body.output.printer_family, body.output.media_sku, body.output.mode_key,
        destProfileId, v1sha,
        csRef.channelset_id, csRef.channelset_sha256,
        transform_spec_sha256, color_transform_inputs_json,
        out_channels, JSON.stringify(channel_keys),
        actor, now, now,
      );

      // Ops ledger event
      appendOpsLedgerEvent(db, {
        kind:     'print_job.created',
        ref_type: 'print_job',
        ref_id:   jobId,
        source: {
          endpoint: 'POST /efos/print/jobs',
          actor,
        },
      });

      return sendCreated(reply, {
        job_id:                   jobId,
        spec_id:                  specId!,
        transform_spec_v1_sha256: v1sha,
        transform_spec_sha256,
        out_channels,
        channel_keys,
        status:                   'queued',
        created_at:               now,
      });
    },
  );

  // ────────────────────────────────────────────────────────────────────────
  // GET /efos/print/jobs
  // ────────────────────────────────────────────────────────────────────────
  fastify.get(
    '/efos/print/jobs',
    { preHandler: [requireCapability(CAPABILITIES.EFOS_PRINT_JOB_READ)] },
    async (request, reply) => {
      const q      = request.query as Record<string, string>;
      const limit  = Math.min(parseInt(q.limit ?? '50', 10), 200);
      const offset = parseInt(q.offset ?? '0', 10);

      let sql = `
        SELECT job_id, title, status, printer_family, media_sku, mode_key,
               transform_spec_v1_sha256, dest_icc_profile_id,
               input_asset_id, input_sha256, policy_hash,
               engine_build_id, screening_version,
               created_by, created_at, updated_at, finished_at
        FROM efos_print_jobs
        WHERE 1=1
      `;
      const params: (string | number)[] = [];

      if (q.status) {
        sql += ` AND status = ?`;
        params.push(q.status);
      }
      if (q.printer_family) {
        sql += ` AND printer_family = ?`;
        params.push(q.printer_family);
      }

      sql += ` ORDER BY created_at DESC LIMIT ? OFFSET ?`;
      params.push(limit, offset);

      const rows  = db.prepare(sql).all(...params) as any[];
      const total = (db.prepare(`SELECT COUNT(*) AS n FROM efos_print_jobs WHERE 1=1`).get() as any).n;

      return sendOk(reply, { jobs: rows, total, limit, offset });
    },
  );

  // ────────────────────────────────────────────────────────────────────────
  // GET /efos/print/jobs/:job_id
  // ────────────────────────────────────────────────────────────────────────
  fastify.get(
    '/efos/print/jobs/:job_id',
    { preHandler: [requireCapability(CAPABILITIES.EFOS_PRINT_JOB_READ)] },
    async (request, reply) => {
      const { job_id } = request.params as { job_id: string };

      const job = db.prepare(`
        SELECT j.*,
               s.transform_spec_v1_json,
               s.policy_id,
               s.use_case,
               s.source_profile_key
        FROM efos_print_jobs j
        LEFT JOIN efos_transform_specs s ON s.transform_spec_v1_sha256 = j.transform_spec_v1_sha256
        WHERE j.job_id = ?
      `).get(job_id) as any | undefined;

      if (!job) {
        return sendNotFound(reply, `Print job "${job_id}" not found`);
      }

      // Parse the v1 spec doc if present
      const transform_spec =
        job.transform_spec_v1_json
          ? safeParseJson(job.transform_spec_v1_json, null)
          : null;

      return sendOk(reply, { ...job, transform_spec_v1_json: undefined, transform_spec });
    },
  );
}

// ── Internal helpers ───────────────────────────────────────────────────────

function safeParseJson<T>(s: string | null | undefined, fallback: T): T {
  if (!s) return fallback;
  try {
    return JSON.parse(s) as T;
  } catch {
    return fallback;
  }
}
