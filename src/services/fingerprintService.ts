/**
 * Fingerprint Service — v1
 *
 * Manages asset_fingerprints table for the public fingerprint-match endpoint.
 * Provides phash-based Hamming distance similarity search.
 *
 * Distinct from fraudDetection.ts (which uses perceptual_hashes for duplicate detection).
 * This service is passport-verification focused: "is this image the same work?"
 *
 * v1 algorithm:
 *   - phash (perceptual hash): 64-bit or 256-bit hex, Hamming distance over hex nibbles
 *   - dhash (optional): difference hash for secondary confirmation
 *   - embed_vector: placeholder (no ANN index in v1 — full scan)
 *
 * Emits fingerprint.created domain events via the existing events table when available.
 */

import { computeObjectHash } from './passportHasher.js';

export interface FingerprintRow {
  fingerprint_id: string;
  master_asset_id: string;
  phash: string;
  phash_bits: number;
  dhash: string | null;
  keypoint_sig: string | null;
  embed_model: string | null;
  embed_vector_id: string | null;
  created_at: string;
}

export interface FingerprintMatchResult {
  master_asset_id: string;
  fingerprint_id: string;
  similarity_score: number;  // 0-1, higher = more similar
  hamming_distance: number;
  passport_id: string | null;
  passport_status: string | null;
  confidence_tier: 'exact' | 'high' | 'medium' | 'low';
}

export interface RegisterFingerprintOpts {
  masterAssetId: string;
  phash: string;
  phashBits?: number;
  dhash?: string;
  keypointSig?: Record<string, unknown>;
  embedModel?: string;
  embedVector?: number[];
}

// ── Hamming Distance ──────────────────────────────────────────────────────────

/**
 * Compute bit-level Hamming distance between two hex strings.
 * Both strings must be same length. Returns Infinity if lengths differ.
 */
export function hammingDistanceHex(a: string, b: string): number {
  if (a.length !== b.length) return Infinity;
  let distance = 0;
  for (let i = 0; i < a.length; i++) {
    const xor = parseInt(a[i], 16) ^ parseInt(b[i], 16);
    // Count set bits in 4-bit nibble
    distance += (xor & 1) + ((xor >> 1) & 1) + ((xor >> 2) & 1) + ((xor >> 3) & 1);
  }
  return distance;
}

/**
 * Convert Hamming distance + bit count to a 0-1 similarity score.
 */
export function hammingToSimilarity(distance: number, bits: number): number {
  if (!isFinite(distance) || bits <= 0) return 0;
  return Math.max(0, 1 - distance / bits);
}

/**
 * Map similarity score to confidence tier.
 */
export function similarityToTier(score: number): FingerprintMatchResult['confidence_tier'] {
  if (score >= 0.98) return 'exact';
  if (score >= 0.90) return 'high';
  if (score >= 0.75) return 'medium';
  return 'low';
}

// ── Service ───────────────────────────────────────────────────────────────────

export class FingerprintService {
  constructor(private db: any, private logger?: any) {}

  // ── Registration ────────────────────────────────────────────────────────────

  /**
   * Register a fingerprint for a master asset.
   * One fingerprint per asset (UNIQUE constraint on master_asset_id).
   * Call upsertFingerprint to update.
   */
  registerFingerprint(opts: RegisterFingerprintOpts): FingerprintRow {
    const now = new Date().toISOString();

    // Store embed vector separately if provided
    let embedVectorId: string | null = null;
    if (opts.embedVector && opts.embedVector.length > 0) {
      const vRow: any = this.db
        .prepare(
          `INSERT INTO embed_vectors (dim, vector, created_at)
           VALUES (?, ?, ?)
           RETURNING vector_id`,
        )
        .get(opts.embedVector.length, JSON.stringify(opts.embedVector), now);
      embedVectorId = vRow?.vector_id ?? null;
    }

    const row: FingerprintRow = this.db
      .prepare(
        `INSERT INTO asset_fingerprints
           (master_asset_id, phash, phash_bits, dhash, keypoint_sig, embed_model, embed_vector_id, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         RETURNING *`,
      )
      .get(
        opts.masterAssetId,
        opts.phash,
        opts.phashBits ?? 64,
        opts.dhash ?? null,
        opts.keypointSig ? JSON.stringify(opts.keypointSig) : null,
        opts.embedModel ?? null,
        embedVectorId,
        now,
      );

    if (!row) throw new Error(`Failed to register fingerprint for master_asset_id=${opts.masterAssetId}`);

    this.emitFingerprintCreated(opts.masterAssetId, row.fingerprint_id);
    this.logger?.info({ fingerprint_id: row.fingerprint_id, master_asset_id: opts.masterAssetId }, 'Fingerprint registered');
    return row;
  }

  /**
   * Upsert a fingerprint — update if exists, insert if not.
   */
  upsertFingerprint(opts: RegisterFingerprintOpts): FingerprintRow {
    const existing = this.getByMasterAsset(opts.masterAssetId);
    if (existing) {
      return this.updateFingerprint(existing.fingerprint_id, opts);
    }
    return this.registerFingerprint(opts);
  }

