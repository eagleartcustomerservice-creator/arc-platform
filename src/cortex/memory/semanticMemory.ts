// semanticMemory.ts
// Vector-based semantic memory for Cortex.
// Embeds text via OpenAI (or deterministic stub), stores vectors in SQLite,
// and performs brute-force cosine similarity search for recall.
//
// This gives Cortex "remember X" / "what do you know about Y?" capability
// using real semantic similarity rather than keyword matching.

import { randomUUID } from 'node:crypto';
import crypto from 'node:crypto';
import type { Database } from 'better-sqlite3';
import { openaiCircuitBreaker } from '../../utils/circuitBreaker.js';

// ── Types ──

export interface SemanticMemoryRecord {
  vector_id: string;
  memory_id: string;
  source_text: string;
  embedding_model: string;
  embedding_dim: number;
  similarity?: number;
}

export interface SemanticMemoryConfig {
  apiKey?: string;
  model?: string;
  dim?: number;
  enabled?: boolean;
}

interface SemanticLogger {
  info: (obj: Record<string, unknown>, msg: string) => void;
  warn: (obj: Record<string, unknown>, msg: string) => void;
}

// ── SemanticMemory ──

export class SemanticMemory {
  private readonly db: Database;
  private readonly logger: SemanticLogger;
  private readonly apiKey: string | null;
  private readonly model: string;
  private readonly dim: number;
  private readonly enabled: boolean;

  constructor(db: Database, logger: SemanticLogger, config?: SemanticMemoryConfig) {
    this.db = db;
    this.logger = logger;
    this.apiKey = config?.apiKey ?? process.env.OPENAI_API_KEY ?? null;
    this.model = config?.model ?? process.env.EMBEDDING_MODEL ?? 'text-embedding-3-small';
    this.dim = config?.dim ?? Number(process.env.SEMANTIC_MEMORY_DIM || 256);
    this.enabled = config?.enabled ?? (process.env.ENABLE_SEMANTIC_MEMORY === 'true');
  }

  get isEnabled(): boolean {
    return this.enabled;
  }

  /**
   * Store a text memory with its embedding vector.
   * Links to an existing long-term memory_id for cross-referencing.
   */
  async store(text: string, memoryId: string): Promise<SemanticMemoryRecord> {
    const vector = await this.embed(text);
    const vectorId = randomUUID();
    const vectorBuffer = Buffer.from(vector.buffer);

    this.db.prepare(`
      INSERT INTO cortex_memory_vectors
        (vector_id, memory_id, source_text, embedding_model, embedding_dim, embedding_vector, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(vectorId, memoryId, text, this.model, this.dim, vectorBuffer, new Date().toISOString());

    return {
      vector_id: vectorId,
      memory_id: memoryId,
      source_text: text,
      embedding_model: this.model,
      embedding_dim: this.dim,
    };
  }

  /**
   * Search for the top-k most similar memories to a query text.
   * Uses brute-force cosine similarity over all stored vectors.
   */
  async search(query: string, k = 5): Promise<SemanticMemoryRecord[]> {
    const queryVector = await this.embed(query);

    // Load all stored vectors (brute force — fine for <100k records in SQLite)
    const rows = this.db.prepare(`
      SELECT vector_id, memory_id, source_text, embedding_model, embedding_dim, embedding_vector
      FROM cortex_memory_vectors
      WHERE embedding_dim = ?
    `).all(this.dim) as Array<{
      vector_id: string;
      memory_id: string;
      source_text: string;
      embedding_model: string;
      embedding_dim: number;
      embedding_vector: Buffer;
    }>;

    if (rows.length === 0) return [];

    // Score each by cosine similarity
    const scored = rows.map((row) => {
      const stored = new Float32Array(row.embedding_vector.buffer.slice(
        row.embedding_vector.byteOffset,
        row.embedding_vector.byteOffset + row.embedding_vector.byteLength,
      ));
      const sim = cosineSimilarity(queryVector, stored);
      return {
        vector_id: row.vector_id,
        memory_id: row.memory_id,
        source_text: row.source_text,
        embedding_model: row.embedding_model,
        embedding_dim: row.embedding_dim,
        similarity: sim,
      };
    });

    // Sort descending by similarity, return top k
    scored.sort((a, b) => b.similarity - a.similarity);
    return scored.slice(0, k);
  }

  /**
   * Delete vectors associated with a memory_id.
   */
  delete(memoryId: string): number {
    const result = this.db.prepare(
      'DELETE FROM cortex_memory_vectors WHERE memory_id = ?',
    ).run(memoryId);
    return result.changes;
  }

  /**
   * Get stats about the vector store.
   */
  getStats(): { total_vectors: number; models: Record<string, number> } {
    const total = (this.db.prepare(
      'SELECT COUNT(*) as cnt FROM cortex_memory_vectors',
    ).get() as { cnt: number })?.cnt ?? 0;

    const modelRows = this.db.prepare(
      'SELECT embedding_model, COUNT(*) as cnt FROM cortex_memory_vectors GROUP BY embedding_model',
    ).all() as Array<{ embedding_model: string; cnt: number }>;

    const models: Record<string, number> = {};
    for (const row of modelRows) {
      models[row.embedding_model] = row.cnt;
    }

    return { total_vectors: total, models };
  }

  // ── Embedding ──

  /**
   * Generate a text embedding vector.
   * Uses OpenAI API when configured, deterministic stub otherwise.
   */
  private async embed(text: string): Promise<Float32Array> {
    if (this.enabled && this.apiKey) {
      return this.embedReal(text);
    }
    return this.embedStub(text);
  }

  private async embedReal(text: string): Promise<Float32Array> {
    const cb = openaiCircuitBreaker(this.logger);
    const response = await cb.exec(() =>
      fetch('https://api.openai.com/v1/embeddings', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.apiKey}`,
        },
        body: JSON.stringify({
          model: this.model,
          input: text,
          dimensions: this.dim,
        }),
        signal: AbortSignal.timeout(15_000),
      }),
    );

    if (!response.ok) {
      const errText = await response.text().catch(() => 'unknown');
      this.logger.warn({ status: response.status }, `OpenAI embedding failed: ${errText}`);
      // Fallback to stub on API error
      return this.embedStub(text);
    }

    const data = (await response.json()) as {
      data: Array<{ embedding: number[] }>;
      usage?: { total_tokens: number };
    };

    return new Float32Array(data.data[0].embedding);
  }

  /**
   * Deterministic stub embedding: SHA-256 hash → Float32Array.
   * Produces consistent vectors for the same input text.
   * Not semantically meaningful but allows the full pipeline to work without an API key.
   */
  private embedStub(text: string): Float32Array {
    const hash = crypto.createHash('sha256').update(text.toLowerCase().trim()).digest();
    const floats = new Float32Array(this.dim);
    for (let i = 0; i < this.dim; i++) {
      const byte = hash[i % hash.length];
      floats[i] = (byte - 128) / 128;
    }
    return floats;
  }
}

// ── Math ──

function cosineSimilarity(a: Float32Array, b: Float32Array): number {
  if (a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom === 0 ? 0 : dot / denom;
}
