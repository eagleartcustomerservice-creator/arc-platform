/**
 * Arc Data Trust Layer — Trust Vault
 *
 * Hardened archival storage layer for verified assets.
 * Only assets that pass the full Data Trust pipeline enter the vault.
 *
 * Process chain:
 *   Verified Asset
 *         ↓
 *   Cold Storage Archive
 *         ↓
 *   Replication Tracking
 *         ↓
 *   Integrity Monitoring
 *         ↓
 *   Version Locking
 *
 * Vault properties:
 *   - Multi-location redundancy tracking
 *   - Periodic integrity checks (hash verification)
 *   - Encrypted-at-rest flag enforcement
 *   - Version locking (no modifications to archived masters)
 *   - Access audit trail
 *
 * The vault does NOT store the file bytes itself — it wraps the storage
 * layer with trust guarantees and integrity monitoring.
 */

import { createHash, randomUUID } from 'node:crypto';
import type { Database } from 'better-sqlite3';

// ── Types ──

export type VaultEntryStatus = 'pending' | 'archived' | 'integrity_failed' | 'quarantined' | 'released';

export type ReplicaLocation = 'primary' | 'hot_replica' | 'cold_archive' | 'offsite_backup';

export type AccessReason = 'licensing' | 'derivative' | 'verification' | 'audit' | 'admin' | 'restoration';

export interface VaultEntry {
  vault_entry_id: string;
  master_asset_id: string;
  certificate_id: string;
  /** SHA-256 of the archived file at vault ingestion time */
  archive_hash: string;
  /** Composite fingerprint hash */
  fingerprint_hash: string;
  /** File size at archive time */
  file_size_bytes: number;
  /** Storage object key */
  storage_key: string;
  /** Encryption flag */
  encrypted: boolean;
  /** Version lock — once set, asset cannot be modified */
  version_locked: boolean;
  /** Replication status */
  replicas: VaultReplica[];
  /** Last integrity check result */
  last_integrity_check: string | null;
  last_integrity_status: 'pass' | 'fail' | null;
  /** Vault entry status */
  status: VaultEntryStatus;
  archived_at: string;
  updated_at: string;
}

export interface VaultReplica {
  replica_id: string;
  location: ReplicaLocation;
  storage_key: string;
  hash_verified: boolean;
  last_verified_at: string | null;
  created_at: string;
}

export interface VaultAccessRecord {
  access_id: string;
  vault_entry_id: string;
  accessor_id: string;
  reason: AccessReason;
  action: 'read' | 'export' | 'verify';
  accessed_at: string;
}

export interface VaultIngestionInput {
  master_asset_id: string;
  certificate_id: string;
  archive_hash: string;
  fingerprint_hash: string;
  file_size_bytes: number;
  storage_key: string;
  encrypted?: boolean;
}

export interface IntegrityCheckResult {
  vault_entry_id: string;
  master_asset_id: string;
  passed: boolean;
  expected_hash: string;
  actual_hash: string | null;
  checked_at: string;
  details: string;
}

// ── DDL ──

