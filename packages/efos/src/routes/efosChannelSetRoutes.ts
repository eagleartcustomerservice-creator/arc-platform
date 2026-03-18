/**
 * EFOS ChannelSet Registry — API Routes
 *
 *   GET  /v1/efos/rip/channelsets                  list active channelsets (filterable)
 *   GET  /v1/efos/rip/channelsets/:channelset_id   get single channelset
 *   POST /v1/efos/rip/channelsets                  create/upsert channelset (admin-only)
 *   POST /v1/efos/rip/channelsets/:channelset_id/archive  archive a channelset
 *
 * Immutability contract:
 *   - The sha256 of the canonical JSON is the immutability anchor.
 *   - POSTing a body whose canonical sha already exists → idempotent (returns existing row).
 *   - No UPDATE of channelset_json — any change in the spec creates a new sha → new row.
 *   - Archiving marks status='archived'; the row is never deleted.
 */

import type { FastifyInstance } from 'fastify';
import { randomUUID }          from 'node:crypto';
import { canonicalStringify, sha256Hex } from '../lib/canonical_json.js';
import {
  sendOk,
  sendCreated,
  sendNotFound,
  sendBadRequest,
  sendConflict,
} from '@arc/shared/utils/response';
import { requireCapability } from '@arc/shared/auth/guard';
import { CAPABILITIES }      from '@arc/shared/auth/capabilities';
import { appendOpsLedgerEvent } from '../lib/opsLedger.js';
import {
  approveChannelSet,
  archiveChannelSet,
} from '../efos/channelsets/channelset_approval.js';
import type { FastifyRequest } from 'fastify';

// ── Helpers ───────────────────────────────────────────────────────────────────

function actorId(request: FastifyRequest): string {
  return (request as any).actor?.person_id ?? 'system';
}

function nowIso(): string {
  return new Date().toISOString();
}

function safeJson<T>(s: string | null | undefined, fallback: T): T {
  if (!s) return fallback;
  try { return JSON.parse(s) as T; } catch { return fallback; }
}

// ── Validation helpers ────────────────────────────────────────────────────────

const VALID_LEVELS = new Set([2, 4, 8, 16, 32, 64, 256]);
const VALID_BLACK_MODES = new Set(['dual_channel', 'switchable']);

function validateChannelSetBody(body: any): string | null {
  if (!body || typeof body !== 'object') return 'Body must be a JSON object';
  if (body.schema_version !== 1)        return 'schema_version must be 1';
  if (!body.name?.trim())               return '"name" is required';
  if (!body.printer_family?.trim())     return '"printer_family" is required';
  if (!body.ink_set?.trim())            return '"ink_set" is required';

  if (!Array.isArray(body.ordered_channels) || body.ordered_channels.length === 0) {
    return '"ordered_channels" must be a non-empty array';
  }
  if (body.ordered_channels.some((c: any) => typeof c !== 'string' || !c.trim())) {
    return 'Each entry in ordered_channels must be a non-empty string';
  }
  const dupSet = new Set<string>();
  for (const ch of body.ordered_channels) {
    if (dupSet.has(ch)) return `Duplicate channel key "${ch}" in ordered_channels`;
    dupSet.add(ch);
  }

  if (!body.rules || typeof body.rules !== 'object') return '"rules" is required';
  if (!VALID_BLACK_MODES.has(body.rules.black_mode)) {
    return '"rules.black_mode" must be "dual_channel" or "switchable"';
  }
  if (!Array.isArray(body.rules.black_channels)) {
    return '"rules.black_channels" must be an array';
  }

  if (!body.per_channel || typeof body.per_channel !== 'object') {
    return '"per_channel" is required';
  }
  for (const ch of body.ordered_channels) {
    const pc = body.per_channel[ch];
    if (!pc) return `per_channel missing entry for channel "${ch}"`;
    if (typeof pc.enabled !== 'boolean') return `per_channel["${ch}"].enabled must be boolean`;
    const q = pc.quantization;
    if (!q || q.schema_version !== 1) return `per_channel["${ch}"].quantization.schema_version must be 1`;
    if (!VALID_LEVELS.has(q.levels))  return `per_channel["${ch}"].quantization.levels must be one of [2,4,8,16,32,64,256]`;
    if (q.curve !== 'linear')         return `per_channel["${ch}"].quantization.curve must be "linear"`;
  }

  return null;
}

// ── Route plugin ──────────────────────────────────────────────────────────────

