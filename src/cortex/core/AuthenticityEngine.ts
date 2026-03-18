import { randomUUID } from 'node:crypto';
import type { Database } from 'better-sqlite3';

/* ────────────────────────── types ────────────────────────── */

export interface AIxScore {
  score_id: string;
  master_id: string;
  aix_score: number;
  vision_match: number;
  provenance_depth: number;
  material_analysis: number;
  forensic_verdict: number;
  quality_tier: number;
  component_scores_json: string;
  model_version: string;
  computed_at: string;
}

export interface ScoreComparison {
  delta: number;
  stronger_in: string[];
  weaker_in: string[];
}

/* ────────────────────────── weights ────────────────────────── */

const W_VISION    = 0.25;
const W_PROVENANCE = 0.25;
const W_FORENSIC  = 0.20;
const W_QUALITY   = 0.15;
const W_MATERIAL  = 0.15;
const DEFAULT_COMPONENT = 50;

function clamp(v: number): number {
  return Math.max(0, Math.min(100, v));
}

/* ────────────────────────── AuthenticityEngine ────────────────────────── */

export class AuthenticityEngine {
  constructor(private readonly db: Database) {}

  /* ── component extractors ── */

  private extractVisionMatch(masterId: string): number {
    const row = this.db.prepare(`
      SELECT style_confidence FROM vision_analysis
      WHERE master_id = ? ORDER BY created_at DESC LIMIT 1
    `).get(masterId) as { style_confidence: number } | undefined;
    return row ? clamp(row.style_confidence * 100) : DEFAULT_COMPONENT;
  }

  private extractProvenanceDepth(masterId: string): number {
    const row = this.db.prepare(`
      SELECT COUNT(*) as cnt FROM passport_versions
      WHERE passport_id IN (SELECT passport_id FROM passports WHERE master_id = ?)
    `).get(masterId) as { cnt: number };
    return clamp(Math.min(row.cnt / 5, 1.0) * 100);
  }

  private extractForensicVerdict(masterId: string): number {
    const row = this.db.prepare(`
      SELECT risk_score FROM arc_forensic_reports
      WHERE master_asset_id = ? ORDER BY created_at DESC LIMIT 1
    `).get(masterId) as { risk_score: number } | undefined;
    return row ? clamp((1 - row.risk_score) * 100) : DEFAULT_COMPONENT;
  }

  private extractQualityTier(masterId: string): number {
    const row = this.db.prepare(`
      SELECT quality_score FROM quality_score_history
      WHERE master_id = ? ORDER BY calculated_at DESC LIMIT 1
    `).get(masterId) as { quality_score: number } | undefined;
    return row ? clamp(row.quality_score * 100) : DEFAULT_COMPONENT;
  }

  private extractMaterialAnalysis(masterId: string): number {
    const row = this.db.prepare(`
      SELECT medium_confidence FROM vision_analysis
      WHERE master_id = ? ORDER BY created_at DESC LIMIT 1
    `).get(masterId) as { medium_confidence: number } | undefined;
    return row ? clamp(row.medium_confidence * 100) : DEFAULT_COMPONENT;
  }

  /* ── compute ── */

  computeAIx(masterId: string): AIxScore {
    const vision_match = this.extractVisionMatch(masterId);
    const provenance_depth = this.extractProvenanceDepth(masterId);
    const forensic_verdict = this.extractForensicVerdict(masterId);
    const quality_tier = this.extractQualityTier(masterId);
    const material_analysis = this.extractMaterialAnalysis(masterId);

    const aix_score = clamp(
      W_VISION * vision_match +
      W_PROVENANCE * provenance_depth +
      W_FORENSIC * forensic_verdict +
      W_QUALITY * quality_tier +
      W_MATERIAL * material_analysis,
    );

    const scoreId = randomUUID();
    const now = new Date().toISOString();
    const components = { vision_match, provenance_depth, forensic_verdict, quality_tier, material_analysis };

    this.db.prepare(`
      INSERT INTO cortex_authenticity_scores
        (score_id, master_id, aix_score, vision_match, provenance_depth,
         material_analysis, forensic_verdict, quality_tier,
         component_scores_json, model_version, computed_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'v1', ?)
    `).run(
      scoreId, masterId, aix_score, vision_match, provenance_depth,
      material_analysis, forensic_verdict, quality_tier,
      JSON.stringify(components), now,
    );

    return {
      score_id: scoreId,
      master_id: masterId,
      aix_score,
      vision_match,
      provenance_depth,
      material_analysis,
      forensic_verdict,
      quality_tier,
      component_scores_json: JSON.stringify(components),
      model_version: 'v1',
      computed_at: now,
    };
  }

  getScore(masterId: string): AIxScore | null {
    return (this.db.prepare(`
      SELECT * FROM cortex_authenticity_scores
      WHERE master_id = ? ORDER BY computed_at DESC LIMIT 1
    `).get(masterId) as AIxScore | undefined) ?? null;
  }

  getScoreHistory(masterId: string, limit: number = 20): AIxScore[] {
    return this.db.prepare(`
      SELECT * FROM cortex_authenticity_scores
      WHERE master_id = ? ORDER BY computed_at DESC LIMIT ?
    `).all(masterId, limit) as AIxScore[];
  }

  compareScores(masterIdA: string, masterIdB: string): ScoreComparison {
    const a = this.getScore(masterIdA);
    const b = this.getScore(masterIdB);
    if (!a || !b) return { delta: 0, stronger_in: [], weaker_in: [] };

    const delta = a.aix_score - b.aix_score;
    const stronger_in: string[] = [];
    const weaker_in: string[] = [];

    const components: Array<{ key: string; va: number; vb: number }> = [
      { key: 'vision_match', va: a.vision_match, vb: b.vision_match },
      { key: 'provenance_depth', va: a.provenance_depth, vb: b.provenance_depth },
      { key: 'forensic_verdict', va: a.forensic_verdict, vb: b.forensic_verdict },
      { key: 'quality_tier', va: a.quality_tier, vb: b.quality_tier },
      { key: 'material_analysis', va: a.material_analysis, vb: b.material_analysis },
    ];

    for (const c of components) {
      if (c.va > c.vb) stronger_in.push(c.key);
      else if (c.va < c.vb) weaker_in.push(c.key);
    }

    return { delta, stronger_in, weaker_in };
  }

  batchCompute(masterIds: string[]): AIxScore[] {
    return masterIds.map(id => this.computeAIx(id));
  }
}
