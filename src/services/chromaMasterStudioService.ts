import { createHash, randomUUID } from 'node:crypto';
import type { Database } from 'better-sqlite3';
import type { FastifyBaseLogger } from 'fastify';
import Ajv from 'ajv';
import { canonicalize } from 'json-canonicalize';
import {
  CMS_EDIT_OPS,
  CMS_WORKING_SPACES,
  CMS_BLEND_MODES_V1,
  CMS_SESSION_STATUSES,
  CMS_CHART_TYPES,
  CMS_METRICS_PACK_STATUSES,
  CMS_COLOR_SPEC_STATUSES,
  CMS_COLOR_SPEC_INTENTS,
  cmsEditGraphSchema,
  cmsEditGraphV2Schema,
  cmsExportSpecSchema,
  isCmsEditGraphV2,
  type CmsEditGraph,
  type CmsEditGraphOp,
  type CmsEditGraphV2,
  type CmsAnyGraph,
  type CmsExportSpec,
  type CmsRenderKind,
  type CmsRenderStatus,
  type CmsSessionStatus,
  type CmsChartType,
  type CmsMetricsPackStatus,
  type CmsMetricsPackRow,
  type CmsMeasurementRow,
  type CmsScorecardRow,
  type CmsMeasurementPatch,
  type CmsColorSpecRow,
  type CmsColorSpecStatus,
  type CmsColorSpecIntent,
} from '../schemas/cms.js';
import { computeColorMetrics, type ColorMetrics } from '../color/de00.js';
import { buildCpcSnapshot } from '../../modules/chroma_master_studio/api/cpcSnapshot.js';
import {
  buildRenderFingerprint,
  getRenderExecutionIdentity,
  sha256HexUtf8,
  stableJson,
} from '../../modules/chroma_master_studio/worker/fingerprint.js';
import { kernelHashV1, PROOF_ENCODER_SPEC, sha256buf } from '../cms/kernel/kernelHash.js';
import {
  buildAdjustLutRegistry,
  parseAndVerifyRegistry,
  type AdjustLutRegistry,
  type StorageAdapter,
} from '../cms/kernel/adjustLutRegistry.js';

// TS helper aliases for strict mode readability
// (Schema constants are exported as readonly tuples.)
const SESSION_STATUS_SET = new Set<string>(CMS_SESSION_STATUSES as readonly string[]);
const EDIT_OP_SET = new Set<string>(CMS_EDIT_OPS as readonly string[]);
const WORKING_SPACE_SET = new Set<string>(CMS_WORKING_SPACES as readonly string[]);
type ReproductionWorkingSpace = 'hasselblad_rgb' | 'hasselblad_lstar_rgb' | 'adobe_rgb_1998';
const REPRODUCTION_WORKING_SPACE_SET = new Set<ReproductionWorkingSpace>([
  'hasselblad_rgb',
  'hasselblad_lstar_rgb',
  'adobe_rgb_1998',
]);
const ADOBE_RGB_1998_PROFILE_REF = process.env.CMS_ADOBE_RGB_1998_ICC_PATH?.trim() || null;
const REPRODUCTION_WORKING_SPACE_PROFILE_REF: Record<ReproductionWorkingSpace, string | null> = {
  hasselblad_rgb: null,
  hasselblad_lstar_rgb: null,
  adobe_rgb_1998: ADOBE_RGB_1998_PROFILE_REF,
};
/**
 * Ops considered parity-safe across the current proof + master server pipelines.
 * Any other known op is treated as preview-only until server parity is implemented.
 */
const PARITY_SAFE_RENDER_OPS = new Set<string>([
  'white_balance',
  'exposure',
  'contrast',
  'curves',
  'curves_v1',
  'curves_v2',
  'levels',
  'saturation',
  'hsl',
  'clarity',
  'sharpen',
  'crop',
  'rotate',
]);

type ParsedGraphOpEntry = {
  op: string;
  params: Record<string, unknown>;
};

type FlattenedGraphForParity = {
  ops: ParsedGraphOpEntry[];
  structural_blockers: string[];
};

export type CmsGraphParityReport = {
  parity: 'ok' | 'preview_only';
  ops: {
    proofable: string[];
    preview_only: string[];
    unknown: string[];
  };
  blockers: string[];
  structural_blockers: string[];
  effective_ops: string[];
};

function toParsedOps(value: unknown): ParsedGraphOpEntry[] {
  if (!Array.isArray(value)) return [];
  const out: ParsedGraphOpEntry[] = [];
  for (const entry of value) {
    if (!entry || typeof entry !== 'object') continue;
    const opRaw = (entry as { op?: unknown }).op;
    const op = typeof opRaw === 'string' ? opRaw.trim() : '';
    if (!op) continue;
    const paramsRaw = (entry as { params?: unknown }).params;
    const params = paramsRaw && typeof paramsRaw === 'object' && !Array.isArray(paramsRaw)
      ? paramsRaw as Record<string, unknown>
      : {};
    out.push({ op, params });
  }
  return out;
}

function flattenGraphForParity(graphJson: string): FlattenedGraphForParity {
  let parsed: unknown;
  try {
    parsed = JSON.parse(graphJson);
  } catch {
    throw new CmsServiceError(500, 'cms.graph.parse_failed', 'Failed to parse graph_json for parity checks');
  }

  if (!parsed || typeof parsed !== 'object') {
    return { ops: [], structural_blockers: ['graph: expected object payload'] };
  }

  const graph = parsed as Record<string, unknown>;
  if (graph.schema !== 'cms.edit_graph.v2') {
    return { ops: toParsedOps(graph.ops), structural_blockers: [] };
  }

  const baseOps = toParsedOps(graph.base_ops);
  const layersRaw = Array.isArray(graph.layers) ? graph.layers : [];
  const activeLayers = layersRaw.filter((layer) => {
    if (!layer || typeof layer !== 'object') return false;
    const rec = layer as Record<string, unknown>;
    const enabled = rec.enabled !== false;
    const muted = rec.muted === true;
    if (!enabled || muted) return false;
    return toParsedOps(rec.ops).length > 0;
  }) as Array<Record<string, unknown>>;

  const hasSolo = activeLayers.some((layer) => layer.solo === true);
  const targetLayers = hasSolo ? activeLayers.filter((layer) => layer.solo === true) : activeLayers;

  const structuralBlockers: string[] = [];
  const ops: ParsedGraphOpEntry[] = [...baseOps];

  for (let i = 0; i < targetLayers.length; i++) {
    const layer = targetLayers[i];
    const layerId = typeof layer.layer_id === 'string' && layer.layer_id.trim().length > 0
      ? layer.layer_id.trim()
      : `layer_${i + 1}`;

    const blendMode = typeof layer.blend_mode === 'string' ? layer.blend_mode.trim().toLowerCase() : 'normal';
    if (blendMode !== 'normal') {
      structuralBlockers.push(`${layerId}: blend_mode=${blendMode} is not server parity-safe`);
    }

    const opacity = Number(layer.opacity ?? 1);
    if (!Number.isFinite(opacity) || Math.abs(opacity - 1) > 1e-6) {
      structuralBlockers.push(`${layerId}: opacity=${String(layer.opacity ?? 1)} is not server parity-safe`);
    }

    const mask = layer.mask;
    if (mask && typeof mask === 'object') {
      const strokes = (mask as Record<string, unknown>).params
        ? (mask as Record<string, unknown>).params as Record<string, unknown>
        : null;
      const strokeList = strokes && Array.isArray(strokes.strokes) ? strokes.strokes : null;
      if (!strokeList || strokeList.length > 0) {
        structuralBlockers.push(`${layerId}: masks are not server parity-safe`);
      }
    }

    ops.push(...toParsedOps(layer.ops));
  }

  return { ops, structural_blockers: structuralBlockers };
}

export function classifyGraphParity(graphJson: string): CmsGraphParityReport {
  const flattened = flattenGraphForParity(graphJson);

  const proofable: string[] = [];
  const previewOnly: string[] = [];
  const unknown: string[] = [];
  const paramBlockers: string[] = [];

  const pushUnique = (bucket: string[], value: string): void => {
    if (!bucket.includes(value)) bucket.push(value);
  };

  const opNames = flattened.ops.map((entry) => entry.op);
  for (const entry of flattened.ops) {
    const op = entry.op;
    if (PARITY_SAFE_RENDER_OPS.has(op)) {
      pushUnique(proofable, op);
    } else if (EDIT_OP_SET.has(op)) {
      pushUnique(previewOnly, op);
    } else {
      pushUnique(unknown, op);
    }

    // Parameter-level parity guardrails (op is known, but specific params are not parity-safe).
    if (op === 'rotate') {
      const deg = Number(entry.params.degrees ?? entry.params.deg ?? 0);
      if (Number.isFinite(deg)) {
        const nearest = Math.round(deg / 90) * 90;
        if (Math.abs(deg - nearest) > 1e-6) {
          pushUnique(paramBlockers, 'rotate: non-right-angle rotation is not proof parity-safe');
        }
      }
    }
  }

  const blockers = [
    ...previewOnly.map((op) => `${op}: not supported in server parity pipeline`),
    ...unknown.map((op) => `${op}: unknown operation`),
    ...paramBlockers,
    ...flattened.structural_blockers,
  ];

  return {
    parity: blockers.length === 0 ? 'ok' : 'preview_only',
    ops: {
      proofable,
      preview_only: previewOnly,
      unknown,
    },
    blockers,
    structural_blockers: flattened.structural_blockers,
    effective_ops: opNames,
  };
}

const SHA256_RE = /^[a-fA-F0-9]{64}$/;
const MIME_RE = /^[a-z0-9.+-]+\/[a-z0-9.+-]+$/i;

const ajv = new Ajv({ allErrors: true, strict: false });
const validateEditGraph = ajv.compile<CmsEditGraph>(cmsEditGraphSchema as any);
const validateEditGraphV2 = ajv.compile<CmsEditGraphV2>(cmsEditGraphV2Schema as any);
const validateExportSpec = ajv.compile<CmsExportSpec>(cmsExportSpecSchema as any);

export type CmsSessionRow = {
  id: string;
  asset_id: string;
  input_object_key: string;
  input_sha256: string;
  input_mime: string;
  status: CmsSessionStatus;
  policy_id: string;
  cpc_id: string | null;
  cpc_snapshot_json: string | null;
  cpc_snapshot_sha256: string | null;
  metrics_pack_id: string | null;
  color_spec_id: string | null;
  pipeline_version: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
  // Quarantine overlay (migration 352)
  quarantine_status: string | null;
  quarantine_reason: string | null;
  quarantine_incident_id: string | null;
  quarantine_approval_request_id: string | null;
  quarantined_at: string | null;
  quarantined_by: string | null;
  // Adjustment LUT registry (migration 372 — session-level, legacy)
  adjust_lut_registry_json: string | null;
  adjust_lut_registry_sha256: string | null;
  // Active recipe pointer (migration 373)
  active_recipe_id: string | null;
};

export type CmsGraphRow = {
  id: string;
  session_id: string;
  version: number;
  graph_json: string;
  graph_sha256: string;
  created_by: string;
  created_at: string;
};

export type CmsRenderRow = {
  id: string;
  session_id: string;
  graph_sha256: string;
  kind: CmsRenderKind;
  status: CmsRenderStatus;
  recipe_id: string | null;
  render_fingerprint_sha256: string | null;
  export_spec_json: string | null;
  export_spec_sha256: string | null;
  preview_size: number | null;
  engine_build_id: string | null;
  worker_version: string | null;
  out_object_key: string | null;
  out_sha256: string | null;
  out_bytes: number | null;
  out_width: number | null;
  out_height: number | null;
  out_dpi_x: number | null;
  out_dpi_y: number | null;
  out_icc_profile_sha256: string | null;
  error_code: string | null;
  error_message: string | null;
  created_at: string;
  started_at: string | null;
  finished_at: string | null;
  // Lineage columns (migration 350)
  input_object_key: string | null;
  input_fingerprint: string | null;
  recipe_hash: string | null;
  kernel_hash: string | null;
  output_profile_ref: string | null;
  encoder_spec: string | null;
};

export type CmsManifestRow = {
  id: string;
  session_id: string;
  graph_sha256: string;
  manifest_json: string;
  manifest_sha256: string;
  attestation_id: string | null;
  created_at: string;
  engine_build_id: string | null;
  worker_version: string | null;
  sharp_version: string | null;
  node_version: string | null;
};

export type CmsIncidentRow = {
  id: string;
  subject_type: string;
  subject_id: string;
  severity: string;
  status: string;
  title: string;
  details_json: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
  acknowledged_at: string | null;
  acknowledged_by: string | null;
  resolved_at: string | null;
  resolved_by: string | null;
};

export type CmsEditRecipeRow = {
  id: string;
  session_id: string;
  graph_id: string;
  graph_sha256: string;
  recipe_json: string;
  recipe_hash: string;
  status: 'draft' | 'committed';
  committed_at: string | null;
  committed_by: string | null;
  commit_message: string | null;
  pipeline_version: string | null;
  adjust_lut_registry_json: string | null;
  adjust_lut_registry_sha256: string | null;
  created_by: string;
  created_at: string;
};

export type CmsSessionListFilters = {
  status?: CmsSessionStatus;
  asset_id?: string;
  cursor?: string;
  limit?: number;
};

export class CmsServiceError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = 'CmsServiceError';
  }
}

export interface CmsNotifyAdapter {
  sendEmail: (to: string, subject: string, html: string) => Promise<void>;
}

export class ChromaMasterStudioService {
  constructor(
    private readonly db: Database,
    private readonly logger: FastifyBaseLogger,
    private readonly storage?: { getObjectBytes: (objectKey: string) => Promise<Buffer>; putObjectBytes?: (objectKey: string, data: Buffer, mime?: string) => Promise<void> },
    private readonly notify?: CmsNotifyAdapter,
  ) {}

  createSession(input: {
    asset_id: string;
    input_object_key: string;
    input_sha256: string;
    input_mime: string;
    policy_id?: string;
    cpc_id?: string;
    color_spec_id?: string;
    pipeline_version?: string;
    created_by: string;
  }): CmsSessionRow {
    if (!input.asset_id?.trim()) {
      throw new CmsServiceError(400, 'INVALID_REQUEST', 'asset_id is required');
    }
    if (!input.input_object_key?.trim()) {
      throw new CmsServiceError(400, 'INVALID_REQUEST', 'input_object_key is required');
    }
    // input_sha256 is optional — if empty, use a zero placeholder (updated later by pipeline)
    const inputSha256 = input.input_sha256?.trim() || '';
    const hasSha256 = SHA256_RE.test(inputSha256);
    const resolvedSha256 = hasSha256 ? inputSha256.toLowerCase() : '0'.repeat(64);

    if (!MIME_RE.test(input.input_mime)) {
      throw new CmsServiceError(400, 'INVALID_REQUEST', 'input_mime must be a valid MIME type');
    }
    // cpc_id is optional — if not provided, resolve the latest approved CPC
    let cpcId = String(input.cpc_id ?? input.policy_id ?? '').trim();
    if (!cpcId) {
      const latestCpc = this.db.prepare(
        "SELECT id FROM cpc WHERE approval_state = 'approved' ORDER BY approved_at DESC LIMIT 1",
      ).get() as { id: string } | undefined;
      if (!latestCpc) {
        throw new CmsServiceError(400, 'cms.session.cpc_id.required', 'No approved CPC found — provide cpc_id explicitly');
      }
      cpcId = latestCpc.id;
    }
    const cpc = this.loadApprovedCpcForSession(cpcId);
    const { json: cpcSnapshotJson, sha256: cpcSnapshotSha256 } = buildCpcSnapshot(cpc);

    // Resolve color_spec_id: explicit > active default > null
    let colorSpecId = input.color_spec_id?.trim() ?? null;
    if (!colorSpecId) {
      const activeSpec = this.db.prepare(
        "SELECT id FROM cms_color_specs WHERE status = 'active' ORDER BY updated_at DESC LIMIT 1",
      ).get() as { id: string } | undefined;
      colorSpecId = activeSpec?.id ?? null;
    }

    const id = prefixedId('cms');
    const now = new Date().toISOString();

    this.db.prepare(
      `INSERT INTO cms_sessions (
        id, asset_id, input_object_key, input_sha256, input_mime,
        status, policy_id, cpc_id, cpc_snapshot_json, cpc_snapshot_sha256,
        color_spec_id, pipeline_version,
        created_by, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, 'draft', ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      id,
      input.asset_id,
      input.input_object_key,
      resolvedSha256,
      input.input_mime,
      cpcId, // legacy alias: policy_id
      cpcId,
      cpcSnapshotJson,
      cpcSnapshotSha256,
      colorSpecId,
      input.pipeline_version?.trim() ?? null,
      input.created_by,
      now,
      now,
    );

    const session = this.getSessionById(id);
    if (!session) {
      throw new CmsServiceError(500, 'INTERNAL_ERROR', 'Failed to load created CMS session');
    }

    return session;
  }

  listSessions(filters: CmsSessionListFilters = {}): { items: CmsSessionRow[]; next_cursor: string | null } {
    const clauses: string[] = [];
    const params: unknown[] = [];

    if (filters.status) {
      if (!SESSION_STATUS_SET.has(filters.status)) {
        throw new CmsServiceError(400, 'INVALID_REQUEST', `Invalid status: ${filters.status}`);
      }
      clauses.push('status = ?');
      params.push(filters.status);
    }

    if (filters.asset_id) {
      clauses.push('asset_id = ?');
      params.push(filters.asset_id);
    }

    if (filters.cursor) {
      clauses.push('updated_at < ?');
      params.push(filters.cursor);
    }

    const limit = clampLimit(filters.limit, 25, 1, 200);
    const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';

    const sql = `
      SELECT *
      FROM cms_sessions
      ${where}
      ORDER BY updated_at DESC
      LIMIT ?
    `;

    const rows = this.db.prepare(sql).all(...params, limit) as CmsSessionRow[];
    const nextCursor = rows.length === limit ? rows[rows.length - 1].updated_at : null;

    return { items: rows, next_cursor: nextCursor };
  }

  getSessionById(sessionId: string): CmsSessionRow | null {
    const row = this.db
      .prepare('SELECT * FROM cms_sessions WHERE id = ?')
      .get(sessionId) as CmsSessionRow | undefined;
    return row ?? null;
  }

  updateSessionStatus(sessionId: string, status: CmsSessionStatus): CmsSessionRow {
    if (!SESSION_STATUS_SET.has(status)) {
      throw new CmsServiceError(400, 'INVALID_REQUEST', `Invalid session status: ${status}`);
    }

    const updated = this.db.prepare(
      'UPDATE cms_sessions SET status = ?, updated_at = ? WHERE id = ?',
    ).run(status, new Date().toISOString(), sessionId);

    if (updated.changes === 0) {
      throw new CmsServiceError(404, 'NOT_FOUND', `CMS session ${sessionId} not found`);
    }

    const row = this.getSessionById(sessionId);
    if (!row) {
      throw new CmsServiceError(500, 'INTERNAL_ERROR', 'Failed to reload CMS session after update');
    }

    return row;
  }

  createGraph(sessionId: string, graphInput: unknown, createdBy: string): { graph: CmsGraphRow; duplicate: boolean } {
    this.requireSession(sessionId);

    const normalized = normalizeAnyGraph(graphInput);
    const graphJson = canonicalize(normalized as object);
    const graphSha = sha256Hex(graphJson);

    const existing = this.db.prepare(
      'SELECT * FROM cms_edit_graphs WHERE session_id = ? AND graph_sha256 = ?',
    ).get(sessionId, graphSha) as CmsGraphRow | undefined;

    if (existing) {
      return { graph: existing, duplicate: true };
    }

    const versionRow = this.db.prepare(
      'SELECT COALESCE(MAX(version), 0) AS max_version FROM cms_edit_graphs WHERE session_id = ?',
    ).get(sessionId) as { max_version: number };

    const nextVersion = (versionRow?.max_version ?? 0) + 1;
    const graphId = prefixedId('cmg');
    const now = new Date().toISOString();

    try {
      this.db.prepare(
        `INSERT INTO cms_edit_graphs (
          id, session_id, version, graph_json, graph_sha256, created_by, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      ).run(graphId, sessionId, nextVersion, graphJson, graphSha, createdBy, now);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn({ error: message, session_id: sessionId, graph_sha256: graphSha }, 'CMS graph insert conflict');

      const retry = this.db.prepare(
        'SELECT * FROM cms_edit_graphs WHERE session_id = ? AND graph_sha256 = ?',
      ).get(sessionId, graphSha) as CmsGraphRow | undefined;

      if (retry) {
        return { graph: retry, duplicate: true };
      }

      throw error;
    }

    this.touchSession(sessionId);

    const inserted = this.getGraphById(graphId);
    if (!inserted) {
      throw new CmsServiceError(500, 'INTERNAL_ERROR', 'Failed to load created CMS graph');
    }

    return { graph: inserted, duplicate: false };
  }

