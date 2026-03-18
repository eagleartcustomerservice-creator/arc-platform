/**
 * EFOS Ops Ledger — Tail Batch Builder
 *
 * Collects unbatched ops-ledger events, computes a Merkle root (EFOS-MERKLE-V1),
 * creates an efos_ops_ledger_tail_batches row, and prepares an efos_anchor_jobs
 * row with the commitment calldata ready for submission.
 *
 * Watermark strategy: look at the most recent batch's tail_event_id, then
 * collect events with created_at AFTER that event's created_at.
 *
 * Back-fill: after creating the batch + anchor job, updates any linked
 * efos_derivative_verify_attestations rows with tail_batch_id + anchor_job_id.
 */

import crypto from 'node:crypto';
import type { Database } from 'better-sqlite3';
import { merkleRootV1 } from '../../services/efosResizeMerkle.js';
import { nowIso } from '../../services/efosUtil.js';

// ── Types ────────────────────────────────────────────────────────

export interface TailBatchResult {
  batch_id: string;
  merkle_root_sha256: string;
  anchor_job_id: string;
  event_count: number;
  head_event_id: string;
  tail_event_id: string;
}

// ── Main ─────────────────────────────────────────────────────────

export async function buildOpsLedgerTailBatch(
  db: Database,
  params: { chain_key: string; max_events: number },
): Promise<TailBatchResult | null> {
  // ── 1. Determine watermark ──────────────────────────────────────
  const last = db
    .prepare(
      'SELECT tail_event_id FROM efos_ops_ledger_tail_batches ORDER BY created_at DESC LIMIT 1',
    )
    .get() as { tail_event_id: string } | undefined;

  let rows: Array<{ id: string; leaf_sha256: string }>;

  if (last) {
    const pivot = db
      .prepare('SELECT created_at FROM efos_ops_ledger_events WHERE id = ?')
      .get(last.tail_event_id) as { created_at: string } | undefined;

    rows = pivot
      ? (db
          .prepare(
            `SELECT id, leaf_sha256 FROM efos_ops_ledger_events
             WHERE created_at > ? ORDER BY created_at ASC LIMIT ?`,
          )
          .all(pivot.created_at, params.max_events) as any[])
      : [];
  } else {
    rows = db
      .prepare(
        'SELECT id, leaf_sha256 FROM efos_ops_ledger_events ORDER BY created_at ASC LIMIT ?',
      )
      .all(params.max_events) as any[];
  }

  if (!rows || rows.length === 0) return null;

  // ── 2. Compute Merkle root ──────────────────────────────────────
  const leaves = rows.map((r) => String(r.leaf_sha256));
  const root = merkleRootV1(leaves);
  if (!root) return null;

  const now = nowIso();
  const batchId = `olb_${crypto.randomUUID()}`;
  const head = rows[0].id;
  const tail = rows[rows.length - 1].id;

  // ── 3. Persist tail batch ───────────────────────────────────────
  db.prepare(
    `INSERT INTO efos_ops_ledger_tail_batches
       (id, head_event_id, tail_event_id, event_count, merkle_root_sha256, merkle_contract, created_at)
     VALUES (?, ?, ?, ?, ?, 'EFOS-MERKLE-V1', ?)`,
  ).run(batchId, head, tail, rows.length, root, now);

  // ── 4. Prepare AnchorJob ────────────────────────────────────────
  // calldata_hex = 0x + merkle_root_sha256 (32-byte SHA-256 commitment)
  const calldata_hex = '0x' + root;
  const anchorJobId = `aj_${crypto.randomUUID()}`;

  db.prepare(
    `INSERT INTO efos_anchor_jobs
       (id, kind, chain_key, commitment_sha256, calldata_hex, status, created_at)
     VALUES (?, 'ops_ledger_tail', ?, ?, ?, 'prepared', ?)`,
  ).run(anchorJobId, params.chain_key, root, calldata_hex, now);

  // ── 5. Link batch → anchor job ──────────────────────────────────
  db.prepare(
    'UPDATE efos_ops_ledger_tail_batches SET anchor_job_id = ? WHERE id = ?',
  ).run(anchorJobId, batchId);

  // ── 6. Back-fill attestations in this batch window ──────────────
  const eventIds = rows.map((r) => r.id);
  for (const eventId of eventIds) {
    db.prepare(
      `UPDATE efos_derivative_verify_attestations
       SET tail_batch_id = ?, anchor_job_id = ?
       WHERE ops_ledger_event_id = ?`,
    ).run(batchId, anchorJobId, eventId);
  }

  return {
    batch_id: batchId,
    merkle_root_sha256: root,
    anchor_job_id: anchorJobId,
    event_count: rows.length,
    head_event_id: head,
    tail_event_id: tail,
  };
}
