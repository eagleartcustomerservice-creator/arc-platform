/**
 * Retrieve the most-recently-created efos_tx_attempts row for an anchor job.
 * Returns null if no attempts exist yet.
 */
export function getLatestTxAttempt(db: any, anchorJobId: string): any | null {
  return (
    db
      .prepare(
        `SELECT *
         FROM efos_tx_attempts
         WHERE anchor_job_id = ?
         ORDER BY created_at DESC
         LIMIT 1`,
      )
      .get(anchorJobId) ?? null
  );
}
