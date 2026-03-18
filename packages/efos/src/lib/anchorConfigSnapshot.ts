/**
 * Anchor Config Snapshot — Deterministic Batch Configuration Hashing
 *
 * When a tail anchor batch is created, we snapshot the anchor config
 * (mode, contract, event sig, fn sig, registry version) into the batch
 * row. This prevents later chain registry edits from rewriting how a
 * batch was anchored or should be verified.
 *
 * The snapshot is serialized as canonical JSON (fixed key order, no
 * whitespace variation) and hashed with SHA-256. The hash is stored
 * alongside the JSON so any tampering is detectable.
 *
 * Functions:
 *   canonicalAnchorConfigJson()  — deterministic serialization
 *   anchorConfigHash()           — SHA-256 of the canonical JSON
 *   buildAnchorConfigSnapshot()  — convenience builder from registry row
 */

import { createHash } from 'crypto';

// ── Types ────────────────────────────────────────────────────

export type AnchorMode = 'evm.event' | 'evm.calldata';

export interface AnchorConfigSnapshotV1 {
  schema_version: 1;
  chain_id: string;
  network: string;

  anchor_mode: AnchorMode;
  anchor_contract_address: string | null;
  anchor_event_sig: string | null;
  anchor_fn_sig: string | null;

  rpc_provider_key: string | null;
  chain_registry_version: number | null;
}

/** Default event signature for EfosTailAnchorV1 contract. */
export const DEFAULT_EVENT_SIG =
  'TailAnchorBatchCommitted(bytes32,bytes32,string,address,uint256)';

/** Default function signature for EfosTailAnchorV1.commitBatch(). */
export const DEFAULT_FN_SIG = 'commitBatch(bytes32,bytes32,string)';

// ── Canonical serialization ──────────────────────────────────

/**
 * Produce deterministic JSON from an anchor config snapshot.
 *
 * IMPORTANT: Fixed key order for stable hashing across all environments.
 * Do not change the key order without incrementing schema_version.
 */
export function canonicalAnchorConfigJson(
  s: AnchorConfigSnapshotV1,
): string {
  const o: AnchorConfigSnapshotV1 = {
    schema_version: 1,
    chain_id: s.chain_id,
    network: s.network,

    anchor_mode: s.anchor_mode,
    anchor_contract_address: s.anchor_contract_address ?? null,
    anchor_event_sig: s.anchor_event_sig ?? null,
    anchor_fn_sig: s.anchor_fn_sig ?? null,

    rpc_provider_key: s.rpc_provider_key ?? null,
    chain_registry_version: s.chain_registry_version ?? null,
  };
  return JSON.stringify(o);
}

// ── Hashing ──────────────────────────────────────────────────

/**
 * SHA-256 hex digest of the canonical anchor config JSON.
 */
export function anchorConfigHash(json: string): string {
  return createHash('sha256').update(json).digest('hex');
}

// ── Convenience builder ──────────────────────────────────────

export interface ChainRegistryForSnapshot {
  anchor_contract_address: string | null;
  rpc_url: string | null;
  version: number | null;
}

/**
 * Build a full anchor config snapshot from chain/network + registry row.
 *
 * Returns the snapshot object, canonical JSON, and SHA-256 hash.
 * The rpc_provider_key is derived as `RPC_<CHAIN>_<NETWORK>` (uppercase)
 * to avoid storing the actual RPC URL in the snapshot (no secrets).
 */
export function buildAnchorConfigSnapshot(
  chainId: string,
  network: string,
  reg: ChainRegistryForSnapshot | null,
): {
  snapshot: AnchorConfigSnapshotV1;
  json: string;
  hash: string;
} {
  // Derive anchor mode from whether a contract address is configured
  const hasContract = !!(reg?.anchor_contract_address);

  const snapshot: AnchorConfigSnapshotV1 = {
    schema_version: 1,
    chain_id: chainId,
    network,

    anchor_mode: hasContract ? 'evm.event' : 'evm.calldata',
    anchor_contract_address: reg?.anchor_contract_address ?? null,
    anchor_event_sig: hasContract ? DEFAULT_EVENT_SIG : null,
    anchor_fn_sig: hasContract ? DEFAULT_FN_SIG : null,

    rpc_provider_key: reg?.rpc_url
      ? `RPC_${chainId.toUpperCase()}_${network.toUpperCase()}`
      : null,
    chain_registry_version: reg?.version != null ? Number(reg.version) : null,
  };

  const json = canonicalAnchorConfigJson(snapshot);
  const hash = anchorConfigHash(json);

  return { snapshot, json, hash };
}
