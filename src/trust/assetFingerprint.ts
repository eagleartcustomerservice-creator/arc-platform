/**
 * Arc Data Trust Layer — Composite Asset Fingerprint
 *
 * Every asset receives a unique identity signature composed of:
 *   - Binary hash (SHA-256 of raw file bytes)
 *   - Perceptual hash (phash — survives compression, resizing, format conversion)
 *   - Visual feature vector (embedding for content similarity search)
 *
 * These three signals form a composite fingerprint that can detect:
 *   - Exact duplicates (binary hash match)
 *   - Modified copies (perceptual hash Hamming distance)
 *   - Visually similar works (feature vector cosine similarity)
 *
 * Process chain:
 *   File Data → SHA Hash → Perceptual Hash → Feature Vector → Composite Fingerprint
 *
 * Composes over the existing fingerprintService.ts for phash operations
 * and adds the composite fingerprint concept.
 */

import { createHash, randomUUID } from 'node:crypto';
import type { Database } from 'better-sqlite3';

// ── Types ──

export interface CompositeFingerprint {
  fingerprint_id: string;
  master_asset_id: string;
  /** SHA-256 of raw file bytes */
  binary_hash: string;
  /** Perceptual hash (64-bit or 256-bit hex) */
  visual_hash: string;
  visual_hash_bits: number;
  /** Difference hash for secondary confirmation */
  dhash: string | null;
  /** Visual feature vector (for ANN similarity search) */
  feature_vector: number[] | null;
  feature_model: string | null;
  /** Composite fingerprint = SHA-256(binary_hash || visual_hash || feature_vector_hash) */
  composite_hash: string;
  /** File metadata captured at fingerprint time */
  file_size_bytes: number;
  mime_type: string;
  color_space: string | null;
  dimensions: { width: number; height: number } | null;
  created_at: string;
}

export interface FingerprintInput {
  master_asset_id: string;
  file_buffer: Buffer;
  mime_type: string;
  /** Pre-computed perceptual hash (from external phash service) */
  phash: string;
  phash_bits?: number;
  dhash?: string;
  /** Feature embedding from ML model */
  feature_vector?: number[];
  feature_model?: string;
  /** Image metadata */
  color_space?: string;
  width?: number;
  height?: number;
}

export interface SimilarityMatch {
  master_asset_id: string;
  fingerprint_id: string;
  binary_match: boolean;
  visual_similarity: number;
  vector_similarity: number | null;
  composite_similarity: number;
  confidence: 'exact_duplicate' | 'near_duplicate' | 'visually_similar' | 'unrelated';
}

// ── DDL ──

const COMPOSITE_FINGERPRINT_DDL = `
  CREATE TABLE IF NOT EXISTS arc_composite_fingerprints (
    fingerprint_id TEXT PRIMARY KEY,
    master_asset_id TEXT NOT NULL UNIQUE,
    binary_hash TEXT NOT NULL,
    visual_hash TEXT NOT NULL,
    visual_hash_bits INTEGER NOT NULL DEFAULT 64,
    dhash TEXT,
    feature_vector_json TEXT,
    feature_model TEXT,
    composite_hash TEXT NOT NULL,
    file_size_bytes INTEGER NOT NULL DEFAULT 0,
    mime_type TEXT NOT NULL DEFAULT 'application/octet-stream',
    color_space TEXT,
    width INTEGER,
    height INTEGER,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX IF NOT EXISTS idx_acf_binary ON arc_composite_fingerprints (binary_hash);
  CREATE INDEX IF NOT EXISTS idx_acf_visual ON arc_composite_fingerprints (visual_hash);
  CREATE INDEX IF NOT EXISTS idx_acf_composite ON arc_composite_fingerprints (composite_hash);
`;

// ── Fingerprint Service ──

export class AssetFingerprintService {
  constructor(private readonly db: Database) {
    this.ensureTable();
  }

  private ensureTable(): void {
    this.db.exec(COMPOSITE_FINGERPRINT_DDL);
  }

