import type { EmbeddingGenerationService } from './embeddingGeneration.js';

export interface SearchFilters {
  creator_id?: string;
  medium?: string;
  year_min?: number;
  year_max?: number;
  style?: string;
}

export interface SearchOptions {
  limit?: number;
  offset?: number;
  lexicalWeight?: number;
  vectorWeight?: number;
  filters?: SearchFilters;
}

function bufferToFloat32Array(buffer: Buffer): Float32Array {
  const length = Math.floor(buffer.byteLength / 4);
  return new Float32Array(buffer.buffer, buffer.byteOffset, length);
}

function cosineSimilarity(a: Float32Array, b: Float32Array): number {
  const length = Math.min(a.length, b.length);
  if (length === 0) return 0;

  let dot = 0;
  let aNorm = 0;
  let bNorm = 0;

  for (let i = 0; i < length; i++) {
    const av = a[i] || 0;
    const bv = b[i] || 0;
    dot += av * bv;
    aNorm += av * av;
    bNorm += bv * bv;
  }

  if (aNorm === 0 || bNorm === 0) return 0;
  return dot / Math.sqrt(aNorm * bNorm);
}

export class HybridSearchService {
  private db: any;
  private embeddings: EmbeddingGenerationService;
  private logger: any;

  constructor(db: any, embeddingService: EmbeddingGenerationService, logger?: any) {
    this.db = db;
    this.embeddings = embeddingService;
    this.logger = logger || console;
  }

  /**
   * Initialize optional FTS structures.
   *
   * Current implementation is intentionally best-effort; keywordSearch falls back
   * to LIKE queries if FTS isn't available.
   */
  initializeFTS(): void {
    try {
      this.db.exec(`
        CREATE VIRTUAL TABLE IF NOT EXISTS master_assets_fts
        USING fts5(master_id UNINDEXED, title);
      `);
    } catch (err: any) {
      this.logger.debug?.({ error: err?.message ?? String(err) }, 'FTS init skipped');
    }
  }

  keywordSearch(query: string, options: SearchOptions = {}): any[] {
    const limit = Number(options.limit || 50);
    const offset = Number(options.offset || 0);
    const q = typeof query === 'string' ? query.trim() : '';
    if (!q) return [];

    const like = `%${q.replace(/%/g, '\\%').replace(/_/g, '\\_')}%`;
    return this.db
      .prepare(
        `
          SELECT master_id, title, creator_person_id
          FROM master_assets
          WHERE title LIKE ? ESCAPE '\\'
          ORDER BY updated_at DESC
          LIMIT ? OFFSET ?
        `,
      )
      .all(like, limit, offset);
  }

  similaritySearch(similarToMasterId: string, options: SearchOptions = {}): any[] {
    const limit = Number(options.limit || 50);
    const offset = Number(options.offset || 0);
    const model = String((options as any).model || 'stub-embedding-v1');

    const target: any = this.db
      .prepare(
        `
          SELECT embedding_vector
          FROM image_embedding
          WHERE master_id = ? AND embedding_model = ?
          ORDER BY created_at DESC
          LIMIT 1
        `,
      )
      .get(similarToMasterId, model);

    if (!target?.embedding_vector) return [];

    const targetVec = bufferToFloat32Array(target.embedding_vector as Buffer);

    const candidates: any[] = this.db
      .prepare(
        `
          SELECT ie.master_id, ma.title, ie.embedding_vector
          FROM image_embedding ie
          INNER JOIN master_assets ma ON ma.master_id = ie.master_id
          WHERE ie.embedding_model = ? AND ie.master_id != ?
        `,
      )
      .all(model, similarToMasterId);

    const scored = candidates
      .map((row) => {
        const vec = row.embedding_vector ? bufferToFloat32Array(row.embedding_vector as Buffer) : new Float32Array();
        const score = cosineSimilarity(targetVec, vec);
        return { master_id: row.master_id, title: row.title, score };
      })
      .sort((a, b) => b.score - a.score);

    return scored.slice(offset, offset + limit);
  }

  hybridSearch(query: string, similarToMasterId: string, options: SearchOptions = {}): any[] {
    const lexicalWeight = Number(options.lexicalWeight ?? 0.5);
    const vectorWeight = Number(options.vectorWeight ?? 0.5);

    const keyword = this.keywordSearch(query, { ...options, limit: 200, offset: 0 });
    const similar = this.similaritySearch(similarToMasterId, { ...options, limit: 200, offset: 0 });

    const merged = new Map<string, any>();
    for (const row of keyword) {
      merged.set(String(row.master_id), {
        master_id: row.master_id,
        title: row.title,
        lexical_score: 1,
        vector_score: 0,
      });
    }
    for (const row of similar) {
      const key = String(row.master_id);
      const existing = merged.get(key);
      if (existing) {
        existing.vector_score = row.score;
      } else {
        merged.set(key, {
          master_id: row.master_id,
          title: row.title,
          lexical_score: 0,
          vector_score: row.score,
        });
      }
    }

    return Array.from(merged.values())
      .map((row) => ({
        ...row,
        score: row.lexical_score * lexicalWeight + row.vector_score * vectorWeight,
      }))
      .sort((a, b) => b.score - a.score)
      .slice(Number(options.offset || 0), Number(options.offset || 0) + Number(options.limit || 50));
  }

  getFacets(_query?: string): Record<string, any> {
    // Aggregate facets from master_assets + people + asset_metadata
    const creators: any[] = this.db
      .prepare(
        `
      SELECT p.person_id, p.full_name, COUNT(*) as count
      FROM master_assets ma
      JOIN people p ON ma.creator_person_id = p.person_id
      WHERE ma.state IN ('activated', 'distributed')
      GROUP BY p.person_id, p.full_name
      ORDER BY count DESC
      LIMIT 50
    `,
      )
      .all();

    const states: any[] = this.db
      .prepare(
        `
      SELECT state, COUNT(*) as count
      FROM master_assets
      GROUP BY state
      ORDER BY count DESC
    `,
      )
      .all();

    // Dynamic facets from asset_metadata key-value pairs
    const mediums: any[] = this.db
      .prepare(
        `
      SELECT am.value, COUNT(*) as count
      FROM asset_metadata am
      WHERE am.key = 'medium' AND am.value IS NOT NULL AND am.value != ''
      GROUP BY am.value
      ORDER BY count DESC
      LIMIT 30
    `,
      )
      .all();

    const styles: any[] = this.db
      .prepare(
        `
      SELECT am.value, COUNT(*) as count
      FROM asset_metadata am
      WHERE am.key = 'style' AND am.value IS NOT NULL AND am.value != ''
      GROUP BY am.value
      ORDER BY count DESC
      LIMIT 30
    `,
      )
      .all();

    const eras: any[] = this.db
      .prepare(
        `
      SELECT e.era_id, e.status, COUNT(*) as count
      FROM master_assets ma
      JOIN eras e ON ma.era_id = e.era_id
      GROUP BY e.era_id, e.status
      ORDER BY count DESC
    `,
      )
      .all();

    return { creators, states, mediums, styles, eras };
  }
}

export default HybridSearchService;
