import crypto from 'crypto';
import { randomUUID } from 'crypto';
import fs from 'fs/promises';
import { openaiCircuitBreaker } from '../utils/circuitBreaker.js';

function toFloat32VectorBuffer(seed: Buffer, dim: number): Buffer {
  const floats = new Float32Array(dim);
  for (let i = 0; i < dim; i++) {
    const byte = seed[i % seed.length] ?? 0;
    floats[i] = (byte - 128) / 128; // ~[-1, 1)
  }
  return Buffer.from(floats.buffer);
}

async function hashFileOrString(pathOrString: string): Promise<Buffer> {
  try {
    const data = await fs.readFile(pathOrString);
    return crypto.createHash('sha256').update(data).digest();
  } catch {
    return crypto.createHash('sha256').update(pathOrString).digest();
  }
}

export class EmbeddingGenerationService {
  private db: any;
  private logger: any;
  private apiKey?: string;
  private useRealEmbeddings: boolean;
  private embeddingModel: string;

  constructor(db: any, logger?: any, apiKey?: string) {
    this.db = db;
    this.logger = logger || console;
    this.apiKey = apiKey;
    this.useRealEmbeddings = process.env.ENABLE_REAL_EMBEDDINGS === 'true' && !!this.apiKey;
    this.embeddingModel = process.env.EMBEDDING_MODEL || 'text-embedding-3-small';
  }

  /**
   * Returns whether the service is configured to use real (OpenAI) embeddings.
   */
  isUsingRealEmbeddings(): boolean {
    return this.useRealEmbeddings;
  }

  /**
   * Build descriptive text from vision_analysis table for a given master asset.
   */
  private getCaptionText(masterId: string): string | null {
    try {
      const analysis: any = this.db
        .prepare(
          `SELECT subject_matter, style_classification, medium_detection FROM vision_analysis WHERE master_id = ? ORDER BY analyzed_at DESC LIMIT 1`,
        )
        .get(masterId);
      if (!analysis) return null;
      const parts: string[] = [];
      try {
        const subject =
          typeof analysis.subject_matter === 'string' ? JSON.parse(analysis.subject_matter) : analysis.subject_matter;
        if (subject?.primary_subject) parts.push(subject.primary_subject);
      } catch {
        /* ignore malformed JSON */
      }
      try {
        const style =
          typeof analysis.style_classification === 'string'
            ? JSON.parse(analysis.style_classification)
            : analysis.style_classification;
        if (style?.genre) parts.push(style.genre);
        if (style?.style) parts.push(style.style);
      } catch {
        /* ignore malformed JSON */
      }
      try {
        const medium =
          typeof analysis.medium_detection === 'string'
            ? JSON.parse(analysis.medium_detection)
            : analysis.medium_detection;
        if (medium?.medium) parts.push(`medium: ${medium.medium}`);
      } catch {
        /* ignore malformed JSON */
      }
      return parts.length > 0 ? parts.join(', ') : null;
    } catch {
      return null;
    }
  }

