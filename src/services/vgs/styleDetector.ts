export interface StyleDetection {
  studioName: string;
  similarity: number;
}

export interface StyleDetectorResult {
  detections: StyleDetection[];
  highestSimilarity: number;
  source: 'model' | 'stub';
}

export class StyleDetector {
  private logger: any;
  constructor(logger?: any) { this.logger = logger || console; }

  async detectStyle(_imagePath: string): Promise<StyleDetectorResult> {
    // Stub: ready for CLIP studio style embedding
    return { detections: [], highestSimilarity: 0, source: 'stub' };
  }
}
