/**
 * EFOS Color Policy + ICC Registry + ICC Bundles + TransformSpec Routes
 *
 * Routes:
 *   GET    /efos/color/policies                            — list color policies
 *   GET    /efos/color/policies/:policy_id                 — get policy detail
 *   POST   /efos/color/policies                            — create policy (draft)
 *   PUT    /efos/color/policies/:policy_id                 — update policy (draft only)
 *   POST   /efos/color/policies/:policy_id/activate        — activate policy
 *   POST   /efos/color/policies/:policy_id/retire          — retire policy
 *
 *   GET    /efos/color/icc/profiles                        — list ICC profiles
 *   GET    /efos/color/icc/profiles/:profile_id            — get ICC profile detail
 *   POST   /efos/color/icc/profiles                        — register ICC profile
 *   POST   /efos/color/icc/profiles/:profile_id/approve    — approve profile
 *   POST   /efos/color/icc/profiles/:profile_id/disable    — disable profile
 *
 *   GET    /efos/color/icc/bundles                         — list ICC bundles
 *   GET    /efos/color/icc/bundles/:bundle_id              — get bundle detail
 *   POST   /efos/color/icc/bundles                         — create bundle (draft)
 *   POST   /efos/color/icc/bundles/:bundle_id/sign         — sign/activate bundle
 *
 *   GET    /efos/color/transform-specs                     — list transform specs
 *   GET    /efos/color/transform-specs/:spec_id            — get spec detail
 *   POST   /efos/color/transform-specs                     — create spec (mode-validated screening)
 *   POST   /efos/color/transform-specs/:spec_id/archive    — archive spec
 */

import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { randomUUID } from 'node:crypto';
import { canonicalStringify, sha256Hex } from '../lib/canonical_json.js';
import { storeIccBytes } from '../lib/icc_store.js';
import { buildTransformSpec } from '../lib/color_transform_spec.js';
import { approveProfile, archiveProfile } from '../efos/profiles/profile_approval.js';
import {
  sendOk,
  sendCreated,
  sendNotFound,
  sendBadRequest,
  sendConflict,
} from '@arc/shared/utils/response';
import {
  createColorPolicySchema,
  updateColorPolicySchema,
  createIccProfileSchema,
  createIccBundleSchema,
  listColorPoliciesQuerySchema,
  listIccProfilesQuerySchema,
  listIccBundlesQuerySchema,
} from '../schemas/efosColorPolicy.js';
import {
  createTransformSpecSchema,
  listTransformSpecsQuerySchema,
} from '../schemas/screeningParams.js';

function nowIso(): string {
  return new Date().toISOString();
}

function prefixId(prefix: string): string {
  return `${prefix}_${randomUUID()}`;
}