  private updateFingerprint(fingerprintId: string, opts: RegisterFingerprintOpts): FingerprintRow {
    const now = new Date().toISOString();
    this.db
      .prepare(
        `UPDATE asset_fingerprints
         SET phash = ?, phash_bits = ?, dhash = ?, keypoint_sig = ?, embed_model = ?
         WHERE fingerprint_id = ?`,
      )
      .run(
        opts.phash,
        opts.phashBits ?? 64,
        opts.dhash ?? null,
        opts.keypointSig ? JSON.stringify(opts.keypointSig) : null,
        opts.embedModel ?? null,
        fingerprintId,
      );
    return this.db
      .prepare(`SELECT * FROM asset_fingerprints WHERE fingerprint_id = ?`)
      .get(fingerprintId);
  }

  // ── Retrieval ───────────────────────────────────────────────────────────────

  getByMasterAsset(masterAssetId: string): FingerprintRow | null {
    return (
      this.db
        .prepare(`SELECT * FROM asset_fingerprints WHERE master_asset_id = ?`)
        .get(masterAssetId) ?? null
    );
  }

  getById(fingerprintId: string): FingerprintRow | null {
    return (
      this.db
        .prepare(`SELECT * FROM asset_fingerprints WHERE fingerprint_id = ?`)
        .get(fingerprintId) ?? null
    );
  }

  // ── Fingerprint Match ────────────────────────────────────────────────────────

  /**
   * Find candidate matches for a query phash using Hamming distance.
   * Returns up to `limit` results above `threshold` similarity, sorted by similarity descending.
   *
   * v1 implementation: full table scan (acceptable for < 100k rows).
   * For production scale, replace with ANN index (pgvector, FAISS, etc.).
   */
  matchByPhash(
    queryPhash: string,
    opts: {
      threshold?: number;  // default 0.85
      limit?: number;      // default 20
      excludeMasterAssetId?: string;
    } = {},
  ): FingerprintMatchResult[] {
    const threshold = opts.threshold ?? 0.85;
    const limit = opts.limit ?? 20;

    // Load all fingerprints with matching hash length (same phash_bits)
    const queryBits = queryPhash.length * 4;
    const candidates: FingerprintRow[] = this.db
      .prepare(
        `SELECT * FROM asset_fingerprints
         WHERE phash_bits = ?
         ${opts.excludeMasterAssetId ? 'AND master_asset_id != ?' : ''}`,
      )
      .all(...(opts.excludeMasterAssetId ? [queryBits, opts.excludeMasterAssetId] : [queryBits]));

    const results: FingerprintMatchResult[] = candidates
      .map((fp) => {
        const dist = hammingDistanceHex(queryPhash, fp.phash);
        const score = hammingToSimilarity(dist, fp.phash_bits);
        return { fp, dist, score };
      })
      .filter(({ score }) => score >= threshold)
      .sort((a, b) => b.score - a.score)
      .slice(0, limit)
      .map(({ fp, dist, score }) => {
        // Look up passport for this master asset
        const passport: any = this.db
          .prepare(`SELECT passport_id, status FROM passports WHERE master_asset_id = ?`)
          .get(fp.master_asset_id);

        return {
          master_asset_id: fp.master_asset_id,
          fingerprint_id: fp.fingerprint_id,
          similarity_score: Math.round(score * 10000) / 10000,
          hamming_distance: dist,
          passport_id: passport?.passport_id ?? null,
          passport_status: passport?.status ?? null,
          confidence_tier: similarityToTier(score),
        };
      });

    return results;
  }

  /**
   * Compute a deterministic fingerprint hash for a known asset's phash.
   * Used to tie a fingerprint to a passport's integrity block.
   */
  computeFingerprintHash(masterAssetId: string): string | null {
    const fp = this.getByMasterAsset(masterAssetId);
    if (!fp) return null;
    return computeObjectHash({
      master_asset_id: fp.master_asset_id,
      phash: fp.phash,
      phash_bits: fp.phash_bits,
    });
  }

  // ── Stats ────────────────────────────────────────────────────────────────────

  getStats(): { total_fingerprints: number; with_dhash: number; with_embed: number } {
    const total: any = this.db
      .prepare(`SELECT COUNT(*) as c FROM asset_fingerprints`)
      .get();
    const withDhash: any = this.db
      .prepare(`SELECT COUNT(*) as c FROM asset_fingerprints WHERE dhash IS NOT NULL`)
      .get();
    const withEmbed: any = this.db
      .prepare(`SELECT COUNT(*) as c FROM asset_fingerprints WHERE embed_vector_id IS NOT NULL`)
      .get();

    return {
      total_fingerprints: total?.c ?? 0,
      with_dhash: withDhash?.c ?? 0,
      with_embed: withEmbed?.c ?? 0,
    };
  }

  // ── Domain Events ─────────────────────────────────────────────────────────────

  private emitFingerprintCreated(masterAssetId: string, fingerprintId: string): void {
    try {
      this.db
        .prepare(
          `INSERT OR IGNORE INTO events
             (type, entity_type, entity_id, payload_json, created_at, actor_id, idempotency_key)
           VALUES ('fingerprint.created', 'asset_fingerprint', ?, ?, ?, 'system',
                   ?)`,
        )
        .run(
          fingerprintId,
          JSON.stringify({ master_asset_id: masterAssetId, fingerprint_id: fingerprintId }),
          new Date().toISOString(),
          computeObjectHash({ fingerprint_id: fingerprintId, event: 'fingerprint.created' }),
        );
    } catch { /* non-fatal — events table may not exist in all test environments */ }
  }
}
