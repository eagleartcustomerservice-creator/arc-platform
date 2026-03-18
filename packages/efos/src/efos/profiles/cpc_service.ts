/**
 * EFOS CPC Service — Create, Approve, Archive Color Pipeline Configs
 *
 * Implements the governance lifecycle for CPCs:
 *
 *   createCpc()   — stage a new CPC (hash functional payload, persist)
 *   approveCpc()  — promote staged → approved (policy-check all deps)
 *   archiveCpc()  — demote approved → archived (event logged)
 *   loadCpc()     — load + validate CPC for job expansion
 *
 * All mutations are transactional and write events to efos_cpc_events.
 * Approvals additionally write to efos_cpc_approvals with a canonical
 * event hash for forensic verification.
 */

import type { Database } from 'better-sqlite3';
import { randomUUID } from 'node:crypto';
import { deepCanonicalStringify, sha256Hex } from '../../lib/canonical_json.js';

import type {
  CpcTransformBlock,
  CpcScreeningBlock,
  CpcFunctionalPayloadV1,
  ColorPipelineConfigV1,
  CpcApprovalEventV1,
} from './cpc_types.js';
import { CpcError } from './cpc_types.js';

// ── Helpers ─────────────────────────────────────────────────────────────────

function nowIso(): string {
  return new Date().toISOString();
}

function prefixId(prefix: string): string {
  return `${prefix}_${randomUUID()}`;
}

// ── Create ──────────────────────────────────────────────────────────────────

export interface CreateCpcArgs {
  name: string;
  description?: string | null;
  transform: CpcTransformBlock;
  screening: CpcScreeningBlock;
  transport_profile_id?: string | null;
  actor_id?: string;
}

export interface CreateCpcResult {
  cpc_id: string;
  cpc_sha256: string;
  status: 'staged';
}

/**
 * Create a new Color Pipeline Config in staged status.
 *
 * Computes cpc_sha256 from the functional payload. Duplicate sha256
 * is rejected (idempotent by content).
 *
 * Does NOT require dependencies to be approved at creation time.
 * Approval gate checks are deferred to approveCpc().
 */
