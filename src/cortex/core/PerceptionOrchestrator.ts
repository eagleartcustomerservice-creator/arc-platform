import { randomUUID } from 'node:crypto';
import type { Database } from 'better-sqlite3';
import type { VisionAnalysisService } from '../../services/visionAnalysis.js';
import type { EmbeddingGenerationService } from '../../services/embeddingGeneration.js';
import type { QualityScoringService } from '../../services/qualityScoring.js';

/* ────────────────────────── types ────────────────────────── */

export interface PerceptionResult {
  perception_id: string;
  master_id: string;
  vision_analysis_id: string | null;
  embedding_id: string | null;
  quality_score_id: string | null;
  features_json: string;
  analysis_summary: string;
  similar_assets_json: string;
  computed_at: string;
}

export interface SimilarAsset {
  master_id: string;
  similarity: number;
}

export interface ArtworkComparison {
  similarity: number;
  shared_features: string[];
  differing_features: string[];
}

/* ────────────────────────── PerceptionOrchestrator ────────────────────────── */

export class PerceptionOrchestrator {
  constructor(
    private readonly db: Database,
    private readonly visionService: VisionAnalysisService,
    private readonly embeddingService: EmbeddingGenerationService,
    private readonly qualityScoring: QualityScoringService,
  ) {}

