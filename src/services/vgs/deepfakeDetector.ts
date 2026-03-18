export interface DeepfakeResult {
  isSynthetic: boolean;
  confidence: number;
  detectedFaces: number;
  source: 'model' | 'stub';
}

export class DeepfakeDetector {
  private logger: any;
  constructor(logger?: any) { this.logger = logger || console; }

  async detectDeepfake(_imagePath: string): Promise<DeepfakeResult> {
    // Stub: ready for InsightFace/ArcFace
    return { isSynthetic: false, confidence: 0, detectedFaces: 0, source: 'stub' };
  }
}
