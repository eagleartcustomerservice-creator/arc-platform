import { nowIso } from '../../../services/efosUtil.js';

/**
 * Atomically reserve the next nonce for a (chain_key, from_address) pair.
 *
 * Strategy:
 *   nonce = max(networkPendingNonce, db.next_nonce ?? 0)
 *   db.next_nonce = nonce + 1   (committed atomically via SQLite transaction)
 *
 * Using max() ensures we never reuse a nonce if the network has advanced ahead
 * of our ledger (e.g. after a manual broadcast or a node restart).
 *
 * Concurrency: better-sqlite3 transactions are synchronous and serialised,
 * so concurrent Node.js calls within the same process are safe.
 * For multi-process safety, add a UNIQUE constraint on (chain_key, from_address) — already the PK.
 */
export function reserveNonce(
  db: any,
  args: {
    chain_key: string;
    from_address: string;
    networkPendingNonce: number;
  }
): number {
  return db.transaction(() => {
    const row = db
      .prepare(
        `SELECT next_nonce FROM efos_nonces
         WHERE chain_key = ? AND from_address = ?`
      )
      .get(args.chain_key, args.from_address) as { next_nonce: number } | undefined;

    const dbNext = row?.next_nonce ?? null;
    const nonce = Math.max(args.networkPendingNonce, dbNext ?? 0);
    const now = nowIso();

    if (row !== undefined) {
      db.prepare(
        `UPDATE efos_nonces
         SET next_nonce = ?, updated_at = ?
         WHERE chain_key = ? AND from_address = ?`
      ).run(nonce + 1, now, args.chain_key, args.from_address);
    } else {
      db.prepare(
        `INSERT INTO efos_nonces (chain_key, from_address, next_nonce, updated_at)
         VALUES (?, ?, ?, ?)`
      ).run(args.chain_key, args.from_address, nonce + 1, now);
    }

    return nonce;
  })();
}

/**
 * Peek at what the next nonce would be WITHOUT committing it.
 * Used in dry-run mode to show the expected tx envelope.
 */
export function peekNonce(
  db: any,
  args: {
    chain_key: string;
    from_address: string;
    networkPendingNonce: number;
  }
): number {
  const row = db
    .prepare(
      `SELECT next_nonce FROM efos_nonces
       WHERE chain_key = ? AND from_address = ?`
    )
    .get(args.chain_key, args.from_address) as { next_nonce: number } | undefined;

  const dbNext = row?.next_nonce ?? null;
  return Math.max(args.networkPendingNonce, dbNext ?? 0);
}