export function createCpc(
  db: Database,
  args: CreateCpcArgs,
): CreateCpcResult {
  const t = nowIso();
  const cpc_id = prefixId('cpc');

  // Build functional payload and hash
  const payload: CpcFunctionalPayloadV1 = {
    schema_version: 1,
    transform: args.transform,
    screening: args.screening,
    transport_profile_id: args.transport_profile_id ?? null,
  };

  const cpc_json = deepCanonicalStringify(payload);
  const cpc_sha256 = sha256Hex(cpc_json);

  // Duplicate check
  const existing = db.prepare(
    'SELECT cpc_id FROM efos_color_pipeline_configs WHERE cpc_sha256 = ? LIMIT 1',
  ).get(cpc_sha256) as { cpc_id: string } | undefined;

  if (existing) {
    throw new CpcError(
      'color.cpc_duplicate_sha',
      `CPC with identical functional payload already exists: ${existing.cpc_id}`,
    );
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
        created_by, created_at, updated_at
      ) VALUES (?, 'staged', ?, ?,
        ?, ?,
        ?, ?, ?,
        ?, ?,
        ?, ?,
        ?, ?, ?,
        ?,
        ?, ?, ?)
    `).run(
      cpc_id,
      args.name,
      args.description ?? null,
      cpc_sha256,
      cpc_json,
      args.transform.source_profile_sha256,
      args.transform.device_profile_sha256,
      args.transform.device_link_profile_sha256 ?? null,
      args.transform.channelset_ref.channelset_id,
      args.transform.channelset_ref.channelset_sha256,
      args.screening.preset_id,
      args.screening.preset_sha256,
      args.transform.intent,
      args.transform.black_point_compensation ? 1 : 0,
      args.transform.white_point_adaptation,
      args.transport_profile_id ?? null,
      args.actor_id ?? null,
      t,
      t,
    );

    // Event
    db.prepare(`
      INSERT INTO efos_cpc_events
        (event_id, cpc_id, cpc_sha256, event_type, event_json, actor_id, created_at)
      VALUES (?, ?, ?, 'created', ?, ?, ?)
    `).run(
      prefixId('ce'),
      cpc_id,
      cpc_sha256,
      JSON.stringify({ name: args.name, cpc_sha256 }),
      args.actor_id ?? null,
      t,
    );
  })();

  return { cpc_id, cpc_sha256, status: 'staged' };
}

// ── Approve ─────────────────────────────────────────────────────────────────

export interface ApproveCpcArgs {
  cpc_id: string;
  admin_id: string;
  note?: string | null;
  attestFn?: (args: {
    kind: string;
    canonical_json: string;
    sha256: string;
  }) => string | Promise<string>;
}

export interface ApproveCpcResult {
  ok: true;
  cpc_id: string;
  cpc_sha256: string;
  approved_at: string;
  approval_id: string;
  approval_event_hash: string;
  approval_attestation_id: string | null;
  already_approved: boolean;
}

/**
 * Approve a staged CPC for production use.
 *
 * Hard policy checks:
 *   1. CPC must exist and be in staged status
 *   2. Source profile must be approved
 *   3. Device profile must be approved
 *   4. Device-link profile (if set) must be approved
 *   5. ChannelSet must be active
 *
 * Note: screening preset validation is hash-based (the preset_sha256
 * is part of the functional payload); the params_json was schema-validated
 * at CPC creation time.
 */
export async function approveCpc(
  db: Database,
  args: ApproveCpcArgs,
): Promise<ApproveCpcResult> {
  const { cpc_id, admin_id, note = null, attestFn } = args;

  // ── 1. Load CPC ────────────────────────────────────────────────────
  const row = db.prepare(`
    SELECT cpc_id, status, cpc_sha256, cpc_json,
           source_profile_sha256, device_profile_sha256, device_link_profile_sha256,
           channelset_id, channelset_sha256,
           screening_preset_id, screening_preset_sha256,
           approved_at, approval_attestation_id
    FROM efos_color_pipeline_configs
    WHERE cpc_id = ?
    LIMIT 1
  `).get(cpc_id) as Record<string, unknown> | undefined;

  if (!row) throw new CpcError('color.cpc_not_found');
  if (row.status === 'archived') throw new CpcError('color.cpc_archived');

  // Idempotent
  if (row.status === 'approved') {
    return {
      ok: true,
      cpc_id,
      cpc_sha256: row.cpc_sha256 as string,
      approved_at: (row.approved_at as string) ?? nowIso(),
      approval_id: '',
      approval_event_hash: '',
      approval_attestation_id: (row.approval_attestation_id as string) ?? null,
      already_approved: true,
    };
  }

  // ── 2. Policy-check: all referenced profiles must be approved ──────
  const checkProfile = (sha: string, label: string) => {
    const p = db.prepare(
      'SELECT approval_status, verified_at FROM efos_icc_profiles WHERE sha256 = ? LIMIT 1',
    ).get(sha) as { approval_status: string; verified_at: string | null } | undefined;
    if (!p) throw new CpcError('color.cpc_dep_not_approved', `${label} profile not found: ${sha}`);
    if (p.approval_status !== 'approved') {
      throw new CpcError('color.cpc_dep_not_approved', `${label} profile not approved: ${sha}`);
    }
  };

  checkProfile(row.source_profile_sha256 as string, 'source');
  checkProfile(row.device_profile_sha256 as string, 'device');
  if (row.device_link_profile_sha256) {
    checkProfile(row.device_link_profile_sha256 as string, 'device_link');
  }

  // ── 3. Policy-check: channelset must be approved ────────────────────
  const cs = db.prepare(
    'SELECT status FROM efos_channelsets WHERE channelset_id = ? LIMIT 1',
  ).get(row.channelset_id as string) as { status: string } | undefined;

  if (!cs) throw new CpcError('color.channelset_not_found');
  if (cs.status !== 'approved') throw new CpcError('color.channelset_not_active');

  // ── 4. Build canonical approval event ──────────────────────────────
  const approved_at = nowIso();
  const cpc_sha256 = row.cpc_sha256 as string;

  const event: CpcApprovalEventV1 = {
    schema_version: 1,
    event_type: 'cpc_approved',
    cpc_id,
    cpc_sha256,
    approved_at,
    approved_by: admin_id,
    note,
    deps: {
      source_profile_sha256: row.source_profile_sha256 as string,
      device_profile_sha256: row.device_profile_sha256 as string,
      device_link_profile_sha256: (row.device_link_profile_sha256 as string) ?? null,
      channelset_id: row.channelset_id as string,
      channelset_sha256: row.channelset_sha256 as string,
      screening_preset_id: row.screening_preset_id as string,
      screening_preset_sha256: row.screening_preset_sha256 as string,
    },
  };

  const event_canon = deepCanonicalStringify(event);
  const approval_event_hash = sha256Hex(event_canon);

  // ── 5. Optional attestation ────────────────────────────────────────
  let approval_attestation_id: string | null = null;
  if (attestFn) {
    approval_attestation_id = await attestFn({
      kind: 'cpc_approval',
      canonical_json: event_canon,
      sha256: approval_event_hash,
    });
  }

  // ── 6. Transactional mutation ──────────────────────────────────────
  const approval_id = prefixId('cpa');

  db.transaction(() => {
    db.prepare(`
      UPDATE efos_color_pipeline_configs
      SET status = 'approved',
          approved_at = ?,
          approved_by = ?,
          approval_note = ?,
          approval_attestation_id = ?,
          updated_at = ?
      WHERE cpc_id = ?
    `).run(approved_at, admin_id, note, approval_attestation_id, approved_at, cpc_id);

    db.prepare(`
      INSERT INTO efos_cpc_approvals
        (approval_id, cpc_id, cpc_sha256, approved_by, approved_at,
         note, approval_event_hash, approval_attestation_id)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      approval_id, cpc_id, cpc_sha256, admin_id, approved_at,
      note, approval_event_hash, approval_attestation_id,
    );

    db.prepare(`
      INSERT INTO efos_cpc_events
        (event_id, cpc_id, cpc_sha256, event_type, event_json, actor_id, created_at)
      VALUES (?, ?, ?, 'approved', ?, ?, ?)
    `).run(
      prefixId('ce'), cpc_id, cpc_sha256,
      JSON.stringify(event), admin_id, approved_at,
    );
  })();

  return {
    ok: true,
    cpc_id,
    cpc_sha256,
    approved_at,
    approval_id,
    approval_event_hash,
    approval_attestation_id,
    already_approved: false,
  };
}

