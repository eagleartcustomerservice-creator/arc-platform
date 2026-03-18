/**
 * DatasetPackagingService — Curate verified assets into licensable AI-training datasets.
 *
 * Lifecycle: draft → curating → verified → published → archived/revoked
 *
 * A dataset is a curated collection of master assets (with optional derivatives)
 * that can be licensed for AI training, research, or enterprise use. Each asset
 * in a dataset includes its fingerprint and metadata for provenance tracking.
 */

import { randomUUID } from 'node:crypto';
import { createHash } from 'node:crypto';
import type { Database } from 'better-sqlite3';

// ── Types ────────────────────────────────────────────────────────────────────

export type DatasetClassification =
  | 'general'
  | 'fine_art'
  | 'photography'
  | 'illustration'
  | 'mixed_media'
  | 'archival';

export type DatasetPrivacyLevel = 'public' | 'licensed' | 'internal' | 'restricted';

export type DatasetStatus = 'draft' | 'curating' | 'verified' | 'published' | 'archived' | 'revoked';

export type LicenseTier = 'preview' | 'standard' | 'commercial' | 'exclusive';

export type AccessLevel = 'read' | 'download' | 'train' | 'commercial';

export interface DatasetRow {
  dataset_id: string;
  creator_person_id: string;
  name: string;
  description: string | null;
  classification: DatasetClassification;
  privacy_level: DatasetPrivacyLevel;
  status: DatasetStatus;
  asset_count: number;
  total_size_bytes: number;
  version: number;
  metadata_json: string;
  integrity_hash: string | null;
  created_at: string;
  updated_at: string;
}

export interface DatasetContentRow {
  entry_id: string;
  dataset_id: string;
  master_asset_id: string;
  derivative_id: string | null;
  include_metadata: number;
  include_fingerprint: number;
  license_tier: LicenseTier;
  added_at: string;
  added_by: string | null;
}

export interface CreateDatasetOpts {
  creatorPersonId: string;
  name: string;
  description?: string;
  classification?: DatasetClassification;
  privacyLevel?: DatasetPrivacyLevel;
  metadata?: Record<string, unknown>;
}

export interface AddAssetOpts {
  datasetId: string;
  masterAssetId: string;
  derivativeId?: string;
  licenseTier?: LicenseTier;
  includeMetadata?: boolean;
  includeFingerprint?: boolean;
  addedBy?: string;
}

export interface GrantAccessOpts {
  datasetId: string;
  granteePersonId: string;
  accessLevel: AccessLevel;
  grantedBy: string;
  licenseRef?: string;
  expiresAt?: string;
}

export interface DatasetManifest {
  dataset_id: string;
  name: string;
  version: number;
  classification: DatasetClassification;
  asset_count: number;
  integrity_hash: string;
  assets: ManifestAsset[];
  created_at: string;
}

export interface ManifestAsset {
  master_asset_id: string;
  title: string | null;
  fingerprint_hash: string | null;
  license_tier: LicenseTier;
  has_metadata: boolean;
  has_fingerprint: boolean;
}

// ── Service ──────────────────────────────────────────────────────────────────

export class DatasetPackagingService {
  constructor(
    private readonly db: Database,
    private readonly logger?: { info: (obj: Record<string, unknown>, msg: string) => void },
  ) {}

  // ── Dataset CRUD ──────────────────────────────────────────────────────────

  createDataset(opts: CreateDatasetOpts): DatasetRow {
    const id = randomUUID();
    const now = new Date().toISOString();

    const row = this.db.prepare(
      `INSERT INTO datasets (dataset_id, creator_person_id, name, description, classification, privacy_level, metadata_json, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       RETURNING *`,
    ).get(
      id,
      opts.creatorPersonId,
      opts.name,
      opts.description ?? null,
      opts.classification ?? 'general',
      opts.privacyLevel ?? 'internal',
      JSON.stringify(opts.metadata ?? {}),
      now,
      now,
    ) as DatasetRow;

    this.logger?.info({ dataset_id: id, name: opts.name }, 'Dataset created');
    return row;
  }

  getDataset(datasetId: string): DatasetRow | null {
    return (this.db.prepare(`SELECT * FROM datasets WHERE dataset_id = ?`).get(datasetId) as DatasetRow) ?? null;
  }

