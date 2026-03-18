import { canonicalJsonString, sha256HexUtf8 } from './hash.js';

export function buildCpcSnapshot(row: any) {
  const snapshot = {
    schema: 'cpc.snapshot.v1',
    cpc_id: row.id,
    label: row.label,
    working_space: row.working_space,
    output_profile_sha256: row.output_profile_sha256,
    approved_at: row.approved_at ?? null,
  };

  const json = canonicalJsonString(snapshot);
  const sha256 = sha256HexUtf8(json);
  return { snap: snapshot, json, sha256 };
}