  listGraphs(sessionId: string): CmsGraphRow[] {
    this.requireSession(sessionId);
    return this.db
      .prepare('SELECT * FROM cms_edit_graphs WHERE session_id = ? ORDER BY version DESC')
      .all(sessionId) as CmsGraphRow[];
  }

  getGraphById(graphId: string): CmsGraphRow | null {
    const row = this.db
      .prepare('SELECT * FROM cms_edit_graphs WHERE id = ?')
      .get(graphId) as CmsGraphRow | undefined;
    return row ?? null;
  }

  queuePreviewRender(input: {
    session_id: string;
    graph_sha256: string;
    size: 1024 | 2048;
  }): { render: CmsRenderRow; queued: boolean; deduped: boolean } {
    const session = this.requireSession(input.session_id);
    this.ensureSessionHasCpcSnapshot(session);
    this.requireGraphSha(input.session_id, input.graph_sha256);

    if (![1024, 2048].includes(input.size)) {
      throw new CmsServiceError(400, 'INVALID_REQUEST', 'preview size must be 1024 or 2048');
    }

    const { engine_build_id, worker_version } = this.getRenderIdentity();
    const cpcSnapshotSha = this.normalizeRequiredSha(
      session.cpc_snapshot_sha256,
      'cms.session.cpc_snapshot.invalid',
      'session cpc_snapshot_sha256 must be a 64-char hex sha256',
    );
    const fp = buildRenderFingerprint({
      input_sha256: session.input_sha256,
      graph_sha256: input.graph_sha256,
      cpc_snapshot_sha256: cpcSnapshotSha,
      kind: 'preview',
      preview_size: input.size,
      export_spec_sha256: null,
      engine_build_id,
      worker_version,
    });
    const renderId = prefixedId('cmr');
    const now = new Date().toISOString();

    try {
      this.db.prepare(
        `INSERT INTO cms_renders (
          id, session_id, graph_sha256, kind, status, created_at,
          preview_size, render_fingerprint_sha256, engine_build_id, worker_version
        ) VALUES (?, ?, ?, 'preview', 'queued', ?, ?, ?, ?, ?)`,
      ).run(
        renderId,
        input.session_id,
        input.graph_sha256.toLowerCase(),
        now,
        input.size,
        fp,
        engine_build_id,
        worker_version,
      );
    } catch (error: unknown) {
      if (!this.isUniqueConstraint(error)) {
        throw error;
      }
      const existing = this.getRenderByFingerprint(input.session_id, 'preview', fp);
      if (existing) {
        return { render: existing, queued: false, deduped: true };
      }
      throw error;
    }

    this.db.prepare(
      'UPDATE cms_sessions SET status = ?, updated_at = ? WHERE id = ?',
    ).run('rendering', now, input.session_id);

    const render = this.getRenderById(renderId);
    if (!render) {
      throw new CmsServiceError(500, 'INTERNAL_ERROR', 'Failed to load queued preview render');
    }

    return { render, queued: true, deduped: false };
  }

  queueMasterExport(input: {
    session_id: string;
    graph_sha256: string;
    export_spec: unknown;
  }): { render: CmsRenderRow; queued: boolean; deduped: boolean; export_spec: CmsExportSpec } {
    const session = this.requireSession(input.session_id);
    this.ensureSessionHasCpcSnapshot(session);
    const graphRow = this.requireGraphSha(input.session_id, input.graph_sha256);
    this.ensureGraphExportSafe(graphRow);

    const exportSpec = normalizeExportSpec(input.export_spec);
    const exportSpecJson = stableJson(exportSpec);
    const exportSpecSha = sha256HexUtf8(exportSpecJson);
    const { engine_build_id, worker_version } = this.getRenderIdentity();
    const cpcSnapshotSha = this.normalizeRequiredSha(
      session.cpc_snapshot_sha256,
      'cms.session.cpc_snapshot.invalid',
      'session cpc_snapshot_sha256 must be a 64-char hex sha256',
    );
    const fp = buildRenderFingerprint({
      input_sha256: session.input_sha256,
      graph_sha256: input.graph_sha256,
      cpc_snapshot_sha256: cpcSnapshotSha,
      kind: 'master',
      preview_size: null,
      export_spec_sha256: exportSpecSha,
      engine_build_id,
      worker_version,
    });

    const renderId = prefixedId('cmr');
    const now = new Date().toISOString();

    try {
      this.db.prepare(
        `INSERT INTO cms_renders (
          id, session_id, graph_sha256, kind, status, created_at,
          export_spec_json, export_spec_sha256, render_fingerprint_sha256, engine_build_id, worker_version
        ) VALUES (?, ?, ?, 'master', 'queued', ?, ?, ?, ?, ?, ?)`,
      ).run(
        renderId,
        input.session_id,
        input.graph_sha256.toLowerCase(),
        now,
        exportSpecJson,
        exportSpecSha,
        fp,
        engine_build_id,
        worker_version,
      );
    } catch (error: unknown) {
      if (!this.isUniqueConstraint(error)) {
        throw error;
      }
      const existing = this.getRenderByFingerprint(input.session_id, 'master', fp);
      if (existing) {
        return { render: existing, queued: false, deduped: true, export_spec: exportSpec };
      }
      throw error;
    }

    this.db.prepare(
      'UPDATE cms_sessions SET status = ?, updated_at = ? WHERE id = ?',
    ).run('exporting', now, input.session_id);

    const render = this.getRenderById(renderId);
    if (!render) {
      throw new CmsServiceError(500, 'INTERNAL_ERROR', 'Failed to load queued master render');
    }

    return { render, queued: true, deduped: false, export_spec: exportSpec };
  }

  getRenderById(renderId: string): CmsRenderRow | null {
    const row = this.db
      .prepare('SELECT * FROM cms_renders WHERE id = ?')
      .get(renderId) as CmsRenderRow | undefined;
    return row ?? null;
  }

  /**
   * Audit-grade verification: recompute a render's fingerprint from its
   * constituent hashes and compare to the stored render_fingerprint_sha256.
   */
  verifyRenderFingerprint(renderId: string): {
    ok: boolean;
    status: 'match' | 'mismatch' | 'missing' | 'invalid';
    stored_fp: string | null;
    expected_fp: string | null;
    derived_export_spec_sha256?: string | null;
    mismatch_reason_code: string | null;
    lineage?: {
      input_object_key: string | null;
      input_fingerprint: string | null;
      recipe_hash: string | null;
      kernel_hash: string | null;
      output_profile_ref: string | null;
      encoder_spec: string | null;
    };
  } {
    const render = this.getRenderById(renderId);
    if (!render) {
      throw new CmsServiceError(404, 'cms.render.not_found', `CMS render ${renderId} not found`);
    }

    const session = this.getSessionById(render.session_id);
    if (!session) {
      throw new CmsServiceError(404, 'cms.session.not_found', `CMS session ${render.session_id} not found`);
    }

    const stored_fp = render.render_fingerprint_sha256 ?? null;
    if (!stored_fp) {
      return {
        ok: false,
        status: 'missing',
        stored_fp: null,
        expected_fp: null,
        mismatch_reason_code: 'cms.render.fingerprint.missing',
      };
    }

    // Validate required fields for recomputation
    if (!session.input_sha256) {
      return {
        ok: false, status: 'invalid', stored_fp, expected_fp: null,
        mismatch_reason_code: 'session.input_sha256.missing',
      };
    }
    if (!session.cpc_snapshot_sha256) {
      return {
        ok: false, status: 'invalid', stored_fp, expected_fp: null,
        mismatch_reason_code: 'session.cpc_snapshot_sha256.missing',
      };
    }
    if (!render.graph_sha256) {
      return {
        ok: false, status: 'invalid', stored_fp, expected_fp: null,
        mismatch_reason_code: 'render.graph_sha256.missing',
      };
    }

    const engine_build_id = render.engine_build_id ?? 'dev';
    const worker_version = render.worker_version ?? 'v1';

    if (render.kind === 'preview') {
      const expected_fp = buildRenderFingerprint({
        input_sha256: session.input_sha256,
        graph_sha256: render.graph_sha256,
        cpc_snapshot_sha256: session.cpc_snapshot_sha256,
        kind: 'preview',
        preview_size: render.preview_size ?? 1024,
        export_spec_sha256: null,
        engine_build_id,
        worker_version,
      });
      const match = expected_fp === stored_fp;
      return {
        ok: match,
        status: match ? 'match' : 'mismatch',
        stored_fp,
        expected_fp,
        mismatch_reason_code: match ? null : 'cms.render.fingerprint.mismatch',
      };
    }

    if (render.kind === 'master') {
      let export_spec_sha256 = render.export_spec_sha256 ?? '';
      let derived_export_spec_sha256: string | null = null;

      // Defensive: recompute export_spec_sha256 if missing but JSON is present
      if (!export_spec_sha256 && render.export_spec_json) {
        export_spec_sha256 = sha256HexUtf8(render.export_spec_json);
        derived_export_spec_sha256 = export_spec_sha256;
      }

      if (!export_spec_sha256) {
        return {
          ok: false, status: 'invalid', stored_fp, expected_fp: null,
          mismatch_reason_code: 'render.export_spec_sha256.missing',
        };
      }

      const expected_fp = buildRenderFingerprint({
        input_sha256: session.input_sha256,
        graph_sha256: render.graph_sha256,
        cpc_snapshot_sha256: session.cpc_snapshot_sha256,
        kind: 'master',
        preview_size: null,
        export_spec_sha256,
        engine_build_id,
        worker_version,
      });
      const match = expected_fp === stored_fp;
      return {
        ok: match,
        status: match ? 'match' : 'mismatch',
        stored_fp,
        expected_fp,
        derived_export_spec_sha256,
        mismatch_reason_code: match ? null : 'cms.render.fingerprint.mismatch',
      };
    }

    if (render.kind === 'proof') {
      const expected_fp = buildRenderFingerprint({
        input_sha256: session.input_sha256,
        graph_sha256: render.graph_sha256,
        cpc_snapshot_sha256: session.cpc_snapshot_sha256,
        kind: 'proof',
        preview_size: null,
        export_spec_sha256: null,
        engine_build_id,
        worker_version,
      });
      const match = expected_fp === stored_fp;
      return {
        ok: match,
        status: match ? 'match' : 'mismatch',
        stored_fp,
        expected_fp,
        mismatch_reason_code: match ? null : 'cms.render.fingerprint.mismatch',
        lineage: {
          input_object_key: render.input_object_key,
          input_fingerprint: render.input_fingerprint,
          recipe_hash: render.recipe_hash,
          kernel_hash: render.kernel_hash,
          output_profile_ref: render.output_profile_ref,
          encoder_spec: render.encoder_spec,
        },
      };
    }

    return {
      ok: false,
      status: 'invalid',
      stored_fp,
      expected_fp: null,
      mismatch_reason_code: 'render.kind.invalid',
    };
  }

  /* ------------------------------------------------------------------ */
  /*  Edit Recipes                                                       */
  /* ------------------------------------------------------------------ */

  createEditRecipe(sessionId: string, createdBy: string): CmsEditRecipeRow {
    const session = this.requireSession(sessionId);

    // Get the latest graph for this session
    const latestGraph = this.db.prepare(
      'SELECT * FROM cms_edit_graphs WHERE session_id = ? ORDER BY version DESC LIMIT 1',
    ).get(sessionId) as CmsGraphRow | undefined;

    if (!latestGraph) {
      throw new CmsServiceError(400, 'cms.recipe.no_graph', 'Session has no edit graphs');
    }

    const recipeEnvelope = {
      schema: 'cms.edit_recipe.v1',
      session_id: sessionId,
      graph_id: latestGraph.id,
      graph_sha256: latestGraph.graph_sha256,
      graph_version: latestGraph.version,
      color_spec_id: session.color_spec_id ?? null,
      pipeline_version: session.pipeline_version ?? null,
      metrics_pack_id: session.metrics_pack_id ?? null,
      cpc_id: session.cpc_id ?? null,
      adjust_lut_registry_sha256: session.adjust_lut_registry_sha256 ?? null,
    };

    const recipeJson = canonicalize(recipeEnvelope);
    const recipeHash = sha256Hex(recipeJson);

    // Check for duplicate
    const existing = this.db.prepare(
      'SELECT * FROM cms_edit_recipes WHERE session_id = ? AND recipe_hash = ?',
    ).get(sessionId, recipeHash) as CmsEditRecipeRow | undefined;
    if (existing) return existing;

    const recipeId = prefixedId('rcp');
    const now = new Date().toISOString();

    this.db.prepare(`
      INSERT INTO cms_edit_recipes (
        id, session_id, graph_id, graph_sha256, recipe_json, recipe_hash,
        status, created_by, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, 'draft', ?, ?)
    `).run(recipeId, sessionId, latestGraph.id, latestGraph.graph_sha256, recipeJson, recipeHash, createdBy, now);

    return this.getEditRecipeById(recipeId)!;
  }

  async commitEditRecipe(recipeId: string, actorId: string, commitMessage?: string): Promise<CmsEditRecipeRow> {
    const recipe = this.getEditRecipeById(recipeId);
    if (!recipe) {
      throw new CmsServiceError(404, 'cms.recipe.not_found', `Recipe ${recipeId} not found`);
    }
    if (recipe.status === 'committed') {
      return recipe; // idempotent
    }

    const session = this.requireSession(recipe.session_id);
    const pipelineVersion = session.pipeline_version ?? 'kernel.v1';
    const now = new Date().toISOString();

    // Lock adjustment LUT registry on this recipe commit (best-effort)
    let registrySha: string | null = null;
    let registryJson: string | null = null;
    if (this.storage?.getObjectBytes && this.storage?.putObjectBytes) {
      try {
        const result = await this.lockRecipeRegistry(recipe, pipelineVersion, actorId);
        registrySha = result.registrySha256;
        registryJson = result.registryCanonical;
      } catch (err) {
        this.logger.warn({ recipe_id: recipeId, error: (err as Error)?.message }, 'recipe_registry_lock_failed');
      }
    }

    // Commit the recipe with registry + pipeline version
    this.db.prepare(`
      UPDATE cms_edit_recipes
      SET status = 'committed',
          committed_at = ?,
          committed_by = ?,
          commit_message = ?,
          pipeline_version = ?,
          adjust_lut_registry_json = ?,
          adjust_lut_registry_sha256 = ?
      WHERE id = ?
    `).run(now, actorId, commitMessage ?? null, pipelineVersion, registryJson, registrySha, recipeId);

    // Also write to session-level columns for backward compatibility
    this.db.prepare(`
      UPDATE cms_sessions
      SET adjust_lut_registry_json = COALESCE(adjust_lut_registry_json, ?),
          adjust_lut_registry_sha256 = COALESCE(adjust_lut_registry_sha256, ?),
          active_recipe_id = ?
      WHERE id = ?
    `).run(registryJson, registrySha, recipeId, recipe.session_id);

    // Audit action
    try {
      const actionPayload = {
        session_id: recipe.session_id,
        recipe_id: recipeId,
        registry_sha256: registrySha,
        pipeline_version: pipelineVersion,
      };
      const actionPayloadJson = JSON.stringify(actionPayload);
      const actionPayloadSha = sha256Hex(actionPayloadJson);
      this.db.prepare(`
        INSERT INTO cms_actions (id, action_type, actor_id, payload_json, payload_sha256, status, subject_type, subject_id, created_at)
        VALUES (?, 'cms.recipe.commit.v1', ?, ?, ?, 'executed', 'cms_edit_recipe', ?, ?)
      `).run(prefixedId('act'), actorId, actionPayloadJson, actionPayloadSha, recipeId, now);
    } catch {
      // cms_actions table may not exist
    }

    return this.getEditRecipeById(recipeId)!;
  }

  /**
   * Lock registry on a recipe row. Internal helper for commitEditRecipe.
   */
  private async lockRecipeRegistry(
    recipe: CmsEditRecipeRow,
    pipelineVersion: string,
    actorId: string,
  ): Promise<{ registrySha256: string; registryCanonical: string; registry: AdjustLutRegistry }> {
    const graphRow = this.db.prepare(
      'SELECT graph_json FROM cms_edit_graphs WHERE id = ?',
    ).get(recipe.graph_id) as { graph_json: string } | undefined;
    if (!graphRow) {
      throw new CmsServiceError(404, 'cms.graph.not_found', `Graph ${recipe.graph_id} not found`);
    }

    let ops: any[];
    let layerOps: any[][] | undefined;
    try {
      const parsed = JSON.parse(graphRow.graph_json);
      if (parsed.schema === 'cms.edit_graph.v2') {
        ops = Array.isArray(parsed.base_ops) ? parsed.base_ops : [];
        layerOps = Array.isArray(parsed.layers)
          ? parsed.layers.filter((l: any) => l.enabled).map((l: any) => l.ops ?? [])
          : undefined;
      } else {
        ops = Array.isArray(parsed.ops) ? parsed.ops : [];
      }
    } catch {
      ops = [];
    }

    const { registry, registryCanonical, registrySha256 } = await buildAdjustLutRegistry({
      session_id: recipe.session_id,
      pipeline_version: pipelineVersion,
      recipe_ops: ops,
      layer_ops: layerOps,
      storage: this.storage as StorageAdapter,
    });

    return { registrySha256, registryCanonical, registry };
  }

  /* ------------------------------------------------------------------ */
  /*  Adjustment LUT Registry                                            */
  /* ------------------------------------------------------------------ */

  /**
   * Ensure a recipe has its registry locked. Idempotent: if the recipe
   * already has a registry, returns it. Otherwise builds + persists.
   *
   * This is the authoritative lock path. Called from commitEditRecipe
   * and as a safety net from proof enqueue.
   */
  async lockAdjustLutRegistry(opts: {
    session_id: string;
    recipe_id: string;
    actor_id: string;
  }): Promise<{ registry_sha256: string; registry: AdjustLutRegistry }> {
    // Check recipe-level first (authoritative)
    const recipe = this.getEditRecipeById(opts.recipe_id);
    if (!recipe) {
      throw new CmsServiceError(404, 'cms.recipe.not_found', `Recipe ${opts.recipe_id} not found`);
    }
    if (recipe.session_id !== opts.session_id) {
      throw new CmsServiceError(400, 'cms.recipe.session_mismatch', 'Recipe does not belong to this session');
    }

    // If recipe already has registry, return it (immutable per-commit)
    if (recipe.adjust_lut_registry_sha256) {
      const existing = parseAndVerifyRegistry(
        recipe.adjust_lut_registry_json,
        recipe.adjust_lut_registry_sha256,
      );
      if (existing) {
        return { registry_sha256: recipe.adjust_lut_registry_sha256, registry: existing };
      }
    }

    // Fall back to session-level for backward compat (pre-373 sessions)
    const session = this.requireSession(opts.session_id);
    if (session.adjust_lut_registry_sha256 && !recipe.adjust_lut_registry_sha256) {
      const existing = parseAndVerifyRegistry(
        session.adjust_lut_registry_json,
        session.adjust_lut_registry_sha256,
      );
      if (existing) {
        // Backfill to recipe row
        this.db.prepare(`
          UPDATE cms_edit_recipes
          SET adjust_lut_registry_json = ?, adjust_lut_registry_sha256 = ?
          WHERE id = ?
        `).run(session.adjust_lut_registry_json, session.adjust_lut_registry_sha256, opts.recipe_id);
        return { registry_sha256: session.adjust_lut_registry_sha256, registry: existing };
      }
    }

    // Build fresh registry
    if (!this.storage?.getObjectBytes || !this.storage?.putObjectBytes) {
      throw new CmsServiceError(500, 'cms.registry.storage_missing', 'Storage adapter with put/get required for registry lock');
    }

    const pipelineVersion = session.pipeline_version ?? 'kernel.v1';
    const { registrySha256, registryCanonical, registry } = await this.lockRecipeRegistry(recipe, pipelineVersion, opts.actor_id);

    // Persist on recipe (authoritative)
    this.db.prepare(`
      UPDATE cms_edit_recipes
      SET adjust_lut_registry_json = ?, adjust_lut_registry_sha256 = ?, pipeline_version = ?
      WHERE id = ?
    `).run(registryCanonical, registrySha256, pipelineVersion, opts.recipe_id);

    // Also persist on session for backward compat (COALESCE = don't overwrite)
    this.db.prepare(`
      UPDATE cms_sessions
      SET adjust_lut_registry_json = COALESCE(adjust_lut_registry_json, ?),
          adjust_lut_registry_sha256 = COALESCE(adjust_lut_registry_sha256, ?)
      WHERE id = ?
    `).run(registryCanonical, registrySha256, opts.session_id);

    // Audit action
    try {
      const actionPayload = {
        session_id: opts.session_id,
        recipe_id: opts.recipe_id,
        registry_sha256: registrySha256,
        lut_count: registry.luts.length,
        object_keys: registry.luts.map(l => l.object_key),
      };
      const actionPayloadJson = JSON.stringify(actionPayload);
      const actionPayloadSha = sha256Hex(actionPayloadJson);
      this.db.prepare(`
        INSERT INTO cms_actions (id, action_type, actor_id, payload_json, payload_sha256, status, subject_type, subject_id, created_at)
        VALUES (?, 'cms.recipe.adjust_lut_registry.lock.v1', ?, ?, ?, 'executed', 'cms_edit_recipe', ?, ?)
      `).run(prefixedId('act'), opts.actor_id, actionPayloadJson, actionPayloadSha, opts.recipe_id, new Date().toISOString());
    } catch {
      // cms_actions table may not exist
    }

    return { registry_sha256: registrySha256, registry };
  }

