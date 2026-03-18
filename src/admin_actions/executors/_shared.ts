import { randomUUID, createHash } from 'node:crypto';
import type { Database } from 'better-sqlite3';

/** Prefixed UUID: `prefix_<uuid>` */
export function prefixedId(prefix: string): string {
  return `${prefix}_${randomUUID()}`;
}

/** Current time as ISO string */
export function nowIso(): string {
  return new Date().toISOString();
}

/** SHA-256 hex digest of a UTF-8 string */
export function sha256HexUtf8(value: string): string {
  return createHash('sha256').update(Buffer.from(value, 'utf8')).digest('hex');
}

/** Deterministic JSON: sorted keys, no whitespace */
export function stableJson(obj: unknown): string {
  return JSON.stringify(obj, Object.keys(obj as object).sort());
}

export interface RollbackBundle {
  bundle_id: string;
  bundle_sha256: string;
  bundle_json: string;
}

/**
 * Writes a rollback bundle to `ops_rollback_bundles`.
 * Contains the before/after snapshots so the state change can be reversed.
 * If the table doesn't exist yet, falls back gracefully.
 */
export function writeRollbackBundle(
  db: Database,
  payload: {
    action_id: string;
    kind: string;
    before: unknown;
    after: unknown;
  },
): RollbackBundle {
  const bundleId = prefixedId('rb');
  const bundle = {
    schema: 'rollback_bundle.v1',
    bundle_id: bundleId,
    action_id: payload.action_id,
    kind: payload.kind,
    before: payload.before,
    after: payload.after,
    created_at: nowIso(),
  };
  const bundleJson = stableJson(bundle);
  const bundleSha256 = sha256HexUtf8(bundleJson);

  try {
    db.prepare(`
      INSERT INTO ops_rollback_bundles (id, action_id, kind, bundle_json, bundle_sha256, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(bundleId, payload.action_id, payload.kind, bundleJson, bundleSha256, bundle.created_at);
  } catch {
    // Table may not exist yet — bundle is still returned for evidence attachment
  }

  return { bundle_id: bundleId, bundle_sha256: bundleSha256, bundle_json: bundleJson };
}

/** Compute evidence SHA and return JSON + hash */
export function evidenceSha(evidence: unknown): { json: string; sha256: string } {
  const json = stableJson(evidence);
  return { json, sha256: sha256HexUtf8(json) };
}
