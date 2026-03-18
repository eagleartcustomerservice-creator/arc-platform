/**
 * Master Locker Service
 *
 * The governance anchor for the Chroma → ARC production chain.
 * Once a master is locked:
 * - No edits; only new versions.
 * - Every version is hash-addressed.
 * - The lock captures: sha256_hash, icc_profile, pixel dimensions, bit depth,
 *   policy_snapshot_hash, operator_id, and timestamps.
 *
 * Naming convention:
 * - Master:     MA-{assetId}_v{###}_LOCKED_ADOBE1998_16B.tif
 * - Derivative: MA-{assetId}_v{###}_{SKU}_{licenseId}_{YYYYMMDD-HHMM}_{hash8}.tif
 */

import { createHash } from 'crypto';
import { readFileSync } from 'fs';
import path from 'path';
import { randomUUID } from 'crypto';

export interface LockMasterInput {
  master_id: string;
  operator_id: string;             // person_id of approving operator
  file_path: string;               // path to the TIFF/PSB file on disk
  icc_profile_name: string;        // e.g. "Adobe RGB (1998)"
  icc_profile_hash?: string;       // SHA-256 of embedded ICC bytes
  pixel_width: number;
  pixel_height: number;
  bit_depth: number;
  file_size_bytes?: number;
  notes?: string;
  policy_id?: string;              // defaults to 'print_policy_v1'
}

export interface MasterVersion {
  version_id: string;
  master_id: string;
  version_number: string;          // "v001", "v002", ...
  sha256_hash: string;
  icc_profile_name: string;
  icc_profile_hash?: string;
  pixel_width: number;
  pixel_height: number;
  bit_depth: number;
  file_size_bytes?: number;
  file_path: string;
  policy_snapshot_hash: string;
  policy_id: string;
  operator_id: string;
  locked_at: string;
  notes?: string;
}

export interface LockMasterResult {
  success: boolean;
  version: MasterVersion;
  canonical_filename: string;      // MA-{assetId}_v{###}_LOCKED_ADOBE1998_16B.tif
  was_already_locked: boolean;     // true if this is a re-lock (new version)
}

export interface MasterLockStatus {
  master_id: string;
  is_locked: boolean;
  locked_at?: string;
  locked_by?: string;
  lock_reason?: string;
  current_version?: string;
  version_count: number;
  latest_version?: MasterVersion;
}

// ── Policy Snapshot Hash ───────────────────────────────────────────────────

let cachedPolicyHash: string | null = null;

function getPolicySnapshotHash(policyId: string): string {
  if (policyId === 'print_policy_v1' && cachedPolicyHash) {
    return cachedPolicyHash;
  }

  try {
    const policyPath = path.join(
      new URL('../../policies/print_policy_v1.yaml', import.meta.url).pathname,
    );
    const content = readFileSync(policyPath, 'utf8');
    const hash = createHash('sha256').update(`${policyId}:${content}`).digest('hex');
    if (policyId === 'print_policy_v1') cachedPolicyHash = hash;
    return hash;
  } catch {
    // Fallback: hash the policy ID + version constant
    return createHash('sha256').update(`${policyId}:v1:2026`).digest('hex');
  }
}

// ── Version Number Formatting ──────────────────────────────────────────────

function formatVersionNumber(n: number): string {
  return `v${String(n).padStart(3, '0')}`; // v001, v002, ...
}

function getNextVersionNumber(db: any, masterId: string): string {
  const row = db
    .prepare(
      `SELECT COUNT(*) as cnt FROM master_asset_versions WHERE master_id = ?`,
    )
    .get(masterId);
  return formatVersionNumber((row?.cnt ?? 0) + 1);
}

// ── Canonical Filename ─────────────────────────────────────────────────────

export function buildCanonicalMasterFilename(masterId: string, version: string): string {
  // MA-{assetId}_v{###}_LOCKED_ADOBE1998_16B.tif
  const shortId = masterId.replace(/-/g, '').slice(0, 12).toUpperCase();
  return `MA-${shortId}_${version}_LOCKED_ADOBE1998_16B.tif`;
}

