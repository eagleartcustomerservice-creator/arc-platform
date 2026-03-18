export interface NSFWResult {
  nsfwScore: number;
  categories: Record<string, number>;
  source: 'api' | 'stub';
}

export class NSFWDetector {
  private apiUrl: string | null;
  private logger: any;

  constructor(logger?: any) {
    this.apiUrl = process.env.AVMS_NSFW_API_URL || null;
    this.logger = logger || console;
  }

  isConfigured(): boolean {
    return this.apiUrl !== null && this.apiUrl.length > 0;
  }

  async scanImage(imagePath: string): Promise<NSFWResult> {
    if (this.isConfigured()) {
      try {
        const response = await fetch(this.apiUrl!, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ image_path: imagePath }),
        });
        const data = await response.json() as any;
        return {
          nsfwScore: data.nsfw_score ?? 0,
          categories: data.categories ?? {},
          source: 'api',
        };
      } catch (err: any) {
        this.logger.error?.({ error: err.message }, 'NSFW API call failed — using stub');
      }
    }

    // Stub fallback: return safe score
    return { nsfwScore: 0.05, categories: {}, source: 'stub' };
  }
}
