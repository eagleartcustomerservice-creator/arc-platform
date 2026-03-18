/**
 * scripts/backfill_has_proposed_change.ts
 *
 * Fallback backfill for environments where SQLite was compiled without JSON1.
 * Run ONCE after migration 189 has been applied:
 *
 *   node --loader ts-node/esm scripts/backfill_has_proposed_change.ts
 *
 * Safe to re-run: UPDATE is idempotent.
 */

import Database from 'better-sqlite3';

const dbPath = process.env.EFOS_DB_PATH ?? './efos.sqlite';
console.log(`[backfill] Opening ${dbPath}`);

const db = new Database(dbPath);

type Row = { recommendation_id: string; recommendation_json: string };

const rows = db
  .prepare(
    `SELECT recommendation_id, recommendation_json
     FROM efos_recommendations`,
  )
  .all() as Row[];

const upd = db.prepare(
  `UPDATE efos_recommendations
   SET has_proposed_change = ?
   WHERE recommendation_id = ?`,
);

const tx = db.transaction(() => {
  let updated = 0;
  for (const r of rows) {
    let flag = 0;
    try {
      const o = JSON.parse(r.recommendation_json) as Record<string, unknown> | null;
      if (o?.proposed_change) flag = 1;
    } catch {
      flag = 0;
    }
    upd.run(flag, r.recommendation_id);
    updated++;
  }
  return updated;
});

const n = tx();
console.log(`[backfill] Updated ${n} recommendations. Done.`);
db.close();