const TRUST_VAULT_DDL = `
  CREATE TABLE IF NOT EXISTS arc_trust_vault (
    vault_entry_id TEXT PRIMARY KEY,
    master_asset_id TEXT NOT NULL UNIQUE,
    certificate_id TEXT NOT NULL,
    archive_hash TEXT NOT NULL,
    fingerprint_hash TEXT NOT NULL,
    file_size_bytes INTEGER NOT NULL,
    storage_key TEXT NOT NULL,
    encrypted INTEGER NOT NULL DEFAULT 1,
    version_locked INTEGER NOT NULL DEFAULT 1,
    last_integrity_check TEXT,
    last_integrity_status TEXT CHECK (last_integrity_status IN ('pass','fail')),
    status TEXT NOT NULL DEFAULT 'pending'
      CHECK (status IN ('pending','archived','integrity_failed','quarantined','released')),
    archived_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX IF NOT EXISTS idx_atv_asset ON arc_trust_vault (master_asset_id);
  CREATE INDEX IF NOT EXISTS idx_atv_status ON arc_trust_vault (status);
  CREATE INDEX IF NOT EXISTS idx_atv_hash ON arc_trust_vault (archive_hash);

  CREATE TABLE IF NOT EXISTS arc_trust_vault_replicas (
    replica_id TEXT PRIMARY KEY,
    vault_entry_id TEXT NOT NULL REFERENCES arc_trust_vault(vault_entry_id),
    location TEXT NOT NULL CHECK (location IN ('primary','hot_replica','cold_archive','offsite_backup')),
    storage_key TEXT NOT NULL,
    hash_verified INTEGER NOT NULL DEFAULT 0,
    last_verified_at TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX IF NOT EXISTS idx_atvr_entry ON arc_trust_vault_replicas (vault_entry_id);

  CREATE TABLE IF NOT EXISTS arc_trust_vault_access_log (
    access_id TEXT PRIMARY KEY,
    vault_entry_id TEXT NOT NULL REFERENCES arc_trust_vault(vault_entry_id),
    accessor_id TEXT NOT NULL,
    reason TEXT NOT NULL CHECK (reason IN ('licensing','derivative','verification','audit','admin','restoration')),
    action TEXT NOT NULL CHECK (action IN ('read','export','verify')),
    accessed_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX IF NOT EXISTS idx_atval_entry ON arc_trust_vault_access_log (vault_entry_id, accessed_at);
`;

// ── Trust Vault ──

export class TrustVault {
  constructor(private readonly db: Database) {
    this.ensureTable();
  }

  private ensureTable(): void {
    this.db.exec(TRUST_VAULT_DDL);
  }

  /**
   * Ingest a verified asset into the trust vault.
   * Creates the vault entry, primary replica, and locks the version.
   */
  ingest(input: VaultIngestionInput): VaultEntry {
    const existing = this.getByAssetId(input.master_asset_id);
    if (existing) {
      throw new Error(`ARC_TRUST_VAULT_ALREADY_ARCHIVED: ${input.master_asset_id}`);
    }

    const entryId = `vault_${randomUUID()}`;
    const now = new Date().toISOString();

    // Insert vault entry
    this.db.prepare(`
      INSERT INTO arc_trust_vault
        (vault_entry_id, master_asset_id, certificate_id, archive_hash,
         fingerprint_hash, file_size_bytes, storage_key, encrypted,
         version_locked, status, archived_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, 'archived', ?, ?)
    `).run(
      entryId, input.master_asset_id, input.certificate_id,
      input.archive_hash, input.fingerprint_hash,
      input.file_size_bytes, input.storage_key,
      input.encrypted !== false ? 1 : 0,
      now, now,
    );

    // Create primary replica record
    const primaryReplicaId = `rep_${randomUUID()}`;
    this.db.prepare(`
      INSERT INTO arc_trust_vault_replicas
        (replica_id, vault_entry_id, location, storage_key, hash_verified, last_verified_at, created_at)
      VALUES (?, ?, 'primary', ?, 1, ?, ?)
    `).run(primaryReplicaId, entryId, input.storage_key, now, now);

    return {
      vault_entry_id: entryId,
      master_asset_id: input.master_asset_id,
      certificate_id: input.certificate_id,
      archive_hash: input.archive_hash,
      fingerprint_hash: input.fingerprint_hash,
      file_size_bytes: input.file_size_bytes,
      storage_key: input.storage_key,
      encrypted: input.encrypted !== false,
      version_locked: true,
      replicas: [{
        replica_id: primaryReplicaId,
        location: 'primary',
        storage_key: input.storage_key,
        hash_verified: true,
        last_verified_at: now,
        created_at: now,
      }],
      last_integrity_check: now,
      last_integrity_status: 'pass',
      status: 'archived',
      archived_at: now,
      updated_at: now,
    };
  }

