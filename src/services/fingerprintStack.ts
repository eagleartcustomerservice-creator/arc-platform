/**
 * FingerprintStackService — Multi-Layer Fingerprint Registration & Matching
 *
 * Composes over the existing FingerprintService to add a 5-layer forgery-resistant
 * signature stack: pixel_hash, spectral_signature, texture_topology, ai_embedding, composite.
 *
 * Each layer can have multiple models (e.g. different embedding models), stored in
 * `fingerprint_layers`. The composite_sig on `asset_fingerprints` is a SHA-256
 * digest of all layer hashes concatenated.
 */

import { createHash } from 'node:crypto';
import {
  FingerprintService,
  hammingDistanceHex,
  hammingToSimilarity,
} from './fingerprintService.js';

// ── Types ────────────────────────────────────────────────────────────────────

export interface FingerprintLayerRow {
  layer_id: string;
  fingerprint_id: string;
  layer_type: LayerType;
  model_name: string | null;
  model_version: string | null;
  hash_value: string | null;
  vector_json: string | null;
  vector_dim: number | null;
  confidence: number | null;
  metadata_json: string;
  created_at: string;
}

export type LayerType =
  | 'pixel_hash'
  | 'spectral_signature'
  | 'texture_topology'
  | 'ai_embedding'
  | 'composite';

export interface RegisterLayerOpts {
  fingerprintId: string;
  layerType: LayerType;
  modelName?: string;
  modelVersion?: string;
  hashValue?: string;
  vector?: number[];
  confidence?: number;
  metadata?: Record<string, unknown>;
}

export interface QueryLayer {
  layerType: LayerType;
  hashValue?: string;
  vector?: number[];
  hashBits?: number;
}

export interface MultiLayerMatchResult {
  fingerprint_id: string;
  master_asset_id: string;
  overall_similarity: number;
  layer_scores: Record<string, number>;
  confidence_tier: 'exact' | 'high' | 'medium' | 'low';
}

const DEFAULT_WEIGHTS: Record<LayerType, number> = {
  pixel_hash: 0.30,
  spectral_signature: 0.20,
  texture_topology: 0.15,
  ai_embedding: 0.25,
  composite: 0.10,
};

// ── Helpers ──────────────────────────────────────────────────────────────────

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

function similarityToTier(score: number): MultiLayerMatchResult['confidence_tier'] {
  if (score >= 0.98) return 'exact';
  if (score >= 0.90) return 'high';
  if (score >= 0.75) return 'medium';
  return 'low';
}

// ── Service ──────────────────────────────────────────────────────────────────

export class FingerprintStackService {
  constructor(
    private db: any,
    private fingerprintService: FingerprintService,
    private logger?: any,
  ) {}

  // ── Layer Registration ────────────────────────────────────────────────────

  registerLayer(opts: RegisterLayerOpts): FingerprintLayerRow {
    const vectorJson = opts.vector ? JSON.stringify(opts.vector) : null;
    const vectorDim = opts.vector ? opts.vector.length : null;
    const metadataJson = opts.metadata ? JSON.stringify(opts.metadata) : '{}';

    const row: FingerprintLayerRow = this.db
      .prepare(
        `INSERT INTO fingerprint_layers
           (fingerprint_id, layer_type, model_name, model_version,
            hash_value, vector_json, vector_dim, confidence, metadata_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(fingerprint_id, layer_type, model_name) DO UPDATE SET
           model_version = excluded.model_version,
           hash_value = excluded.hash_value,
           vector_json = excluded.vector_json,
           vector_dim = excluded.vector_dim,
           confidence = excluded.confidence,
           metadata_json = excluded.metadata_json,
           created_at = datetime('now')
         RETURNING *`,
      )
      .get(
        opts.fingerprintId,
        opts.layerType,
        opts.modelName ?? null,
        opts.modelVersion ?? null,
        opts.hashValue ?? null,
        vectorJson,
        vectorDim,
        opts.confidence ?? null,
        metadataJson,
      );

    if (!row) throw new Error('Failed to register fingerprint layer');

    this.logger?.info(
      { fingerprint_id: opts.fingerprintId, layer_type: opts.layerType },
      'Fingerprint layer registered',
    );
    return row;
  }

  // ── Layer Retrieval ───────────────────────────────────────────────────────

  getLayers(fingerprintId: string): FingerprintLayerRow[] {
    return this.db
      .prepare(`SELECT * FROM fingerprint_layers WHERE fingerprint_id = ? ORDER BY layer_type, model_name`)
      .all(fingerprintId);
  }

  // ── Composite Signature ───────────────────────────────────────────────────

  computeCompositeSig(fingerprintId: string): string {
    const layers: FingerprintLayerRow[] = this.getLayers(fingerprintId);
    const sortedHashes = layers
      .filter((l) => l.hash_value)
      .sort((a, b) => `${a.layer_type}:${a.model_name}`.localeCompare(`${b.layer_type}:${b.model_name}`))
      .map((l) => l.hash_value!);

    // Also include the base phash from asset_fingerprints
    const fp: any = this.fingerprintService.getById(fingerprintId);
    if (fp?.phash) sortedHashes.unshift(fp.phash);

    const concatenated = sortedHashes.join(':');
    const sig = createHash('sha256').update(concatenated).digest('hex');

    this.db
      .prepare(`UPDATE asset_fingerprints SET composite_sig = ? WHERE fingerprint_id = ?`)
      .run(sig, fingerprintId);

    this.logger?.info({ fingerprint_id: fingerprintId }, 'Composite signature computed');
    return sig;
  }

  // ── Spectral / Texture Hash Updates ───────────────────────────────────────