  /**
   * Read the locked registry for a recipe (authoritative).
   * Falls back to session-level for backward compat.
   */
  getAdjustLutRegistry(sessionId: string, recipeId?: string): { registry: AdjustLutRegistry; registry_sha256: string } | null {
    // Try recipe-level first
    if (recipeId) {
      const recipe = this.getEditRecipeById(recipeId);
      if (recipe?.adjust_lut_registry_json) {
        const registry = parseAndVerifyRegistry(
          recipe.adjust_lut_registry_json,
          recipe.adjust_lut_registry_sha256,
        );
        if (registry) {
          return { registry, registry_sha256: recipe.adjust_lut_registry_sha256! };
        }
      }
    }

    // Fall back to session-level
    const session = this.requireSession(sessionId);
    if (!session.adjust_lut_registry_json) return null;

    const registry = parseAndVerifyRegistry(
      session.adjust_lut_registry_json,
      session.adjust_lut_registry_sha256,
    );
    if (!registry) return null;

    return { registry, registry_sha256: session.adjust_lut_registry_sha256! };
  }

  getEditRecipeById(recipeId: string): CmsEditRecipeRow | null {
    const row = this.db
      .prepare('SELECT * FROM cms_edit_recipes WHERE id = ?')
      .get(recipeId) as CmsEditRecipeRow | undefined;
    return row ?? null;
  }

  listEditRecipes(sessionId: string): CmsEditRecipeRow[] {
    this.requireSession(sessionId);
    return this.db
      .prepare('SELECT * FROM cms_edit_recipes WHERE session_id = ? ORDER BY created_at DESC')
      .all(sessionId) as CmsEditRecipeRow[];
  }

  listCommittedRecipes(sessionId: string, limit = 50, offset = 0): { recipes: CmsEditRecipeRow[]; total: number; active_recipe_id: string | null } {
    const session = this.requireSession(sessionId);

    const totalRow = this.db.prepare(`
      SELECT COUNT(*) AS n FROM cms_edit_recipes
      WHERE session_id = ? AND committed_at IS NOT NULL
    `).get(sessionId) as { n: number };

    const recipes = this.db.prepare(`
      SELECT id, session_id, graph_id, graph_sha256, status, committed_at, committed_by,
             commit_message, pipeline_version, adjust_lut_registry_sha256, created_at,
             recipe_json, recipe_hash, adjust_lut_registry_json, created_by
      FROM cms_edit_recipes
      WHERE session_id = ? AND committed_at IS NOT NULL
      ORDER BY committed_at DESC, rowid DESC
      LIMIT ? OFFSET ?
    `).all(sessionId, limit, offset) as CmsEditRecipeRow[];

    return { recipes, total: Number(totalRow.n), active_recipe_id: session.active_recipe_id };
  }

  setActiveRecipe(sessionId: string, recipeId: string, actorId: string): { session_id: string; active_recipe_id: string } {
    const session = this.requireSession(sessionId);
    const recipe = this.getEditRecipeById(recipeId);
    if (!recipe) {
      throw new CmsServiceError(404, 'cms.recipe.not_found', `Recipe ${recipeId} not found`);
    }
    if (recipe.session_id !== sessionId) {
      throw new CmsServiceError(400, 'cms.recipe.session_mismatch', 'Recipe does not belong to this session');
    }
    if (recipe.status !== 'committed') {
      throw new CmsServiceError(400, 'cms.recipe.not_committed', 'Only committed recipes can be set as active');
    }

    this.db.prepare('UPDATE cms_sessions SET active_recipe_id = ? WHERE id = ?').run(recipeId, sessionId);

    // Audit action
    try {
      const now = new Date().toISOString();
      const actionPayload = { session_id: sessionId, recipe_id: recipeId, previous_active_recipe_id: session.active_recipe_id };
      const actionPayloadJson = JSON.stringify(actionPayload);
      const actionPayloadSha = sha256Hex(actionPayloadJson);
      this.db.prepare(`
        INSERT INTO cms_actions (id, action_type, actor_id, payload_json, payload_sha256, status, subject_type, subject_id, created_at)
        VALUES (?, 'cms.session.active_recipe.set.v1', ?, ?, ?, 'executed', 'cms_session', ?, ?)
      `).run(prefixedId('act'), actorId, actionPayloadJson, actionPayloadSha, sessionId, now);
    } catch {
      // cms_actions table may not exist
    }

    return { session_id: sessionId, active_recipe_id: recipeId };
  }

  /* ------------------------------------------------------------------ */
  /*  Proof Renders                                                      */
  /* ------------------------------------------------------------------ */

