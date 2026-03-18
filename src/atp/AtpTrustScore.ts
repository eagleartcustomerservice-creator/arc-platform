export interface TrustFactors {
  authenticity_aix: number;
  provenance_depth: number;
  rights_clarity: number;
  certification: number;
  verification_frequency: number;
}

export interface TrustScoreResult {
  master_id: string;
  trust_score: number;
  factors: TrustFactors;
  verification_count: number;
  computed_at: string;
}

const WEIGHTS = {
  authenticity_aix: 0.30,
  provenance_depth: 0.25,
  rights_clarity: 0.20,
  certification: 0.15,
  verification_frequency: 0.10,
} as const;

export class AtpTrustScore {
  constructor(private db: any, private logger?: any) {}

  compute(masterId: string): TrustScoreResult {
    const factors = this.extractFactors(masterId);
    const score =
      factors.authenticity_aix * WEIGHTS.authenticity_aix +
      factors.provenance_depth * WEIGHTS.provenance_depth +
      factors.rights_clarity * WEIGHTS.rights_clarity +
      factors.certification * WEIGHTS.certification +
      factors.verification_frequency * WEIGHTS.verification_frequency;

    const trustScore = Math.round(Math.min(100, Math.max(0, score)) * 100) / 100;

    return {
      master_id: masterId,
      trust_score: trustScore,
      factors,
      verification_count: this.getVerificationCount(masterId),
      computed_at: new Date().toISOString(),
    };
  }

  getStored(masterId: string): TrustScoreResult | null {
    const row = this.db.prepare(
      `SELECT * FROM atp_trust_scores WHERE master_id = ?`,
    ).get(masterId) as {
      master_id: string;
      trust_score: number;
      factors_json: string;
      verification_count: number;
      computed_at: string;
    } | undefined;

    if (!row) return null;

    return {
      master_id: row.master_id,
      trust_score: row.trust_score,
      factors: JSON.parse(row.factors_json),
      verification_count: row.verification_count,
      computed_at: row.computed_at,
    };
  }

  computeAndStore(masterId: string): TrustScoreResult {
    const result = this.compute(masterId);

    this.db.prepare(`
      INSERT INTO atp_trust_scores
        (master_id, trust_score, factors_json, verification_count, last_verified_at, computed_at)
      VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(master_id) DO UPDATE SET
        trust_score = excluded.trust_score,
        factors_json = excluded.factors_json,
        verification_count = excluded.verification_count,
        last_verified_at = excluded.last_verified_at,
        computed_at = excluded.computed_at
    `).run(
      result.master_id,
      result.trust_score,
      JSON.stringify(result.factors),
      result.verification_count,
      new Date().toISOString(),
      result.computed_at,
    );

    return result;
  }

  batchRecompute(limit = 100): number {
    const rows = this.db.prepare(`
      SELECT master_id FROM master_assets
      ORDER BY updated_at DESC
      LIMIT ?
    `).all(limit) as { master_id: string }[];

    let count = 0;
    for (const row of rows) {
      try {
        this.computeAndStore(row.master_id);
        count++;
      } catch (err) {
        this.logger?.warn?.({ err, master_id: row.master_id }, 'ATP: trust score compute failed');
      }
    }
    return count;
  }

  private extractFactors(masterId: string): TrustFactors {
    return {
      authenticity_aix: this.getAuthenticityAix(masterId),
      provenance_depth: this.getProvenanceDepth(masterId),
      rights_clarity: this.getRightsClarity(masterId),
      certification: this.getCertification(masterId),
      verification_frequency: this.getVerificationFrequency(masterId),
    };
  }

  private getAuthenticityAix(masterId: string): number {
    try {
      const row = this.db.prepare(`
        SELECT aix_score FROM cortex_authenticity_scores
        WHERE master_asset_id = ?
        ORDER BY created_at DESC LIMIT 1
      `).get(masterId) as { aix_score: number } | undefined;
      return row ? row.aix_score : 50;
    } catch {
      return 50; // default if table doesn't exist
    }
  }

  private getProvenanceDepth(masterId: string): number {
    try {
      const row = this.db.prepare(`
        SELECT COUNT(*) as cnt FROM provenance_edges
        WHERE master_asset_id = ?
      `).get(masterId) as { cnt: number };
      return Math.min(row.cnt / 5, 1.0) * 100;
    } catch {
      return 0;
    }
  }

  private getRightsClarity(masterId: string): number {
    try {
      const row = this.db.prepare(`
        SELECT COUNT(*) as cnt FROM arc_rights_grants
        WHERE master_asset_id = ? AND status = 'active'
      `).get(masterId) as { cnt: number };
      return Math.min(row.cnt / 3, 1.0) * 100;
    } catch {
      return 0;
    }
  }

  private getCertification(masterId: string): number {
    try {
      const row = this.db.prepare(`
        SELECT passport_id, status FROM passports
        WHERE master_asset_id = ?
        ORDER BY created_at DESC LIMIT 1
      `).get(masterId) as { passport_id: string; status: string } | undefined;
      if (!row) return 0;
      return row.status === 'active' ? 100 : 60;
    } catch {
      return 0;
    }
  }

  private getVerificationFrequency(masterId: string): number {
    try {
      const row = this.db.prepare(`
        SELECT COUNT(*) as cnt FROM atp_verification_log
        WHERE artwork_id = ?
      `).get(masterId) as { cnt: number };
      return Math.min(row.cnt / 100, 1.0) * 100;
    } catch {
      return 0;
    }
  }

  private getVerificationCount(masterId: string): number {
    try {
      const row = this.db.prepare(`
        SELECT COUNT(*) as cnt FROM atp_verification_log
        WHERE artwork_id = ?
      `).get(masterId) as { cnt: number };
      return row.cnt;
    } catch {
      return 0;
    }
  }
}