  updateSpectralHash(fingerprintId: string, hash: string): void {
    this.db
      .prepare(`UPDATE asset_fingerprints SET spectral_hash = ? WHERE fingerprint_id = ?`)
      .run(hash, fingerprintId);

    this.registerLayer({
      fingerprintId,
      layerType: 'spectral_signature',
      modelName: 'default',
      hashValue: hash,
    });
  }

  updateTextureHash(fingerprintId: string, hash: string): void {
    this.db
      .prepare(`UPDATE asset_fingerprints SET texture_hash = ? WHERE fingerprint_id = ?`)
      .run(hash, fingerprintId);

    this.registerLayer({
      fingerprintId,
      layerType: 'texture_topology',
      modelName: 'default',
      hashValue: hash,
    });
  }

  // ── Multi-Layer Matching ──────────────────────────────────────────────────

  matchMultiLayer(
    queryLayers: QueryLayer[],
    opts?: {
      threshold?: number;
      limit?: number;
      weights?: Partial<Record<LayerType, number>>;
    },
  ): MultiLayerMatchResult[] {
    const threshold = opts?.threshold ?? 0.70;
    const limit = opts?.limit ?? 20;

    // Merge weights with defaults, then normalize to available query layer types
    const queryTypes = new Set(queryLayers.map((l) => l.layerType));
    const rawWeights = { ...DEFAULT_WEIGHTS, ...(opts?.weights ?? {}) };
    const activeWeights: Record<string, number> = {};
    let weightSum = 0;
    for (const t of queryTypes) {
      activeWeights[t] = rawWeights[t] ?? 0;
      weightSum += activeWeights[t];
    }
    // Normalize
    if (weightSum > 0) {
      for (const t of Object.keys(activeWeights)) {
        activeWeights[t] /= weightSum;
      }
    }

    // Load all fingerprints
    const allFps: any[] = this.db
      .prepare(`SELECT fingerprint_id, master_asset_id, phash, phash_bits FROM asset_fingerprints`)
      .all();

    // Load all layers grouped by fingerprint_id
    const allLayers: FingerprintLayerRow[] = this.db
      .prepare(`SELECT * FROM fingerprint_layers`)
      .all();
    const layerMap = new Map<string, FingerprintLayerRow[]>();
    for (const l of allLayers) {
      const arr = layerMap.get(l.fingerprint_id) ?? [];
      arr.push(l);
      layerMap.set(l.fingerprint_id, arr);
    }

    const results: MultiLayerMatchResult[] = [];

    for (const fp of allFps) {
      const fpLayers = layerMap.get(fp.fingerprint_id) ?? [];
      const layerScores: Record<string, number> = {};
      let totalScore = 0;

      for (const ql of queryLayers) {
        let bestScore = 0;

        if (ql.layerType === 'pixel_hash' && ql.hashValue && fp.phash) {
          // Use base phash from asset_fingerprints
          const bits = ql.hashBits ?? fp.phash_bits ?? 64;
          const dist = hammingDistanceHex(ql.hashValue, fp.phash);
          bestScore = hammingToSimilarity(dist, bits);
        }

        // Check fingerprint_layers for this type
        const matching = fpLayers.filter((l) => l.layer_type === ql.layerType);
        for (const ml of matching) {
          if (ql.hashValue && ml.hash_value) {
            const bits = ql.hashBits ?? (ql.hashValue.length * 4);
            if (ql.hashValue.length === ml.hash_value.length) {
              const dist = hammingDistanceHex(ql.hashValue, ml.hash_value);
              const sim = hammingToSimilarity(dist, bits);
              bestScore = Math.max(bestScore, sim);
            }
          }
          if (ql.vector && ml.vector_json) {
            try {
              const stored = JSON.parse(ml.vector_json) as number[];
              const sim = cosineSimilarity(ql.vector, stored);
              bestScore = Math.max(bestScore, sim);
            } catch { /* skip malformed vectors */ }
          }
        }

        layerScores[ql.layerType] = Math.round(bestScore * 10000) / 10000;
        totalScore += bestScore * (activeWeights[ql.layerType] ?? 0);
      }

      const overall = Math.round(totalScore * 10000) / 10000;
      if (overall >= threshold) {
        results.push({
          fingerprint_id: fp.fingerprint_id,
          master_asset_id: fp.master_asset_id,
          overall_similarity: overall,
          layer_scores: layerScores,
          confidence_tier: similarityToTier(overall),
        });
      }
    }

    results.sort((a, b) => b.overall_similarity - a.overall_similarity);
    return results.slice(0, limit);
  }

  // ── Full Stack Retrieval ──────────────────────────────────────────────────

  getFullStack(masterAssetId: string): { fingerprint: any; layers: FingerprintLayerRow[] } | null {
    const fp = this.fingerprintService.getByMasterAsset(masterAssetId);
    if (!fp) return null;
    const layers = this.getLayers(fp.fingerprint_id);
    return { fingerprint: fp, layers };
  }

  // ── Stats ─────────────────────────────────────────────────────────────────

  getStats(): { total_layers: number; by_type: Record<string, number> } {
    const total: any = this.db
      .prepare(`SELECT COUNT(*) as c FROM fingerprint_layers`)
      .get();

    const byType: any[] = this.db
      .prepare(`SELECT layer_type, COUNT(*) as c FROM fingerprint_layers GROUP BY layer_type`)
      .all();

    const byTypeMap: Record<string, number> = {};
    for (const row of byType) {
      byTypeMap[row.layer_type] = row.c;
    }

    return { total_layers: total?.c ?? 0, by_type: byTypeMap };
  }
}