  queueProofRender(input: {
    session_id: string;
    recipe_id: string;
    notes?: string;
  }): { render: CmsRenderRow; queued: boolean; deduped: boolean } {
    const session = this.requireSession(input.session_id);
    this.ensureSessionHasCpcSnapshot(session);

    const recipe = this.getEditRecipeById(input.recipe_id);
    if (!recipe) {
      throw new CmsServiceError(404, 'cms.recipe.not_found', `Recipe ${input.recipe_id} not found`);
    }
    if (recipe.session_id !== input.session_id) {
      throw new CmsServiceError(400, 'cms.recipe.session_mismatch', 'Recipe does not belong to this session');
    }
    if (recipe.status !== 'committed') {
      throw new CmsServiceError(400, 'cms.recipe.not_committed', 'Recipe must be committed before rendering');
    }

    const { engine_build_id, worker_version } = this.getRenderIdentity();
    const cpcSnapshotSha = this.normalizeRequiredSha(
      session.cpc_snapshot_sha256,
      'cms.session.cpc_snapshot.invalid',
      'session cpc_snapshot_sha256 must be a 64-char hex sha256',
    );
    const fp = buildRenderFingerprint({
      input_sha256: session.input_sha256,
      graph_sha256: recipe.graph_sha256,
      cpc_snapshot_sha256: cpcSnapshotSha,
      kind: 'proof',
      preview_size: null,
      export_spec_sha256: null,
      engine_build_id,
      worker_version,
    });

    const renderId = prefixedId('cmr');
    const now = new Date().toISOString();

    // Resolve output profile ref for kernel hash (best-effort at queue time)
    let outputProfileRef = 'srgb';
    try {
      const colorSpec = session.color_spec_id
        ? (this.db.prepare('SELECT target_profile_ref FROM cms_color_specs WHERE id = ?').get(session.color_spec_id) as any)
        : null;
      outputProfileRef = colorSpec?.target_profile_ref ?? 'srgb';
    } catch {
      // safe fallback
    }

    const kHash = kernelHashV1({
      pipelineVersion: session.pipeline_version ?? 'cms_kernel_v1',
      colorSpecId: session.color_spec_id ?? null,
      metricsPackId: session.metrics_pack_id ?? null,
      outputProfileRef,
      renderKind: 'proof',
      encoderSpec: PROOF_ENCODER_SPEC,
    });

    try {
      this.db.prepare(`
        INSERT INTO cms_renders (
          id, session_id, graph_sha256, kind, status, recipe_id,
          created_at, render_fingerprint_sha256, engine_build_id, worker_version,
          input_object_key, recipe_hash, kernel_hash, output_profile_ref, encoder_spec
        ) VALUES (?, ?, ?, 'proof', 'queued', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        renderId,
        input.session_id,
        recipe.graph_sha256,
        input.recipe_id,
        now,
        fp,
        engine_build_id,
        worker_version,
        session.input_object_key ?? null,
        recipe.recipe_hash,
        kHash,
        outputProfileRef,
        PROOF_ENCODER_SPEC,
      );
    } catch (error: unknown) {
      if (!this.isUniqueConstraint(error)) throw error;
      const existing = this.getRenderByFingerprint(input.session_id, 'proof', fp);
      if (existing) return { render: existing, queued: false, deduped: true };
      throw error;
    }

    this.db.prepare(
      'UPDATE cms_sessions SET status = ?, updated_at = ? WHERE id = ?',
    ).run('rendering', now, input.session_id);

    const render = this.getRenderById(renderId);
    if (!render) {
      throw new CmsServiceError(500, 'INTERNAL_ERROR', 'Failed to load queued proof render');
    }

    return { render, queued: true, deduped: false };
  }

  /**
   * Execute a queued proof render inline.
   *
   * Loads the committed recipe + graph, invokes the Sharp proof render kernel,
   * and updates the cms_renders row with the output.
   */
  async executeProofRender(
    renderId: string,
    loadAssetBuffer: (objectKey: string) => Promise<Buffer>,
    storeProofOutput: (sessionId: string, renderId: string, tiffBuffer: Buffer) => Promise<string>,
    resolveIccProfileRef: (ref: string) => string,
    renderProofImageFn: (inputBuffer: Buffer, req: any) => Promise<any>,
  ): Promise<CmsRenderRow> {
    const render = this.getRenderById(renderId);
    if (!render) {
      throw new CmsServiceError(404, 'cms.render.not_found', `Render ${renderId} not found`);
    }
    if (render.kind !== 'proof') {
      throw new CmsServiceError(400, 'cms.render.not_proof', 'Render is not a proof kind');
    }
    if (!render.recipe_id) {
      throw new CmsServiceError(400, 'cms.render.no_recipe', 'Render has no associated recipe');
    }

    const session = this.requireSession(render.session_id);
    const recipeRow = this.getEditRecipeById(render.recipe_id);
    if (!recipeRow) {
      throw new CmsServiceError(404, 'cms.recipe.not_found', `Recipe ${render.recipe_id} not found`);
    }

    // Load the graph JSON for the recipe
    const graphRow = this.db.prepare(
      'SELECT graph_json FROM cms_edit_graphs WHERE id = ?',
    ).get(recipeRow.graph_id) as { graph_json: string } | undefined;
    if (!graphRow) {
      throw new CmsServiceError(404, 'cms.graph.not_found', `Graph ${recipeRow.graph_id} not found`);
    }

    // Resolve output ICC profile
    let outputProfileRef: string;
    try {
      const colorSpec = session.color_spec_id
        ? (this.db.prepare('SELECT * FROM cms_color_specs WHERE id = ?').get(session.color_spec_id) as any)
        : null;
      const targetRef = colorSpec?.target_profile_ref ?? 'srgb';
      outputProfileRef = resolveIccProfileRef(targetRef);
    } catch {
      outputProfileRef = 'srgb'; // safe fallback
    }

    // Load source asset from object storage.
    // If the asset can't be loaded, leave the render as 'queued' for the async worker.
    let inputBuffer: Buffer;
    try {
      inputBuffer = await loadAssetBuffer(session.input_object_key);
    } catch (loadError: unknown) {
      // Asset not available (not yet uploaded, storage offline, etc.)
      // Leave render as 'queued' so the worker can retry later.
      throw Object.assign(
        new Error(`Asset not available: ${(loadError as Error)?.message ?? loadError}`),
        { code: 'proofRender.asset_unavailable', retriable: true },
      );
    }

    // Compute input fingerprint from actual bytes
    const inputFingerprint = sha256buf(inputBuffer);

    // Asset loaded — mark running and persist input_fingerprint.
    const now = new Date().toISOString();
    this.db.prepare(
      'UPDATE cms_renders SET status = ?, started_at = ?, input_fingerprint = ? WHERE id = ?',
    ).run('running', now, inputFingerprint, renderId);

    try {
      // Render via Sharp kernel — buffer-only, no temp files.
      // Parse locked LUT registry: prefer recipe-level (authoritative), fall back to session
      const lutRegistry = recipeRow.adjust_lut_registry_json
        ? parseAndVerifyRegistry(recipeRow.adjust_lut_registry_json, recipeRow.adjust_lut_registry_sha256)
        : (session.adjust_lut_registry_json
          ? parseAndVerifyRegistry(session.adjust_lut_registry_json, session.adjust_lut_registry_sha256)
          : null);

      const result = await renderProofImageFn(inputBuffer, {
        session,
        recipeRow,
        graphJson: graphRow.graph_json,
        outputProfileRef,
        lutRegistry,
        loadLutBytes: this.storage?.getObjectBytes,
      });

      // Store proof TIFF to object storage
      const outObjectKey = await storeProofOutput(session.id, renderId, result.buffer);

      // Update render row with results
      this.db.prepare(`
        UPDATE cms_renders
        SET status = 'succeeded',
            out_object_key = ?,
            out_sha256 = ?,
            out_bytes = ?,
            out_width = ?,
            out_height = ?,
            out_dpi_x = 300,
            out_dpi_y = 300,
            finished_at = ?
        WHERE id = ?
      `).run(
        outObjectKey,
        result.fingerprint,
        result.bytes,
        result.width ?? null,
        result.height ?? null,
        new Date().toISOString(),
        renderId,
      );

      return this.getRenderById(renderId)!;
    } catch (error: unknown) {
      const errorCode = (error as any)?.code ?? 'proofRender.failed';
      const errorMsg = String((error as any)?.message ?? error).slice(0, 2000);

      this.db.prepare(`
        UPDATE cms_renders
        SET status = 'failed',
            error_code = ?,
            error_message = ?,
            finished_at = ?
        WHERE id = ?
      `).run(errorCode, errorMsg, new Date().toISOString(), renderId);

      throw error;
    }
  }

  /**
   * Verify output fingerprint by re-reading bytes from object storage and comparing.
   * On mismatch: auto-creates incident + attested evidence bundle.
   */
  async verifyOutputFingerprint(
    renderId: string,
    loadOutputBytes: (objectKey: string) => Promise<Buffer>,
    actorId: string,
  ): Promise<{
    render_id: string;
    session_id?: string;
    status: 'match' | 'mismatch' | 'no_output';
    stored_fp: string | null;
    computed_fp: string | null;
    incident_id?: string;
    evidence_id?: string;
    severity?: string;
    has_full_lineage?: boolean;
    lineage?: Record<string, unknown>;
    output_bytes?: Buffer;
  }> {
    const render = this.getRenderById(renderId);
    if (!render) {
      throw new CmsServiceError(404, 'cms.render.not_found', `Render ${renderId} not found`);
    }

    const outKey = render.out_object_key;
    if (!outKey) {
      return { render_id: renderId, status: 'no_output', stored_fp: null, computed_fp: null };
    }

    // Read output bytes from object storage and compute sha256
    const outputBytes = await loadOutputBytes(outKey);
    const computedFp = sha256buf(outputBytes);
    const storedFp = render.out_sha256 ?? null;

    const lineage = {
      input_object_key: render.input_object_key,
      input_fingerprint: render.input_fingerprint,
      recipe_hash: render.recipe_hash,
      kernel_hash: render.kernel_hash,
      output_profile_ref: render.output_profile_ref,
      encoder_spec: render.encoder_spec,
    };

    if (storedFp && computedFp === storedFp) {
      return { render_id: renderId, session_id: render.session_id, status: 'match', stored_fp: storedFp, computed_fp: computedFp, lineage };
    }

    // ── Mismatch → create incident + evidence (attach is done by the route) ──

    // Drift classification: if full lineage present, it's true drift (critical)
    const hasFullLineage = !!(render.kernel_hash && render.recipe_hash && render.input_fingerprint);
    const severity = hasFullLineage ? 'critical' : 'warning';

    const incidentTitle = 'CMS render output fingerprint mismatch detected';

    const incidentDetails = {
      schema: 'cms.render_fingerprint_mismatch.v1',
      render_id: renderId,
      kind: render.kind,
      session_id: render.session_id,
      out_object_key: outKey,
      stored_fp: storedFp,
      computed_fp: computedFp,
      lineage,
      observed_at: new Date().toISOString(),
    };

    // De-dupe: reuse existing open incident for the same render + severity
    // (avoids N duplicate critical incidents when someone clicks verify 10 times)
    const existingIncident = this.db.prepare(`
      SELECT id FROM cms_incidents
      WHERE subject_type = 'cms_render'
        AND subject_id = ?
        AND severity = ?
        AND title = ?
        AND status = 'open'
      ORDER BY created_at DESC
      LIMIT 1
    `).get(renderId, severity, incidentTitle) as { id: string } | undefined;

    const incident = existingIncident
      ? { id: existingIncident.id } as CmsIncidentRow
      : this.createIncident({
          subject_type: 'cms_render',
          subject_id: renderId,
          severity,
          title: incidentTitle,
          details_json: incidentDetails,
          created_by: actorId,
        });

    // Load registry SHA from recipe (authoritative) or session (fallback)
    let registrySha: string | null = null;
    if (render.recipe_id) {
      const recipeReg = this.db.prepare('SELECT adjust_lut_registry_sha256 FROM cms_edit_recipes WHERE id = ?')
        .get(render.recipe_id) as { adjust_lut_registry_sha256: string | null } | undefined;
      registrySha = recipeReg?.adjust_lut_registry_sha256 ?? null;
    }
    if (!registrySha) {
      const sessionReg = this.db.prepare('SELECT adjust_lut_registry_sha256 FROM cms_sessions WHERE id = ?')
        .get(render.session_id) as { adjust_lut_registry_sha256: string | null } | undefined;
      registrySha = sessionReg?.adjust_lut_registry_sha256 ?? null;
    }

    // Store attested evidence bundle
    const evidenceBundle = {
      schema: 'cms.render_verify_bundle.v1',
      exported_at: new Date().toISOString(),
      render_row: render,
      verification: { stored_fp: storedFp, computed_fp: computedFp, status: 'mismatch' },
      incident_details: incidentDetails,
      adjust_lut_registry_sha256: registrySha,
    };

    const evidence = this.storeEvidence({
      kind: 'cms_render_verify_bundle',
      subject_type: 'cms_render',
      subject_id: renderId,
      evidence_json: evidenceBundle,
      attest: true,
      created_by: actorId,
    });

    return {
      render_id: renderId,
      session_id: render.session_id,
      status: 'mismatch',
      stored_fp: storedFp,
      computed_fp: computedFp,
      incident_id: incident.id,
      evidence_id: evidence.evidence_id,
      severity,
      has_full_lineage: hasFullLineage,
      lineage,
      output_bytes: outputBytes,
    };
  }

  listManifests(sessionId: string): CmsManifestRow[] {
    this.requireSession(sessionId);
    return this.db
      .prepare('SELECT * FROM cms_master_manifests WHERE session_id = ? ORDER BY created_at DESC')
      .all(sessionId) as CmsManifestRow[];
  }

  getManifestById(manifestId: string): CmsManifestRow | null {
    const row = this.db
      .prepare('SELECT * FROM cms_master_manifests WHERE id = ?')
      .get(manifestId) as CmsManifestRow | undefined;
    return row ?? null;
  }

  listAdminSessions(filters: CmsSessionListFilters = {}): { items: Array<CmsSessionRow & {
    graph_versions: number;
    render_count: number;
    manifest_count: number;
  }>; next_cursor: string | null } {
    const clauses: string[] = [];
    const params: unknown[] = [];

    if (filters.status) {
      if (!SESSION_STATUS_SET.has(filters.status)) {
        throw new CmsServiceError(400, 'INVALID_REQUEST', `Invalid status: ${filters.status}`);
      }
      clauses.push('s.status = ?');
      params.push(filters.status);
    }

    if (filters.asset_id) {
      clauses.push('s.asset_id = ?');
      params.push(filters.asset_id);
    }

    if (filters.cursor) {
      clauses.push('s.updated_at < ?');
      params.push(filters.cursor);
    }

    const limit = clampLimit(filters.limit, 25, 1, 200);
    const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';

    const rows = this.db.prepare(
      `SELECT
         s.*,
         (SELECT COUNT(*) FROM cms_edit_graphs g WHERE g.session_id = s.id) AS graph_versions,
         (SELECT COUNT(*) FROM cms_renders r WHERE r.session_id = s.id) AS render_count,
         (SELECT COUNT(*) FROM cms_master_manifests m WHERE m.session_id = s.id) AS manifest_count
       FROM cms_sessions s
       ${where}
       ORDER BY s.updated_at DESC
       LIMIT ?`,
    ).all(...params, limit) as Array<CmsSessionRow & { graph_versions: number; render_count: number; manifest_count: number }>;

    const nextCursor = rows.length === limit ? rows[rows.length - 1].updated_at : null;
    return { items: rows, next_cursor: nextCursor };
  }

  getAdminSessionDetail(sessionId: string): {
    session: CmsSessionRow;
    graphs: CmsGraphRow[];
    renders: CmsRenderRow[];
    manifests: CmsManifestRow[];
  } {
    const session = this.getSessionById(sessionId);
    if (!session) {
      throw new CmsServiceError(404, 'NOT_FOUND', `CMS session ${sessionId} not found`);
    }

    const graphs = this.listGraphs(sessionId);
    const renders = this.db
      .prepare('SELECT * FROM cms_renders WHERE session_id = ? ORDER BY created_at DESC')
      .all(sessionId) as CmsRenderRow[];
    const manifests = this.listManifests(sessionId);

    return { session, graphs, renders, manifests };
  }

  private requireSession(sessionId: string): CmsSessionRow {
    const session = this.getSessionById(sessionId);
    if (!session) {
      throw new CmsServiceError(404, 'NOT_FOUND', `CMS session ${sessionId} not found`);
    }
    return session;
  }

  private requireGraphSha(sessionId: string, graphSha: string): CmsGraphRow {
    if (!SHA256_RE.test(graphSha)) {
      throw new CmsServiceError(400, 'INVALID_REQUEST', 'graph_sha256 must be a 64-char hex sha256');
    }

    const row = this.db.prepare(
      'SELECT * FROM cms_edit_graphs WHERE session_id = ? AND graph_sha256 = ? LIMIT 1',
    ).get(sessionId, graphSha) as CmsGraphRow | undefined;

    if (!row) {
      throw new CmsServiceError(404, 'NOT_FOUND', `Graph sha ${graphSha} not found for session ${sessionId}`);
    }

    return row;
  }

  private ensureGraphExportSafe(graph: CmsGraphRow): void {
    const parity = classifyGraphParity(graph.graph_json);
    const blockedOps = Array.from(new Set([
      ...parity.ops.preview_only,
      ...parity.ops.unknown,
    ]));

    if (parity.parity !== 'ok') {
      throw new CmsServiceError(
        409,
        'cms.export.preview_only_ops',
        `Export requires parity-safe ops only. Blocked ops: ${blockedOps.join(', ') || 'none'}; blockers: ${parity.blockers.join('; ')}`,
        {
          blocked_ops: blockedOps,
          structural_blockers: parity.structural_blockers,
          blockers: parity.blockers,
        },
      );
    }
  }

  private ensureApprovedPolicy(policyId: string): void {
    const cpcLookup = this.lookupPolicyInCpc(policyId);
    if (cpcLookup.found) {
      if (cpcLookup.state !== 'approved') {
        throw new CmsServiceError(403, 'POLICY_NOT_APPROVED', `policy_id ${policyId} is not approved`);
      }
      return;
    }

    // Backward compatibility: support legacy EFOS CPC registry while transitioning.
    const legacyLookup = this.lookupPolicyInLegacyRegistry(policyId);
    if (legacyLookup.found) {
      if (legacyLookup.state !== 'approved') {
        throw new CmsServiceError(403, 'POLICY_NOT_APPROVED', `policy_id ${policyId} is not approved`);
      }
      return;
    }

    if (cpcLookup.tableMissing && legacyLookup.tableMissing) {
      throw new CmsServiceError(503, 'POLICY_REGISTRY_UNAVAILABLE', 'Policy registry is not initialized');
    }

    throw new CmsServiceError(400, 'POLICY_NOT_FOUND', `policy_id ${policyId} does not exist`);
  }

  private ensureSessionHasCpcSnapshot(session: CmsSessionRow): void {
    if (!session.cpc_snapshot_json || !session.cpc_snapshot_sha256) {
      throw new CmsServiceError(409, 'cms.session.cpc_snapshot.missing', 'Session has no CPC snapshot');
    }
  }

  private getRenderIdentity(): { engine_build_id: string; worker_version: string } {
    return getRenderExecutionIdentity();
  }

  private getRenderByFingerprint(
    sessionId: string,
    kind: CmsRenderKind,
    fingerprintSha256: string,
  ): CmsRenderRow | null {
    const row = this.db.prepare(
      `SELECT *
       FROM cms_renders
       WHERE session_id = ? AND kind = ? AND render_fingerprint_sha256 = ?
       LIMIT 1`,
    ).get(sessionId, kind, fingerprintSha256) as CmsRenderRow | undefined;
    return row ?? null;
  }

  private isUniqueConstraint(error: unknown): boolean {
    const message = error instanceof Error ? error.message : String(error);
    return /UNIQUE constraint failed/i.test(message);
  }

  private normalizeRequiredSha(
    value: string | null,
    code: string,
    message: string,
  ): string {
    const normalized = String(value ?? '').trim().toLowerCase();
    if (!SHA256_RE.test(normalized)) {
      throw new CmsServiceError(409, code, message);
    }
    return normalized;
  }

  private loadApprovedCpcForSession(cpcId: string): {
    id: string;
    label: string;
    working_space: string;
    output_profile_sha256: string;
    approval_state: string;
    approved_at: string | null;
  } {
    let cpc: {
      id: string;
      label: string;
      working_space: string;
      output_profile_sha256: string;
      approval_state: string;
      approved_at: string | null;
    } | undefined;
    try {
      cpc = this.db.prepare(`
        SELECT id, label, working_space, output_profile_sha256, approval_state, approved_at
        FROM cpc
        WHERE id = ?
      `).get(cpcId) as any;
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      if (/no such table/i.test(message)) {
        throw new CmsServiceError(503, 'cms.cpc.registry.unavailable', 'CPC registry is not initialized');
      }
      throw new CmsServiceError(500, 'INTERNAL_ERROR', 'Failed to read CPC registry');
    }

    if (!cpc) {
      throw new CmsServiceError(404, 'cpc.not_found', `cpc ${cpcId} not found`);
    }
    if (cpc.approval_state !== 'approved') {
      throw new CmsServiceError(409, 'cpc.not_approved', `cpc ${cpcId} is not approved`);
    }

    let profile: { sha256: string; approval_state: string } | undefined;
    try {
      profile = this.db.prepare(`
        SELECT sha256, approval_state
        FROM profiles
        WHERE sha256 = ?
      `).get(cpc.output_profile_sha256) as any;
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      if (/no such table/i.test(message)) {
        throw new CmsServiceError(503, 'cms.profile.registry.unavailable', 'Profile registry is not initialized');
      }
      throw new CmsServiceError(500, 'INTERNAL_ERROR', 'Failed to read profile registry');
    }

    if (!profile) {
      throw new CmsServiceError(404, 'profile.not_found', `profile ${cpc.output_profile_sha256} not found`);
    }
    if (profile.approval_state !== 'approved') {
      throw new CmsServiceError(409, 'profile.not_approved', `profile ${cpc.output_profile_sha256} not approved`);
    }

    return cpc;
  }

  private lookupPolicyInCpc(policyId: string): {
    found: boolean;
    state: string | null;
    tableMissing: boolean;
  } {
    try {
      const row = this.db
        .prepare('SELECT approval_state FROM cpc WHERE id = ? LIMIT 1')
        .get(policyId) as { approval_state: string } | undefined;

      if (!row) return { found: false, state: null, tableMissing: false };
      return { found: true, state: row.approval_state, tableMissing: false };
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      if (/no such table/i.test(message)) {
        return { found: false, state: null, tableMissing: true };
      }
      throw new CmsServiceError(500, 'INTERNAL_ERROR', 'Failed to validate CPC registry state');
    }
  }

  private lookupPolicyInLegacyRegistry(policyId: string): {
    found: boolean;
    state: string | null;
    tableMissing: boolean;
  } {
    try {
      const row = this.db
        .prepare('SELECT status FROM efos_color_pipeline_configs WHERE cpc_id = ? LIMIT 1')
        .get(policyId) as { status: string } | undefined;

      if (!row) return { found: false, state: null, tableMissing: false };
      return { found: true, state: row.status, tableMissing: false };
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      if (/no such table/i.test(message)) {
        return { found: false, state: null, tableMissing: true };
      }
      throw new CmsServiceError(500, 'INTERNAL_ERROR', 'Failed to validate legacy policy registry state');
    }
  }

  private touchSession(sessionId: string): void {
    this.db.prepare('UPDATE cms_sessions SET updated_at = ? WHERE id = ?').run(new Date().toISOString(), sessionId);
  }

  // ── Evidence Store + Links ─────────────────────────────────────────────────

  storeEvidence(opts: {
    kind: string;
    subject_type: string;
    subject_id: string;
    evidence_json: unknown;
    attest?: boolean;
    created_by: string;
  }): { evidence_id: string; evidence_sha256: string; attestation_id: string | null } {
    const id = prefixedId('cms_ev');
    // Canonical JSON (RFC 8785) for deterministic, tamper-evident hashing
    const canonicalStr = canonicalize(opts.evidence_json as object);
    const evidenceSha = sha256Hex(canonicalStr);
    const jsonStr = typeof opts.evidence_json === 'string'
      ? opts.evidence_json
      : JSON.stringify(opts.evidence_json);
    const attestationId = opts.attest ? prefixedId('att') : null;
    const now = new Date().toISOString();

    this.db.prepare(`
      INSERT INTO cms_evidence (id, kind, subject_type, subject_id, evidence_json, evidence_sha256, attestation_id, created_by, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id, opts.kind, opts.subject_type, opts.subject_id, jsonStr, evidenceSha, attestationId, opts.created_by, now);

    return { evidence_id: id, evidence_sha256: evidenceSha, attestation_id: attestationId };
  }

  attachEvidence(opts: {
    evidence_id: string;
    link_type: string;
    link_id: string;
    action_id?: string;
    created_by: string;
  }): { link_id: string } {
    // Verify evidence exists
    const ev = this.db.prepare('SELECT id FROM cms_evidence WHERE id = ?').get(opts.evidence_id) as { id: string } | undefined;
    if (!ev) {
      throw new CmsServiceError(404, 'EVIDENCE_NOT_FOUND', `Evidence ${opts.evidence_id} not found`);
    }

    const id = prefixedId('cms_evl');
    const now = new Date().toISOString();

    this.db.prepare(`
      INSERT INTO cms_evidence_links (id, evidence_id, link_type, link_id, action_id, created_by, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(id, opts.evidence_id, opts.link_type, opts.link_id, opts.action_id ?? null, opts.created_by, now);

    return { link_id: id };
  }

  // ── Signed Actions + Approval Gate ──────────────────────────────────────

  /**
   * Creates a governance-grade signed action record + optionally an approval
   * request for critical-severity incidents.
   *
   * Process: evidence attach → signed action → approval gate (critical only).
   */
  signedAttachEvidence(opts: {
    evidence_id: string;
    link_type: string;
    link_id: string;
    actor_id: string;
    severity?: string;       // 'critical' | 'warning' — drives approval gate
    incident_title?: string;  // human context for approval request
  }): {
    link_id: string;
    action_id: string;
    approval_request_id: string | null;
    action_status: string;
  } {
    // 1. Build canonical payload + sha256
    const payload = {
      evidence_id: opts.evidence_id,
      link_type: opts.link_type,
      link_id: opts.link_id,
    };
    const payloadJson = JSON.stringify(payload);
    const payloadSha256 = sha256Hex(payloadJson);

    // 2. Decide status — critical gets approval gate, everything else executes immediately
    const needsApproval = opts.severity === 'critical';
    const actionStatus = needsApproval ? 'pending_approval' : 'executed';

    // 3. Insert cms_actions row
    const actionId = prefixedId('act');
    const now = new Date().toISOString();

    try {
      this.db.prepare(`
        INSERT INTO cms_actions (id, action_type, actor_id, payload_json, payload_sha256, status, subject_type, subject_id, created_at)
        VALUES (?, 'evidence.link.attach.v1', ?, ?, ?, ?, ?, ?, ?)
      `).run(actionId, opts.actor_id, payloadJson, payloadSha256, actionStatus, opts.link_type, opts.link_id, now);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      if (/no such table/i.test(msg)) {
        // Migration 351 hasn't run — fall back to direct attach (no governance)
        const linkResult = this.attachEvidence({
          evidence_id: opts.evidence_id,
          link_type: opts.link_type,
          link_id: opts.link_id,
          created_by: opts.actor_id,
        });
        return { link_id: linkResult.link_id, action_id: '', approval_request_id: null, action_status: 'executed' };
      }
      throw err;
    }

    // 4. If approval gate, create cms_approval_requests row
    let approvalRequestId: string | null = null;
    if (needsApproval) {
      approvalRequestId = prefixedId('apr');
      const reason = opts.incident_title
        ? `Critical incident requires approval: ${opts.incident_title}`
        : 'Critical-severity evidence attachment requires approval';

      this.db.prepare(`
        INSERT INTO cms_approval_requests (id, action_id, reason, status, created_at)
        VALUES (?, ?, ?, 'pending', ?)
      `).run(approvalRequestId, actionId, reason, now);
    }

    // 5. Attach evidence (always — for critical, the attachment is recorded
    //    but the action remains pending_approval for audit trail)
    const linkResult = this.attachEvidence({
      evidence_id: opts.evidence_id,
      link_type: opts.link_type,
      link_id: opts.link_id,
      action_id: actionId,
      created_by: opts.actor_id,
    });

    return {
      link_id: linkResult.link_id,
      action_id: actionId,
      approval_request_id: approvalRequestId,
      action_status: actionStatus,
    };
  }

  /**
   * Approve or reject a pending approval request.
   *
   * Process chain:
   *   Validate pending → Update cms_approval_requests → Update cms_actions status
   *   (approved → 'executed', rejected → 'rejected') → Return decision + action details + effects
   */
  decideApprovalRequest(opts: {
    approval_request_id: string;
    decision: 'approved' | 'rejected';
    decided_by: string;
  }): {
    approval_request_id: string;
    decision: string;
    decided_by: string;
    decided_at: string;
    voter_group: string;
    request_status: string;
    approved_count: number;
    required_approvals: number;
    action: { id: string; action_type: string; status: string; subject_type: string | null; subject_id: string | null };
    effects: { action_status: string; note: string };
  } {
    const row = this.db.prepare(
      'SELECT id, action_id, status, required_approvals, required_groups_json, cooldown_seconds FROM cms_approval_requests WHERE id = ?'
    ).get(opts.approval_request_id) as {
      id: string; action_id: string; status: string;
      required_approvals: number | null; required_groups_json: string | null; cooldown_seconds: number | null;
    } | undefined;

    if (!row) throw new Error('approval_request_not_found');
    if (row.status !== 'pending') throw new Error(`approval_not_pending:${row.status}`);

    const required = Number(row.required_approvals ?? 1);

    // Load action for two-person rule + response
    const actionRow = this.db.prepare(
      'SELECT id, action_type, actor_id, status, subject_type, subject_id FROM cms_actions WHERE id = ?'
    ).get(row.action_id) as {
      id: string; action_type: string; actor_id: string | null; status: string;
      subject_type: string | null; subject_id: string | null;
    } | undefined;

    // Two-person rule: block requester from approving their own high-risk action
    if (opts.decision === 'approved' && actionRow) {
      const TWO_PERSON_ACTION_TYPES = new Set([
        'cms.session.unquarantine.override.v1',
      ]);

      if (TWO_PERSON_ACTION_TYPES.has(actionRow.action_type)) {
        const requester = String(actionRow.actor_id ?? '');
        const decider = String(opts.decided_by ?? '');
        if (requester && decider && requester === decider) {
          const err = new Error('two_person_rule_violation:requester_cannot_approve_own_override');
          (err as any).code = 'two_person_rule_violation';
          throw err;
        }
      }
    }

    const now = new Date().toISOString();

    // Parse pinned required groups
    let requiredGroups: string[] | null = null;
    try {
      const rg = row.required_groups_json ? JSON.parse(String(row.required_groups_json)) : null;
      if (Array.isArray(rg) && rg.length > 0) requiredGroups = rg.map(String);
    } catch { /* no pinned groups */ }

    // Resolve voter group (audit-stable — captured at vote time)
    const voterGroup = this.resolveApproverGroup(opts.decided_by);

    if (opts.decision === 'approved') {
      // Pinned group enforcement: voter must belong to a required group
      if (requiredGroups && requiredGroups.length > 0) {
        if (!requiredGroups.includes(voterGroup)) {
          const err = new Error(`required_group_violation:voter_group_${voterGroup}_not_in_required:${requiredGroups.join(',')}`);
          (err as any).code = 'required_group_violation';
          throw err;
        }
      }

      // Duplicate vote check (before diversity — more specific error)
      const existingVote = this.db.prepare(
        'SELECT id FROM cms_approval_votes WHERE approval_request_id = ? AND voter_id = ?'
      ).get(opts.approval_request_id, opts.decided_by);
      if (existingVote) {
        const err = new Error('already_voted_on_this_request');
        (err as any).code = 'already_voted';
        throw err;
      }

      // Role diversity enforcement for quorum requests
      if (required >= 2 && voterGroup !== 'unknown') {
        const existingGroups = this.db.prepare(`
          SELECT voter_group FROM cms_approval_votes
          WHERE approval_request_id = ? AND decision = 'approved' AND voter_group IS NOT NULL
        `).all(opts.approval_request_id) as { voter_group: string }[];

        const groups = new Set(existingGroups.map((r) => r.voter_group));
        if (groups.has(voterGroup)) {
          const err = new Error(`role_diversity_violation:group_already_approved:${voterGroup}`);
          (err as any).code = 'role_diversity_violation';
          throw err;
        }
      }
    }

    // Record vote (unique per voter per request)
    const voteId = prefixedId('apv');
    try {
      this.db.prepare(`
        INSERT INTO cms_approval_votes (id, approval_request_id, action_id, voter_id, voter_group, decision, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(voteId, opts.approval_request_id, row.action_id, opts.decided_by, voterGroup, opts.decision, now);
    } catch (e: any) {
      if (String(e?.message ?? '').includes('UNIQUE constraint')) {
        const err = new Error('already_voted_on_this_request');
        (err as any).code = 'already_voted';
        throw err;
      }
      throw e;
    }

    // Rejection is immediate (single reject rejects)
    if (opts.decision === 'rejected') {
      this.db.prepare(`
        UPDATE cms_approval_requests SET status = 'rejected', decided_by = ?, decided_at = ? WHERE id = ?
      `).run(opts.decided_by, now, opts.approval_request_id);

      this.db.prepare('UPDATE cms_actions SET status = ? WHERE id = ?').run('rejected', row.action_id);

      const action = this.db.prepare(
        'SELECT id, action_type, status, subject_type, subject_id FROM cms_actions WHERE id = ?'
      ).get(row.action_id) as { id: string; action_type: string; status: string; subject_type: string | null; subject_id: string | null } | undefined;
      const actionResult = action ?? { id: row.action_id, action_type: 'unknown', status: 'rejected', subject_type: null, subject_id: null };

      return {
        approval_request_id: opts.approval_request_id,
        decision: opts.decision,
        decided_by: opts.decided_by,
        decided_at: now,
        voter_group: voterGroup,
        request_status: 'rejected',
        approved_count: 0,
        required_approvals: required,
        action: actionResult,
        effects: { action_status: 'rejected', note: this.buildApprovalNote(actionResult.action_type, 'rejected') },
      };
    }

    // Approved vote — check quorum (pinned groups or count-based)
    const approvedVotes = this.db.prepare(`
      SELECT voter_group FROM cms_approval_votes
      WHERE approval_request_id = ? AND decision = 'approved'
    `).all(opts.approval_request_id) as { voter_group: string | null }[];
    const approvedCount = approvedVotes.length;

    const groupsApproved = new Set(
      approvedVotes.map((r) => r.voter_group).filter((g): g is string => g != null)
    );

    // Quorum satisfied?
    let satisfied: boolean;
    if (requiredGroups && requiredGroups.length > 0) {
      // Pinned: all required groups must be covered
      satisfied = requiredGroups.every((g) => groupsApproved.has(g));
    } else {
      // Count-based fallback
      satisfied = approvedCount >= required;
    }

    if (satisfied) {
      // Quorum met — finalize approval request
      this.db.prepare(`
        UPDATE cms_approval_requests SET status = 'approved', decided_by = ?, decided_at = ? WHERE id = ?
      `).run(opts.decided_by, now, opts.approval_request_id);

      // Cooldown: if cooldown_seconds > 0, set action to approved_waiting instead of executed
      const cooldown = row.cooldown_seconds != null ? Number(row.cooldown_seconds) : 0;
      const actionNextStatus = cooldown > 0 ? 'approved_waiting' : 'executed';

      this.db.prepare('UPDATE cms_actions SET status = ? WHERE id = ?').run(actionNextStatus, row.action_id);

      const action = this.db.prepare(
        'SELECT id, action_type, status, subject_type, subject_id FROM cms_actions WHERE id = ?'
      ).get(row.action_id) as { id: string; action_type: string; status: string; subject_type: string | null; subject_id: string | null } | undefined;
      const actionResult = action ?? { id: row.action_id, action_type: 'unknown', status: actionNextStatus, subject_type: null, subject_id: null };

      const note = cooldown > 0
        ? `Override approved; cooling-off period of ${cooldown}s required before execution.`
        : this.buildApprovalNote(actionResult.action_type, 'approved');

      // Fire cooldown-started notification (best-effort, non-blocking)
      if (cooldown > 0 && actionResult.subject_id) {
        const readyAt = new Date(Date.parse(now) + cooldown * 1000).toISOString();
        this.notifyCooldownStarted({
          action_id: row.action_id,
          approval_request_id: opts.approval_request_id,
          session_id: actionResult.subject_id,
          ready_at: readyAt,
        }).catch((e) => this.logger.error({ err: e }, 'cms_cooldown_started_notification_failed'));
      }

      return {
        approval_request_id: opts.approval_request_id,
        decision: opts.decision,
        decided_by: opts.decided_by,
        decided_at: now,
        voter_group: voterGroup,
        request_status: 'approved',
        approved_count: approvedCount,
        required_approvals: required,
        action: actionResult,
        effects: { action_status: actionNextStatus, note },
      };
    }

    // Quorum not yet met — request stays pending
    const actionResult = actionRow
      ? { id: actionRow.id, action_type: actionRow.action_type, status: actionRow.status, subject_type: actionRow.subject_type, subject_id: actionRow.subject_id }
      : { id: row.action_id, action_type: 'unknown', status: 'pending_approval', subject_type: null, subject_id: null };

    return {
      approval_request_id: opts.approval_request_id,
      decision: opts.decision,
      decided_by: opts.decided_by,
      decided_at: now,
      voter_group: voterGroup,
      request_status: 'pending',
      approved_count: approvedCount,
      required_approvals: required,
      action: actionResult,
      effects: {
        action_status: 'pending_approval',
        note: `Vote recorded (${approvedCount}/${required} approvals). Quorum not yet met.`,
      },
    };
  }

  private resolveApproverGroup(actorId: string): string {
    try {
      const row = this.db.prepare(
        'SELECT approver_group FROM cms_approver_groups WHERE actor_id = ?'
      ).get(actorId) as { approver_group: string } | undefined;
      return row?.approver_group ? String(row.approver_group) : 'unknown';
    } catch {
      return 'unknown';
    }
  }

  private buildApprovalNote(actionType: string, decision: string): string {
    if (actionType === 'evidence.link.attach.v1') {
      return 'Evidence link already recorded; approval updates audit status.';
    } else if (actionType === 'cms.session.unquarantine.v1') {
      return 'Approval does not auto-unquarantine; execute unquarantine action separately.';
    } else if (actionType === 'cms.session.unquarantine.override.v1') {
      return decision === 'approved'
        ? 'Override approved; execute /unquarantine-override/execute to clear quarantine.'
        : 'Override rejected; session remains quarantined.';
    }
    return 'Approval updated; action-type specific automation not configured.';
  }

  // ── Cooldown Notifications ───────────────────────────────────────────────

  /**
   * Resolve email addresses for members of the specified approver groups.
   * Uses cms_approver_groups + cms_actor_emails join.
   */
  private listActorEmailsByGroups(groups: string[]): string[] {
    if (!groups.length) return [];
    const placeholders = groups.map(() => '?').join(',');
    const rows = this.db.prepare(`
      SELECT DISTINCT ae.email
      FROM cms_approver_groups ag
      JOIN cms_actor_emails ae ON ae.actor_id = ag.actor_id
      WHERE ag.approver_group IN (${placeholders})
    `).all(...groups) as { email: string }[];
    return rows.map((r) => String(r.email)).filter(Boolean);
  }

  /**
   * Look up the required_groups_json for an approval request.
   */
  private listRequiredGroups(approvalRequestId: string): string[] {
    const ar = this.db.prepare(
      'SELECT required_groups_json FROM cms_approval_requests WHERE id = ?'
    ).get(approvalRequestId) as { required_groups_json: string | null } | undefined;
    if (!ar?.required_groups_json) return [];
    try {
      const g = JSON.parse(String(ar.required_groups_json));
      return Array.isArray(g) ? g.map(String) : [];
    } catch { return []; }
  }

  /**
   * Insert a notification row with UNIQUE dedupe on (kind, action_id, recipient).
   * Returns the notification id, or null if already exists.
   */
  private insertNotificationDeduped(row: {
    kind: string;
    action_id: string;
    approval_request_id: string;
    incident_id?: string | null;
    session_id?: string | null;
    recipient: string;
    payload: unknown;
  }): string | null {
    const id = prefixedId('ntf');
    const now = new Date().toISOString();
    try {
      this.db.prepare(`
        INSERT INTO cms_notifications
          (id, kind, action_id, approval_request_id, incident_id, session_id, recipient, payload_json, status, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)
      `).run(
        id, row.kind, row.action_id, row.approval_request_id,
        row.incident_id ?? null, row.session_id ?? null,
        row.recipient, JSON.stringify(row.payload), now,
      );
      return id;
    } catch (e: any) {
      if (String(e?.message ?? '').toLowerCase().includes('unique')) return null;
      throw e;
    }
  }

  /**
   * Send the email and mark the notification row as sent/failed.
   */
  private async sendAndMarkNotification(id: string, to: string, subject: string, html: string): Promise<void> {
    if (!this.notify?.sendEmail) {
      this.logger.info({ notification_id: id, to }, 'cms_notification_skip:no_adapter');
      return;
    }
    try {
      await this.notify.sendEmail(to, subject, html);
      this.db.prepare(
        `UPDATE cms_notifications SET status = 'sent', sent_at = ?, error = NULL WHERE id = ?`
      ).run(new Date().toISOString(), id);
    } catch (e: any) {
      this.db.prepare(
        `UPDATE cms_notifications SET status = 'failed', error = ? WHERE id = ?`
      ).run(String(e?.message ?? e), id);
      this.logger.error({ notification_id: id, err: e }, 'cms_notification_send_failed');
    }
  }

  /**
   * Send "cooldown started" notifications to all required-group members.
   * Called when an approval quorum is met and cooldown_seconds > 0.
   */
  async notifyCooldownStarted(opts: {
    action_id: string;
    approval_request_id: string;
    session_id: string;
    incident_id?: string | null;
    ready_at: string;
  }): Promise<{ notified: string[]; skipped: number }> {
    const groups = this.listRequiredGroups(opts.approval_request_id);
    const recipients = groups.length ? this.listActorEmailsByGroups(groups) : [];
    const notified: string[] = [];
    let skipped = 0;

    for (const email of recipients) {
      const payload = {
        schema: 'cms.notification.cooldown_started.v1',
        action_id: opts.action_id,
        approval_request_id: opts.approval_request_id,
        session_id: opts.session_id,
        incident_id: opts.incident_id ?? null,
        ready_at: opts.ready_at,
      };

      const notifId = this.insertNotificationDeduped({
        kind: 'cooldown_started',
        action_id: opts.action_id,
        approval_request_id: opts.approval_request_id,
        incident_id: opts.incident_id,
        session_id: opts.session_id,
        recipient: email,
        payload,
      });

      if (!notifId) { skipped++; continue; }

      const msg = this.buildNotificationMessage({
        kind: 'cooldown_started',
        action_id: opts.action_id,
        approval_request_id: opts.approval_request_id,
        session_id: opts.session_id,
        ready_at: opts.ready_at,
      });

      await this.sendAndMarkNotification(notifId, email, msg.subject, msg.html);
      notified.push(email);
    }

    this.logger.info({ action_id: opts.action_id, notified: notified.length, skipped }, 'cms_cooldown_started_notifications');
    return { notified, skipped };
  }

  /**
   * Send "cooldown ready" notifications to all required-group members.
   * Called by the scanner when cooldown has elapsed.
   */
  async notifyCooldownReady(opts: {
    action_id: string;
    approval_request_id: string;
    session_id: string;
    ready_at: string;
  }): Promise<{ notified: string[]; skipped: number }> {
    const groups = this.listRequiredGroups(opts.approval_request_id);
    const recipients = groups.length ? this.listActorEmailsByGroups(groups) : [];
    const notified: string[] = [];
    let skipped = 0;

    for (const email of recipients) {
      const payload = {
        schema: 'cms.notification.cooldown_ready.v1',
        action_id: opts.action_id,
        approval_request_id: opts.approval_request_id,
        session_id: opts.session_id,
        ready_at: opts.ready_at,
      };

      const notifId = this.insertNotificationDeduped({
        kind: 'cooldown_ready',
        action_id: opts.action_id,
        approval_request_id: opts.approval_request_id,
        session_id: opts.session_id,
        recipient: email,
        payload,
      });

      if (!notifId) { skipped++; continue; }

      const msg = this.buildNotificationMessage({
        kind: 'cooldown_ready',
        action_id: opts.action_id,
        approval_request_id: opts.approval_request_id,
        session_id: opts.session_id,
        ready_at: opts.ready_at,
      });

      await this.sendAndMarkNotification(notifId, email, msg.subject, msg.html);
      notified.push(email);
    }

    this.logger.info({ action_id: opts.action_id, notified: notified.length, skipped }, 'cms_cooldown_ready_notifications');
    return { notified, skipped };
  }

  /**
   * Scan for approved_waiting actions whose cooldown has elapsed
   * and send "ready to execute" notifications (idempotent).
   * Called by the server's 60s interval.
   */
  async scanAndNotifyCooldownReady(): Promise<{ scanned: number; notified: number }> {
    const rows = this.db.prepare(`
      SELECT a.id AS action_id, a.subject_id AS session_id,
             ar.id AS approval_request_id, ar.decided_at, ar.cooldown_seconds
      FROM cms_actions a
      JOIN cms_approval_requests ar ON ar.action_id = a.id
      WHERE a.action_type = 'cms.session.unquarantine.override.v1'
        AND a.status = 'approved_waiting'
        AND ar.status = 'approved'
        AND ar.cooldown_seconds IS NOT NULL
        AND ar.decided_at IS NOT NULL
    `).all() as {
      action_id: string; session_id: string; approval_request_id: string;
      decided_at: string; cooldown_seconds: number;
    }[];

    const nowMs = Date.now();
    let notifiedCount = 0;

    for (const r of rows) {
      const decidedAtMs = Date.parse(String(r.decided_at));
      const cooldown = Number(r.cooldown_seconds ?? 0);
      if (!isFinite(decidedAtMs) || cooldown <= 0) continue;

      const readyAtMs = decidedAtMs + cooldown * 1000;
      if (nowMs < readyAtMs) continue;

      // Check if cooldown_ready notification already exists for this action
      const already = this.db.prepare(
        `SELECT id FROM cms_notifications WHERE kind = 'cooldown_ready' AND action_id = ? LIMIT 1`
      ).get(String(r.action_id)) as { id: string } | undefined;
      if (already) continue;

      const result = await this.notifyCooldownReady({
        action_id: String(r.action_id),
        approval_request_id: String(r.approval_request_id),
        session_id: String(r.session_id),
        ready_at: new Date(readyAtMs).toISOString(),
      });
      notifiedCount += result.notified.length;
    }

    return { scanned: rows.length, notified: notifiedCount };
  }

  /**
   * Deterministic message builder for cooldown notifications.
   * Single source of truth for subject + HTML — used by initial send and retry.
   */
  private buildNotificationMessage(opts: {
    kind: string;
    action_id: string;
    approval_request_id: string;
    session_id: string;
    ready_at: string;
    payload_schema?: string;
  }): { subject: string; html: string } {
    const isReady = (opts.payload_schema ?? '').includes('cooldown_ready')
      || opts.kind === 'cooldown_ready';

    const subject = isReady
      ? `CMS Override Ready — session ${opts.session_id}`
      : `CMS Override Cooldown Started — session ${opts.session_id}`;

    const html = isReady
      ? `<p>Cooling-off period elapsed. Override can now be executed.</p>` +
        `<p><b>Session:</b> ${opts.session_id}<br/>` +
        `<b>Action:</b> ${opts.action_id}<br/>` +
        `<b>Approval:</b> ${opts.approval_request_id}<br/>` +
        `<b>Ready since:</b> ${opts.ready_at}</p>`
      : `<p>Override unquarantine is approved but in cooling-off period.</p>` +
        `<p><b>Session:</b> ${opts.session_id}<br/>` +
        `<b>Action:</b> ${opts.action_id}<br/>` +
        `<b>Approval:</b> ${opts.approval_request_id}<br/>` +
        `<b>Ready at:</b> ${opts.ready_at}</p>`;

    return { subject, html };
  }

  /**
   * Retry a failed or pending notification. Loads the notification row,
   * reconstructs the email deterministically from stored payload,
   * re-sends via the internal adapter, and updates the audit row.
   */
  async retryNotification(opts: {
    notification_id: string;
    actor_id: string;
  }): Promise<{
    id: string; status: string; sent_at: string | null; error: string | null;
  }> {
    const row = this.db.prepare(`
      SELECT id, kind, action_id, approval_request_id, incident_id, session_id,
             recipient, payload_json, status
      FROM cms_notifications WHERE id = ?
    `).get(opts.notification_id) as {
      id: string; kind: string; action_id: string; approval_request_id: string;
      incident_id: string | null; session_id: string | null;
      recipient: string; payload_json: string; status: string;
    } | undefined;

    if (!row) {
      throw new CmsServiceError(404, 'NOTIFICATION_NOT_FOUND', 'Notification not found');
    }

    const st = String(row.status);
    if (st !== 'failed' && st !== 'pending') {
      throw new CmsServiceError(400, 'NOT_RETRYABLE', `Notification status '${st}' is not retryable; only 'failed' or 'pending' can be retried`);
    }

    if (!this.notify?.sendEmail) {
      throw new CmsServiceError(503, 'SENDER_NOT_CONFIGURED', 'Email notification sender is not configured');
    }

    let payload: any = {};
    try { payload = JSON.parse(String(row.payload_json)); } catch { /* keep empty */ }

    const msg = this.buildNotificationMessage({
      kind: row.kind,
      action_id: row.action_id,
      approval_request_id: row.approval_request_id,
      session_id: payload?.session_id ?? row.session_id ?? '',
      ready_at: payload?.ready_at ?? '',
      payload_schema: String(payload?.schema ?? ''),
    });

    this.logger.info({
      notification_id: opts.notification_id,
      actor_id: opts.actor_id,
      recipient: row.recipient,
    }, 'cms_notification_retry');

    await this.sendAndMarkNotification(row.id, row.recipient, msg.subject, msg.html);

    const updated = this.db.prepare(
      'SELECT id, status, sent_at, error FROM cms_notifications WHERE id = ?'
    ).get(row.id) as { id: string; status: string; sent_at: string | null; error: string | null };

    return updated;
  }

  // ── Session Quarantine ────────────────────────────────────────────────────

  /**
   * Quarantine a session — blocks final export until approval + unquarantine.
   * Typically called automatically when critical drift is detected.
   *
   * Single choke point: all quarantine paths go through here, which triggers
   * auto-capture of a server-side scopes snapshot (best-effort).
   */
  async quarantineSession(opts: {
    session_id: string;
    reason: string;
    incident_id?: string;
    approval_request_id?: string;
    quarantined_by: string;
  }): Promise<{ session_id: string; quarantine_status: string; scopes_snapshot_evidence_id: string | null }> {
    const session = this.getSessionById(opts.session_id);
    if (!session) throw new CmsServiceError(404, 'SESSION_NOT_FOUND', `Session ${opts.session_id} not found`);

    const now = new Date().toISOString();

    // Idempotency: if already quarantined with same incident + snapshot exists, return early
    const existing = (session as Record<string, unknown>);
    if (
      existing.quarantine_status === 'quarantined' &&
      existing.quarantine_incident_id === opts.incident_id &&
      existing.quarantine_scopes_evidence_id
    ) {
      return {
        session_id: opts.session_id,
        quarantine_status: 'quarantined',
        scopes_snapshot_evidence_id: existing.quarantine_scopes_evidence_id as string,
      };
    }

    try {
      this.db.prepare(`
        UPDATE cms_sessions
        SET quarantine_status = 'quarantined',
            quarantine_reason = ?,
            quarantine_incident_id = ?,
            quarantine_approval_request_id = ?,
            quarantined_at = ?,
            quarantined_by = ?
        WHERE id = ?
      `).run(
        opts.reason,
        opts.incident_id ?? null,
        opts.approval_request_id ?? null,
        now,
        opts.quarantined_by,
        opts.session_id,
      );
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      if (/no such column/i.test(msg)) {
        // Migration 352 hasn't run — skip silently
        return { session_id: opts.session_id, quarantine_status: 'unsupported', scopes_snapshot_evidence_id: null };
      }
      throw err;
    }

    // Auto-capture scopes snapshot (best-effort)
    let scopesEvidenceId: string | null = null;
    if (opts.incident_id) {
      try {
        scopesEvidenceId = await this.autoCaptureScopesOnQuarantine({
          session_id: opts.session_id,
          incident_id: opts.incident_id,
          actor_id: opts.quarantined_by,
          reason: opts.reason,
        });
      } catch (err: unknown) {
        this.logger.error(
          { err, sessionId: opts.session_id, incidentId: opts.incident_id },
          'quarantine_auto_snapshot_failed',
        );
      }
    }

    // Persist the evidence reference for idempotency
    if (scopesEvidenceId) {
      try {
        this.db.prepare(`
          UPDATE cms_sessions SET quarantine_scopes_evidence_id = ? WHERE id = ?
        `).run(scopesEvidenceId, opts.session_id);
      } catch {
        // Column may not exist if migration 354 hasn't run — non-critical
      }
    }

    return {
      session_id: opts.session_id,
      quarantine_status: 'quarantined',
      scopes_snapshot_evidence_id: scopesEvidenceId,
    };
  }

  /** Dedupe window for auto-capture snapshots (minutes). */
  private snapshotDedupeWindowMinutes(): number {
    return 60;
  }

  /**
   * Auto-capture a server-side scopes snapshot from the latest rendered output.
   * Best-effort: returns evidence_id on success, null if no output or no storage.
   *
   * Dedupe: if a snapshot for this incident already exists within the configured
   * time window, returns the existing evidence_id without creating a new one.
   */
  private async autoCaptureScopesOnQuarantine(opts: {
    session_id: string;
    incident_id: string;
    actor_id: string;
    reason: string;
  }): Promise<string | null> {
    // ── Dedupe: check for recent snapshot within window ──
    try {
      const windowMin = this.snapshotDedupeWindowMinutes();
      const cutoffIso = new Date(Date.now() - windowMin * 60 * 1000).toISOString();

      const recent = this.db.prepare(`
        SELECT id, created_at
        FROM cms_evidence
        WHERE kind = 'cms_scopes_snapshot'
          AND subject_type = 'incident'
          AND subject_id = ?
          AND created_at >= ?
        ORDER BY created_at DESC
        LIMIT 1
      `).get(opts.incident_id, cutoffIso) as { id: string; created_at: string } | undefined;

      if (recent?.id) {
        return recent.id;
      }
    } catch (err: unknown) {
      // Table may not exist or schema mismatch — proceed without dedupe
      this.logger.warn({ err, incidentId: opts.incident_id }, 'snapshot_dedupe_query_failed');
    }

    if (!this.storage?.getObjectBytes) return null;

    // Find latest succeeded render with output for this session
    const render = this.db.prepare(`
      SELECT id, out_object_key, out_sha256, kind, kernel_hash, recipe_hash,
             input_object_key, input_fingerprint, output_profile_ref, encoder_spec
      FROM cms_renders
      WHERE session_id = ?
        AND status = 'succeeded'
        AND out_object_key IS NOT NULL
      ORDER BY created_at DESC
      LIMIT 1
    `).get(opts.session_id) as {
      id: string;
      out_object_key: string;
      out_sha256: string | null;
      kind: string;
      kernel_hash: string | null;
      recipe_hash: string | null;
      input_object_key: string | null;
      input_fingerprint: string | null;
      output_profile_ref: string | null;
      encoder_spec: string | null;
    } | undefined;

    if (!render?.out_object_key) return null;

    const bytes = await this.storage.getObjectBytes(render.out_object_key);

    const { buildScopesFromImageBytes } = await import('../cms/kernel/scopesSnapshotServer.js');
    const scopes = await buildScopesFromImageBytes(bytes, 256);

    const snapshotPayload = {
      schema: 'cms.scopes_snapshot.v1',
      captured_at: new Date().toISOString(),
      source: 'server.quarantine_hook',
      session_id: opts.session_id,
      incident_id: opts.incident_id,
      quarantine_reason: opts.reason,
      render: {
        render_id: render.id,
        kind: render.kind,
        out_object_key: render.out_object_key,
        out_sha256: render.out_sha256,
      },
      lineage: {
        kernel_hash: render.kernel_hash,
        recipe_hash: render.recipe_hash,
        input_object_key: render.input_object_key,
        input_fingerprint: render.input_fingerprint,
        output_profile_ref: render.output_profile_ref,
        encoder_spec: render.encoder_spec,
      },
      analysis_frame: scopes.analysis,
      derived: {
        histogram_bins_luma: scopes.histogram.binsL,
        histogram_bins_r: scopes.histogram.binsR,
        histogram_bins_g: scopes.histogram.binsG,
        histogram_bins_b: scopes.histogram.binsB,
        vectorscope_density_downsampled: {
          size: scopes.vectorscope.size,
          dens_u16le_base64: scopes.vectorscope.dens_u16le_base64,
        },
      },
      softproof: { enabled: false, profile_ref: null },
      gamut_warning: { enabled: false, mode: null, threshold: null, opacity: null },
      scopes_prefs: { active_tab: 'histogram' },
      pinned_samples: [],
    };

    // Tamper-evident envelope: canonical hash of the payload for external reference
    const payloadSha256 = sha256Hex(canonicalize(snapshotPayload as object));

    const evidenceEnvelope = {
      schema: 'evidence.envelope.v1',
      kind: 'cms_scopes_snapshot',
      payload_sha256: payloadSha256,
      payload: snapshotPayload,
    };

    const evidence = this.storeEvidence({
      kind: 'cms_scopes_snapshot',
      subject_type: 'incident',
      subject_id: opts.incident_id,
      evidence_json: evidenceEnvelope,
      attest: true,
      created_by: opts.actor_id,
    });

    // Signed attach to incident (critical severity → approval-gated)
    this.signedAttachEvidence({
      evidence_id: evidence.evidence_id,
      link_type: 'cms_incident',
      link_id: opts.incident_id,
      actor_id: opts.actor_id,
      severity: 'critical',
      incident_title: `Quarantine auto-snapshot: ${opts.reason}`,
    });

    return evidence.evidence_id;
  }

  /**
   * Unquarantine a session — mirrors signedAttachEvidence() return shape.
   *
   * Process chain:
   *   Validate quarantine → (if approval_request_id present) require status=approved →
   *   Build canonical payload + sha256 → Insert cms_actions row →
   *   Execute state change (clear quarantine) → Return {subject_id, action_id, approval_request_id, action_status}
   */
  signedUnquarantineSession(opts: {
    session_id: string;
    actor_id: string;
    reason?: string;  // optional operator note
  }): {
    subject_id: string;
    action_id: string;
    approval_request_id: string | null;
    action_status: string;
  } {
    const now = new Date().toISOString();

    const s = this.db.prepare(`
      SELECT id, quarantine_status, quarantine_reason, quarantine_incident_id,
             quarantine_approval_request_id, quarantined_at
      FROM cms_sessions
      WHERE id=?
    `).get(opts.session_id) as {
      id: string;
      quarantine_status: string | null;
      quarantine_reason: string | null;
      quarantine_incident_id: string | null;
      quarantine_approval_request_id: string | null;
      quarantined_at: string | null;
    } | undefined;

    if (!s) throw new Error('cms_session_not_found');
    if (s.quarantine_status !== 'quarantined') throw new Error('cms_session_not_quarantined');

    const approvalRequestId = (s.quarantine_approval_request_id ?? null) as string | null;

    // 0) Gate: block unquarantine if unresolved evidence-hash-mismatch incident exists
    try {
      const unresolvedMismatch = this.db.prepare(`
        SELECT id, status
        FROM cms_incidents
        WHERE subject_type = 'cms_session'
          AND subject_id = ?
          AND severity = 'critical'
          AND (
            title LIKE '%evidence%hash%mismatch%'
            OR details_json LIKE '%cms.evidence_hash_mismatch.v1%'
          )
          AND (status IS NULL OR status != 'resolved')
        ORDER BY created_at DESC
        LIMIT 1
      `).get(opts.session_id) as { id: string; status: string | null } | undefined;

      if (unresolvedMismatch?.id) {
        const err = new Error(`unquarantine_blocked_unresolved_evidence_hash_incident:${unresolvedMismatch.id}`);
        (err as any).code = 'unquarantine_blocked';
        throw err;
      }
    } catch (gateErr: unknown) {
      if ((gateErr as any)?.code === 'unquarantine_blocked') throw gateErr;
      // Schema drift / table missing — don't block unquarantine due to infra issue
      this.logger.warn({ err: gateErr, sessionId: opts.session_id }, 'unquarantine_gate_check_failed');
    }

    // 1) Enforce approval precondition: must be approved if present
    if (approvalRequestId) {
      const ar = this.db.prepare(`
        SELECT id, status
        FROM cms_approval_requests
        WHERE id=?
      `).get(approvalRequestId) as { id: string; status: string } | undefined;

      if (!ar) throw new Error(`approval_request_not_found:${approvalRequestId}`);

      const st = String(ar.status ?? '').toLowerCase();
      if (st !== 'approved') {
        const err = new Error(`approval_not_approved:${approvalRequestId}:${ar.status}`);
        (err as any).code = 'approval_not_approved';
        throw err;
      }
    }

    // 2) Build canonical payload + sha256
    const payload = {
      session_id: opts.session_id,
      reason: opts.reason ?? null,
      prior_quarantine: {
        quarantine_status: s.quarantine_status,
        quarantine_reason: s.quarantine_reason,
        quarantine_incident_id: s.quarantine_incident_id,
        quarantine_approval_request_id: s.quarantine_approval_request_id,
        quarantined_at: s.quarantined_at,
      },
    };
    const payloadJson = JSON.stringify(payload);
    const payloadSha256 = sha256Hex(payloadJson);

    // 3) Insert cms_actions row
    const actionId = prefixedId('act');
    const actionStatus = 'executed';

    try {
      this.db.prepare(`
        INSERT INTO cms_actions (id, action_type, actor_id, payload_json, payload_sha256, status, subject_type, subject_id, created_at)
        VALUES (?, 'cms.session.unquarantine.v1', ?, ?, ?, ?, 'cms_session', ?, ?)
      `).run(actionId, opts.actor_id, payloadJson, payloadSha256, actionStatus, opts.session_id, now);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      if (/no such table/i.test(msg)) {
        // cms_actions table not present — still clear quarantine safely
        this.db.prepare(`
          UPDATE cms_sessions
          SET quarantine_status=NULL, quarantine_reason=NULL,
              quarantine_incident_id=NULL, quarantine_approval_request_id=NULL,
              quarantined_at=NULL
          WHERE id=?
        `).run(opts.session_id);

        return { subject_id: opts.session_id, action_id: '', approval_request_id: approvalRequestId, action_status: 'executed' };
      }
      throw err;
    }

    // 4) Execute state change (authoritative)
    this.db.prepare(`
      UPDATE cms_sessions
      SET quarantine_status=NULL, quarantine_reason=NULL,
          quarantine_incident_id=NULL, quarantine_approval_request_id=NULL,
          quarantined_at=NULL
      WHERE id=?
    `).run(opts.session_id);

    return {
      subject_id: opts.session_id,
      action_id: actionId,
      approval_request_id: approvalRequestId,
      action_status: actionStatus,
    };
  }

  listEvidenceForLink(linkType: string, linkId: string): Array<{
    link_row_id: string;
    evidence_id: string;
    kind: string;
    evidence_sha256: string;
    attestation_id: string | null;
    action_id: string | null;
    created_by: string;
    created_at: string;
  }> {
    return this.db.prepare(`
      SELECT
        l.id          AS link_row_id,
        e.id          AS evidence_id,
        e.kind,
        e.evidence_sha256,
        e.attestation_id,
        l.action_id,
        e.created_by,
        e.created_at
      FROM cms_evidence_links l
      JOIN cms_evidence e ON e.id = l.evidence_id
      WHERE l.link_type = ? AND l.link_id = ?
      ORDER BY l.created_at DESC
      LIMIT 200
    `).all(linkType, linkId) as any[];
  }

  getEvidenceById(evidenceId: string): {
    id: string;
    kind: string;
    subject_type: string;
    subject_id: string;
    evidence_sha256: string;
    attestation_id: string | null;
    created_by: string;
    created_at: string;
  } | undefined {
    return this.db.prepare(`
      SELECT id, kind, subject_type, subject_id, evidence_sha256, attestation_id, created_by, created_at
      FROM cms_evidence WHERE id = ?
    `).get(evidenceId) as any;
  }

  // ── Metrics Packs ─────────────────────────────────────────────────────

  createMetricsPack(opts: {
    name: string;
    description?: string;
    de00_mean_max?: number;
    de00_p95_max?: number;
    de00_max_max?: number;
    neutral_mean_max?: number;
    neutral_max_max?: number;
    trc_rmse_max?: number;
    trc_max_deviation?: number;
    created_by: string;
  }): CmsMetricsPackRow {
    if (!opts.name?.trim()) {
      throw new CmsServiceError(400, 'INVALID_INPUT', 'Metrics pack name is required');
    }

    const id = prefixedId('cmp');
    const now = new Date().toISOString();

    this.db.prepare(`
      INSERT INTO cms_metrics_packs (id, name, description, status,
        de00_mean_max, de00_p95_max, de00_max_max,
        neutral_mean_max, neutral_max_max,
        trc_rmse_max, trc_max_deviation,
        created_by, created_at, updated_at)
      VALUES (?, ?, ?, 'draft', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id, opts.name.trim(), opts.description?.trim() ?? null,
      opts.de00_mean_max ?? 1.5, opts.de00_p95_max ?? 3.0, opts.de00_max_max ?? 5.0,
      opts.neutral_mean_max ?? 1.0, opts.neutral_max_max ?? 2.0,
      opts.trc_rmse_max ?? 2.0, opts.trc_max_deviation ?? 4.0,
      opts.created_by, now, now,
    );

    return this.getMetricsPackById(id)!;
  }

  activateMetricsPack(packId: string, actorId: string): CmsMetricsPackRow {
    const pack = this.getMetricsPackById(packId);
    if (!pack) {
      throw new CmsServiceError(404, 'NOT_FOUND', `Metrics pack ${packId} not found`);
    }
    if (pack.status !== 'draft') {
      throw new CmsServiceError(409, 'INVALID_STATE', `Pack must be in draft status to activate (current: ${pack.status})`);
    }

    // Compute immutability hash from thresholds
    const hashInput = canonicalize({
      de00_mean_max: pack.de00_mean_max,
      de00_p95_max: pack.de00_p95_max,
      de00_max_max: pack.de00_max_max,
      neutral_mean_max: pack.neutral_mean_max,
      neutral_max_max: pack.neutral_max_max,
      trc_rmse_max: pack.trc_rmse_max,
      trc_max_deviation: pack.trc_max_deviation,
    });
    const packHash = sha256Hex(hashInput!);
    const now = new Date().toISOString();

    this.db.prepare(`
      UPDATE cms_metrics_packs SET status = 'active', pack_hash = ?, updated_at = ? WHERE id = ?
    `).run(packHash, now, packId);

    return this.getMetricsPackById(packId)!;
  }

  retireMetricsPack(packId: string, actorId: string): CmsMetricsPackRow {
    const pack = this.getMetricsPackById(packId);
    if (!pack) {
      throw new CmsServiceError(404, 'NOT_FOUND', `Metrics pack ${packId} not found`);
    }
    if (pack.status !== 'active') {
      throw new CmsServiceError(409, 'INVALID_STATE', `Pack must be active to retire (current: ${pack.status})`);
    }

    const now = new Date().toISOString();
    this.db.prepare(`
      UPDATE cms_metrics_packs SET status = 'retired', updated_at = ? WHERE id = ?
    `).run(now, packId);

    return this.getMetricsPackById(packId)!;
  }

  listMetricsPacks(filters?: { status?: CmsMetricsPackStatus }): CmsMetricsPackRow[] {
    if (filters?.status) {
      return this.db.prepare(`
        SELECT * FROM cms_metrics_packs WHERE status = ? ORDER BY updated_at DESC LIMIT 200
      `).all(filters.status) as CmsMetricsPackRow[];
    }
    return this.db.prepare(`
      SELECT * FROM cms_metrics_packs ORDER BY updated_at DESC LIMIT 200
    `).all() as CmsMetricsPackRow[];
  }

  getMetricsPackById(packId: string): CmsMetricsPackRow | undefined {
    return this.db.prepare('SELECT * FROM cms_metrics_packs WHERE id = ?').get(packId) as CmsMetricsPackRow | undefined;
  }

  // ── Color Specs ──────────────────────────────────────────────────────

  createColorSpec(opts: {
    name: string;
    working_space: string;
    illuminant?: string;
    observer?: string;
    intent?: string;
    target_profile_ref?: string;
    version?: number;
    created_by: string;
  }): CmsColorSpecRow {
    if (!opts.name?.trim()) {
      throw new CmsServiceError(400, 'INVALID_INPUT', 'Color spec name is required');
    }
    if (!opts.working_space?.trim()) {
      throw new CmsServiceError(400, 'INVALID_INPUT', 'working_space is required');
    }
    const intent = (opts.intent ?? 'print') as CmsColorSpecIntent;
    if (!CMS_COLOR_SPEC_INTENTS.includes(intent as any)) {
      throw new CmsServiceError(400, 'INVALID_INPUT', `Invalid intent: ${intent}. Must be one of: ${CMS_COLOR_SPEC_INTENTS.join(', ')}`);
    }

    const id = prefixedId('csp');
    const now = new Date().toISOString();

    this.db.prepare(`
      INSERT INTO cms_color_specs (id, name, version, status,
        working_space, illuminant, observer, intent, target_profile_ref,
        created_by, created_at, updated_at)
      VALUES (?, ?, ?, 'draft', ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id, opts.name.trim(), opts.version ?? 1,
      opts.working_space.trim(),
      opts.illuminant?.trim() ?? 'D50',
      opts.observer?.trim() ?? '2deg',
      intent,
      opts.target_profile_ref?.trim() ?? null,
      opts.created_by, now, now,
    );

    return this.getColorSpecById(id)!;
  }

  activateColorSpec(specId: string, actorId: string): CmsColorSpecRow {
    const spec = this.getColorSpecById(specId);
    if (!spec) {
      throw new CmsServiceError(404, 'NOT_FOUND', `Color spec ${specId} not found`);
    }
    if (spec.status !== 'draft') {
      throw new CmsServiceError(409, 'INVALID_STATE', `Spec must be in draft status to activate (current: ${spec.status})`);
    }

    const hashInput = canonicalize({
      working_space: spec.working_space,
      illuminant: spec.illuminant,
      observer: spec.observer,
      intent: spec.intent,
      target_profile_ref: spec.target_profile_ref,
    });
    const specHash = sha256Hex(hashInput!);
    const now = new Date().toISOString();

    this.db.prepare(`
      UPDATE cms_color_specs SET status = 'active', spec_hash = ?, updated_at = ? WHERE id = ?
    `).run(specHash, now, specId);

    return this.getColorSpecById(specId)!;
  }

  retireColorSpec(specId: string, actorId: string): CmsColorSpecRow {
    const spec = this.getColorSpecById(specId);
    if (!spec) {
      throw new CmsServiceError(404, 'NOT_FOUND', `Color spec ${specId} not found`);
    }
    if (spec.status !== 'active') {
      throw new CmsServiceError(409, 'INVALID_STATE', `Spec must be active to retire (current: ${spec.status})`);
    }

    const now = new Date().toISOString();
    this.db.prepare(`
      UPDATE cms_color_specs SET status = 'retired', updated_at = ? WHERE id = ?
    `).run(now, specId);

    return this.getColorSpecById(specId)!;
  }

  listColorSpecs(filters?: { status?: CmsColorSpecStatus }): CmsColorSpecRow[] {
    if (filters?.status) {
      return this.db.prepare(`
        SELECT * FROM cms_color_specs WHERE status = ? ORDER BY updated_at DESC LIMIT 200
      `).all(filters.status) as CmsColorSpecRow[];
    }
    return this.db.prepare(`
      SELECT * FROM cms_color_specs ORDER BY updated_at DESC LIMIT 200
    `).all() as CmsColorSpecRow[];
  }

  getColorSpecById(specId: string): CmsColorSpecRow | undefined {
    return this.db.prepare('SELECT * FROM cms_color_specs WHERE id = ?').get(specId) as CmsColorSpecRow | undefined;
  }

  /** Seed default color spec if none exists. Returns active spec id. */
  ensureDefaultColorSpec(): string {
    const existing = this.db.prepare(
      "SELECT id FROM cms_color_specs WHERE name = 'print_d50_lab' AND status = 'active' LIMIT 1",
    ).get() as { id: string } | undefined;

    if (existing) return existing.id;

    const spec = this.createColorSpec({
      name: 'print_d50_lab',
      working_space: 'lab_d50',
      illuminant: 'D50',
      observer: '2deg',
      intent: 'print',
      created_by: 'system:cms',
    });
    return this.activateColorSpec(spec.id, 'system:cms').id;
  }

  // ── Measurements ──────────────────────────────────────────────────────

  ingestMeasurement(opts: {
    session_id: string;
    render_id?: string;
    chart_type: string;
    patches: CmsMeasurementPatch[];
    created_by: string;
  }): { measurement: CmsMeasurementRow; duplicate: boolean } {
    // Validate session exists
    const session = this.getSessionById(opts.session_id);
    if (!session) {
      throw new CmsServiceError(404, 'NOT_FOUND', `Session ${opts.session_id} not found`);
    }

    // Validate chart type
    if (!CMS_CHART_TYPES.includes(opts.chart_type as CmsChartType)) {
      throw new CmsServiceError(400, 'INVALID_INPUT', `Invalid chart_type: ${opts.chart_type}. Must be one of: ${CMS_CHART_TYPES.join(', ')}`);
    }

    // Validate patches
    if (!Array.isArray(opts.patches) || opts.patches.length === 0) {
      throw new CmsServiceError(400, 'INVALID_INPUT', 'patches must be a non-empty array');
    }
    for (let i = 0; i < opts.patches.length; i++) {
      const p = opts.patches[i];
      if (typeof p.ref_L !== 'number' || typeof p.ref_a !== 'number' || typeof p.ref_b !== 'number' ||
          typeof p.meas_L !== 'number' || typeof p.meas_a !== 'number' || typeof p.meas_b !== 'number') {
        throw new CmsServiceError(400, 'INVALID_INPUT', `Patch ${i} must have numeric ref_L, ref_a, ref_b, meas_L, meas_a, meas_b`);
      }
    }

    const patchesJson = JSON.stringify(opts.patches);
    const patchesSha = sha256Hex(patchesJson);

    // Check idempotency
    const existing = this.db.prepare(
      'SELECT * FROM cms_measurements WHERE session_id = ? AND patches_sha256 = ?',
    ).get(opts.session_id, patchesSha) as CmsMeasurementRow | undefined;

    if (existing) {
      return { measurement: existing, duplicate: true };
    }

    // Store as attested evidence
    const evidence = this.storeEvidence({
      kind: 'cms_measurement',
      subject_type: 'cms_session',
      subject_id: opts.session_id,
      evidence_json: { chart_type: opts.chart_type, patch_count: opts.patches.length, patches_sha256: patchesSha },
      attest: true,
      created_by: opts.created_by,
    });

    const id = prefixedId('cmm');
    const now = new Date().toISOString();

    this.db.prepare(`
      INSERT INTO cms_measurements (id, session_id, render_id, chart_type, patches_json, patches_sha256, patch_count, evidence_id, created_by, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id, opts.session_id, opts.render_id ?? null, opts.chart_type, patchesJson, patchesSha, opts.patches.length, evidence.evidence_id, opts.created_by, now);

    // Freeze metrics_pack_id on session if not yet set
    if (!session.metrics_pack_id) {
      const activePack = this.db.prepare(
        "SELECT id FROM cms_metrics_packs WHERE status = 'active' ORDER BY updated_at DESC LIMIT 1",
      ).get() as { id: string } | undefined;

      if (activePack) {
        this.db.prepare('UPDATE cms_sessions SET metrics_pack_id = ? WHERE id = ? AND metrics_pack_id IS NULL').run(activePack.id, opts.session_id);
      }
    }

    return { measurement: this.db.prepare('SELECT * FROM cms_measurements WHERE id = ?').get(id) as CmsMeasurementRow, duplicate: false };
  }

  // ── Scorecards ────────────────────────────────────────────────────────

  computeScorecard(opts: {
    session_id: string;
    measurement_id: string;
    metrics_pack_id?: string;
    created_by: string;
  }): { scorecard: CmsScorecardRow; duplicate: boolean } {
    // Load measurement
    const measurement = this.db.prepare('SELECT * FROM cms_measurements WHERE id = ?').get(opts.measurement_id) as CmsMeasurementRow | undefined;
    if (!measurement) {
      throw new CmsServiceError(404, 'NOT_FOUND', `Measurement ${opts.measurement_id} not found`);
    }
    if (measurement.session_id !== opts.session_id) {
      throw new CmsServiceError(400, 'INVALID_INPUT', 'Measurement does not belong to this session');
    }

    // Resolve metrics pack
    const packId = opts.metrics_pack_id
      ?? (this.db.prepare('SELECT metrics_pack_id FROM cms_sessions WHERE id = ?').get(opts.session_id) as any)?.metrics_pack_id;

    if (!packId) {
      throw new CmsServiceError(400, 'NO_METRICS_PACK', 'No metrics pack specified and none frozen on session');
    }

    const pack = this.getMetricsPackById(packId);
    if (!pack) {
      throw new CmsServiceError(404, 'NOT_FOUND', `Metrics pack ${packId} not found`);
    }
    if (pack.status === 'draft') {
      throw new CmsServiceError(400, 'INVALID_STATE', 'Cannot compute scorecard with a draft metrics pack');
    }

    // Check idempotency
    const existing = this.db.prepare(
      'SELECT * FROM cms_scorecards WHERE measurement_id = ? AND metrics_pack_id = ?',
    ).get(opts.measurement_id, packId) as CmsScorecardRow | undefined;

    if (existing) {
      return { scorecard: existing, duplicate: true };
    }

    // Compute metrics
    const patches: CmsMeasurementPatch[] = JSON.parse(measurement.patches_json);
    const metrics: ColorMetrics = computeColorMetrics(patches);

    // Evaluate pass/fail
    const passDetails = {
      de00_mean: { value: metrics.de00_mean, threshold: pack.de00_mean_max, passed: metrics.de00_mean <= pack.de00_mean_max },
      de00_p95: { value: metrics.de00_p95, threshold: pack.de00_p95_max, passed: metrics.de00_p95 <= pack.de00_p95_max },
      de00_max: { value: metrics.de00_max, threshold: pack.de00_max_max, passed: metrics.de00_max <= pack.de00_max_max },
      neutral_mean: { value: metrics.neutral_mean, threshold: pack.neutral_mean_max, passed: metrics.neutral_mean <= pack.neutral_mean_max },
      neutral_max: { value: metrics.neutral_max, threshold: pack.neutral_max_max, passed: metrics.neutral_max <= pack.neutral_max_max },
      trc_rmse: { value: metrics.trc_rmse, threshold: pack.trc_rmse_max, passed: metrics.trc_rmse <= pack.trc_rmse_max },
      trc_max_deviation: { value: metrics.trc_max_deviation, threshold: pack.trc_max_deviation, passed: metrics.trc_max_deviation <= pack.trc_max_deviation },
    };
    const passed = Object.values(passDetails).every((d) => d.passed) ? 1 : 0;
    const passDetailsJson = JSON.stringify(passDetails);

    // Compute determinism hash
    const scorecardHashInput = canonicalize({
      measurement_patches_sha256: measurement.patches_sha256,
      metrics_pack_hash: pack.pack_hash,
      metrics,
      passed,
    });
    const scorecardHash = sha256Hex(scorecardHashInput!);

    // Store as attested evidence
    const evidence = this.storeEvidence({
      kind: 'cms_scorecard',
      subject_type: 'cms_session',
      subject_id: opts.session_id,
      evidence_json: { scorecard_hash: scorecardHash, metrics, passed: !!passed, pass_details: passDetails },
      attest: true,
      created_by: opts.created_by,
    });

    const id = prefixedId('cmsc');
    const now = new Date().toISOString();

    // Resolve color_spec_id from session for full provenance chain
    const sessionForSpec = this.getSessionById(opts.session_id);
    const colorSpecId = sessionForSpec?.color_spec_id ?? null;

    this.db.prepare(`
      INSERT INTO cms_scorecards (id, measurement_id, metrics_pack_id, session_id,
        de00_mean, de00_p95, de00_p99, de00_max,
        neutral_mean, neutral_max,
        trc_rmse, trc_max_deviation,
        passed, pass_details_json, scorecard_hash,
        color_spec_id, evidence_id, created_by, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id, opts.measurement_id, packId, opts.session_id,
      metrics.de00_mean, metrics.de00_p95, metrics.de00_p99, metrics.de00_max,
      metrics.neutral_mean, metrics.neutral_max,
      metrics.trc_rmse, metrics.trc_max_deviation,
      passed, passDetailsJson, scorecardHash,
      colorSpecId, evidence.evidence_id, opts.created_by, now,
    );

    return { scorecard: this.db.prepare('SELECT * FROM cms_scorecards WHERE id = ?').get(id) as CmsScorecardRow, duplicate: false };
  }

  listScorecards(sessionId: string): CmsScorecardRow[] {
    return this.db.prepare(`
      SELECT * FROM cms_scorecards WHERE session_id = ? ORDER BY created_at DESC LIMIT 200
    `).all(sessionId) as CmsScorecardRow[];
  }

  getLatestScorecard(sessionId: string): CmsScorecardRow | null {
    return (this.db.prepare(`
      SELECT * FROM cms_scorecards WHERE session_id = ? ORDER BY created_at DESC LIMIT 1
    `).get(sessionId) as CmsScorecardRow) ?? null;
  }

  listMeasurements(sessionId: string): CmsMeasurementRow[] {
    return this.db.prepare(`
      SELECT * FROM cms_measurements WHERE session_id = ? ORDER BY created_at DESC LIMIT 200
    `).all(sessionId) as CmsMeasurementRow[];
  }

  // ── Incidents ──────────────────────────────────────────────────────────

  private static readonly INCIDENT_SUBJECT_TYPES = new Set(['cms_session', 'cms_render', 'cms_scorecard']);
  private static readonly INCIDENT_SEVERITIES = new Set(['warning', 'critical']);

  createIncident(opts: {
    subject_type: string;
    subject_id: string;
    severity: string;
    title: string;
    details_json?: unknown;
    created_by: string;
  }): CmsIncidentRow {
    if (!opts.subject_type || !ChromaMasterStudioService.INCIDENT_SUBJECT_TYPES.has(opts.subject_type)) {
      throw new CmsServiceError(400, 'INVALID_REQUEST', `subject_type must be one of: ${[...ChromaMasterStudioService.INCIDENT_SUBJECT_TYPES].join(', ')}`);
    }
    if (!opts.subject_id) {
      throw new CmsServiceError(400, 'INVALID_REQUEST', 'subject_id is required');
    }
    if (!opts.severity || !ChromaMasterStudioService.INCIDENT_SEVERITIES.has(opts.severity)) {
      throw new CmsServiceError(400, 'INVALID_REQUEST', `severity must be one of: ${[...ChromaMasterStudioService.INCIDENT_SEVERITIES].join(', ')}`);
    }
    if (!opts.title) {
      throw new CmsServiceError(400, 'INVALID_REQUEST', 'title is required');
    }

    const id = prefixedId('cmi');
    const now = new Date().toISOString();
    const detailsStr = opts.details_json !== null && opts.details_json !== undefined
      ? JSON.stringify(opts.details_json)
      : null;

    this.db.prepare(`
      INSERT INTO cms_incidents (id, subject_type, subject_id, severity, status, title, details_json, created_by, created_at, updated_at)
      VALUES (?, ?, ?, ?, 'open', ?, ?, ?, ?, ?)
    `).run(id, opts.subject_type, opts.subject_id, opts.severity, opts.title, detailsStr, opts.created_by, now, now);

    return this.db.prepare('SELECT * FROM cms_incidents WHERE id = ?').get(id) as CmsIncidentRow;
  }

  listIncidents(filters?: {
    status?: string;
    severity?: string;
    subject_type?: string;
    subject_id?: string;
    cursor?: string;
    limit?: number;
  }): CmsIncidentRow[] {
    const clauses: string[] = [];
    const params: unknown[] = [];

    if (filters?.status) {
      clauses.push('status = ?');
      params.push(filters.status);
    }
    if (filters?.severity) {
      clauses.push('severity = ?');
      params.push(filters.severity);
    }
    if (filters?.subject_type) {
      clauses.push('subject_type = ?');
      params.push(filters.subject_type);
    }
    if (filters?.subject_id) {
      clauses.push('subject_id = ?');
      params.push(filters.subject_id);
    }
    if (filters?.cursor) {
      clauses.push('created_at < ?');
      params.push(filters.cursor);
    }

    const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const limit = clampLimit(filters?.limit, 50, 1, 200);
    params.push(limit);

    return this.db.prepare(`SELECT * FROM cms_incidents ${where} ORDER BY created_at DESC LIMIT ?`).all(...params) as CmsIncidentRow[];
  }

  getIncidentById(id: string): CmsIncidentRow | null {
    return (this.db.prepare('SELECT * FROM cms_incidents WHERE id = ?').get(id) as CmsIncidentRow) ?? null;
  }

  updateIncident(id: string, opts: { action: 'acknowledge' | 'resolve'; actor_id: string }): CmsIncidentRow {
    const row = this.getIncidentById(id);
    if (!row) {
      throw new CmsServiceError(404, 'NOT_FOUND', `Incident ${id} not found`);
    }

    const now = new Date().toISOString();

    if (opts.action === 'acknowledge') {
      if (row.status !== 'open') {
        throw new CmsServiceError(409, 'INVALID_TRANSITION', `Cannot acknowledge incident in '${row.status}' status; must be 'open'`);
      }
      this.db.prepare(`
        UPDATE cms_incidents SET status = 'acknowledged', acknowledged_at = ?, acknowledged_by = ?, updated_at = ? WHERE id = ?
      `).run(now, opts.actor_id, now, id);
    } else if (opts.action === 'resolve') {
      if (row.status !== 'open' && row.status !== 'acknowledged') {
        throw new CmsServiceError(409, 'INVALID_TRANSITION', `Cannot resolve incident in '${row.status}' status; must be 'open' or 'acknowledged'`);
      }
      this.db.prepare(`
        UPDATE cms_incidents SET status = 'resolved', resolved_at = ?, resolved_by = ?, updated_at = ? WHERE id = ?
      `).run(now, opts.actor_id, now, id);
    } else {
      throw new CmsServiceError(400, 'INVALID_REQUEST', `Unknown action: ${String(opts.action)}`);
    }

    return this.db.prepare('SELECT * FROM cms_incidents WHERE id = ?').get(id) as CmsIncidentRow;
  }

  // ── Override Unquarantine (2-person rule, always requires approval) ────────

  /**
   * Request an override unquarantine when the normal path is blocked by
   * an unresolved evidence-hash-mismatch incident.
   *
   * Always creates a pending_approval action + approval request (2-person rule).
   * The override is not executed until approved + explicitly executed.
   */
  requestUnquarantineOverride(opts: {
    session_id: string;
    actor_id: string;
    incident_id: string;
    justification: string;
  }): {
    subject_id: string;
    action_id: string;
    approval_request_id: string;
    action_status: string;
    required_approvals: number;
    required_groups: string[] | null;
    cooldown_seconds: number | null;
  } {
    if (!opts.justification || opts.justification.trim().length < 10) {
      throw new CmsServiceError(400, 'JUSTIFICATION_TOO_SHORT', 'Override justification must be at least 10 characters');
    }

    const s = this.db.prepare(`
      SELECT id, quarantine_status, quarantine_reason, quarantine_incident_id,
             quarantine_approval_request_id, quarantined_at
      FROM cms_sessions WHERE id = ?
    `).get(opts.session_id) as {
      id: string;
      quarantine_status: string | null;
      quarantine_reason: string | null;
      quarantine_incident_id: string | null;
      quarantine_approval_request_id: string | null;
      quarantined_at: string | null;
    } | undefined;

    if (!s) throw new CmsServiceError(404, 'SESSION_NOT_FOUND', 'cms_session_not_found');
    if (s.quarantine_status !== 'quarantined') {
      throw new CmsServiceError(409, 'SESSION_NOT_QUARANTINED', 'Session is not quarantined');
    }

    const now = new Date().toISOString();

    const payload = {
      schema: 'cms.session.unquarantine.override.v1',
      session_id: opts.session_id,
      incident_id: opts.incident_id,
      justification: opts.justification.trim(),
      prior_quarantine: {
        quarantine_status: s.quarantine_status,
        quarantine_reason: s.quarantine_reason,
        quarantine_incident_id: s.quarantine_incident_id,
        quarantine_approval_request_id: s.quarantine_approval_request_id,
        quarantined_at: s.quarantined_at,
      },
    };
    const payloadJson = JSON.stringify(payload);
    const payloadSha256 = sha256Hex(canonicalize(payload as object));

    const actionId = prefixedId('act');
    const actionStatus = 'pending_approval';

    this.db.prepare(`
      INSERT INTO cms_actions (id, action_type, actor_id, payload_json, payload_sha256, status, subject_type, subject_id, created_at)
      VALUES (?, 'cms.session.unquarantine.override.v1', ?, ?, ?, ?, 'cms_session', ?, ?)
    `).run(actionId, opts.actor_id, payloadJson, payloadSha256, actionStatus, opts.session_id, now);

    // Determine quorum policy: evidence-hash-mismatch → pinned groups + cooldown
    let requiredApprovals = 1;
    let requiredGroupsJson: string | null = null;
    let cooldownSeconds: number | null = null;
    let isHashMismatch = false;

    if (opts.incident_id) {
      try {
        const inc = this.db.prepare(
          'SELECT title, details_json FROM cms_incidents WHERE id = ?'
        ).get(opts.incident_id) as { title: string | null; details_json: string | null } | undefined;
        const t = String(inc?.title ?? '');
        const d = String(inc?.details_json ?? '');
        isHashMismatch = t.includes('hash mismatch') || d.includes('cms.evidence_hash_mismatch.v1');
      } catch { /* default to non-hash-mismatch */ }
    }

    if (isHashMismatch) {
      requiredApprovals = 2;
      requiredGroupsJson = JSON.stringify(['security', 'ops']);
      cooldownSeconds = 600; // 10 minutes
    }

    const approvalRequestId = prefixedId('apr');
    const reason = `Override unquarantine: session ${opts.session_id}, incident ${opts.incident_id}: ${opts.justification.trim()}`;

    this.db.prepare(`
      INSERT INTO cms_approval_requests (id, action_id, reason, status, required_approvals, required_groups_json, cooldown_seconds, created_at)
      VALUES (?, ?, ?, 'pending', ?, ?, ?, ?)
    `).run(approvalRequestId, actionId, reason, requiredApprovals, requiredGroupsJson, cooldownSeconds, now);

    return {
      subject_id: opts.session_id,
      action_id: actionId,
      approval_request_id: approvalRequestId,
      action_status: actionStatus,
      required_approvals: requiredApprovals,
      required_groups: isHashMismatch ? ['security', 'ops'] : null,
      cooldown_seconds: cooldownSeconds,
    };
  }

  /**
   * Execute an approved override unquarantine.
   *
   * Preconditions:
   *   1. Action exists with type cms.session.unquarantine.override.v1
   *   2. Action status is 'executed' (set by approval decision flow)
   *   3. Subject is a cms_session
   */
  executeUnquarantineOverride(opts: {
    action_id: string;
    actor_id: string;
  }): {
    session_id: string;
    action_id: string;
    cleared: boolean;
  } {
    const a = this.db.prepare(`
      SELECT id, action_type, status, subject_type, subject_id, payload_json
      FROM cms_actions WHERE id = ?
    `).get(opts.action_id) as {
      id: string; action_type: string; status: string;
      subject_type: string | null; subject_id: string | null;
      payload_json: string | null;
    } | undefined;

    if (!a) throw new CmsServiceError(404, 'ACTION_NOT_FOUND', 'cms_action_not_found');
    if (a.action_type !== 'cms.session.unquarantine.override.v1') {
      throw new CmsServiceError(400, 'ACTION_TYPE_MISMATCH', `Expected override action, got ${a.action_type}`);
    }
    if (a.subject_type !== 'cms_session') {
      throw new CmsServiceError(400, 'SUBJECT_TYPE_MISMATCH', `Expected cms_session subject, got ${a.subject_type}`);
    }

    const st = String(a.status ?? '');

    if (st === 'approved_waiting') {
      // Cooldown enforcement: check if cooling-off period has elapsed
      const ar = this.db.prepare(`
        SELECT decided_at, cooldown_seconds
        FROM cms_approval_requests
        WHERE action_id = ?
        ORDER BY created_at DESC LIMIT 1
      `).get(opts.action_id) as { decided_at: string | null; cooldown_seconds: number | null } | undefined;

      const cooldown = Number(ar?.cooldown_seconds ?? 0);
      const decidedAt = ar?.decided_at ? Date.parse(String(ar.decided_at)) : NaN;

      if (!cooldown || !Number.isFinite(decidedAt)) {
        throw new CmsServiceError(500, 'COOLDOWN_STATE_INVALID', 'Could not determine cooldown state');
      }

      const readyAt = decidedAt + cooldown * 1000;
      const nowMs = Date.now();
      if (nowMs < readyAt) {
        const remaining = Math.ceil((readyAt - nowMs) / 1000);
        const err = new CmsServiceError(403, 'COOLDOWN_NOT_ELAPSED', `Cooling-off period not elapsed: ${remaining}s remaining`);
        (err as any).code = 'cooldown_not_elapsed';
        (err as any).seconds_remaining = remaining;
        (err as any).ready_at = new Date(readyAt).toISOString();
        throw err;
      }

      // Cooldown elapsed — promote to executed
      this.db.prepare('UPDATE cms_actions SET status = ? WHERE id = ?').run('executed', opts.action_id);
    } else if (st !== 'executed') {
      throw new CmsServiceError(403, 'OVERRIDE_NOT_APPROVED', `Override action status is '${st}', must be 'executed' or 'approved_waiting' (approved)`);
    }

    const sessionId = String(a.subject_id);

    // Clear quarantine fields (authoritative state change)
    this.db.prepare(`
      UPDATE cms_sessions
      SET quarantine_status = NULL,
          quarantine_reason = NULL,
          quarantine_incident_id = NULL,
          quarantine_approval_request_id = NULL,
          quarantined_at = NULL
      WHERE id = ?
    `).run(sessionId);

    return { session_id: sessionId, action_id: String(a.id), cleared: true };
  }
}

export function normalizeEditGraph(input: unknown): CmsEditGraph {
  if (!validateEditGraph(input)) {
    throw new CmsServiceError(400, 'INVALID_EDIT_GRAPH', 'Edit graph schema validation failed', validateEditGraph.errors);
  }

  const graph = input as CmsEditGraph;
  const seed = typeof graph.seed === 'number' && Number.isFinite(graph.seed)
    ? Math.trunc(graph.seed)
    : 0;
  const workingSpace = normalizeWorkingSpace(graph.working_space);
  const normalizedOps: CmsEditGraphOp[] = graph.ops.map((op) => normalizeEditOp(op));
  const global = normalizeGraphGlobal(graph.global);

  return {
    schema: 'cms.edit_graph.v1',
    seed,
    working_space: workingSpace,
    ...(global ? { global } : {}),
    ops: normalizedOps,
  };
}

export function normalizeEditGraphV2(input: unknown): CmsEditGraphV2 {
  if (!validateEditGraphV2(input)) {
    throw new CmsServiceError(400, 'INVALID_EDIT_GRAPH_V2', 'Edit graph v2 schema validation failed', validateEditGraphV2.errors);
  }

  const graph = input as CmsEditGraphV2;
  const seed = typeof graph.seed === 'number' && Number.isFinite(graph.seed)
    ? Math.trunc(graph.seed)
    : 0;
  const workingSpace = normalizeWorkingSpace(graph.working_space);
  const normalizedBaseOps: CmsEditGraphOp[] = graph.base_ops.map((op) => normalizeEditOp(op));
  const normalizedLayers = graph.layers.map((layer) => normalizeLayerV2(layer));
  const global = normalizeGraphGlobal(graph.global);

  return {
    schema: 'cms.edit_graph.v2',
    seed,
    working_space: workingSpace,
    ...(global ? { global } : {}),
    base_ops: normalizedBaseOps,
    layers: normalizedLayers,
  };
}

function normalizeLayerV2(layer: CmsEditGraphV2['layers'][number]): CmsEditGraphV2['layers'][number] {
  const BLEND_SET = new Set<string>(CMS_BLEND_MODES_V1 as readonly string[]);
  const blendMode = BLEND_SET.has(layer.blend_mode) ? layer.blend_mode : 'normal';

  return {
    layer_id: String(layer.layer_id),
    name: String(layer.name || 'Layer'),
    enabled: Boolean(layer.enabled),
    opacity: Math.max(0, Math.min(1, Number(layer.opacity ?? 1))),
    blend_mode: blendMode as CmsEditGraphV2['layers'][number]['blend_mode'],
    ...(layer.mask ? { mask: normalizeMask(layer.mask) } : {}),
    ops: layer.ops.map((op) => normalizeEditOp(op)),
  };
}

function normalizeMask(mask: NonNullable<CmsEditGraphV2['layers'][number]['mask']>): NonNullable<CmsEditGraphV2['layers'][number]['mask']> {
  return {
    mask_id: String(mask.mask_id),
    type: 'brush_v1',
    params: {
      ...(typeof mask.params.seed === 'number' ? { seed: Math.trunc(mask.params.seed) } : {}),
      strokes: (mask.params.strokes ?? []).map((s) => ({
        tool: s.tool === 'eraser' ? 'eraser' as const : 'brush' as const,
        color: Math.max(0, Math.min(1, Number(s.color ?? 1))),
        hardness: Math.max(0, Math.min(1, Number(s.hardness ?? 0.5))),
        size: Math.max(1, Number(s.size ?? 20)),
        opacity: Math.max(0, Math.min(1, Number(s.opacity ?? 1))),
        points: (s.points ?? []).map((p) => ({
          x: Number(p.x ?? 0),
          y: Number(p.y ?? 0),
          pressure: Math.max(0, Math.min(1, Number(p.pressure ?? 0.5))),
        })),
      })),
    },
  };
}

/**
 * Dispatch to v1 or v2 normalizer based on the schema field.
 * Unknown input without a schema field defaults to v1.
 */
export function normalizeAnyGraph(input: unknown): CmsAnyGraph {
  const raw = input as Record<string, unknown> | null | undefined;
  if (raw && raw.schema === 'cms.edit_graph.v2') {
    return normalizeEditGraphV2(input);
  }
  return normalizeEditGraph(input);
}

export function normalizeExportSpec(input: unknown): CmsExportSpec {
  if (!validateExportSpec(input)) {
    throw new CmsServiceError(400, 'INVALID_EXPORT_SPEC', 'Export spec schema validation failed', validateExportSpec.errors);
  }

  const spec = input as CmsExportSpec;

  return {
    schema: 'cms.export_spec.v1',
    format: 'tiff',
    bit_depth: 16,
    color_space: spec.color_space,
    embed_icc_profile_sha256: spec.embed_icc_profile_sha256.toLowerCase(),
    dpi: {
      x: Number(spec.dpi.x),
      y: Number(spec.dpi.y),
    },
    resample: {
      enabled: Boolean(spec.resample.enabled),
    },
    no_stretch: true,
  };
}

export function graphSha256(graph: CmsEditGraph): string {
  return sha256Hex(canonicalize(graph as object));
}

function normalizeEditOp(input: CmsEditGraphOp): CmsEditGraphOp {
  if (!EDIT_OP_SET.has(input.op)) {
    throw new CmsServiceError(400, 'INVALID_EDIT_GRAPH', `Unsupported operation: ${String(input.op)}`);
  }

  const params = input.params ?? {};

  switch (input.op) {
    case 'white_balance': {
      const mode = typeof params.mode === 'string'
        ? params.mode
        : (
          (params.r_mul !== null && params.r_mul !== undefined)
          || (params.g_mul !== null && params.g_mul !== undefined)
          || (params.b_mul !== null && params.b_mul !== undefined)
            ? 'multipliers'
            : 'temp'
        );
      if (mode === 'multipliers') {
        return {
          op: 'white_balance',
          params: {
            mode: 'multipliers',
            r_mul: num(params.r_mul, 1),
            g_mul: num(params.g_mul, 1),
            b_mul: num(params.b_mul, 1),
          },
        };
      }
      const tempK = num(params.temp_k ?? params.temperature ?? params.temp, 6500);
      const tint = num(params.tint, 0);
      return {
        op: 'white_balance',
        params: {
          mode: 'temp',
          temp_k: tempK,
          // Alias retained so legacy UI state can read the same value.
          temperature: tempK,
          tint,
        },
      };
    }

    case 'exposure':
      return {
        op: 'exposure',
        params: {
          ev: num(params.ev, 0),
        },
      };

    case 'curves':
      return {
        op: 'curves',
        params: {
          points: normalizeCurvePoints(params.points),
          r_points: Array.isArray(params.r_points) ? normalizeCurvePoints(params.r_points) : undefined,
          g_points: Array.isArray(params.g_points) ? normalizeCurvePoints(params.g_points) : undefined,
          b_points: Array.isArray(params.b_points) ? normalizeCurvePoints(params.b_points) : undefined,
        },
      };

    case 'curves_v1':
      return {
        op: 'curves_v1',
        params: {
          points: normalizeCurvePoints(params.points),
          r_points: Array.isArray(params.r_points) ? normalizeCurvePoints(params.r_points) : undefined,
          g_points: Array.isArray(params.g_points) ? normalizeCurvePoints(params.g_points) : undefined,
          b_points: Array.isArray(params.b_points) ? normalizeCurvePoints(params.b_points) : undefined,
        },
      };

    case 'curves_v2':
      return {
        op: 'curves_v2',
        params: {
          points: normalizeCurvePoints(params.points),
          r_points: Array.isArray(params.r_points) ? normalizeCurvePoints(params.r_points) : undefined,
          g_points: Array.isArray(params.g_points) ? normalizeCurvePoints(params.g_points) : undefined,
          b_points: Array.isArray(params.b_points) ? normalizeCurvePoints(params.b_points) : undefined,
        },
      };

    case 'levels': {
      const blackIn = clamp01(
        params.black_in !== null && params.black_in !== undefined
          ? num(params.black_in, 0)
          : params.black_point !== null && params.black_point !== undefined
            ? num(params.black_point, 0) / 255
            : params.black !== null && params.black !== undefined
              ? num(params.black, 0) / 255
              : 0,
      );
      const whiteIn = clamp01(
        params.white_in !== null && params.white_in !== undefined
          ? num(params.white_in, 1)
          : params.white_point !== null && params.white_point !== undefined
            ? num(params.white_point, 255) / 255
            : params.white !== null && params.white !== undefined
              ? num(params.white, 255) / 255
              : 1,
      );
      const gamma = Math.max(0.01, num(params.gamma ?? params.midtone ?? params.mid, 1));
      const blackOut = clamp01(num(params.black_out, 0));
      const whiteOut = clamp01(num(params.white_out, 1));
      return {
        op: 'levels',
        params: {
          black_in: blackIn,
          white_in: whiteIn,
          gamma,
          black_out: blackOut,
          white_out: whiteOut,
          // UI aliases kept for lossless round-tripping in panel state.
          black_point: Math.round(blackIn * 255),
          white_point: Math.round(whiteIn * 255),
          midtone: gamma,
        },
      };
    }

    case 'hsl':
      return {
        op: 'hsl',
        params: normalizeHslParams(params),
      };

    case 'saturation':
      return {
        op: 'saturation',
        params: {
          amount: num(params.amount, 0),
        },
      };

    case 'contrast':
      return {
        op: 'contrast',
        params: {
          amount: num(params.amount, 0),
        },
      };

    case 'clarity':
      return {
        op: 'clarity',
        params: {
          amount: num(params.amount, 0),
        },
      };

    case 'crop': {
      const mode = typeof params.mode === 'string' ? params.mode : undefined;
      const rectFromParams = (
        params.rect_norm
        ?? params.rect
        ?? { x: params.x, y: params.y, w: params.w, h: params.h }
      );
      const rect = normalizeRectNorm(rectFromParams);
      const hasEnabled = params.enabled !== null && params.enabled !== undefined;
      const enabled = hasEnabled ? Boolean(params.enabled) : rect !== null;
      if (!enabled || !rect) {
        return {
          op: 'crop',
          params: {
            ...(mode ? { mode } : {}),
            enabled: false,
          },
        };
      }
      return {
        op: 'crop',
        params: {
          ...(mode ? { mode } : {}),
          enabled: true,
          rect: { ...rect },
          rect_norm: { ...rect },
        },
      };
    }

    case 'rotate':
      return {
        op: 'rotate',
        params: {
          degrees: num(params.degrees ?? params.deg, 0),
          ...(params.flip_x !== null && params.flip_x !== undefined ? { flip_x: Boolean(params.flip_x) } : {}),
          ...(params.flip_y !== null && params.flip_y !== undefined ? { flip_y: Boolean(params.flip_y) } : {}),
        },
      };

    case 'sharpen':
      return {
        op: 'sharpen',
        params: {
          amount: num(params.amount, 0),
          radius: num(params.radius, 1),
        },
      };

    case 'noise_reduction':
      return {
        op: 'noise_reduction',
        params: {
          luma: num(params.luma, 0),
          chroma: num(params.chroma, 0),
        },
      };

    case 'reproduction': {
      const workingSpace = normalizeReproductionWorkingSpace(params.working_space);
      return {
        op: 'reproduction',
        params: {
          working_space: workingSpace,
          working_space_profile_ref: REPRODUCTION_WORKING_SPACE_PROFILE_REF[workingSpace],
          color_calibration: typeof params.color_calibration === 'string' ? params.color_calibration : 'factory',
          input_profile: typeof params.input_profile === 'string' ? params.input_profile : 'factory',
          response: typeof params.response === 'string' ? params.response : 'standard',
        },
      };
    }

    case 'vibrance':
      return {
        op: 'vibrance',
        params: {
          amount: num(params.amount, 0),
        },
      };

    case 'color_grading': {
      const normRgb = (obj: unknown): { r: number; g: number; b: number } => {
        if (!obj || typeof obj !== 'object') return { r: 0, g: 0, b: 0 };
        const o = obj as Record<string, unknown>;
        return {
          r: Math.max(-1, Math.min(1, num(o.r, 0))),
          g: Math.max(-1, Math.min(1, num(o.g, 0))),
          b: Math.max(-1, Math.min(1, num(o.b, 0))),
        };
      };
      return {
        op: 'color_grading',
        params: {
          lift: normRgb(params.lift),
          gamma: normRgb(params.gamma),
          gain: normRgb(params.gain),
        },
      };
    }

    case 'hsl_lut_v1': {
      const size = Math.max(8, Math.min(65, Math.floor(num(params.size, 33))));
      const hueShiftDeg = num(params.hue_shift_deg, 0);
      const satScale = num(params.sat_scale, 1);
      const lumScale = num(params.lum_scale, 1);
      const ranges = Array.isArray(params.ranges)
        ? (params.ranges as Array<Record<string, unknown>>).map(rg => ({
            ...(typeof rg.name === 'string' ? { name: rg.name } : {}),
            h0: num(rg.h0, 0),
            h1: num(rg.h1, 0),
            dh: num(rg.dh, 0),
            ds: Math.max(-1, Math.min(1, num(rg.ds, 0))),
            dl: Math.max(-1, Math.min(1, num(rg.dl, 0))),
          }))
        : [];
      return {
        op: 'hsl_lut_v1',
        params: {
          size,
          hue_shift_deg: hueShiftDeg,
          sat_scale: satScale,
          lum_scale: lumScale,
          ranges,
        },
      };
    }
  }
}

function normalizeWorkingSpace(value: unknown): 'AdobeRGB1998' | 'sRGB' | 'ProPhotoRGB' {
  const normalized = typeof value === 'string' ? value.trim() : '';
  if (WORKING_SPACE_SET.has(normalized)) {
    return normalized as 'AdobeRGB1998' | 'sRGB' | 'ProPhotoRGB';
  }
  return 'AdobeRGB1998';
}

function normalizeReproductionWorkingSpace(value: unknown): ReproductionWorkingSpace {
  const normalized = typeof value === 'string' ? value.trim().toLowerCase() : '';
  if (normalized === 'adobergb1998' || normalized === 'adobe-rgb-1998') {
    return 'adobe_rgb_1998';
  }
  if (REPRODUCTION_WORKING_SPACE_SET.has(normalized as ReproductionWorkingSpace)) {
    return normalized as ReproductionWorkingSpace;
  }
  return 'adobe_rgb_1998';
}

function normalizeGraphGlobal(value: CmsEditGraph['global']): CmsEditGraph['global'] | undefined {
  const raw = toRecord(value);
  if (!raw) return undefined;

  const transformRaw = toRecord(raw.transform);
  const transform = transformRaw
    ? {
      ...(transformRaw.rotate_deg !== null && transformRaw.rotate_deg !== undefined ? { rotate_deg: num(transformRaw.rotate_deg, 0) } : {}),
      ...(transformRaw.flip_x !== null && transformRaw.flip_x !== undefined ? { flip_x: Boolean(transformRaw.flip_x) } : {}),
      ...(transformRaw.flip_y !== null && transformRaw.flip_y !== undefined ? { flip_y: Boolean(transformRaw.flip_y) } : {}),
    }
    : undefined;

  const cropRaw = toRecord(raw.crop);
  const cropEnabled = cropRaw?.enabled === null || cropRaw?.enabled === undefined
    ? undefined
    : Boolean(cropRaw.enabled);
  const cropRect = normalizeRectNorm(cropRaw?.rect);
  const crop = cropRaw
    ? {
      enabled: cropEnabled ?? (cropRect !== null),
      ...(cropRect ? { rect: cropRect } : {}),
    }
    : undefined;

  if (!transform && !crop) return undefined;
  return {
    ...(transform ? { transform } : {}),
    ...(crop ? { crop } : {}),
  };
}

function normalizeRectNorm(value: unknown): { x: number; y: number; w: number; h: number } | null {
  const raw = toRecord(value);
  if (!raw) return null;

  const x = clamp01(num(raw.x, 0));
  const y = clamp01(num(raw.y, 0));
  const wRaw = clamp01(num(raw.w, 0));
  const hRaw = clamp01(num(raw.h, 0));

  if (wRaw <= 0 || hRaw <= 0 || x >= 1 || y >= 1) return null;

  const w = Math.max(1e-6, Math.min(wRaw, 1 - x));
  const h = Math.max(1e-6, Math.min(hRaw, 1 - y));
  return { x, y, w, h };
}

function normalizeCurvePoints(value: unknown): number[][] {
  if (!Array.isArray(value) || value.length === 0) {
    return [
      [0, 0],
      [1, 1],
    ];
  }

  const out: number[][] = [];
  for (const point of value) {
    let xRaw: unknown;
    let yRaw: unknown;
    if (Array.isArray(point) && point.length === 2) {
      xRaw = point[0];
      yRaw = point[1];
    } else if (point && typeof point === 'object' && !Array.isArray(point)) {
      xRaw = (point as Record<string, unknown>).x;
      yRaw = (point as Record<string, unknown>).y;
    } else {
      continue;
    }
    const x = normalizeCurveChannelValue(num(xRaw, 0));
    const y = normalizeCurveChannelValue(num(yRaw, 0));
    out.push([x, y]);
  }

  if (out.length === 0) {
    return [
      [0, 0],
      [1, 1],
    ];
  }

  return out;
}

function normalizeCurveChannelValue(v: number): number {
  const n = v > 1 ? v / 255 : v;
  return clamp01(n);
}

function normalizeHslParams(params: Record<string, unknown>): Record<string, unknown> {
  const channels = ['red', 'orange', 'yellow', 'green', 'aqua', 'blue', 'purple', 'magenta'] as const;
  const hueMap = toRecord(params.hue);
  const satMap = toRecord(params.sat ?? params.saturation);
  const lumMap = toRecord(params.lum ?? params.lightness ?? params.luminosity);

  const out: Record<string, unknown> = {};
  for (const channel of channels) {
    const direct = toRecord(params[channel]);
    const hue = num(direct?.hue ?? hueMap?.[channel], 0);
    const saturation = num(direct?.saturation ?? satMap?.[channel], 0);
    const lightness = num(direct?.lightness ?? lumMap?.[channel], 0);
    if (hue === 0 && saturation === 0 && lightness === 0) continue;
    out[channel] = { hue, saturation, lightness };
  }

  return out;
}

function toRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return null;
  }
  return value as Record<string, unknown>;
}

function clamp01(v: number): number {
  if (v < 0) return 0;
  if (v > 1) return 1;
  return v;
}

function num(input: unknown, fallback: number): number {
  if (typeof input === 'number' && Number.isFinite(input)) {
    return input;
  }
  if (typeof input === 'string' && input.trim() !== '') {
    const n = Number(input);
    if (Number.isFinite(n)) {
      return n;
    }
  }
  return fallback;
}

function prefixedId(prefix: string): string {
  return `${prefix}_${randomUUID()}`;
}

function sha256Hex(content: string): string {
  return createHash('sha256').update(content, 'utf8').digest('hex');
}

function clampLimit(input: number | undefined, defaultValue: number, min: number, max: number): number {
  if (typeof input !== 'number' || !Number.isFinite(input)) {
    return defaultValue;
  }
  const rounded = Math.trunc(input);
  if (rounded < min) return min;
  if (rounded > max) return max;
  return rounded;
}
