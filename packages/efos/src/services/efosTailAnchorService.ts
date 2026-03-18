/**
 * EFOS Tail Anchor Service — Periodic Merkle Batch Commitment
 *
 * Computes a Merkle commitment of attestation event-chain tails,
 * creating a single on-chain anchor that proves the state of N
 * attestations at a given point in time.
 *
 * Lifecycle: created → submitted → confirmed
 *
 * Functions:
 *   createBatch()   — select changed tails, build Merkle tree, persist batch + leaves
 *   submitBatch()   — record tx_hash after chain broadcast
 *   confirmBatch()  — mark confirmed, update per-attestation immutability gate
 *   getBatch()      — fetch batch + leaves for audit
 *   listBatches()   — paginated batch list
 */

import type { Database } from 'better-sqlite3';
import {
  makeLeafHash,
  merkleRoot,
  newBatchId,
  sha256Hex,
} from './efosTailAnchorMerkle.js';
import { merkleProof as buildMerkleProof, type Sibling } from '../lib/merkle_proof.js';
import { nowIso } from './efosUtil.js';
import {
  buildAnchorConfigSnapshot,
  type ChainRegistryForSnapshot,
} from '../lib/anchorConfigSnapshot.js';
import {
  assertAnchorConfigImmutable,
  AnchorImmutabilityError,
} from '../lib/immutabilityGate.js';

// ── Types ───────────────────────────────────────────────────────

export interface CreateBatchArgs {
  chain_id: string;
  network: string;
  cadence: 'hourly' | 'daily' | 'manual';
  window_end_at?: string;  // ISO; defaults to now
  dry_run?: boolean;
}

export interface LeafData {
  leaf_index: number;
  attestation_id: string;
  tail_event_hash: string;
  event_count: number;
  last_event_at: string;
  leaf_hash: string;
}

export interface CreateBatchResult {
  batch_id: string;
  merkle_root: string;
  leaf_count: number;
  payload_sha256: string;
  status: 'created';
}

export interface DryRunResult {
  dry_run: true;
  merkle_root: string;
  leaf_count: number;
  payload_sha256: string;
  leaves: LeafData[];
  leaves_truncated: boolean;
}

export interface BatchRecord {
  batch_id: string;
  chain_id: string;
  network: string;
  cadence: string;
  window_start_at: string;
  window_end_at: string;
  leaf_count: number;
  merkle_root: string;
  payload_json: string;
  payload_sha256: string;
  status: string;
  tx_hash: string | null;
  submitted_at: string | null;
  confirmed_at: string | null;
  created_at: string;
  // Anchor config (snapshotted at creation time)
  anchor_mode: string | null;
  anchor_contract_address: string | null;
  anchor_event_sig: string | null;
  anchor_fn_sig: string | null;
  chain_registry_version: number | null;
  rpc_provider_key: string | null;
  anchor_config_json: string | null;
  anchor_config_hash: string | null;
  // Verification state
  onchain_verified_ok: number | null;
  onchain_verified_at: string | null;
  onchain_verified_error: string | null;
}

// ── SQL ─────────────────────────────────────────────────────────

const SQL_CANDIDATE_TAILS = `
  SELECT
    a.attestation_id,
    a.last_tail_anchored_hash,
    (
      SELECT e.event_hash
      FROM efos_sla_breach_events e
      WHERE e.attestation_id = a.attestation_id
         OR e.job_id = a.job_id
      ORDER BY e.created_at DESC
      LIMIT 1
    ) AS tail_event_hash,
    (
      SELECT COUNT(1)
      FROM efos_sla_breach_events e2
      WHERE e2.attestation_id = a.attestation_id
         OR e2.job_id = a.job_id
    ) AS event_count,
    (
      SELECT MAX(e3.created_at)
      FROM efos_sla_breach_events e3
      WHERE e3.attestation_id = a.attestation_id
         OR e3.job_id = a.job_id
    ) AS last_event_at
  FROM efos_anchor_attestations a
`;

const SQL_INSERT_BATCH = `
  INSERT INTO efos_tail_anchor_batches
    (batch_id, chain_id, network, cadence, window_start_at, window_end_at,
     leaf_count, merkle_root, payload_json, payload_sha256, status, created_at,
     anchor_mode, anchor_contract_address, anchor_event_sig, anchor_fn_sig,
     chain_registry_version, rpc_provider_key, anchor_config_json, anchor_config_hash)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'created', ?, ?, ?, ?, ?, ?, ?, ?, ?)
`;