  /**
   * Generate and store a composite fingerprint for an asset.
   */
  fingerprint(input: FingerprintInput): CompositeFingerprint {
    // Check for existing fingerprint
    const existing = this.getByAssetId(input.master_asset_id);
    if (existing) return existing;

    const fingerprintId = `cfp_${randomUUID()}`;

    // 1. Binary hash (SHA-256 of raw file bytes)
    const binaryHash = createHash('sha256').update(input.file_buffer).digest('hex');

    // 2. Visual hash (perceptual hash — provided by caller)
    const visualHash = input.phash;
    const visualHashBits = input.phash_bits ?? 64;

    // 3. Feature vector hash (for composite)
    const featureVectorHash = input.feature_vector
      ? createHash('sha256').update(JSON.stringify(input.feature_vector)).digest('hex')
      : '0'.repeat(64);

    // 4. Composite fingerprint = SHA-256(binary_hash || visual_hash || feature_vector_hash)
    const compositeHash = createHash('sha256')
      .update(binaryHash + visualHash + featureVectorHash)
      .digest('hex');

    const now = new Date().toISOString();

    this.db.prepare(`
      INSERT INTO arc_composite_fingerprints
        (fingerprint_id, master_asset_id, binary_hash, visual_hash, visual_hash_bits,
         dhash, feature_vector_json, feature_model, composite_hash,
         file_size_bytes, mime_type, color_space, width, height, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      fingerprintId, input.master_asset_id,
      binaryHash, visualHash, visualHashBits,
      input.dhash ?? null,
      input.feature_vector ? JSON.stringify(input.feature_vector) : null,
      input.feature_model ?? null,
      compositeHash,
      input.file_buffer.length, input.mime_type,
      input.color_space ?? null,
      input.width ?? null, input.height ?? null,
      now,
    );

    return {
      fingerprint_id: fingerprintId,
      master_asset_id: input.master_asset_id,
      binary_hash: binaryHash,
      visual_hash: visualHash,
      visual_hash_bits: visualHashBits,
      dhash: input.dhash ?? null,
      feature_vector: input.feature_vector ?? null,
      feature_model: input.feature_model ?? null,
      composite_hash: compositeHash,
      file_size_bytes: input.file_buffer.length,
      mime_type: input.mime_type,
      color_space: input.color_space ?? null,
      dimensions: input.width && input.height ? { width: input.width, height: input.height } : null,
      created_at: now,
    };
  }

  /**
   * Find similar assets using composite fingerprint matching.
   *
   * Checks: 1) exact binary match  2) perceptual hash Hamming distance  3) feature vector cosine
   */
  findSimilar(
    binaryHash: string,
    visualHash: string,
    featureVector?: number[],
    opts?: { limit?: number; minSimilarity?: number },
  ): SimilarityMatch[] {
    const limit = opts?.limit ?? 20;
    const minSim = opts?.minSimilarity ?? 0.5;

    const candidates = this.db.prepare(`
      SELECT * FROM arc_composite_fingerprints
      ORDER BY created_at DESC
      LIMIT ?
    `).all(limit * 5) as Record<string, unknown>[];

    const matches: SimilarityMatch[] = [];

    for (const row of candidates) {
      const bMatch = String(row.binary_hash) === binaryHash;
      const vSim = hammingToSimilarity(
        hammingDistanceHex(visualHash, String(row.visual_hash)),
        Number(row.visual_hash_bits) || 64,
      );

      let vectorSim: number | null = null;
      if (featureVector && row.feature_vector_json) {
        try {
          const stored = JSON.parse(String(row.feature_vector_json)) as number[];
          vectorSim = cosineSimilarity(featureVector, stored);
        } catch { /* skip */ }
      }

      // Composite similarity: weighted average
      const compositeSim = bMatch ? 1.0
        : vectorSim != null
          ? vSim * 0.6 + vectorSim * 0.4
          : vSim;

      if (compositeSim < minSim) continue;

      const confidence: SimilarityMatch['confidence'] =
        bMatch ? 'exact_duplicate'
        : compositeSim >= 0.95 ? 'near_duplicate'
        : compositeSim >= 0.75 ? 'visually_similar'
        : 'unrelated';

      matches.push({
        master_asset_id: String(row.master_asset_id),
        fingerprint_id: String(row.fingerprint_id),
        binary_match: bMatch,
        visual_similarity: Math.round(vSim * 1000) / 1000,
        vector_similarity: vectorSim != null ? Math.round(vectorSim * 1000) / 1000 : null,
        composite_similarity: Math.round(compositeSim * 1000) / 1000,
        confidence,
      });
    }

    return matches
      .sort((a, b) => b.composite_similarity - a.composite_similarity)
      .slice(0, limit);
  }

  /**
   * Check if an exact binary duplicate exists.
   */
  checkDuplicate(binaryHash: string): { duplicate: boolean; existing_asset_id: string | null } {
    const row = this.db.prepare(
      'SELECT master_asset_id FROM arc_composite_fingerprints WHERE binary_hash = ?',
    ).get(binaryHash) as { master_asset_id: string } | undefined;

    return {
      duplicate: !!row,
      existing_asset_id: row?.master_asset_id ?? null,
    };
  }

  /**
   * Get fingerprint by asset ID.
   */
  getByAssetId(masterAssetId: string): CompositeFingerprint | null {
    const row = this.db.prepare(
      'SELECT * FROM arc_composite_fingerprints WHERE master_asset_id = ?',
    ).get(masterAssetId) as Record<string, unknown> | undefined;
    return row ? this.hydrate(row) : null;
  }

  /**
   * Get fingerprint by composite hash.
   */
  getByCompositeHash(compositeHash: string): CompositeFingerprint | null {
    const row = this.db.prepare(
      'SELECT * FROM arc_composite_fingerprints WHERE composite_hash = ?',
    ).get(compositeHash) as Record<string, unknown> | undefined;
    return row ? this.hydrate(row) : null;
  }

  // ── Internals ──

  private hydrate(row: Record<string, unknown>): CompositeFingerprint {
    let featureVector: number[] | null = null;
    try {
      if (row.feature_vector_json) {
        featureVector = JSON.parse(String(row.feature_vector_json));
      }
    } catch { /* skip */ }

    return {
      fingerprint_id: String(row.fingerprint_id),
      master_asset_id: String(row.master_asset_id),
      binary_hash: String(row.binary_hash),
      visual_hash: String(row.visual_hash),
      visual_hash_bits: Number(row.visual_hash_bits) || 64,
      dhash: row.dhash ? String(row.dhash) : null,
      feature_vector: featureVector,
      feature_model: row.feature_model ? String(row.feature_model) : null,
      composite_hash: String(row.composite_hash),
      file_size_bytes: Number(row.file_size_bytes) || 0,
      mime_type: String(row.mime_type),
      color_space: row.color_space ? String(row.color_space) : null,
      dimensions: row.width && row.height
        ? { width: Number(row.width), height: Number(row.height) }
        : null,
      created_at: String(row.created_at),
    };
  }
}

// ── Math utilities ──

function hammingDistanceHex(a: string, b: string): number {
  if (a.length !== b.length) return Infinity;
  let distance = 0;
  for (let i = 0; i < a.length; i++) {
    const xor = parseInt(a[i], 16) ^ parseInt(b[i], 16);
    distance += (xor & 1) + ((xor >> 1) & 1) + ((xor >> 2) & 1) + ((xor >> 3) & 1);
  }
  return distance;
}

function hammingToSimilarity(distance: number, bits: number): number {
  if (!isFinite(distance) || bits <= 0) return 0;
  return Math.max(0, 1 - distance / bits);
}

function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length || a.length === 0) return 0;
  let dot = 0, normA = 0, normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom === 0 ? 0 : dot / denom;
}