export default async function efosChannelSetRoutes(fastify: FastifyInstance) {
  const db = (fastify as any).db;

  // ──────────────────────────────────────────────────────────────────────────
  // GET /efos/rip/channelsets
  //   Query params:
  //     status         — filter by status (default: all non-archived)
  //     printer_family — optional family filter
  //   Returns approval fields so admin UI can display governance status.
  // ──────────────────────────────────────────────────────────────────────────
  fastify.get(
    '/efos/rip/channelsets',
    { preHandler: [requireCapability(CAPABILITIES.EFOS_CHANNELSET_READ)] },
    async (request, reply) => {
      const q             = request.query as Record<string, string>;
      const pf            = (q.printer_family ?? '').toString().trim();
      const statusFilter  = (q.status         ?? '').toString().trim();

      let sql = `
        SELECT channelset_id, status, name, printer_family, ink_set,
               channelset_sha256, channelset_json,
               approved_at, approved_by, approval_attestation_id, approval_note,
               created_at, updated_at
        FROM efos_channelsets
        WHERE 1=1
      `;
      const args: (string | number)[] = [];

      if (statusFilter) {
        sql += ` AND status = ?`;
        args.push(statusFilter);
      } else {
        // Default: staged + approved (not archived) for admin review
        sql += ` AND status != 'archived'`;
      }
      if (pf) { sql += ` AND printer_family = ?`; args.push(pf); }
      sql += ` ORDER BY updated_at DESC LIMIT 100`;

      const rows = (db.prepare(sql).all(...args) as any[]).map((r: any) => ({
        channelset_id:           r.channelset_id,
        status:                  r.status,
        name:                    r.name,
        printer_family:          r.printer_family,
        ink_set:                 r.ink_set,
        channelset_sha256:       r.channelset_sha256,
        channelset_json:         safeJson(r.channelset_json, null),
        approved_at:             r.approved_at  ?? null,
        approved_by:             r.approved_by  ?? null,
        approval_attestation_id: r.approval_attestation_id ?? null,
        approval_note:           r.approval_note ?? null,
        created_at:              r.created_at,
        updated_at:              r.updated_at,
      }));

      return sendOk(reply, { rows, total: rows.length });
    },
  );

  // ──────────────────────────────────────────────────────────────────────────
  // GET /efos/rip/channelsets/:channelset_id
  // ──────────────────────────────────────────────────────────────────────────
  fastify.get(
    '/efos/rip/channelsets/:channelset_id',
    { preHandler: [requireCapability(CAPABILITIES.EFOS_CHANNELSET_READ)] },
    async (request, reply) => {
      const { channelset_id } = request.params as { channelset_id: string };

      const row = db.prepare(`
        SELECT channelset_id, status, name, printer_family, ink_set,
               channelset_sha256, channelset_json,
               approved_at, approved_by, approval_attestation_id, approval_note,
               created_at, updated_at
        FROM efos_channelsets WHERE channelset_id = ?
      `).get(channelset_id) as any | undefined;

      if (!row) return sendNotFound(reply, `ChannelSet "${channelset_id}" not found`);

      return sendOk(reply, {
        ...row,
        channelset_json:         safeJson(row.channelset_json, null),
        approved_at:             row.approved_at             ?? null,
        approved_by:             row.approved_by             ?? null,
        approval_attestation_id: row.approval_attestation_id ?? null,
        approval_note:           row.approval_note           ?? null,
      });
    },
  );

  // ──────────────────────────────────────────────────────────────────────────
  // POST /efos/rip/channelsets
  //   Admin-only.  Validates + sha-deduplicates.
  //
  //   Idempotency: if the canonical sha already exists in the DB, the
  //   existing row is returned (no second insert).
  //
  //   Immutability: no PATCH/PUT.  To change a spec, POST the new spec —
  //   a new sha → new row.  Old jobs keep their pinned sha forever.
  // ──────────────────────────────────────────────────────────────────────────
  fastify.post(
    '/efos/rip/channelsets',
    { preHandler: [requireCapability(CAPABILITIES.EFOS_CHANNELSET_ADMIN)] },
    async (request, reply) => {
      const body  = request.body as any;
      const actor = actorId(request);

      // ① Validate structure
      const validationError = validateChannelSetBody(body);
      if (validationError) return sendBadRequest(reply, validationError);

      // ② Canonical JSON + sha256
      const canon = canonicalStringify(body);
      const sha   = sha256Hex(canon);

      // ③ Idempotency check — same spec → return existing row
      const existing = db.prepare(
        `SELECT channelset_id FROM efos_channelsets WHERE channelset_sha256 = ? LIMIT 1`,
      ).get(sha) as { channelset_id: string } | undefined;

      if (existing) {
        return sendOk(reply, {
          channelset_id:    existing.channelset_id,
          channelset_sha256: sha,
          created:          false,
        });
      }

      // ④ Assign stable ID
      const channelset_id =
        typeof body.channelset_id === 'string' && body.channelset_id.startsWith('cs_')
          ? body.channelset_id
          : `cs_${randomUUID()}`;

      // ⑤ Check ID collision (different sha, same ID — not allowed)
      const idConflict = db.prepare(
        `SELECT channelset_sha256 FROM efos_channelsets WHERE channelset_id = ? LIMIT 1`,
      ).get(channelset_id) as { channelset_sha256: string } | undefined;

      if (idConflict) {
        return sendConflict(
          reply,
          `channelset_id "${channelset_id}" already exists with a different sha256. ` +
          `Use a new channelset_id or omit it to auto-assign.`,
        );
      }

      // ⑥ Insert
      const now = nowIso();
      db.prepare(`
        INSERT INTO efos_channelsets
          (channelset_id, status, name, printer_family, ink_set,
           channelset_json, channelset_sha256, created_at, updated_at)
        VALUES (?, 'staged', ?, ?, ?, ?, ?, ?, ?)
      `).run(
        channelset_id,
        String(body.name),
        String(body.printer_family),
        String(body.ink_set),
        canon,
        sha,
        now, now,
      );

      // Write created event to event stream
      db.prepare(`
        INSERT INTO efos_channelset_events
          (event_id, channelset_id, channelset_sha256,
           event_type, event_json, actor_id, created_at)
        VALUES (?, ?, ?, 'created', ?, ?, ?)
      `).run(
        `ce_${randomUUID()}`,
        channelset_id,
        sha,
        JSON.stringify({ name: body.name, printer_family: body.printer_family, ink_set: body.ink_set }),
        actor,
        now,
      );

      appendOpsLedgerEvent(db, {
        kind:     'channelset.created',
        ref_type: 'channelset',
        ref_id:   channelset_id,
        source:   { endpoint: 'POST /efos/rip/channelsets', actor },
      });

      return sendCreated(reply, {
        channelset_id,
        channelset_sha256: sha,
        status:            'staged',
        created:           true,
      });
    },
  );

  // ──────────────────────────────────────────────────────────────────────────
  // POST /efos/rip/channelsets/:channelset_id/archive
  //   Marks a channelset as archived.  No new jobs may reference it.
  //   Existing jobs retain their pinned sha.  Idempotent.
  // ──────────────────────────────────────────────────────────────────────────
  fastify.post(
    '/efos/rip/channelsets/:channelset_id/archive',
    { preHandler: [requireCapability(CAPABILITIES.EFOS_CHANNELSET_ADMIN)] },
    async (request, reply) => {
      const { channelset_id } = request.params as { channelset_id: string };
      const actor             = actorId(request);
      const body              = (request.body ?? {}) as { note?: string };

      try {
        archiveChannelSet(db, channelset_id, actor, body.note ?? null);
      } catch (err: unknown) {
        const msg = (err as Error).message;
        if (msg === 'rip.channelset_not_found') {
          return sendNotFound(reply, `ChannelSet "${channelset_id}" not found`);
        }
        throw err;
      }

      appendOpsLedgerEvent(db, {
        kind:     'channelset.archived',
        ref_type: 'channelset',
        ref_id:   channelset_id,
        source:   { endpoint: `POST /efos/rip/channelsets/${channelset_id}/archive`, actor },
      });

      return sendOk(reply, { channelset_id, status: 'archived', changed: true });
    },
  );

  // ──────────────────────────────────────────────────────────────────────────
  // POST /efos/rip/channelsets/:channelset_id/approve
  //
  //   Governance-grade approval mirroring ICC profile approval:
  //     1. Gate: must be staged (not archived, not already approved — idempotent)
  //     2. Parse channelset_json → derive channel_keys + out_channels
  //     3. Build canonical ChannelSetApprovalEventV1 JSON + sha256
  //     4. Optional attestation via fastify.attestJson
  //     5. Transaction: UPDATE efos_channelsets + INSERT approvals + events
  // ──────────────────────────────────────────────────────────────────────────
  fastify.post(
    '/efos/rip/channelsets/:channelset_id/approve',
    { preHandler: [requireCapability(CAPABILITIES.EFOS_CHANNELSET_ADMIN)] },
    async (request, reply) => {
      const { channelset_id } = request.params as { channelset_id: string };
      const actor             = actorId(request);
      const body              = (request.body ?? {}) as { note?: string };

      try {
        const result = await approveChannelSet(db, {
          channelset_id,
          admin_id: actor,
          note:     body.note ?? null,
          // Wire attestation callback if the service is decorated on fastify
          attestFn: (fastify as any).attestJson
            ? async (a: { kind: string; canonical_json: string; sha256: string }) =>
                (fastify as any).attestJson(a)
            : undefined,
        });

        if (!result.already_approved) {
          appendOpsLedgerEvent(db, {
            kind:     'channelset.approved',
            ref_type: 'channelset',
            ref_id:   channelset_id,
            source:   { endpoint: `POST /efos/rip/channelsets/${channelset_id}/approve`, actor },
          });
        }

        return sendOk(reply, {
          channelset_id,
          channelset_sha256:       result.channelset_sha256,
          approved_at:             result.approved_at,
          approved_by:             result.approved_by,
          approval_id:             result.approval_id,
          approval_event_hash:     result.approval_event_hash,
          approval_attestation_id: result.approval_attestation_id,
          already_approved:        result.already_approved,
        });
      } catch (err: unknown) {
        const msg = (err as Error).message;
        if (msg === 'rip.channelset_not_found') {
          return sendNotFound(reply, `ChannelSet "${channelset_id}" not found`);
        }
        if (msg === 'rip.channelset_archived') {
          reply.status(409);
          return reply.send({ ok: false, error: { code: 'channelset.archived', message: 'Archived channelsets cannot be approved.' } });
        }
        if (msg === 'rip.channelset_invalid') {
          return sendBadRequest(reply, 'ChannelSet channelset_json is missing or has empty ordered_channels — cannot approve.');
        }
        throw err;
      }
    },
  );
}