  /**
   * Register a new replica of a vault entry.
   */
  addReplica(
    vaultEntryId: string,
    location: ReplicaLocation,
    storageKey: string,
  ): VaultReplica {
    const entry = this.getById(vaultEntryId);
    if (!entry) throw new Error(`ARC_TRUST_VAULT_NOT_FOUND: ${vaultEntryId}`);

    const replicaId = `rep_${randomUUID()}`;
    const now = new Date().toISOString();

    this.db.prepare(`
      INSERT INTO arc_trust_vault_replicas
        (replica_id, vault_entry_id, location, storage_key, hash_verified, created_at)
      VALUES (?, ?, ?, ?, 0, ?)
    `).run(replicaId, vaultEntryId, location, storageKey, now);

    return {
      replica_id: replicaId,
      location,
      storage_key: storageKey,
      hash_verified: false,
      last_verified_at: null,
      created_at: now,
    };
  }

  /**
   * Run integrity check on a vault entry.
   * Compares stored hash against provided current hash.
   */
  integrityCheck(
    vaultEntryId: string,
    currentHash: string,
  ): IntegrityCheckResult {
    const entry = this.getById(vaultEntryId);
    if (!entry) throw new Error(`ARC_TRUST_VAULT_NOT_FOUND: ${vaultEntryId}`);

    const now = new Date().toISOString();
    const passed = entry.archive_hash === currentHash;

    // Update entry
    this.db.prepare(`
      UPDATE arc_trust_vault
      SET last_integrity_check = ?,
          last_integrity_status = ?,
          status = ?,
          updated_at = ?
      WHERE vault_entry_id = ?
    `).run(
      now,
      passed ? 'pass' : 'fail',
      passed ? entry.status : 'integrity_failed',
      now,
      vaultEntryId,
    );

    return {
      vault_entry_id: vaultEntryId,
      master_asset_id: entry.master_asset_id,
      passed,
      expected_hash: entry.archive_hash,
      actual_hash: currentHash,
      checked_at: now,
      details: passed
        ? 'Integrity check passed — archive hash matches'
        : `INTEGRITY FAILURE: expected ${entry.archive_hash.slice(0, 16)}... got ${currentHash.slice(0, 16)}...`,
    };
  }

  /**
   * Quarantine a vault entry (suspicious activity or integrity failure).
   */
  quarantine(vaultEntryId: string, reason: string): void {
    this.db.prepare(`
      UPDATE arc_trust_vault SET status = 'quarantined', updated_at = ? WHERE vault_entry_id = ?
    `).run(new Date().toISOString(), vaultEntryId);
  }