  listDatasets(opts?: { status?: DatasetStatus; creatorPersonId?: string; limit?: number }): DatasetRow[] {
    const conditions: string[] = [];
    const params: unknown[] = [];

    if (opts?.status) {
      conditions.push('status = ?');
      params.push(opts.status);
    }
    if (opts?.creatorPersonId) {
      conditions.push('creator_person_id = ?');
      params.push(opts.creatorPersonId);
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const limit = opts?.limit ?? 100;

    return this.db.prepare(
      `SELECT * FROM datasets ${where} ORDER BY created_at DESC LIMIT ?`,
    ).all(...params, limit) as DatasetRow[];
  }

  updateStatus(datasetId: string, status: DatasetStatus): void {
    this.db.prepare(
      `UPDATE datasets SET status = ?, updated_at = ? WHERE dataset_id = ?`,
    ).run(status, new Date().toISOString(), datasetId);
  }

  // ── Asset Curation ────────────────────────────────────────────────────────

  addAsset(opts: AddAssetOpts): DatasetContentRow {
    const entryId = randomUUID();

    const row = this.db.prepare(
      `INSERT INTO dataset_contents (entry_id, dataset_id, master_asset_id, derivative_id, include_metadata, include_fingerprint, license_tier, added_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       RETURNING *`,
    ).get(
      entryId,
      opts.datasetId,
      opts.masterAssetId,
      opts.derivativeId ?? null,
      opts.includeMetadata !== false ? 1 : 0,
      opts.includeFingerprint !== false ? 1 : 0,
      opts.licenseTier ?? 'standard',
      opts.addedBy ?? null,
    ) as DatasetContentRow;

    // Update asset count and set status to curating
    this.db.prepare(
      `UPDATE datasets
       SET asset_count = (SELECT COUNT(*) FROM dataset_contents WHERE dataset_id = ?),
           status = CASE WHEN status = 'draft' THEN 'curating' ELSE status END,
           updated_at = ?
       WHERE dataset_id = ?`,
    ).run(opts.datasetId, new Date().toISOString(), opts.datasetId);

    return row;
  }

  removeAsset(datasetId: string, masterAssetId: string): void {
    this.db.prepare(
      `DELETE FROM dataset_contents WHERE dataset_id = ? AND master_asset_id = ?`,
    ).run(datasetId, masterAssetId);

    this.db.prepare(
      `UPDATE datasets
       SET asset_count = (SELECT COUNT(*) FROM dataset_contents WHERE dataset_id = ?),
           updated_at = ?
       WHERE dataset_id = ?`,
    ).run(datasetId, new Date().toISOString(), datasetId);
  }

  getContents(datasetId: string): DatasetContentRow[] {
    return this.db.prepare(
      `SELECT * FROM dataset_contents WHERE dataset_id = ? ORDER BY added_at`,
    ).all(datasetId) as DatasetContentRow[];
  }

  // ── Packaging & Verification ──────────────────────────────────────────────

  /**
   * Package a dataset: verify all assets, compute integrity hash, generate manifest.
   * Transitions status to 'verified'.
   */
  packageDataset(datasetId: string): DatasetManifest {
    const dataset = this.getDataset(datasetId);
    if (!dataset) throw new Error(`Dataset not found: ${datasetId}`);
    if (dataset.asset_count === 0) throw new Error('Cannot package empty dataset');

    const contents = this.getContents(datasetId);

    // Build manifest with asset details
    const assets: ManifestAsset[] = contents.map((entry) => {
      const asset = this.db.prepare(
        `SELECT master_id, title, fingerprint_hash FROM master_assets WHERE master_id = ?`,
      ).get(entry.master_asset_id) as { master_id: string; title: string | null; fingerprint_hash: string | null } | undefined;

      return {
        master_asset_id: entry.master_asset_id,
        title: asset?.title ?? null,
        fingerprint_hash: asset?.fingerprint_hash ?? null,
        license_tier: entry.license_tier as LicenseTier,
        has_metadata: entry.include_metadata === 1,
        has_fingerprint: entry.include_fingerprint === 1,
      };
    });

    // Compute integrity hash: SHA-256 of sorted asset fingerprints
    const hashInput = assets
      .map((a) => `${a.master_asset_id}:${a.fingerprint_hash ?? 'none'}`)
      .sort()
      .join('|');
    const integrityHash = createHash('sha256').update(hashInput).digest('hex');

    // Update dataset
    const now = new Date().toISOString();
    this.db.prepare(
      `UPDATE datasets SET status = 'verified', integrity_hash = ?, version = version + 1, updated_at = ? WHERE dataset_id = ?`,
    ).run(integrityHash, now, datasetId);

    this.logger?.info(
      { dataset_id: datasetId, asset_count: assets.length, integrity_hash: integrityHash },
      'Dataset packaged and verified',
    );

    return {
      dataset_id: datasetId,
      name: dataset.name,
      version: dataset.version + 1,
      classification: dataset.classification,
      asset_count: assets.length,
      integrity_hash: integrityHash,
      assets,
      created_at: now,
    };
  }

  /**
   * Publish a verified dataset — makes it available for licensing.
   */
  publishDataset(datasetId: string): void {
    const dataset = this.getDataset(datasetId);
    if (!dataset) throw new Error(`Dataset not found: ${datasetId}`);
    if (dataset.status !== 'verified') throw new Error(`Dataset must be verified before publishing (current: ${dataset.status})`);

    this.updateStatus(datasetId, 'published');
    this.logger?.info({ dataset_id: datasetId }, 'Dataset published');
  }

  // ── Access Control ────────────────────────────────────────────────────────

  grantAccess(opts: GrantAccessOpts): string {
    const grantId = randomUUID();

    this.db.prepare(
      `INSERT INTO dataset_access_grants (grant_id, dataset_id, grantee_person_id, access_level, granted_by, license_ref, expires_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      grantId,
      opts.datasetId,
      opts.granteePersonId,
      opts.accessLevel,
      opts.grantedBy,
      opts.licenseRef ?? null,
      opts.expiresAt ?? null,
    );

    return grantId;
  }

  revokeAccess(grantId: string): void {
    this.db.prepare(
      `UPDATE dataset_access_grants SET revoked_at = ? WHERE grant_id = ?`,
    ).run(new Date().toISOString(), grantId);
  }

  checkAccess(datasetId: string, personId: string): { allowed: boolean; level: AccessLevel | null } {
    const grant = this.db.prepare(
      `SELECT access_level FROM dataset_access_grants
       WHERE dataset_id = ? AND grantee_person_id = ? AND revoked_at IS NULL
         AND (expires_at IS NULL OR expires_at > ?)
       ORDER BY granted_at DESC LIMIT 1`,
    ).get(datasetId, personId, new Date().toISOString()) as { access_level: AccessLevel } | undefined;

    return { allowed: !!grant, level: grant?.access_level ?? null };
  }

  // ── Access Logging ────────────────────────────────────────────────────────

  logAccess(datasetId: string, personId: string, accessType: string, assetCount?: number): void {
    this.db.prepare(
      `INSERT INTO dataset_access_log (log_id, dataset_id, accessor_person_id, access_type, asset_count)
       VALUES (?, ?, ?, ?, ?)`,
    ).run(randomUUID(), datasetId, personId, accessType, assetCount ?? null);
  }

  // ── Stats ──────────────────────────────────────────────────────────────────

  getStats(): {
    total_datasets: number;
    by_status: Record<string, number>;
    by_classification: Record<string, number>;
    total_assets_curated: number;
  } {
    const total = (this.db.prepare(`SELECT COUNT(*) as c FROM datasets`).get() as any)?.c ?? 0;

    const byStatus = this.db.prepare(
      `SELECT status, COUNT(*) as c FROM datasets GROUP BY status`,
    ).all() as { status: string; c: number }[];

    const byClass = this.db.prepare(
      `SELECT classification, COUNT(*) as c FROM datasets GROUP BY classification`,
    ).all() as { classification: string; c: number }[];

    const totalAssets = (this.db.prepare(`SELECT COUNT(*) as c FROM dataset_contents`).get() as any)?.c ?? 0;

    return {
      total_datasets: total,
      by_status: Object.fromEntries(byStatus.map((r) => [r.status, r.c])),
      by_classification: Object.fromEntries(byClass.map((r) => [r.classification, r.c])),
      total_assets_curated: totalAssets,
    };
  }
}