const SQL_GET_CHAIN_REGISTRY_FOR_BATCH = `
  SELECT anchor_contract_address, rpc_url, version
  FROM efos_chain_network_registry
  WHERE chain = ? AND network = ? AND is_enabled = 1
  LIMIT 1
`;

const SQL_INSERT_LEAF = `
  INSERT INTO efos_tail_anchor_leaves
    (batch_id, leaf_index, attestation_id, tail_event_hash, event_count, last_event_at, leaf_hash)
  VALUES (?, ?, ?, ?, ?, ?, ?)
`;

const SQL_GET_BATCH = `
  SELECT batch_id, chain_id, network, cadence, window_start_at, window_end_at,
         leaf_count, merkle_root, payload_json, payload_sha256,
         status, tx_hash, submitted_at, confirmed_at, created_at,
         anchor_mode, anchor_contract_address, anchor_event_sig, anchor_fn_sig,
         chain_registry_version, rpc_provider_key,
         anchor_config_json, anchor_config_hash,
         onchain_verified_ok, onchain_verified_at, onchain_verified_error
  FROM efos_tail_anchor_batches
  WHERE batch_id = ?
`;

const SQL_GET_LEAVES = `
  SELECT batch_id, leaf_index, attestation_id, tail_event_hash,
         event_count, last_event_at, leaf_hash
  FROM efos_tail_anchor_leaves
  WHERE batch_id = ?
  ORDER BY leaf_index ASC
`;

const SQL_LIST_BATCHES = `
  SELECT batch_id, chain_id, network, cadence, window_start_at, window_end_at,
         leaf_count, merkle_root, payload_sha256,
         status, tx_hash, submitted_at, confirmed_at, created_at,
         anchor_config_json, anchor_config_hash
  FROM efos_tail_anchor_batches
  ORDER BY created_at DESC
  LIMIT ? OFFSET ?
`;

const SQL_COUNT_BATCHES = `
  SELECT COUNT(*) AS total FROM efos_tail_anchor_batches
`;

const SQL_SUBMIT_BATCH = `
  UPDATE efos_tail_anchor_batches
  SET status = 'submitted', tx_hash = ?, submitted_at = ?
  WHERE batch_id = ? AND status = 'created'
`;

const SQL_CONFIRM_BATCH = `
  UPDATE efos_tail_anchor_batches
  SET status = 'confirmed', confirmed_at = ?
  WHERE batch_id = ? AND status = 'submitted'
`;

const SQL_UPDATE_ATT_TAIL = `
  UPDATE efos_anchor_attestations
  SET last_tail_anchored_hash = ?, last_tail_anchored_at = ?
  WHERE attestation_id = ?
`;

// ── Service ─────────────────────────────────────────────────────

/**
 * Select attestations whose event-chain tail has changed since
 * the last anchor. Returns sorted candidate list for Merkle leaf generation.
 */
function selectChangedTails(db: Database): {
  attestation_id: string;
  tail_event_hash: string;
  event_count: number;
  last_event_at: string;
}[] {
  const candidates = db.prepare(SQL_CANDIDATE_TAILS).all() as {
    attestation_id: string;
    last_tail_anchored_hash: string | null;
    tail_event_hash: string | null;
    event_count: number;
    last_event_at: string | null;
  }[];

  return candidates
    .filter(
      (r) =>
        r.tail_event_hash != null &&
        r.tail_event_hash !== r.last_tail_anchored_hash,
    )
    .map((r) => ({
      attestation_id: r.attestation_id,
      tail_event_hash: r.tail_event_hash!,
      event_count: Number(r.event_count ?? 0),
      last_event_at: r.last_event_at ?? nowIso(),
    }))
    .sort((a, b) => (a.attestation_id < b.attestation_id ? -1 : a.attestation_id > b.attestation_id ? 1 : 0));
}

/**
 * Create a tail anchor batch.
 *
 * Selects changed tails, builds leaf hashes, computes Merkle root,
 * and persists the batch + leaves in a single transaction.
 *
 * If dry_run=true, returns the computed data without persisting.
 * Returns null (with reason) if no tails have changed.
 */