export function buildDerivativeFilename(
  masterId: string,
  masterVersion: string,
  skuCode: string,
  licenseId: string,
  outputHash: string,
): string {
  // MA-{assetId}_v{###}_{SKU}_{licenseId}_{YYYYMMDD-HHMM}_{hash8}.tif
  const shortId = masterId.replace(/-/g, '').slice(0, 12).toUpperCase();
  const shortLicense = licenseId.replace(/-/g, '').slice(0, 8).toUpperCase();
  const now = new Date();
  const ts =
    `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}` +
    `-${String(now.getHours()).padStart(2, '0')}${String(now.getMinutes()).padStart(2, '0')}`;
  const hash8 = outputHash.slice(0, 8).toUpperCase();
  return `MA-${shortId}_${masterVersion}_${skuCode}_${shortLicense}_${ts}_${hash8}.tif`;
}

// ── MasterLockerService ────────────────────────────────────────────────────

export class MasterLockerService {
  private db: any;
  private logger: any;

  constructor(db: any, logger?: any) {
    this.db = db;
    this.logger = logger ?? console;
  }

  /**
   * Lock a master asset. Creates a new version record. If already locked,
   * increments the version (immutability: no edits, only new versions).
   */
  async lockMaster(input: LockMasterInput): Promise<LockMasterResult> {
    const {
      master_id,
      operator_id,
      file_path,
      icc_profile_name,
      icc_profile_hash,
      pixel_width,
      pixel_height,
      bit_depth,
      file_size_bytes,
      notes,
      policy_id = 'print_policy_v1',
    } = input;

    // Verify master exists
    const master = this.db
      .prepare('SELECT * FROM master_assets WHERE master_id = ?')
      .get(master_id);
    if (!master) {
      throw new Error(`Master asset '${master_id}' not found`);
    }

    const was_already_locked = !!master.is_locked;
    const version_number = getNextVersionNumber(this.db, master_id);
    const policy_snapshot_hash = getPolicySnapshotHash(policy_id);

    // Compute file hash
    const sha256_hash = await this.computeFileHash(file_path);

    // Check for duplicate: same hash + same master = no-op re-lock
    const existingVersion = this.db
      .prepare('SELECT * FROM master_asset_versions WHERE master_id = ? AND sha256_hash = ?')
      .get(master_id, sha256_hash);
    if (existingVersion) {
      throw new Error(
        `Master '${master_id}' already has a locked version with identical content ` +
          `(${existingVersion.version_number}). No changes detected — re-lock not needed.`,
      );
    }

    const version_id = randomUUID();
    const now = new Date().toISOString();
    const canonical_filename = buildCanonicalMasterFilename(master_id, version_number);

    // Transactional: insert version + update master in one go
    const lockTx = this.db.transaction(() => {
      // Insert version record
      this.db
        .prepare(
          `INSERT INTO master_asset_versions (
            version_id, master_id, version_number, sha256_hash,
            icc_profile_name, icc_profile_hash,
            pixel_width, pixel_height, bit_depth, file_size_bytes,
            file_path, policy_snapshot_hash, policy_id,
            operator_id, locked_at, notes
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          version_id,
          master_id,
          version_number,
          sha256_hash,
          icc_profile_name,
          icc_profile_hash ?? null,
          pixel_width,
          pixel_height,
          bit_depth,
          file_size_bytes ?? null,
          file_path,
          policy_snapshot_hash,
          policy_id,
          operator_id,
          now,
          notes ?? null,
        );

      // Update master_assets with lock status + current version
      this.db
        .prepare(
          `UPDATE master_assets SET
            is_locked = 1,
            locked_at = ?,
            locked_by = ?,
            current_master_version = ?,
            policy_snapshot_hash = ?,
            icc_profile_name = ?,
            pixel_width = ?,
            pixel_height = ?,
            bit_depth = ?,
            spec_validation_status = 'pass',
            updated_at = ?
          WHERE master_id = ?`,
        )
        .run(
          now,
          operator_id,
          version_number,
          policy_snapshot_hash,
          icc_profile_name,
          pixel_width,
          pixel_height,
          bit_depth,
          now,
          master_id,
        );
    });

    lockTx();

    this.logger.info?.(
      { master_id, version_number, sha256_hash: sha256_hash.slice(0, 12), operator_id },
      'Master asset locked',
    );

    const version: MasterVersion = {
      version_id,
      master_id,
      version_number,
      sha256_hash,
      icc_profile_name,
      icc_profile_hash,
      pixel_width,
      pixel_height,
      bit_depth,
      file_size_bytes,
      file_path,
      policy_snapshot_hash,
      policy_id,
      operator_id,
      locked_at: now,
      notes,
    };

    return { success: true, version, canonical_filename, was_already_locked };
  }

  /**
   * Get the lock status for a master asset.
   */
  getLockStatus(master_id: string): MasterLockStatus {
    const master = this.db
      .prepare('SELECT * FROM master_assets WHERE master_id = ?')
      .get(master_id);
    if (!master) throw new Error(`Master asset '${master_id}' not found`);

    const row = this.db
      .prepare(
        `SELECT COUNT(*) as cnt FROM master_asset_versions WHERE master_id = ?`,
      )
      .get(master_id);

    const latestVersion = master.current_master_version
      ? this.db
          .prepare(
            `SELECT * FROM master_asset_versions WHERE master_id = ? AND version_number = ?`,
          )
          .get(master_id, master.current_master_version)
      : null;

    return {
      master_id,
      is_locked: !!master.is_locked,
      locked_at: master.locked_at ?? undefined,
      locked_by: master.locked_by ?? undefined,
      lock_reason: master.lock_reason ?? undefined,
      current_version: master.current_master_version ?? undefined,
      version_count: row?.cnt ?? 0,
      latest_version: latestVersion ?? undefined,
    };
  }

  /**
   * List all versions for a master asset.
   */
  listVersions(master_id: string): MasterVersion[] {
    return this.db
      .prepare(
        `SELECT * FROM master_asset_versions WHERE master_id = ? ORDER BY version_number ASC`,
      )
      .all(master_id);
  }

  /**
   * Get a specific version by version_number.
   */
  getVersion(master_id: string, version_number: string): MasterVersion | null {
    return (
      this.db
        .prepare(
          `SELECT * FROM master_asset_versions WHERE master_id = ? AND version_number = ?`,
        )
        .get(master_id, version_number) ?? null
    );
  }

  /**
   * Verify that a file on disk matches the stored hash.
   */
  async verifyIntegrity(master_id: string, version_number: string): Promise<boolean> {
    const version = this.getVersion(master_id, version_number);
    if (!version) return false;

    try {
      const actual = await this.computeFileHash(version.file_path);
      return actual === version.sha256_hash;
    } catch {
      return false;
    }
  }

  // ── Private helpers ──────────────────────────────────────────────────────

  private computeFileHash(filePath: string): Promise<string> {
    return new Promise((resolve, reject) => {
      try {
        // Synchronous for simplicity; use streams for very large files in production
        const content = readFileSync(filePath);
        const hash = createHash('sha256').update(content).digest('hex');
        resolve(hash);
      } catch (err) {
        reject(new Error(`Cannot compute hash for file '${filePath}': ${(err as Error).message}`));
      }
    });
  }
}

// ── Policy Snapshot Utility ────────────────────────────────────────────────

/**
 * Compute the canonical policy snapshot hash for a given policy YAML content.
 * Used to bind a locked master to the policy that governed it.
 */
export function computePolicyHash(policyId: string, yamlContent: string): string {
  return createHash('sha256').update(`${policyId}:${yamlContent}`).digest('hex');
}
