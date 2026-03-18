export interface AIContentResult {
  aiProbability: number;
  humanProbability: number;
  source: 'model' | 'stub';
}

export class AIContentDetector {
  private logger: any;
  constructor(logger?: any) { this.logger = logger || console; }

  async detectAIContent(_imagePath: string): Promise<AIContentResult> {
    // Stub: ready for AI art classifier
    return { aiProbability: 0.05, humanProbability: 0.95, source: 'stub' };
  }
}