export function createBatch(
  db: Database,
  args: CreateBatchArgs,
): { ok: true; result: CreateBatchResult | DryRunResult } | { ok: false; reason: string } {
  const endAt = args.window_end_at
    ? new Date(args.window_end_at)
    : new Date();

  if (Number.isNaN(endAt.getTime())) {
    return { ok: false, reason: 'window_end_at is not a valid ISO date' };
  }

  const cadenceMs =
    args.cadence === 'daily' ? 24 * 60 * 60 * 1000 : 60 * 60 * 1000;
  const startAt = new Date(endAt.getTime() - cadenceMs);

  // ── Select changed tails ──────────────────────────────
  const changed = selectChangedTails(db);

  if (changed.length === 0) {
    return { ok: false, reason: 'No attestation tails have changed since last anchor' };
  }

  // ── Build leaves ──────────────────────────────────────
  const leaves: LeafData[] = changed.map((r, idx) => ({
    leaf_index: idx,
    attestation_id: r.attestation_id,
    tail_event_hash: r.tail_event_hash,
    event_count: r.event_count,
    last_event_at: r.last_event_at,
    leaf_hash: makeLeafHash(r.attestation_id, r.tail_event_hash, r.event_count),
  }));

  // ── Compute Merkle root ───────────────────────────────
  const root = merkleRoot(leaves.map((l) => l.leaf_hash));
  if (!root) {
    return { ok: false, reason: 'Failed to compute Merkle root' };
  }

  // ── Build canonical payload ───────────────────────────
  const payload = {
    kind: 'efos.tail_anchor_batch',
    schema_version: 1,
    chain_id: args.chain_id,
    network: args.network,
    cadence: args.cadence,
    window_start_at: startAt.toISOString(),
    window_end_at: endAt.toISOString(),
    leaf_count: leaves.length,
    merkle_root: root,
    leaves_commitment: sha256Hex(leaves.map((l) => l.leaf_hash).join('|')),
  };

  const payloadJson = JSON.stringify(payload);
  const payloadSha256 = sha256Hex(payloadJson);

  // ── Dry run? ──────────────────────────────────────────
  if (args.dry_run) {
    const DRY_RUN_LEAF_CAP = 25;
    return {
      ok: true,
      result: {
        dry_run: true,
        merkle_root: root,
        leaf_count: leaves.length,
        payload_sha256: payloadSha256,
        leaves: leaves.slice(0, DRY_RUN_LEAF_CAP),
        leaves_truncated: leaves.length > DRY_RUN_LEAF_CAP,
      },
    };
  }

  // ── Persist ───────────────────────────────────────────
  const batchId = newBatchId();
  const t = nowIso();

  // ── Snapshot anchor config from chain registry ─────
  // Freeze the full anchor config at batch creation time. Later registry
  // edits cannot rewrite how this batch is anchored or verified.
  // The snapshot is hashed deterministically for tamper detection.
  let reg: ChainRegistryForSnapshot | null = null;
  try {
    reg = db.prepare(SQL_GET_CHAIN_REGISTRY_FOR_BATCH).get(
      args.chain_id,
      args.network,
    ) as ChainRegistryForSnapshot | null ?? null;
  } catch {
    // Non-critical — snapshot will record nulls
  }

  const { snapshot, json: anchorConfigJson, hash: anchorConfigHash } =
    buildAnchorConfigSnapshot(args.chain_id, args.network, reg);

  const insertBatch = db.prepare(SQL_INSERT_BATCH);
  const insertLeaf = db.prepare(SQL_INSERT_LEAF);

  const tx = db.transaction(() => {
    insertBatch.run(
      batchId,
      args.chain_id,
      args.network,
      args.cadence,
      payload.window_start_at,
      payload.window_end_at,
      leaves.length,
      root,
      payloadJson,
      payloadSha256,
      t,
      snapshot.anchor_mode,
      snapshot.anchor_contract_address,
      snapshot.anchor_event_sig,
      snapshot.anchor_fn_sig,
      snapshot.chain_registry_version,
      snapshot.rpc_provider_key,
      anchorConfigJson,
      anchorConfigHash,
    );

    for (const l of leaves) {
      insertLeaf.run(
        batchId,
        l.leaf_index,
        l.attestation_id,
        l.tail_event_hash,
        l.event_count,
        l.last_event_at,
        l.leaf_hash,
      );
    }
  });

  tx();

  return {
    ok: true,
    result: {
      batch_id: batchId,
      merkle_root: root,
      leaf_count: leaves.length,
      payload_sha256: payloadSha256,
      status: 'created',
    },
  };
}

/**
 * Record a chain tx hash for a batch (created → submitted).
 *
 * Runs the immutability gate before allowing the transition —
 * if the anchor config snapshot has been tampered with, the
 * submit is rejected.
 */
