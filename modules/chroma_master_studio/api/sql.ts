export const SQL = {
  insertSession: `
    INSERT INTO cms_sessions
      (id, asset_id, input_object_key, input_sha256, input_mime, status, policy_id, created_by, created_at, updated_at)
    VALUES
      (?, ?, ?, ?, ?, 'draft', ?, ?, ?, ?)
  `,
  listSessions: `
    SELECT * FROM cms_sessions
    WHERE (? IS NULL OR status = ?)
      AND (? IS NULL OR asset_id = ?)
    ORDER BY updated_at DESC
    LIMIT ?
  `,
  getSession: `SELECT * FROM cms_sessions WHERE id = ?`,
  listGraphs: `
    SELECT id, session_id, version, graph_sha256, graph_json, created_by, created_at
    FROM cms_edit_graphs
    WHERE session_id = ?
    ORDER BY version DESC
  `,
  getMaxGraphVersion: `SELECT MAX(version) AS v FROM cms_edit_graphs WHERE session_id = ?`,
  insertGraph: `
    INSERT INTO cms_edit_graphs
      (id, session_id, version, graph_json, graph_sha256, created_by, created_at)
    VALUES
      (?, ?, ?, ?, ?, ?, ?)
  `,
  getGraphBySha: `
    SELECT id, session_id, version, graph_sha256, graph_json, created_by, created_at
    FROM cms_edit_graphs
    WHERE session_id=? AND graph_sha256=?
    LIMIT 1
  `,
  insertRender: `
    INSERT INTO cms_renders
      (id, session_id, graph_sha256, kind, status, created_at)
    VALUES
      (?, ?, ?, ?, 'queued', ?)
  `,
  getRender: `SELECT * FROM cms_renders WHERE id=?`,
  listRendersForSession: `SELECT * FROM cms_renders WHERE session_id=? ORDER BY created_at DESC`,
  listManifests: `SELECT * FROM cms_master_manifests WHERE session_id=? ORDER BY created_at DESC`,
  getManifest: `SELECT * FROM cms_master_manifests WHERE id=?`,
} as const;