  /**
   * Call OpenAI embeddings API to generate a real embedding vector.
   */
  private async generateRealEmbedding(text: string): Promise<{ vector: Buffer; dim: number; tokensUsed: number }> {
    const dim = Number(process.env.EMBEDDING_DIM || 1536);
    const cb = openaiCircuitBreaker(this.logger);
    const response = await cb.exec(() =>
      fetch('https://api.openai.com/v1/embeddings', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.apiKey}`,
        },
        body: JSON.stringify({
          model: this.embeddingModel,
          input: text,
          dimensions: dim,
        }),
        signal: AbortSignal.timeout(15000),
      }),
    );
    if (!response.ok) {
      const errText = await response.text().catch(() => 'unknown');
      throw new Error(`OpenAI embeddings API error: ${response.status} ${errText}`);
    }
    const data: any = await response.json();
    const embedding: number[] = data.data[0].embedding;
    const tokensUsed = data.usage?.total_tokens || 0;
    const float32 = new Float32Array(embedding);
    return { vector: Buffer.from(float32.buffer), dim: float32.length, tokensUsed };
  }

  /**
   * Upsert an embedding row in image_embedding.
   */
  private upsertEmbedding(
    embeddingId: string,
    masterId: string,
    imageFileId: string,
    model: string,
    dim: number,
    vector: Buffer,
    existing: boolean,
  ): void {
    if (existing) {
      this.db
        .prepare(
          `
            UPDATE image_embedding
            SET image_file_id = ?,
                embedding_dim = ?,
                embedding_vector = ?,
                created_at = datetime('now')
            WHERE embedding_id = ?
          `,
        )
        .run(imageFileId, dim, vector, embeddingId);
    } else {
      this.db
        .prepare(
          `
            INSERT INTO image_embedding (
              embedding_id, master_id, image_file_id,
              embedding_model, embedding_dim, embedding_vector,
              created_at
            ) VALUES (?, ?, ?, ?, ?, ?, datetime('now'))
          `,
        )
        .run(embeddingId, masterId, imageFileId, model, dim, vector);
    }
  }

  /**
   * Generate (or refresh) an embedding for an image.
   *
   * When ENABLE_REAL_EMBEDDINGS=true and an API key is configured, this will
   * call the OpenAI embeddings API with budget enforcement via aiCostControl.
   * Otherwise it falls back to the deterministic stub path.
   */
  async generateEmbedding(
    masterId: string,
    imageFileId: string,
    imagePath: string,
    model: string = 'stub-embedding-v1',
  ): Promise<string> {
    const effectiveModel = this.useRealEmbeddings ? this.embeddingModel : model;

    const existing: any = this.db
      .prepare(
        `
          SELECT embedding_id
          FROM image_embedding
          WHERE master_id = ? AND embedding_model = ?
          LIMIT 1
        `,
      )
      .get(masterId, effectiveModel);

    const embeddingId = existing?.embedding_id ? String(existing.embedding_id) : randomUUID();

    // Real embeddings path (feature-flagged)
    if (this.useRealEmbeddings) {
      const captionText = this.getCaptionText(masterId) || `artwork:${masterId}`;
      try {
        // Budget check via aiCostControl
        const { checkBudget, recordUsage } = await import('./aiCostControl.js');
        const budget = checkBudget(this.db, 'system:embeddings');
        if (!budget.allowed) {
          this.logger.warn({ masterId }, 'AI budget exhausted for embeddings, falling back to stub');
          // Fall through to stub path below
        } else {
          const result = await this.generateRealEmbedding(captionText);
          // Record usage cost: text-embedding-3-small ~ $0.00002 per 1K tokens
          const costUsd = (result.tokensUsed / 1000) * 0.00002;
          try {
            recordUsage(this.db, {
              personId: 'system:embeddings',
              service: 'embedding',
              model: this.embeddingModel,
              inputTokens: result.tokensUsed,
              costUsd,
              masterId,
            });
          } catch {
            /* non-blocking */
          }

          this.upsertEmbedding(
            embeddingId,
            masterId,
            imageFileId,
            effectiveModel,
            result.dim,
            result.vector,
            !!existing,
          );

          this.logger.info(
            { master_id: masterId, embedding_id: embeddingId, model: effectiveModel, dim: result.dim },
            'Image embedding stored (real)',
          );

          return embeddingId;
        }
      } catch (err: any) {
        this.logger.error({ error: err.message, masterId }, 'Real embedding generation failed, falling back to stub');
        // Fall through to stub path
      }
    }

    // Stub path (deterministic pseudo-embedding)
    const dim = Number(process.env.EMBEDDING_DIM || 64);
    const normalizedDim = Number.isFinite(dim) && dim > 0 ? Math.floor(dim) : 64;

    const seed = await hashFileOrString(`${masterId}:${imageFileId}:${imagePath}`);
    const vector = toFloat32VectorBuffer(seed, normalizedDim);

    // For stub path, re-check existing with the stub model name (in case real path fell through)
    const stubModel = model;
    let stubExisting = existing;
    if (this.useRealEmbeddings) {
      // We fell through from real path; check for existing stub row instead
      stubExisting = this.db
        .prepare(`SELECT embedding_id FROM image_embedding WHERE master_id = ? AND embedding_model = ? LIMIT 1`)
        .get(masterId, stubModel);
    }
    const stubEmbeddingId = stubExisting?.embedding_id ? String(stubExisting.embedding_id) : randomUUID();

    this.upsertEmbedding(stubEmbeddingId, masterId, imageFileId, stubModel, normalizedDim, vector, !!stubExisting);

    this.logger.info(
      { master_id: masterId, embedding_id: stubEmbeddingId, model: stubModel, dim: normalizedDim },
      'Image embedding stored',
    );

    return stubEmbeddingId;
  }

  getEmbeddingStats(): {
    total_embeddings: number;
    by_model: Record<string, number>;
  } {
    const totalRow: any = this.db.prepare('SELECT COUNT(*) as total FROM image_embedding').get();
    const modelRows: any[] = this.db
      .prepare('SELECT embedding_model as model, COUNT(*) as total FROM image_embedding GROUP BY embedding_model')
      .all();

    const byModel: Record<string, number> = {};
    for (const row of modelRows) {
      byModel[String(row.model)] = Number(row.total || 0);
    }

    return {
      total_embeddings: Number(totalRow?.total || 0),
      by_model: byModel,
    };
  }
}

export default EmbeddingGenerationService;
