export const WSQL = {
  // Claim one queued render (SQLite-friendly pattern)
  findNextQueued: `
    SELECT id
    FROM cms_renders
    WHERE status='queued'
    ORDER BY created_at ASC
    LIMIT 1
  `,

  markRunning: `
    UPDATE cms_renders
    SET status='running', started_at=?, error_code=NULL, error_message=NULL
    WHERE id=? AND status='queued'
  `,

  markFailed: `
    UPDATE cms_renders
    SET status='failed', finished_at=?, error_code=?, error_message=?
    WHERE id=?
  `,

  markSucceeded: `
    UPDATE cms_renders
    SET status='succeeded',
        finished_at=?,
        out_object_key=?,
        out_sha256=?,
        out_bytes=?,
        out_width=?,
        out_height=?,
        out_dpi_x=?,
        out_dpi_y=?,
        out_icc_profile_sha256=?
    WHERE id=?
  `,

  getRender: `SELECT * FROM cms_renders WHERE id=?`,
  getSession: `SELECT * FROM cms_sessions WHERE id=?`,

  getGraphBySha: `
    SELECT id, session_id, version, graph_sha256, graph_json, created_by, created_at
    FROM cms_edit_graphs
    WHERE session_id=? AND graph_sha256=?
    LIMIT 1
  `,

  insertManifest: `
    INSERT INTO cms_master_manifests
      (
        id,
        session_id,
        graph_sha256,
        manifest_json,
        manifest_sha256,
        attestation_id,
        created_at,
        engine_build_id,
        worker_version,
        sharp_version,
        node_version
      )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `,
} as const;
