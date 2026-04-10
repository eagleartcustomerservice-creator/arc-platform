import type Database from 'better-sqlite3';
import crypto from 'node:crypto';

function genId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(8).toString('hex')}`;
}

function sha256(data: string): string {
  return crypto.createHash('sha256').update(data).digest('hex');
}

export class CmaDocumentService {
  private readonly db: Database.Database;
  private readonly log: any;

  constructor(db: Database.Database, logger: any) {
    this.db = db;
    this.log = logger;
  }

  // ── Documents ──────────────────────────────────────────

  createDocument(input: {
    title?: string;
    description?: string;
    owner_person_id: string;
    color_spec_id?: string;
    pipeline_version?: string;
    canvas_width_px?: number;
    canvas_height_px?: number;
    canvas_dpi?: number;
    color_profile?: string;
    color_profile_icc_path?: string | null;
  }) {
    const doc_id = genId('cma');
    const now = new Date().toISOString();
    this.db.prepare(`
      INSERT INTO cma_documents (doc_id, title, description, owner_person_id,
        color_spec_id, pipeline_version, canvas_width_px, canvas_height_px, canvas_dpi,
        color_profile, color_profile_icc_path,
        status, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)
    `).run(
      doc_id,
      input.title ?? 'Untitled',
      input.description ?? null,
      input.owner_person_id,
      input.color_spec_id ?? null,
      input.pipeline_version ?? null,
      input.canvas_width_px ?? 3000,
      input.canvas_height_px ?? 3000,
      input.canvas_dpi ?? 300,
      input.color_profile ?? 'sRGB',
      input.color_profile_icc_path ?? null,
      now, now,
    );
    return this.getDocumentById(doc_id)!;
  }

  getDocumentById(doc_id: string) {
    return this.db.prepare('SELECT * FROM cma_documents WHERE doc_id = ?').get(doc_id) as any;
  }

  listDocuments(opts: { owner_person_id?: string; status?: string; limit?: number; offset?: number }) {
    const where: string[] = [];
    const params: any[] = [];
    if (opts.owner_person_id) { where.push('owner_person_id = ?'); params.push(opts.owner_person_id); }
    if (opts.status) { where.push('status = ?'); params.push(opts.status); }
    else { where.push("status != 'deleted'"); }
    const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const limit = opts.limit ?? 50;
    const offset = opts.offset ?? 0;
    return this.db.prepare(`SELECT * FROM cma_documents ${clause} ORDER BY updated_at DESC LIMIT ? OFFSET ?`)
      .all(...params, limit, offset) as any[];
  }

  updateDocument(doc_id: string, updates: {
    title?: string;
    description?: string;
    status?: string;
    color_profile?: string;
    color_profile_icc_path?: string | null;
  }) {
    const sets: string[] = [];
    const params: any[] = [];
    if (updates.title !== undefined) { sets.push('title = ?'); params.push(updates.title); }
    if (updates.description !== undefined) { sets.push('description = ?'); params.push(updates.description); }
    if (updates.status !== undefined) { sets.push('status = ?'); params.push(updates.status); }
    if (updates.color_profile !== undefined) { sets.push('color_profile = ?'); params.push(updates.color_profile); }
    if (updates.color_profile_icc_path !== undefined) { sets.push('color_profile_icc_path = ?'); params.push(updates.color_profile_icc_path); }
    sets.push("updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')");
    params.push(doc_id);
    this.db.prepare(`UPDATE cma_documents SET ${sets.join(', ')} WHERE doc_id = ?`).run(...params);
    return this.getDocumentById(doc_id);
  }

  // ── Versions ───────────────────────────────────────────

  createVersion(input: {
    doc_id: string;
    doc_json: string;
    snapshot_label?: string;
    asset_bundle_hash?: string;
    font_manifest_hash?: string;
    created_by: string;
  }) {
    const version_id = genId('cmv');
    const doc_json_sha256 = sha256(input.doc_json);
    const maxRow = this.db.prepare(
      'SELECT MAX(version_number) as mx FROM cma_document_versions WHERE doc_id = ?'
    ).get(input.doc_id) as any;
    const version_number = (maxRow?.mx ?? 0) + 1;

    this.db.prepare(`
      INSERT INTO cma_document_versions (version_id, doc_id, version_number,
        doc_json, doc_json_sha256, asset_bundle_hash, font_manifest_hash,
        snapshot_label, created_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      version_id, input.doc_id, version_number,
      input.doc_json, doc_json_sha256,
      input.asset_bundle_hash ?? null,
      input.font_manifest_hash ?? null,
      input.snapshot_label ?? null,
      input.created_by,
    );
    return this.getVersionById(version_id)!;
  }

  getVersionById(version_id: string) {
    return this.db.prepare('SELECT * FROM cma_document_versions WHERE version_id = ?').get(version_id) as any;
  }

  listVersions(doc_id: string) {
    return this.db.prepare(
      'SELECT * FROM cma_document_versions WHERE doc_id = ? ORDER BY version_number DESC'
    ).all(doc_id) as any[];
  }

  // ── Exports ────────────────────────────────────────────

  createExport(input: {
    doc_id: string;
    version_id: string;
    canvas_id: string;
    proof_graph_json?: string;
    color_spec_id?: string;
    pipeline_version?: string;
    params_json?: string;
    created_by: string;
  }) {
    const export_id = genId('cmx');
    this.db.prepare(`
      INSERT INTO cma_exports (export_id, doc_id, version_id, canvas_id,
        status, proof_graph_json, color_spec_id, pipeline_version, params_json, created_by)
      VALUES (?, ?, ?, ?, 'pending', ?, ?, ?, ?, ?)
    `).run(
      export_id, input.doc_id, input.version_id, input.canvas_id,
      input.proof_graph_json ?? null,
      input.color_spec_id ?? null,
      input.pipeline_version ?? null,
      input.params_json ?? null,
      input.created_by,
    );
    return this.getExportById(export_id)!;
  }

  getExportById(export_id: string) {
    return this.db.prepare('SELECT * FROM cma_exports WHERE export_id = ?').get(export_id) as any;
  }

  updateExportStatus(export_id: string, status: string, extra?: Record<string, any>) {
    const sets = ['status = ?'];
    const params: any[] = [status];
    if (extra) {
      for (const [k, v] of Object.entries(extra)) {
        sets.push(`${k} = ?`);
        params.push(v);
      }
    }
    if (status === 'completed') { sets.push("completed_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')"); }
    params.push(export_id);
    this.db.prepare(`UPDATE cma_exports SET ${sets.join(', ')} WHERE export_id = ?`).run(...params);
    return this.getExportById(export_id);
  }

  listExports(doc_id: string) {
    return this.db.prepare(
      'SELECT * FROM cma_exports WHERE doc_id = ? ORDER BY created_at DESC'
    ).all(doc_id) as any[];
  }
}
