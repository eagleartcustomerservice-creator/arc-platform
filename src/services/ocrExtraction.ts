import { randomUUID } from 'crypto';
import { spawnSync } from 'node:child_process';

export type OCRProvider = 'disabled' | 'tesseract' | string;

export interface OCRExtraction {
  extraction_id: string;
  master_id: string;
  image_file_id: string;
  ocr_provider: OCRProvider;
  language: string;
  full_text: string | null;
  structured_data: any | null;
  confidence: number | null;
  text_regions: any | null;
  extracted_at: string;
  processing_time_ms: number | null;
}

export class OCRExtractionService {
  private db: any;
  private logger: any;

  constructor(db: any, logger?: any) {
    this.db = db;
    this.logger = logger || console;
  }

  /**
   * Extract text from an image.
   *
   * Default behavior is "disabled" unless OCR_PROVIDER=tesseract is set and
   * the `tesseract` binary is available.
   */
  async extractText(
    masterId: string,
    imageFileId: string,
    imagePath: string,
    language: string = 'eng',
  ): Promise<string> {
    const extractionId = randomUUID();
    const startTime = Date.now();

    const requestedProvider = String(process.env.OCR_PROVIDER || 'disabled').toLowerCase();
    let provider: OCRProvider = requestedProvider;

    let fullText: string | null = null;
    const structuredData: any | null = null;
    const textRegions: any | null = null;
    let confidence: number | null = null;

    if (requestedProvider === 'tesseract') {
      try {
        const result = spawnSync('tesseract', [imagePath, 'stdout', '-l', language], {
          encoding: 'utf8',
          maxBuffer: 10 * 1024 * 1024,
        });

        if (result.error) {
          throw result.error;
        }
        if (typeof result.status === 'number' && result.status !== 0) {
          throw new Error(result.stderr || `tesseract exited with status ${result.status}`);
        }

        provider = 'tesseract';
        fullText = (result.stdout || '').trim() || null;
        confidence = null;
      } catch (err: any) {
        provider = 'disabled';
        this.logger.warn(
          { master_id: masterId, image_file_id: imageFileId, error: err?.message ?? String(err) },
          'OCR_PROVIDER=tesseract but tesseract execution failed; storing disabled OCR record',
        );
      }
    } else {
      provider = 'disabled';
    }

    const processingTimeMs = Date.now() - startTime;

    this.db
      .prepare(
        `
          INSERT INTO ocr_extraction (
            extraction_id, master_id, image_file_id,
            ocr_provider, language,
            full_text, structured_data, confidence, text_regions,
            processing_time_ms
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `,
      )
      .run(
        extractionId,
        masterId,
        imageFileId,
        String(provider),
        language,
        fullText,
        structuredData ? JSON.stringify(structuredData) : null,
        confidence,
        textRegions ? JSON.stringify(textRegions) : null,
        processingTimeMs,
      );

    return extractionId;
  }

  getExtraction(masterId: string): OCRExtraction | null {
    const row: any = this.db
      .prepare(
        `
          SELECT *
          FROM ocr_extraction
          WHERE master_id = ?
          ORDER BY extracted_at DESC
          LIMIT 1
        `,
      )
      .get(masterId);

    if (!row) return null;

    return {
      ...row,
      structured_data: row.structured_data ? JSON.parse(row.structured_data) : null,
      text_regions: row.text_regions ? JSON.parse(row.text_regions) : null,
    };
  }

  ocrToMetadata(extractionId: string): Record<string, any> {
    const row: any = this.db.prepare('SELECT * FROM ocr_extraction WHERE extraction_id = ?').get(extractionId);
    if (!row) {
      throw new Error(`OCR extraction '${extractionId}' not found`);
    }

    const fullText = typeof row.full_text === 'string' ? row.full_text : '';

    return {
      ocr: {
        provider: row.ocr_provider,
        language: row.language,
        full_text: fullText,
        structured_data: row.structured_data ? JSON.parse(row.structured_data) : null,
        confidence: row.confidence ?? null,
      },
    };
  }

  getOCRStats(): {
    total_extractions: number;
    avg_processing_time_ms: number;
    by_provider: Record<string, number>;
  } {
    const totalRow: any = this.db
      .prepare('SELECT COUNT(*) as total, AVG(processing_time_ms) as avg_time FROM ocr_extraction')
      .get();
    const providerRows: any[] = this.db
      .prepare('SELECT ocr_provider as provider, COUNT(*) as total FROM ocr_extraction GROUP BY ocr_provider')
      .all();

    const byProvider: Record<string, number> = {};
    for (const row of providerRows) {
      byProvider[String(row.provider)] = Number(row.total || 0);
    }

    return {
      total_extractions: Number(totalRow?.total || 0),
      avg_processing_time_ms: Math.round(Number(totalRow?.avg_time || 0)),
      by_provider: byProvider,
    };
  }
}

export default OCRExtractionService;