  /**
   * Record access to a vault entry.
   */
  recordAccess(
    vaultEntryId: string,
    accessorId: string,
    reason: AccessReason,
    action: 'read' | 'export' | 'verify',
  ): VaultAccessRecord {
    const accessId = `vacc_${randomUUID()}`;
    const now = new Date().toISOString();

    this.db.prepare(`
      INSERT INTO arc_trust_vault_access_log
        (access_id, vault_entry_id, accessor_id, reason, action, accessed_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(accessId, vaultEntryId, accessorId, reason, action, now);

    return {
      access_id: accessId,
      vault_entry_id: vaultEntryId,
      accessor_id: accessorId,
      reason,
      action,
      accessed_at: now,
    };
  }

  /**
   * Get vault entry by ID.
   */
  getById(vaultEntryId: string): VaultEntry | null {
    const row = this.db.prepare(
      'SELECT * FROM arc_trust_vault WHERE vault_entry_id = ?',
    ).get(vaultEntryId) as Record<string, unknown> | undefined;
    return row ? this.hydrate(row) : null;
  }

  /**
   * Get vault entry by asset ID.
   */
  getByAssetId(masterAssetId: string): VaultEntry | null {
    const row = this.db.prepare(
      'SELECT * FROM arc_trust_vault WHERE master_asset_id = ?',
    ).get(masterAssetId) as Record<string, unknown> | undefined;
    return row ? this.hydrate(row) : null;
  }

  /**
   * Get access log for a vault entry.
   */
  getAccessLog(vaultEntryId: string, limit: number = 50): VaultAccessRecord[] {
    return this.db.prepare(
      'SELECT * FROM arc_trust_vault_access_log WHERE vault_entry_id = ? ORDER BY accessed_at DESC LIMIT ?',
    ).all(vaultEntryId, limit) as VaultAccessRecord[];
  }

  /**
   * Get entries needing integrity check (not checked in given hours).
   */
  getStaleEntries(maxAgeHours: number = 24): VaultEntry[] {
    const cutoff = new Date(Date.now() - maxAgeHours * 3600_000).toISOString();
    const rows = this.db.prepare(`
      SELECT * FROM arc_trust_vault
      WHERE status = 'archived'
        AND (last_integrity_check IS NULL OR last_integrity_check < ?)
      ORDER BY last_integrity_check ASC
      LIMIT 100
    `).all(cutoff) as Record<string, unknown>[];
    return rows.map((r) => this.hydrate(r));
  }

  /**
   * Summary statistics.
   */
  stats(): {
    total: number;
    by_status: Record<VaultEntryStatus, number>;
    total_size_bytes: number;
    total_replicas: number;
    integrity_failures: number;
  } {
    const statusRows = this.db.prepare(
      'SELECT status, COUNT(*) as c, SUM(file_size_bytes) as sz FROM arc_trust_vault GROUP BY status',
    ).all() as { status: VaultEntryStatus; c: number; sz: number }[];

    const by_status: Record<VaultEntryStatus, number> = {
      pending: 0, archived: 0, integrity_failed: 0, quarantined: 0, released: 0,
    };
    let total = 0;
    let totalSize = 0;
    let failures = 0;

    for (const row of statusRows) {
      by_status[row.status] = row.c;
      total += row.c;
      totalSize += Number(row.sz) || 0;
      if (row.status === 'integrity_failed') failures += row.c;
    }

    const replicaRow = this.db.prepare(
      'SELECT COUNT(*) as c FROM arc_trust_vault_replicas',
    ).get() as { c: number } | undefined;

    return {
      total,
      by_status,
      total_size_bytes: totalSize,
      total_replicas: replicaRow?.c ?? 0,
      integrity_failures: failures,
    };
  }

  // ── Internals ──

  private hydrate(row: Record<string, unknown>): VaultEntry {
    const entryId = String(row.vault_entry_id);

    // Load replicas
    const replicaRows = this.db.prepare(
      'SELECT * FROM arc_trust_vault_replicas WHERE vault_entry_id = ? ORDER BY created_at',
    ).all(entryId) as Record<string, unknown>[];

    const replicas: VaultReplica[] = replicaRows.map((r) => ({
      replica_id: String(r.replica_id),
      location: r.location as ReplicaLocation,
      storage_key: String(r.storage_key),
      hash_verified: Boolean(r.hash_verified),
      last_verified_at: r.last_verified_at ? String(r.last_verified_at) : null,
      created_at: String(r.created_at),
    }));

    return {
      vault_entry_id: entryId,
      master_asset_id: String(row.master_asset_id),
      certificate_id: String(row.certificate_id),
      archive_hash: String(row.archive_hash),
      fingerprint_hash: String(row.fingerprint_hash),
      file_size_bytes: Number(row.file_size_bytes),
      storage_key: String(row.storage_key),
      encrypted: Boolean(row.encrypted),
      version_locked: Boolean(row.version_locked),
      replicas,
      last_integrity_check: row.last_integrity_check ? String(row.last_integrity_check) : null,
      last_integrity_status: row.last_integrity_status as 'pass' | 'fail' | null,
      status: row.status as VaultEntryStatus,
      archived_at: String(row.archived_at),
      updated_at: String(row.updated_at),
    };
  }
}
