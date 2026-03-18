// ledgerAnchor.ts
// Anchors records or certificates to the blockchain ledger.

import type Database from 'better-sqlite3';

function safeQuery<T>(fn: () => T, fallback: T): T {
  try { return fn(); } catch { return fallback; }
}

interface LedgerAnchorDeps {
  db: Database.Database;
}

export async function anchorBlockchain(
  record: any,
  deps?: LedgerAnchorDeps,
): Promise<string> {
  if (!deps?.db) {
    return 'no-db';
  }

  const { CortexChainAnchorer } = await import('../../services/cortex/chainAnchorer.js');
  const anchorer = new CortexChainAnchorer(deps.db);

  const traceId = record.traceId ?? record.trace_id ?? `trace-${Date.now()}`;
  const proofSha256 = record.proofSha256 ?? record.proof_sha256 ?? record.hash ?? '';

  const result = safeQuery(
    () => anchorer.appendForTrace(traceId, proofSha256, {
      source: 'cortex-tool',
      ...(record.extras ?? {}),
    }),
    null,
  );

  if (!result) return 'anchor-failed';

  return (result as any).chain_hash ?? (result as any).chainHash ?? 'anchored';
}
