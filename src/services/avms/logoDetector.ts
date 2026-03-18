export interface LogoDetection {
  className: string;
  confidence: number;
  boundingBox?: { x: number; y: number; w: number; h: number };
}

export interface LogoDetectorResult {
  detections: LogoDetection[];
  highestConfidence: number;
  source: 'model' | 'stub';
}

export class LogoDetector {
  private logger: any;

  constructor(logger?: any) {
    this.logger = logger || console;
  }

  async detectLogos(_imagePath: string): Promise<LogoDetectorResult> {
    // Stub: ready for YOLOv8 integration
    return { detections: [], highestConfidence: 0, source: 'stub' };
  }
}
