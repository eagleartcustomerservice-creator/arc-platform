export interface RiskInputs {
  nsfwScore: number;
  logoScore: number;
  characterScore: number;
  styleScore: number;
  aiContentScore: number;
  userTrustScore: number; // 0-100, inverted: lower trust = higher risk
}

export interface RiskAssessment {
  compositeScore: number;
  breakdown: Record<string, number>;
}

export class RiskScoringEngine {
  computeRiskScore(inputs: RiskInputs): RiskAssessment {
    const userHistoryRisk = Math.max(0, (100 - inputs.userTrustScore) / 100);

    const breakdown = {
      nsfw: inputs.nsfwScore * 0.35,
      logo: inputs.logoScore * 0.25,
      character: inputs.characterScore * 0.20,
      style: inputs.styleScore * 0.10,
      aiContent: inputs.aiContentScore * 0.05,
      userHistory: userHistoryRisk * 0.05,
    };

    const compositeScore = Object.values(breakdown).reduce((s, v) => s + v, 0);

    return { compositeScore: Math.min(1, Math.max(0, compositeScore)), breakdown };
  }
}