export function submitBatch(
  db: Database,
  batchId: string,
  txHash: string,
): { ok: true } | { ok: false; reason: string; status?: number } {
  const batch = db.prepare(SQL_GET_BATCH).get(batchId) as BatchRecord | undefined;
  if (!batch) {
    return { ok: false, reason: 'Batch not found', status: 404 };
  }
  if (batch.status !== 'created') {
    return { ok: false, reason: `Batch is ${batch.status}; cannot submit`, status: 409 };
  }

  // Immutability gate — reject if anchor config snapshot has been tampered
  if (batch.anchor_config_json && batch.anchor_config_hash) {
    try {
      assertAnchorConfigImmutable(batch);
    } catch (e: unknown) {
      if (e instanceof AnchorImmutabilityError) {
        return { ok: false, reason: e.message, status: 409 };
      }
    }
  }

  const t = nowIso();
  const info = db.prepare(SQL_SUBMIT_BATCH).run(txHash, t, batchId);
  if (info.changes === 0) {
    return { ok: false, reason: 'Failed to update batch (race condition?)', status: 409 };
  }

  return { ok: true };
}

/**
 * Confirm a batch (submitted → confirmed).
 *
 * Updates per-attestation last_tail_anchored_hash for all leaves
 * in the batch — the immutability gate that prevents re-anchoring
 * the same tail state.
 *
 * Runs the anchor config immutability gate before confirming —
 * if the snapshot has been tampered with, confirmation is rejected.
 */
export function confirmBatch(
  db: Database,
  batchId: string,
  confirmedAt?: string,
): { ok: true; updated_attestations: number } | { ok: false; reason: string; status?: number } {
  const batch = db.prepare(SQL_GET_BATCH).get(batchId) as BatchRecord | undefined;
  if (!batch) {
    return { ok: false, reason: 'Batch not found', status: 404 };
  }
  if (batch.status !== 'submitted') {
    return { ok: false, reason: `Batch is ${batch.status}; cannot confirm`, status: 409 };
  }

  // Immutability gate — reject if anchor config snapshot has been tampered
  if (batch.anchor_config_json && batch.anchor_config_hash) {
    try {
      assertAnchorConfigImmutable(batch);
    } catch (e: unknown) {
      if (e instanceof AnchorImmutabilityError) {
        return { ok: false, reason: e.message, status: 409 };
      }
    }
  }

  const t = confirmedAt ?? nowIso();

  const confirmStmt = db.prepare(SQL_CONFIRM_BATCH);
  const updateAtt = db.prepare(SQL_UPDATE_ATT_TAIL);
  const leaves = db.prepare(SQL_GET_LEAVES).all(batchId) as LeafData[];

  const tx = db.transaction(() => {
    confirmStmt.run(t, batchId);
    for (const l of leaves) {
      updateAtt.run(l.tail_event_hash, t, l.attestation_id);
    }
  });

  tx();

  return { ok: true, updated_attestations: leaves.length };
}

/**
 * List the most recent batches for a given chain/network/cadence.
 * Ordered by window_end_at DESC for chronological display.
 */
export function listLatestBatches(
  db: Database,
  opts: { chain_id: string; network: string; cadence?: string; limit?: number },
): BatchRecord[] {
  const cadence = opts.cadence ?? 'hourly';
  const limit = Math.min(opts.limit ?? 20, 100);

  return db
    .prepare(
      `SELECT batch_id, chain_id, network, cadence,
              window_start_at, window_end_at,
              leaf_count, merkle_root, payload_sha256,
              status, tx_hash, submitted_at, confirmed_at, created_at
       FROM efos_tail_anchor_batches
       WHERE chain_id = ? AND network = ? AND cadence = ?
       ORDER BY window_end_at DESC, created_at DESC
       LIMIT ?`,
    )
    .all(opts.chain_id, opts.network, cadence, limit) as BatchRecord[];
}

/**
 * Get a single batch with its leaves.
 */
export function getBatch(
  db: Database,
  batchId: string,
): { batch: BatchRecord; leaves: LeafData[] } | null {
  const batch = db.prepare(SQL_GET_BATCH).get(batchId) as BatchRecord | undefined;
  if (!batch) return null;

  const leaves = db.prepare(SQL_GET_LEAVES).all(batchId) as LeafData[];

  return { batch, leaves };
}

/**
 * List batches with pagination.
 */