// ── Archive ─────────────────────────────────────────────────────────────────

/**
 * Archive a CPC — removes from production eligibility.
 * Archived CPCs remain queryable for historical verification.
 */
export function archiveCpc(
  db: Database,
  cpc_id: string,
  admin_id: string,
  note?: string | null,
): void {
  const t = nowIso();

  const row = db.prepare(
    'SELECT cpc_id, status, cpc_sha256 FROM efos_color_pipeline_configs WHERE cpc_id = ? LIMIT 1',
  ).get(cpc_id) as { cpc_id: string; status: string; cpc_sha256: string } | undefined;

  if (!row) throw new CpcError('color.cpc_not_found');
  if (row.status === 'archived') return; // idempotent

  db.transaction(() => {
    db.prepare(`
      UPDATE efos_color_pipeline_configs
      SET status = 'archived', updated_at = ?
      WHERE cpc_id = ?
    `).run(t, cpc_id);

    db.prepare(`
      INSERT INTO efos_cpc_events
        (event_id, cpc_id, cpc_sha256, event_type, event_json, actor_id, created_at)
      VALUES (?, ?, ?, 'archived', ?, ?, ?)
    `).run(
      prefixId('ce'), cpc_id, row.cpc_sha256,
      JSON.stringify({ note: note ?? null, archived_by: admin_id }),
      admin_id, t,
    );
  })();
}

// ── Load (for job expansion) ────────────────────────────────────────────────

export interface CpcRow {
  cpc_id: string;
  status: string;
  name: string;
  description: string | null;
  cpc_sha256: string;
  cpc_json: string;
  source_profile_sha256: string;
  device_profile_sha256: string;
  device_link_profile_sha256: string | null;
  channelset_id: string;
  channelset_sha256: string;
  screening_preset_id: string;
  screening_preset_sha256: string;
  intent: string;
  bpc: number;
  adaptation: string;
  transport_profile_id: string | null;
  approved_at: string | null;
  approved_by: string | null;
  approval_note: string | null;
  approval_attestation_id: string | null;
  created_at: string;
  updated_at: string;
}

/**
 * Load an approved CPC by ID, enforcing governance gates.
 *
 * Used at job creation time to expand the CPC into a full snapshot.
 */
export function loadApprovedCpc(db: Database, cpc_id: string): CpcRow {
  const row = db.prepare(`
    SELECT cpc_id, status, name, description,
           cpc_sha256, cpc_json,
           source_profile_sha256, device_profile_sha256, device_link_profile_sha256,
           channelset_id, channelset_sha256,
           screening_preset_id, screening_preset_sha256,
           intent, bpc, adaptation,
           transport_profile_id,
           approved_at, approved_by, approval_note, approval_attestation_id,
           created_at, updated_at
    FROM efos_color_pipeline_configs
    WHERE cpc_id = ?
    LIMIT 1
  `).get(cpc_id) as CpcRow | undefined;

  if (!row) throw new CpcError('color.cpc_not_found');
  if (row.status !== 'approved') throw new CpcError('color.cpc_not_approved');
  if (!row.approved_at || !row.approved_by) throw new CpcError('color.cpc_approval_missing');

  return row;
}