  async perceive(masterId: string, imagePath: string): Promise<PerceptionResult> {
    const perceptionId = randomUUID();
    const now = new Date().toISOString();

    // Step 1: Vision analysis
    let visionAnalysisId: string | null = null;
    let visionData: Record<string, unknown> = {};
    try {
      visionAnalysisId = await this.visionService.analyzeImage(masterId, perceptionId, imagePath);
      const analysis = this.visionService.getAnalysis(masterId);
      if (analysis) {
        visionData = {
          style: analysis.style_classification ? JSON.parse(analysis.style_classification) : null,
          subject: analysis.subject_matter ? JSON.parse(analysis.subject_matter) : null,
          medium: analysis.medium_detection ? JSON.parse(analysis.medium_detection) : null,
          palette: analysis.color_palette ? JSON.parse(analysis.color_palette) : null,
          quality_signals: analysis.quality_signals ? JSON.parse(analysis.quality_signals) : null,
        };
      }
    } catch {
      // Vision analysis failed — continue with partial results
    }

    // Step 2: Embedding generation
    let embeddingId: string | null = null;
    try {
      embeddingId = await this.embeddingService.generateEmbedding(masterId, perceptionId, imagePath);
    } catch {
      // Embedding failed — continue
    }

    // Step 3: Quality scoring
    let qualityScoreId: string | null = null;
    let qualityData: Record<string, unknown> = {};
    try {
      if (visionAnalysisId) {
        const qScore = this.qualityScoring.scoreFromVisionAnalysis(
          masterId, visionAnalysisId, null, 'cortex-perception',
        );
        qualityScoreId = qScore.score_id;
        qualityData = {
          quality_score: qScore.quality_score,
          tier: this.qualityScoring.getTierForScore(qScore.quality_score),
        };
      }
    } catch {
      // Quality scoring failed — continue
    }

    // Step 4: Fingerprint data
    let fingerprintData: Record<string, unknown> = {};
    try {
      const fp = this.db.prepare(`
        SELECT * FROM perceptual_hashes WHERE master_id = ? ORDER BY created_at DESC LIMIT 1
      `).get(masterId) as Record<string, unknown> | undefined;
      if (fp) fingerprintData = { hash_type: fp.hash_type, hash_value: fp.hash_value };
    } catch {
      // Fingerprint missing
    }

    // Step 5: Assemble features
    const features = { vision: visionData, quality: qualityData, fingerprint: fingerprintData };

    // Step 6: Build summary
    const summaryParts: string[] = [];
    if (visionData.style) summaryParts.push(`Style: ${JSON.stringify(visionData.style)}`);
    if (visionData.medium) summaryParts.push(`Medium: ${JSON.stringify(visionData.medium)}`);
    if (qualityData.tier) summaryParts.push(`Quality: ${qualityData.tier}`);
    const analysisSummary = summaryParts.join('. ') || 'Partial analysis completed.';

    // Step 7: Find similar assets
    const similar = this.findSimilar(masterId, 5);

    // Step 8: Persist
    const result: PerceptionResult = {
      perception_id: perceptionId,
      master_id: masterId,
      vision_analysis_id: visionAnalysisId,
      embedding_id: embeddingId,
      quality_score_id: qualityScoreId,
      features_json: JSON.stringify(features),
      analysis_summary: analysisSummary,
      similar_assets_json: JSON.stringify(similar),
      computed_at: now,
    };

    this.db.prepare(`
      INSERT INTO cortex_perception_results
        (perception_id, master_id, vision_analysis_id, embedding_id, quality_score_id,
         features_json, analysis_summary, similar_assets_json, computed_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      result.perception_id, result.master_id, result.vision_analysis_id,
      result.embedding_id, result.quality_score_id, result.features_json,
      result.analysis_summary, result.similar_assets_json, result.computed_at,
    );

    return result;
  }

  getFeatures(masterId: string): PerceptionResult | null {
    return (this.db.prepare(`
      SELECT * FROM cortex_perception_results
      WHERE master_id = ? ORDER BY computed_at DESC LIMIT 1
    `).get(masterId) as PerceptionResult | undefined) ?? null;
  }

  findSimilar(masterId: string, limit: number = 10): SimilarAsset[] {
    // Use perceptual hash hamming distance for similarity
    const sourceHash = this.db.prepare(`
      SELECT hash_value FROM perceptual_hashes WHERE master_id = ? LIMIT 1
    `).get(masterId) as { hash_value: string } | undefined;

    if (!sourceHash) return [];

    const candidates = this.db.prepare(`
      SELECT master_id, hash_value FROM perceptual_hashes
      WHERE master_id != ? LIMIT 200
    `).all(masterId) as Array<{ master_id: string; hash_value: string }>;

    const results: SimilarAsset[] = [];
    for (const c of candidates) {
      const similarity = this.computeHashSimilarity(sourceHash.hash_value, c.hash_value);
      if (similarity > 0.3) {
        results.push({ master_id: c.master_id, similarity });
      }
    }

    results.sort((a, b) => b.similarity - a.similarity);
    return results.slice(0, limit);
  }

  compareArtworks(masterIdA: string, masterIdB: string): ArtworkComparison {
    const featA = this.getFeatures(masterIdA);
    const featB = this.getFeatures(masterIdB);

    if (!featA || !featB) return { similarity: 0, shared_features: [], differing_features: [] };

    let parsedA: Record<string, unknown> = {};
    let parsedB: Record<string, unknown> = {};
    try { parsedA = JSON.parse(featA.features_json); } catch { /* empty */ }
    try { parsedB = JSON.parse(featB.features_json); } catch { /* empty */ }

    const keysA = Object.keys(parsedA);
    const keysB = Object.keys(parsedB);
    const allKeys = new Set([...keysA, ...keysB]);
    const shared: string[] = [];
    const differing: string[] = [];

    for (const key of allKeys) {
      if (JSON.stringify(parsedA[key]) === JSON.stringify(parsedB[key])) {
        shared.push(key);
      } else {
        differing.push(key);
      }
    }

    // Similarity from perceptual hashes
    const hashA = this.db.prepare(`SELECT hash_value FROM perceptual_hashes WHERE master_id = ? LIMIT 1`).get(masterIdA) as { hash_value: string } | undefined;
    const hashB = this.db.prepare(`SELECT hash_value FROM perceptual_hashes WHERE master_id = ? LIMIT 1`).get(masterIdB) as { hash_value: string } | undefined;
    const similarity = (hashA && hashB) ? this.computeHashSimilarity(hashA.hash_value, hashB.hash_value) : 0;

    return { similarity, shared_features: shared, differing_features: differing };
  }

  private computeHashSimilarity(hashA: string, hashB: string): number {
    if (hashA.length !== hashB.length || hashA.length === 0) return 0;
    let matching = 0;
    for (let i = 0; i < hashA.length; i++) {
      if (hashA[i] === hashB[i]) matching++;
    }
    return matching / hashA.length;
  }
}
