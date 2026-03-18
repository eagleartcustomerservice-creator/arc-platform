export interface CharacterMatch {
  entityName: string;
  referenceId: string;
  similarity: number;
}

export interface CharacterDetectorResult {
  matches: CharacterMatch[];
  highestSimilarity: number;
  source: 'model' | 'stub';
}

export class CharacterDetector {
  private logger: any;

  constructor(logger?: any) {
    this.logger = logger || console;
  }

  async detectCharacters(_imagePath: string, _referenceEmbeddings?: any[]): Promise<CharacterDetectorResult> {
    // Stub: ready for CLIP + FAISS integration
    return { matches: [], highestSimilarity: 0, source: 'stub' };
  }
}