export default async function efosColorPolicyRoutes(fastify: FastifyInstance) {
  const db = (fastify as any).db;

  function actorId(request: FastifyRequest): string {
    return (request as any).actor?.person_id ?? 'system';
  }

  // ═══════════════════════════════════════════════════════════════
  // ── Color Policies ─────────────────────────────────────────────
  // ═══════════════════════════════════════════════════════════════

  // ── GET /efos/color/policies ────────────────────────────────────
  fastify.get(
    '/efos/color/policies',
    { schema: { querystring: listColorPoliciesQuerySchema } },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const q = request.query as any;
      const status = (q.status ?? 'active').toString();
      const limit = Math.min(200, Math.max(1, parseInt(q.limit ?? '50', 10)));

      const rows = db.prepare(`
        SELECT policy_id, label, description, status, version,
               default_intent, default_bpc, allow_saturation_intent,
               allow_untagged_source, policy_hash,
               drift_warning_delta_e, drift_critical_delta_e,
               activated_at, retired_at,
               created_at, updated_at
        FROM efos_color_policies
        WHERE status = ?
        ORDER BY updated_at DESC
        LIMIT ?
      `).all(status, limit);

      return sendOk(reply, { rows });
    },
  );

  // ── GET /efos/color/policies/:policy_id ─────────────────────────
  fastify.get(
    '/efos/color/policies/:policy_id',
    async (request: FastifyRequest, reply: FastifyReply) => {
      const { policy_id } = request.params as { policy_id: string };

      const row = db.prepare(`
        SELECT * FROM efos_color_policies WHERE policy_id = ? LIMIT 1
      `).get(policy_id) as Record<string, unknown> | undefined;

      if (!row) return sendNotFound(reply, 'Color policy not found');

      return sendOk(reply, { policy: row });
    },
  );

  // ── POST /efos/color/policies ───────────────────────────────────
  fastify.post(
    '/efos/color/policies',
    { schema: { body: createColorPolicySchema } },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const body = request.body as any;
      const t = nowIso();
      const policy_id = prefixId('cp');
      const actor = actorId(request);

      db.prepare(`
        INSERT INTO efos_color_policies (
          policy_id, label, description, version, status,
          allowed_source_spaces_json, default_intent, default_bpc,
          allowed_intents_json, allow_saturation_intent,
          allow_untagged_source, default_untagged_source_space,
          drift_warning_delta_e, drift_critical_delta_e,
          auto_block_on_drift_critical, adaptation, cmm_engine,
          created_by, created_at, updated_at
        ) VALUES (?, ?, ?, 1, 'draft', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        policy_id,
        body.label,
        body.description ?? null,
        body.allowed_source_spaces_json ?? '["sRGB","AdobeRGB1998","ProPhotoRGB"]',
        body.default_intent ?? 'relative_colorimetric',
        body.default_bpc ?? 1,
        body.allowed_intents_json ?? '["relative_colorimetric","absolute_colorimetric"]',
        body.allow_saturation_intent ?? 0,
        body.allow_untagged_source ?? 0,
        body.default_untagged_source_space ?? null,
        body.drift_warning_delta_e ?? 2.0,
        body.drift_critical_delta_e ?? 4.0,
        body.auto_block_on_drift_critical ?? 1,
        body.adaptation ?? 'Bradford',
        body.cmm_engine ?? 'littlecms_v2',
        actor,
        t, t,
      );

      return sendCreated(reply, { policy_id, status: 'draft' });
    },
  );

  // ── PUT /efos/color/policies/:policy_id ─────────────────────────
  fastify.put(
    '/efos/color/policies/:policy_id',
    { schema: { body: updateColorPolicySchema } },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const { policy_id } = request.params as { policy_id: string };
      const body = request.body as any;

      const row = db.prepare(
        `SELECT policy_id, status FROM efos_color_policies WHERE policy_id = ? LIMIT 1`,
      ).get(policy_id) as { policy_id: string; status: string } | undefined;

      if (!row) return sendNotFound(reply, 'Color policy not found');
      if (row.status !== 'draft') {
        return sendConflict(reply, 'Only draft policies can be edited');
      }

      const t = nowIso();
      const sets: string[] = ['updated_at = ?', 'version = version + 1'];
      const vals: unknown[] = [t];

      // Dynamic SET clause for provided fields
      const fields = [
        'label', 'description', 'allowed_source_spaces_json', 'default_intent',
        'default_bpc', 'allowed_intents_json', 'allow_saturation_intent',
        'allow_untagged_source', 'default_untagged_source_space',
        'drift_warning_delta_e', 'drift_critical_delta_e',
        'auto_block_on_drift_critical', 'adaptation', 'cmm_engine',
      ];
      for (const f of fields) {
        if (body[f] !== undefined) {
          sets.push(`${f} = ?`);
          vals.push(body[f]);
        }
      }

      vals.push(policy_id);
      db.prepare(`UPDATE efos_color_policies SET ${sets.join(', ')} WHERE policy_id = ?`).run(...vals);

      return sendOk(reply, { policy_id, updated: true });
    },
  );

  // ── POST /efos/color/policies/:policy_id/activate ───────────────
  fastify.post(
    '/efos/color/policies/:policy_id/activate',
    async (request: FastifyRequest, reply: FastifyReply) => {
      const { policy_id } = request.params as { policy_id: string };

      const row = db.prepare(
        `SELECT policy_id, status FROM efos_color_policies WHERE policy_id = ? LIMIT 1`,
      ).get(policy_id) as { policy_id: string; status: string } | undefined;

      if (!row) return sendNotFound(reply, 'Color policy not found');
      if (row.status === 'retired') {
        return sendConflict(reply, 'Retired policies cannot be reactivated');
      }

      const t = nowIso();

      // Compute policy hash from canonical JSON of all governance fields
      const full = db.prepare(`SELECT * FROM efos_color_policies WHERE policy_id = ?`).get(policy_id) as any;
      const hashPayload = {
        allowed_source_spaces_json: full.allowed_source_spaces_json,
        default_intent: full.default_intent,
        default_bpc: full.default_bpc,
        allowed_intents_json: full.allowed_intents_json,
        allow_saturation_intent: full.allow_saturation_intent,
        allow_untagged_source: full.allow_untagged_source,
        default_untagged_source_space: full.default_untagged_source_space,
        drift_warning_delta_e: full.drift_warning_delta_e,
        drift_critical_delta_e: full.drift_critical_delta_e,
        auto_block_on_drift_critical: full.auto_block_on_drift_critical,
        adaptation: full.adaptation,
        cmm_engine: full.cmm_engine,
      };
      const policy_hash = sha256Hex(canonicalStringify(hashPayload));

      db.transaction(() => {
        // Retire all other active policies
        db.prepare(
          `UPDATE efos_color_policies SET status = 'retired', retired_at = ?, updated_at = ? WHERE status = 'active'`,
        ).run(t, t);

        // Activate this policy
        db.prepare(
          `UPDATE efos_color_policies SET status = 'active', policy_hash = ?, activated_at = ?, updated_at = ? WHERE policy_id = ?`,
        ).run(policy_hash, t, t, policy_id);
      })();

      return sendOk(reply, { policy_id, status: 'active', policy_hash });
    },
  );

  // ── POST /efos/color/policies/:policy_id/retire ─────────────────
  fastify.post(
    '/efos/color/policies/:policy_id/retire',
    async (request: FastifyRequest, reply: FastifyReply) => {
      const { policy_id } = request.params as { policy_id: string };

      const row = db.prepare(
        `SELECT policy_id, status FROM efos_color_policies WHERE policy_id = ? LIMIT 1`,
      ).get(policy_id) as { policy_id: string; status: string } | undefined;

      if (!row) return sendNotFound(reply, 'Color policy not found');

      const t = nowIso();
      db.prepare(
        `UPDATE efos_color_policies SET status = 'retired', retired_at = ?, updated_at = ? WHERE policy_id = ?`,
      ).run(t, t, policy_id);

      return sendOk(reply, { policy_id, status: 'retired' });
    },
  );

  // ═══════════════════════════════════════════════════════════════
  // ── ICC Profile Registry ───────────────────────────────────────
  // ═══════════════════════════════════════════════════════════════

  // ── GET /efos/color/icc/profiles ────────────────────────────────
  fastify.get(
    '/efos/color/icc/profiles',
    { schema: { querystring: listIccProfilesQuerySchema } },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const q = request.query as any;
      const approvalStatus = (q.approval_status ?? 'approved').toString();
      const search = (q.search ?? '').toString().trim();
      const role = (q.role ?? '').toString().trim();
      const limit = Math.min(200, Math.max(1, parseInt(q.limit ?? '50', 10)));

      let sql = `
        SELECT profile_id, name, description, color_space, profile_class,
               rendering_intent, sha256, file_size_bytes,
               role, status, approval_status,
               printer_family, ink_set, media_sku, mode_key, source_kind,
               approved_by, approved_at,
               created_at, updated_at
        FROM efos_icc_profiles
        WHERE approval_status = ?
      `;
      const params: unknown[] = [approvalStatus];

      if (role) {
        sql += ` AND role = ?`;
        params.push(role);
      }

      if (search) {
        sql += ` AND (name LIKE ? OR sha256 LIKE ? OR media_sku LIKE ? OR printer_family LIKE ?)`;
        const like = `%${search}%`;
        params.push(like, like, like, like);
      }

      sql += ` ORDER BY updated_at DESC LIMIT ?`;
      params.push(limit);

      const rows = db.prepare(sql).all(...params);
      return sendOk(reply, { rows });
    },
  );

  // ── GET /efos/color/icc/profiles/:profile_id ────────────────────
  fastify.get(
    '/efos/color/icc/profiles/:profile_id',
    async (request: FastifyRequest, reply: FastifyReply) => {
      const { profile_id } = request.params as { profile_id: string };

      const row = db.prepare(
        `SELECT * FROM efos_icc_profiles WHERE profile_id = ? LIMIT 1`,
      ).get(profile_id);

      if (!row) return sendNotFound(reply, 'ICC profile not found');
      return sendOk(reply, { profile: row });
    },
  );

  // ── POST /efos/color/icc/profiles ───────────────────────────────
  fastify.post(
    '/efos/color/icc/profiles',
    { schema: { body: createIccProfileSchema } },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const body = request.body as any;
      const actor = actorId(request);
      const t = nowIso();

      let sha256 = (body.icc_sha256 ?? '').toString().trim();
      let file_size_bytes = Number(body.icc_size_bytes ?? 0);
      let file_path: string | null = null;

      // Parse base64 profile bytes if provided
      const profile_b64: string | null = body.profile_b64 ?? null;
      if (profile_b64) {
        const buf = Buffer.from(profile_b64, 'base64');
        if (buf.length < 64) {
          return sendBadRequest(reply, 'ICC profile too small (< 64 bytes)');
        }
        if (buf.length > 10_000_000) {
          return sendBadRequest(reply, 'ICC profile too large (> 10 MB)');
        }
        const stored = storeIccBytes(buf);
        sha256 = stored.icc_sha256;
        file_size_bytes = stored.icc_size_bytes;
        file_path = stored.file_path;
      } else {
        // Metadata-only path: require sha256 + size
        if (!/^[a-f0-9]{64}$/i.test(sha256)) {
          return sendBadRequest(reply, 'icc_sha256 required (64 hex chars) when profile_b64 not provided');
        }
        if (!Number.isFinite(file_size_bytes) || file_size_bytes < 1) {
          return sendBadRequest(reply, 'icc_size_bytes required when profile_b64 not provided');
        }
      }

      // Check for duplicate by SHA-256
      const existing = db.prepare(
        `SELECT profile_id FROM efos_icc_profiles WHERE sha256 = ? LIMIT 1`,
      ).get(sha256) as { profile_id: string } | undefined;

      if (existing) {
        return sendConflict(reply, `ICC profile with this SHA-256 already registered (${existing.profile_id})`);
      }

      const profile_id = prefixId('icc');

      db.prepare(`
        INSERT INTO efos_icc_profiles (
          profile_id, name, description,
          color_space, profile_class, rendering_intent,
          file_path, file_size_bytes, sha256,
          role, status, approval_status, source_kind,
          printer_family, ink_set, media_sku, mode_key,
          profile_data_b64,
          created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', 'pending', ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        profile_id,
        body.name,
        body.description ?? null,
        body.color_space ?? 'RGB',
        body.profile_class ?? 'display',
        body.rendering_intent ?? 'relative_colorimetric',
        file_path ?? `uploaded/${sha256}.icc`,
        file_size_bytes,
        sha256,
        body.role ?? 'source',
        body.source_kind,
        body.printer_family ?? null,
        body.ink_set ?? null,
        body.media_sku ?? null,
        body.mode_key ?? null,
        profile_b64,
        t, t,
      );

      return sendCreated(reply, { profile_id, approval_status: 'pending', sha256 });
    },
  );

  // ── POST /efos/color/icc/profiles/:profile_id/approve ───────────
  //
  // Governance-grade approval: builds canonical event JSON, hashes it,
  // optionally attests, and records in efos_profile_approvals + events.
  // Uses SHA-256 lookup (profile_id → sha256) to delegate to the
  // approval service which operates on content-addressed SHA-256 keys.
  fastify.post(
    '/efos/color/icc/profiles/:profile_id/approve',
    async (request: FastifyRequest, reply: FastifyReply) => {
      const { profile_id } = request.params as { profile_id: string };
      const actor = actorId(request);
      const body = (request.body ?? {}) as { note?: string };

      // Resolve profile_id → sha256
      const row = db.prepare(
        'SELECT profile_id, sha256, approval_status FROM efos_icc_profiles WHERE profile_id = ? LIMIT 1',
      ).get(profile_id) as { profile_id: string; sha256: string; approval_status: string } | undefined;

      if (!row) return sendNotFound(reply, 'ICC profile not found');

      try {
        const result = await approveProfile(db, {
          profile_sha256: row.sha256,
          admin_id: actor,
          note: body.note ?? null,
          // Wire attestation callback if service is decorated on fastify
          attestFn: (fastify as any).attestJson
            ? async (a: { kind: string; canonical_json: string; sha256: string }) =>
              (fastify as any).attestJson(a)
            : undefined,
        });

        return sendOk(reply, {
          profile_id,
          profile_sha256: result.profile_sha256,
          approval_status: 'approved',
          approved_at: result.approved_at,
          approval_id: result.approval_id,
          approval_event_hash: result.approval_event_hash,
          approval_attestation_id: result.approval_attestation_id,
          already_approved: result.already_approved,
        });
      } catch (err: unknown) {
        const msg = (err as Error).message;
        if (msg === 'cmm.profile_not_found') return sendNotFound(reply, 'ICC profile not found');
        if (msg === 'cmm.profile_not_verified') return sendBadRequest(reply, 'Profile must be verified before approval');
        if (msg === 'cmm.profile_archived') return sendConflict(reply, 'Archived profiles cannot be approved');
        throw err;
      }
    },
  );

  // ── POST /efos/color/icc/profiles/:profile_id/disable ───────────
  //
  // Archives a profile — removes from production eligibility while
  // preserving for historical verification. Records event.
  fastify.post(
    '/efos/color/icc/profiles/:profile_id/disable',
    async (request: FastifyRequest, reply: FastifyReply) => {
      const { profile_id } = request.params as { profile_id: string };
      const actor = actorId(request);
      const body = (request.body ?? {}) as { note?: string };

      const row = db.prepare(
        'SELECT profile_id, sha256 FROM efos_icc_profiles WHERE profile_id = ? LIMIT 1',
      ).get(profile_id) as { profile_id: string; sha256: string } | undefined;

      if (!row) return sendNotFound(reply, 'ICC profile not found');

      try {
        archiveProfile(db, row.sha256, actor, body.note ?? null);
        return sendOk(reply, { profile_id, status: 'archived' });
      } catch (err: unknown) {
        const msg = (err as Error).message;
        if (msg === 'cmm.profile_not_found') return sendNotFound(reply, 'ICC profile not found');
        throw err;
      }
    },
  );

  // ═══════════════════════════════════════════════════════════════
  // ── ICC Bundles ────────────────────────────────────────────────
  // ═══════════════════════════════════════════════════════════════

  // ── GET /efos/color/icc/bundles ─────────────────────────────────
  fastify.get(
    '/efos/color/icc/bundles',
    { schema: { querystring: listIccBundlesQuerySchema } },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const q = request.query as any;
      const status = (q.status ?? 'signed').toString();
      const limit = Math.min(200, Math.max(1, parseInt(q.limit ?? '50', 10)));

      const rows = db.prepare(`
        SELECT bundle_id, label, description, status,
               bundle_hash, profile_ids_json,
               signed_at, signed_by,
               created_at, updated_at
        FROM efos_icc_bundles
        WHERE status = ?
        ORDER BY updated_at DESC
        LIMIT ?
      `).all(status, limit);

      return sendOk(reply, { rows });
    },
  );

  // ── GET /efos/color/icc/bundles/:bundle_id ──────────────────────
  fastify.get(
    '/efos/color/icc/bundles/:bundle_id',
    async (request: FastifyRequest, reply: FastifyReply) => {
      const { bundle_id } = request.params as { bundle_id: string };

      const bundle = db.prepare(
        `SELECT * FROM efos_icc_bundles WHERE bundle_id = ? LIMIT 1`,
      ).get(bundle_id) as Record<string, unknown> | undefined;

      if (!bundle) return sendNotFound(reply, 'ICC bundle not found');

      // Load bundle items (junction table)
      const items = db.prepare(`
        SELECT bi.profile_id, bi.sort_order, p.name, p.sha256, p.color_space, p.role
        FROM efos_icc_bundle_items bi
        LEFT JOIN efos_icc_profiles p ON p.profile_id = bi.profile_id
        WHERE bi.bundle_id = ?
        ORDER BY bi.sort_order ASC
      `).all(bundle_id);

      return sendOk(reply, { bundle, items });
    },
  );

  // ── POST /efos/color/icc/bundles ────────────────────────────────
  fastify.post(
    '/efos/color/icc/bundles',
    { schema: { body: createIccBundleSchema } },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const body = request.body as any;
      const actor = actorId(request);
      const t = nowIso();
      const bundle_id = prefixId('ib');
      const profile_ids: string[] = body.profile_ids ?? [];

      // Compute bundle hash from sorted profile SHA-256s
      const profileHashes: string[] = [];
      for (const pid of profile_ids) {
        const p = db.prepare(
          `SELECT sha256 FROM efos_icc_profiles WHERE profile_id = ?`,
        ).get(pid) as { sha256: string } | undefined;
        if (!p) return sendBadRequest(reply, `Profile not found: ${pid}`);
        profileHashes.push(p.sha256);
      }
      profileHashes.sort();
      const bundle_hash = sha256Hex(canonicalStringify({ profile_sha256s: profileHashes }));

      db.transaction(() => {
        db.prepare(`
          INSERT INTO efos_icc_bundles (
            bundle_id, label, description, status,
            profile_ids_json, bundle_hash,
            created_by, created_at, updated_at
          ) VALUES (?, ?, ?, 'draft', ?, ?, ?, ?, ?)
        `).run(
          bundle_id,
          body.label,
          body.description ?? null,
          JSON.stringify(profile_ids),
          bundle_hash,
          actor,
          t, t,
        );

        // Insert junction table entries
        const ins = db.prepare(`
          INSERT INTO efos_icc_bundle_items (bundle_id, profile_id, sort_order)
          VALUES (?, ?, ?)
        `);
        for (let i = 0; i < profile_ids.length; i++) {
          ins.run(bundle_id, profile_ids[i], i);
        }
      })();

      return sendCreated(reply, { bundle_id, status: 'draft', bundle_hash });
    },
  );

  // ── POST /efos/color/icc/bundles/:bundle_id/sign ────────────────
  fastify.post(
    '/efos/color/icc/bundles/:bundle_id/sign',
    async (request: FastifyRequest, reply: FastifyReply) => {
      const { bundle_id } = request.params as { bundle_id: string };
      const actor = actorId(request);

      const row = db.prepare(
        `SELECT bundle_id, status FROM efos_icc_bundles WHERE bundle_id = ? LIMIT 1`,
      ).get(bundle_id) as { bundle_id: string; status: string } | undefined;

      if (!row) return sendNotFound(reply, 'ICC bundle not found');
      if (row.status !== 'draft') {
        return sendConflict(reply, 'Only draft bundles can be signed');
      }

      // Verify all profiles in bundle are approved
      const items = db.prepare(
        `SELECT bi.profile_id, p.approval_status
         FROM efos_icc_bundle_items bi
         LEFT JOIN efos_icc_profiles p ON p.profile_id = bi.profile_id
         WHERE bi.bundle_id = ?`,
      ).all(bundle_id) as Array<{ profile_id: string; approval_status: string | null }>;

      const unapproved = items.filter(i => i.approval_status !== 'approved');
      if (unapproved.length > 0) {
        return sendConflict(reply, `All profiles must be approved before signing bundle (${unapproved.map(i => i.profile_id).join(', ')})`);
      }

      const t = nowIso();
      db.prepare(`
        UPDATE efos_icc_bundles
        SET status = 'signed', signed_at = ?, signed_by = ?, updated_at = ?
        WHERE bundle_id = ?
      `).run(t, actor, t, bundle_id);

      return sendOk(reply, { bundle_id, status: 'signed' });
    },
  );

  // ═══════════════════════════════════════════════════════════════
  // ── Transform Specs ─────────────────────────────────────────────
  // ═══════════════════════════════════════════════════════════════

  // ── GET /efos/color/transform-specs ──────────────────────────────
  fastify.get(
    '/efos/color/transform-specs',
    { schema: { querystring: listTransformSpecsQuerySchema } },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const q = request.query as any;
      const status = (q.status ?? 'active').toString();
      const policyId = (q.policy_id ?? '').toString().trim();
      const limit = Math.min(200, Math.max(1, parseInt(q.limit ?? '50', 10)));

      let sql = `
        SELECT spec_id, label, version, status,
               source_profile_sha256, dest_profile_sha256,
               intent, bpc, adaptation, cmm_engine, cmm_engine_version,
               dither_mode, dither_seed, screening_params_json,
               ink_limit_mode, ink_limit_params_json,
               render_resolution_dpi, dot_pattern,
               policy_id, spec_hash,
               created_by, created_at, updated_at
        FROM efos_transform_specs
        WHERE status = ?
      `;
      const params: unknown[] = [status];

      if (policyId) {
        sql += ` AND policy_id = ?`;
        params.push(policyId);
      }

      sql += ` ORDER BY updated_at DESC LIMIT ?`;
      params.push(limit);

      const rows = db.prepare(sql).all(...params);

      // Parse JSON columns for response
      const parsed = (rows as any[]).map(r => ({
        ...r,
        screening_params: r.screening_params_json
          ? (() => { try { return JSON.parse(r.screening_params_json); } catch { return null; } })()
          : null,
        ink_limit_params: r.ink_limit_params_json
          ? (() => { try { return JSON.parse(r.ink_limit_params_json); } catch { return null; } })()
          : null,
      }));

      return sendOk(reply, { rows: parsed });
    },
  );

  // ── GET /efos/color/transform-specs/:spec_id ─────────────────────
  fastify.get(
    '/efos/color/transform-specs/:spec_id',
    async (request: FastifyRequest, reply: FastifyReply) => {
      const { spec_id } = request.params as { spec_id: string };

      const row = db.prepare(
        `SELECT * FROM efos_transform_specs WHERE spec_id = ? LIMIT 1`,
      ).get(spec_id) as Record<string, unknown> | undefined;

      if (!row) return sendNotFound(reply, 'TransformSpec not found');

      // Parse JSON columns
      const spec = {
        ...row,
        screening_params: row.screening_params_json
          ? (() => { try { return JSON.parse(row.screening_params_json as string); } catch { return null; } })()
          : null,
        ink_limit_params: row.ink_limit_params_json
          ? (() => { try { return JSON.parse(row.ink_limit_params_json as string); } catch { return null; } })()
          : null,
      };

      return sendOk(reply, { spec });
    },
  );

  // ── POST /efos/color/transform-specs ─────────────────────────────
  //
  // Creates an immutable, hash-locked TransformSpec.
  // Validates screening.params against the exact schema for screening.mode
  // via Ajv (createTransformSpecSchema uses allOf + if/then).
  //
  // Server-side sanity guard catches any edge case where Ajv wiring is wrong.
  fastify.post(
    '/efos/color/transform-specs',
    { schema: { body: createTransformSpecSchema } },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const body = request.body as any;
      const actor = actorId(request);
      const t = nowIso();

      // ── Sanity guard: screening.params must be an object with schema_version ──
      const screening = body.screening;
      if (!screening?.params || typeof screening.params !== 'object') {
        return sendBadRequest(reply, 'screening.params is required');
      }
      if (typeof screening.params.schema_version !== 'number') {
        return sendBadRequest(reply, 'screening.params.schema_version is required (integer)');
      }

      // ── Resolve source profile SHA-256 ──
      const srcProfile = db.prepare(
        `SELECT profile_id, sha256, approval_status FROM efos_icc_profiles WHERE profile_id = ? LIMIT 1`,
      ).get(body.source_profile_id) as { profile_id: string; sha256: string; approval_status: string } | undefined;

      if (!srcProfile) return sendNotFound(reply, `Source ICC profile not found: ${body.source_profile_id}`);
      if (srcProfile.approval_status !== 'approved') {
        return sendBadRequest(reply, `Source ICC profile is not approved (${srcProfile.approval_status})`);
      }

      // ── Resolve dest profile SHA-256 ──
      const destProfile = db.prepare(
        `SELECT profile_id, sha256, approval_status FROM efos_icc_profiles WHERE profile_id = ? LIMIT 1`,
      ).get(body.dest_profile_id) as { profile_id: string; sha256: string; approval_status: string } | undefined;

      if (!destProfile) return sendNotFound(reply, `Dest ICC profile not found: ${body.dest_profile_id}`);
      if (destProfile.approval_status !== 'approved') {
        return sendBadRequest(reply, `Dest ICC profile is not approved (${destProfile.approval_status})`);
      }

      // ── Optional: validate policy_id is active ──
      if (body.policy_id) {
        const policy = db.prepare(
          `SELECT policy_id, status FROM efos_color_policies WHERE policy_id = ? LIMIT 1`,
        ).get(body.policy_id) as { policy_id: string; status: string } | undefined;

        if (!policy) return sendNotFound(reply, `Color policy not found: ${body.policy_id}`);
        if (policy.status !== 'active') {
          return sendBadRequest(reply, `Color policy is not active (${policy.status})`);
        }
      }

      // ── Build canonical spec + hash ──
      const ditherMode = screening.mode as 'ordered' | 'error_diffusion' | 'stochastic';
      const ditherSeed = screening.seed;
      const screeningParams = screening.params;

      const built = buildTransformSpec({
        label: body.label,
        version: 1,
        source_profile_sha256: srcProfile.sha256,
        dest_profile_sha256: destProfile.sha256,
        intent: body.intent,
        bpc: body.bpc,
        adaptation: body.adaptation ?? 'Bradford',
        cmm_engine: body.cmm_engine ?? 'littlecms_v2',
        cmm_engine_version: body.cmm_engine_version,
        dither_mode: ditherMode,
        dither_seed: ditherSeed,
        screening_params: screeningParams,
        ink_limit_mode: body.ink_limit_mode ?? 'standard',
        ink_limit_params: body.ink_limit_params ?? null,
        render_resolution_dpi: body.render_resolution_dpi,
        dot_pattern: body.dot_pattern,
      });

      // ── Check for duplicate spec_hash (idempotent) ──
      const existing = db.prepare(
        `SELECT spec_id FROM efos_transform_specs WHERE spec_hash = ? LIMIT 1`,
      ).get(built.spec_hash) as { spec_id: string } | undefined;

      if (existing) {
        return sendConflict(reply, `TransformSpec with identical hash already exists (${existing.spec_id})`);
      }

      // ── Insert ──
      const spec_id = prefixId('ts');
      const screeningParamsJson = JSON.stringify(screeningParams);
      const inkLimitParamsJson = body.ink_limit_params ? JSON.stringify(body.ink_limit_params) : null;

      db.prepare(`
        INSERT INTO efos_transform_specs (
          spec_id, label, version,
          source_profile_id, source_profile_sha256,
          dest_profile_id, dest_profile_sha256,
          intent, bpc, adaptation,
          cmm_engine, cmm_engine_version,
          dither_mode, dither_seed, screening_params_json,
          ink_limit_mode, ink_limit_params_json,
          render_resolution_dpi, dot_pattern,
          policy_id, spec_hash,
          status, created_by, created_at, updated_at
        ) VALUES (?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?)
      `).run(
        spec_id,
        body.label,
        body.source_profile_id,
        srcProfile.sha256,
        body.dest_profile_id,
        destProfile.sha256,
        body.intent,
        body.bpc ? 1 : 0,
        body.adaptation ?? 'Bradford',
        body.cmm_engine ?? 'littlecms_v2',
        body.cmm_engine_version,
        ditherMode,
        ditherSeed,
        screeningParamsJson,
        body.ink_limit_mode ?? 'standard',
        inkLimitParamsJson,
        body.render_resolution_dpi,
        body.dot_pattern,
        body.policy_id ?? null,
        built.spec_hash,
        actor,
        t, t,
      );

      return sendCreated(reply, {
        spec_id,
        spec_hash: built.spec_hash,
        status: 'active',
        screening: {
          mode: ditherMode,
          seed: ditherSeed,
          params: screeningParams,
        },
      });
    },
  );

  // ── POST /efos/color/transform-specs/:spec_id/archive ────────────
  fastify.post(
    '/efos/color/transform-specs/:spec_id/archive',
    async (request: FastifyRequest, reply: FastifyReply) => {
      const { spec_id } = request.params as { spec_id: string };

      const row = db.prepare(
        `SELECT spec_id, status FROM efos_transform_specs WHERE spec_id = ? LIMIT 1`,
      ).get(spec_id) as { spec_id: string; status: string } | undefined;

      if (!row) return sendNotFound(reply, 'TransformSpec not found');
      if (row.status !== 'active') {
        return sendConflict(reply, `Only active specs can be archived (current: ${row.status})`);
      }

      const t = nowIso();
      db.prepare(`
        UPDATE efos_transform_specs SET status = 'archived', updated_at = ? WHERE spec_id = ?
      `).run(t, spec_id);

      return sendOk(reply, { spec_id, status: 'archived' });
    },
  );
}