export function listBatches(
  db: Database,
  opts?: { limit?: number; offset?: number; status?: string },
): { batches: BatchRecord[]; total: number; limit: number; offset: number } {
  const limit = Math.min(opts?.limit ?? 50, 200);
  const offset = opts?.offset ?? 0;

  // Apply status filter if provided
  let countSql = SQL_COUNT_BATCHES;
  let listSql = SQL_LIST_BATCHES;
  const countParams: unknown[] = [];
  const listParams: unknown[] = [];

  if (opts?.status) {
    countSql = `SELECT COUNT(*) AS total FROM efos_tail_anchor_batches WHERE status = ?`;
    listSql = `
      SELECT batch_id, chain_id, network, cadence, window_start_at, window_end_at,
             leaf_count, merkle_root, payload_sha256,
             status, tx_hash, submitted_at, confirmed_at, created_at,
             anchor_config_json, anchor_config_hash
      FROM efos_tail_anchor_batches
      WHERE status = ?
      ORDER BY created_at DESC
      LIMIT ? OFFSET ?
    `;
    countParams.push(opts.status);
    listParams.push(opts.status);
  }

  listParams.push(limit, offset);

  const countRow = db.prepare(countSql).get(...countParams) as { total: number };
  const batches = db.prepare(listSql).all(...listParams) as BatchRecord[];

  return { batches, total: countRow.total, limit, offset };
}

// ── Proof ────────────────────────────────────────────────────────

const LEAF_CONTRACT = {
  leaf_hash_formula: "sha256(attestation_id + ':' + tail_event_hash + ':' + event_count)",
  parent_hash_formula: "sha256(left + ':' + right)",
  odd_rule: 'duplicate_last',
  encoding: 'utf8',
  hash: 'sha256_hex',
} as const;

export interface BatchProofResult {
  batch_id: string;
  attestation_id: string;
  leaf_index: number;
  leaf_hash: string;
  merkle_root: string;
  siblings: Sibling[];
  leaf_fields: {
    tail_event_hash: string;
    event_count: number;
    last_event_at: string;
  };
  batch_meta: {
    status: string;
    tx_hash: string | null;
    payload_sha256: string;
  };
  leaf_contract: typeof LEAF_CONTRACT;
}

const SQL_GET_LEAF_BY_ATTESTATION = `
  SELECT leaf_index, attestation_id, tail_event_hash, event_count, last_event_at, leaf_hash
  FROM efos_tail_anchor_leaves
  WHERE batch_id = ? AND attestation_id = ?
  LIMIT 1
`;

/**
 * Build a Merkle inclusion proof for a single attestation within a batch.
 *
 * Recomputes the Merkle root from the stored leaf hashes and verifies it
 * matches the anchored root before returning the proof, ensuring batch integrity.
 */
export function getBatchProof(
  db: Database,
  batchId: string,
  attestationId: string,
): { ok: true; result: BatchProofResult } | { ok: false; reason: string; status: number } {
  const batch = db.prepare(SQL_GET_BATCH).get(batchId) as BatchRecord | undefined;
  if (!batch) return { ok: false, reason: 'Batch not found', status: 404 };

  const leaf = db.prepare(SQL_GET_LEAF_BY_ATTESTATION).get(batchId, attestationId) as LeafData | undefined;
  if (!leaf) {
    return { ok: false, reason: 'Attestation not present in this batch', status: 404 };
  }

  const allLeaves = db.prepare(SQL_GET_LEAVES).all(batchId) as LeafData[];
  const hashes = allLeaves.map((l) => l.leaf_hash);

  if (hashes.length !== Number(batch.leaf_count)) {
    return { ok: false, reason: 'Leaf count mismatch; batch may be corrupt', status: 500 };
  }

  let root: string | null;
  let siblings: Sibling[];
  try {
    ({ root, siblings } = buildMerkleProof(hashes, Number(leaf.leaf_index)));
  } catch (e: any) {
    return { ok: false, reason: `Proof build error: ${e.message}`, status: 500 };
  }

  if (!root || root !== batch.merkle_root) {
    return {
      ok: false,
      reason: 'Computed root mismatch; batch integrity failure',
      status: 500,
    };
  }

  return {
    ok: true,
    result: {
      batch_id: batch.batch_id,
      attestation_id: leaf.attestation_id,
      leaf_index: Number(leaf.leaf_index),
      leaf_hash: leaf.leaf_hash,
      merkle_root: batch.merkle_root,
      siblings,
      leaf_fields: {
        tail_event_hash: leaf.tail_event_hash,
        event_count: Number(leaf.event_count),
        last_event_at: leaf.last_event_at,
      },
      batch_meta: {
        status: batch.status,
        tx_hash: batch.tx_hash ?? null,
        payload_sha256: batch.payload_sha256,
      },
      leaf_contract: LEAF_CONTRACT,
    },
  };
}
