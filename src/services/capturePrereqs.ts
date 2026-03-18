export type CertificationCapturePrereqs = {
  session_id: string;
  qc_total: number;
  qc_failed: number;
  file_count: number;
};

function countRow(db: any, sql: string, params: any[] = []): number {
  const row = db.prepare(sql).get(...params);
  const value = row?.count ?? row?.total ?? row?.n ?? row?.c ?? row?.['COUNT(*)'];
  if (typeof value === 'number') return value;
  if (typeof value === 'bigint') return Number(value);
  if (typeof value === 'string') return Number(value);
  return 0;
}

export function findCaptureSessionEligibleForCertification(
  db: any,
  masterId: string,
): CertificationCapturePrereqs | null {
  const sessions: Array<{ session_id: string }> = db
    .prepare(
      `
      SELECT session_id
      FROM capture_sessions_v2
      WHERE master_id = ? AND status = 'approved'
      ORDER BY completed_at DESC, started_at DESC, session_id DESC
    `,
    )
    .all(masterId);

  for (const session of sessions) {
    const qcTotal = countRow(db, `SELECT COUNT(*) as count FROM qc_checkpoints WHERE session_id = ?`, [
      session.session_id,
    ]);
    if (qcTotal <= 0) continue;

    const qcFailed = countRow(db, `SELECT COUNT(*) as count FROM qc_checkpoints WHERE session_id = ? AND passed = 0`, [
      session.session_id,
    ]);
    if (qcFailed > 0) continue;

    const fileCount = countRow(
      db,
      `SELECT COUNT(*) as count FROM asset_files WHERE session_id = ? AND is_deprecated = 0`,
      [session.session_id],
    );
    if (fileCount <= 0) continue;

    return {
      session_id: session.session_id,
      qc_total: qcTotal,
      qc_failed: qcFailed,
      file_count: fileCount,
    };
  }

  return null;
}

export function assertCapturePrereqsForCertification(db: any, masterId: string): CertificationCapturePrereqs {
  const eligible = findCaptureSessionEligibleForCertification(db, masterId);
  if (eligible) return eligible;

  const anyApproved: { session_id: string } | undefined = db
    .prepare(
      `SELECT session_id FROM capture_sessions_v2 WHERE master_id = ? AND status = 'approved' ORDER BY completed_at DESC LIMIT 1`,
    )
    .get(masterId);

  if (!anyApproved) {
    throw {
      statusCode: 400,
      error: 'CAPTURE_PREREQS_REQUIRED',
      reason: 'Certification requires an approved capture session',
    };
  }

  const qcTotal = countRow(db, `SELECT COUNT(*) as count FROM qc_checkpoints WHERE session_id = ?`, [
    anyApproved.session_id,
  ]);
  if (qcTotal <= 0) {
    throw {
      statusCode: 400,
      error: 'CAPTURE_PREREQS_REQUIRED',
      reason: 'Certification requires at least one QC checkpoint for the approved capture session',
    };
  }

  const qcFailed = countRow(db, `SELECT COUNT(*) as count FROM qc_checkpoints WHERE session_id = ? AND passed = 0`, [
    anyApproved.session_id,
  ]);
  if (qcFailed > 0) {
    throw {
      statusCode: 400,
      error: 'CAPTURE_PREREQS_REQUIRED',
      reason: 'Certification requires all QC checkpoints to pass for the approved capture session',
    };
  }

  const fileCount = countRow(
    db,
    `SELECT COUNT(*) as count FROM asset_files WHERE session_id = ? AND is_deprecated = 0`,
    [anyApproved.session_id],
  );
  if (fileCount <= 0) {
    throw {
      statusCode: 400,
      error: 'CAPTURE_PREREQS_REQUIRED',
      reason: 'Certification requires at least one uploaded file for the approved capture session',
    };
  }

  throw {
    statusCode: 400,
    error: 'CAPTURE_PREREQS_REQUIRED',
    reason: 'Certification capture prerequisites not satisfied',
  };
}
