import { randomUUID } from 'node:crypto';
import type { Database } from 'better-sqlite3';
import type { SemanticMemory, SemanticMemoryRecord } from '../memory/semanticMemory.js';

/* ────────────────────────── types ────────────────────────── */

export interface ShortTermMemory {
  memory_id: string;
  context_key: string;
  memory_type: string;
  payload_json: string;
  ttl_seconds: number;
  created_at: string;
  expires_at: string;
}

export interface LongTermMemory {
  memory_id: string;
  category: string;
  entity_id: string | null;
  entity_type: string | null;
  summary: string;
  detail_json: string;
  importance: number;
  access_count: number;
  last_accessed: string | null;
  created_at: string;
  updated_at: string;
}

export interface BehavioralPattern {
  pattern_id: string;
  pattern_type: string;
  description: string;
  evidence_json: string;
  confidence: number;
  occurrence_count: number;
  first_seen: string;
  last_seen: string;
  active: number;
}

export interface MemoryContext {
  short_term: ShortTermMemory[];
  long_term: LongTermMemory[];
  patterns: BehavioralPattern[];
}

export interface MemoryEngineConfig {
  shortTermTtlSeconds?: number;
  cleanupIntervalMs?: number;
  maxPatternEvidence?: number;
}

/* ────────────────────────── CortexMemoryEngine ────────────────────────── */

export class CortexMemoryEngine {
  private cleanupTimer: ReturnType<typeof setInterval> | null = null;
  private readonly defaultTtl: number;
  private readonly cleanupIntervalMs: number;
  private readonly maxPatternEvidence: number;
  private semanticMemory: SemanticMemory | null = null;

  constructor(
    private readonly db: Database,
    config?: MemoryEngineConfig,
  ) {
    this.defaultTtl = config?.shortTermTtlSeconds ?? 3600;
    this.cleanupIntervalMs = config?.cleanupIntervalMs ?? 60_000;
    this.maxPatternEvidence = config?.maxPatternEvidence ?? 20;
  }

  /** Attach a SemanticMemory instance for vector-based recall. */
  setSemanticMemory(sm: SemanticMemory): void {
    this.semanticMemory = sm;
  }

  get semantic(): SemanticMemory | null {
    return this.semanticMemory;
  }

  /* ── short-term ── */

  remember(
    contextKey: string,
    type: string,
    payload: unknown,
    ttlSeconds?: number,
  ): ShortTermMemory {
    const id = randomUUID();
    const now = new Date();
    const ttl = ttlSeconds ?? this.defaultTtl;
    const expiresAt = new Date(now.getTime() + ttl * 1000);

    const row: ShortTermMemory = {
      memory_id: id,
      context_key: contextKey,
      memory_type: type,
      payload_json: JSON.stringify(payload),
      ttl_seconds: ttl,
      created_at: now.toISOString(),
      expires_at: expiresAt.toISOString(),
    };

    this.db.prepare(`
      INSERT INTO cortex_memory_short
        (memory_id, context_key, memory_type, payload_json, ttl_seconds, created_at, expires_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(row.memory_id, row.context_key, row.memory_type, row.payload_json,
           row.ttl_seconds, row.created_at, row.expires_at);

    return row;
  }

  recall(
    contextKey: string,
    opts?: { type?: string; limit?: number },
  ): ShortTermMemory[] {
    const now = new Date().toISOString();
    let sql = `SELECT * FROM cortex_memory_short WHERE context_key = ? AND expires_at > ?`;
    const params: unknown[] = [contextKey, now];

    if (opts?.type) {
      sql += ' AND memory_type = ?';
      params.push(opts.type);
    }
    sql += ' ORDER BY created_at DESC';
    if (opts?.limit) {
      sql += ' LIMIT ?';
      params.push(opts.limit);
    }

    return this.db.prepare(sql).all(...params) as ShortTermMemory[];
  }

  forget(memoryId: string): void {
    this.db.prepare('DELETE FROM cortex_memory_short WHERE memory_id = ?').run(memoryId);
  }

  expireStale(): number {
    const now = new Date().toISOString();
    const r = this.db.prepare('DELETE FROM cortex_memory_short WHERE expires_at <= ?').run(now);
    return r.changes;
  }

  /* ── long-term ── */

  memorize(
    category: string,
    summary: string,
    detail: unknown,
    opts?: { entity_id?: string; entity_type?: string; importance?: number },
  ): LongTermMemory {
    const id = randomUUID();
    const now = new Date().toISOString();

    const row: LongTermMemory = {
      memory_id: id,
      category,
      entity_id: opts?.entity_id ?? null,
      entity_type: opts?.entity_type ?? null,
      summary,
      detail_json: JSON.stringify(detail),
      importance: opts?.importance ?? 0.5,
      access_count: 0,
      last_accessed: null,
      created_at: now,
      updated_at: now,
    };

    this.db.prepare(`
      INSERT INTO cortex_memory_long
        (memory_id, category, entity_id, entity_type, summary, detail_json,
         importance, access_count, last_accessed, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, 0, NULL, ?, ?)
    `).run(row.memory_id, row.category, row.entity_id, row.entity_type,
           row.summary, row.detail_json, row.importance, row.created_at, row.updated_at);

    return row;
  }

  recallLong(
    category: string,
    opts?: { entity_id?: string; limit?: number; min_importance?: number },
  ): LongTermMemory[] {
    let sql = 'SELECT * FROM cortex_memory_long WHERE category = ?';
    const params: unknown[] = [category];

    if (opts?.entity_id) {
      sql += ' AND entity_id = ?';
      params.push(opts.entity_id);
    }
    if (opts?.min_importance !== undefined) {
      sql += ' AND importance >= ?';
      params.push(opts.min_importance);
    }
    sql += ' ORDER BY importance DESC, updated_at DESC';
    if (opts?.limit) {
      sql += ' LIMIT ?';
      params.push(opts.limit);
    }

    const rows = this.db.prepare(sql).all(...params) as LongTermMemory[];

    // Touch access_count
    const updateStmt = this.db.prepare(`
      UPDATE cortex_memory_long
      SET access_count = access_count + 1, last_accessed = ?
      WHERE memory_id = ?
    `);
    const now = new Date().toISOString();
    for (const row of rows) {
      updateStmt.run(now, row.memory_id);
    }

    return rows;
  }

  forgetLong(memoryId: string): void {
    this.db.prepare('DELETE FROM cortex_memory_long WHERE memory_id = ?').run(memoryId);
  }

  /* ── semantic (vector) memory ── */

  /**
   * Store a long-term memory AND embed it for semantic search.
   * Falls back to regular memorize() if semantic memory is not attached.
   */
  async memorizeWithEmbedding(
    category: string,
    summary: string,
    detail: unknown,
    opts?: { entity_id?: string; entity_type?: string; importance?: number },
  ): Promise<{ memory: LongTermMemory; vector?: SemanticMemoryRecord }> {
    const memory = this.memorize(category, summary, detail, opts);

    let vector: SemanticMemoryRecord | undefined;
    if (this.semanticMemory) {
      try {
        // Embed the summary text for semantic recall
        vector = await this.semanticMemory.store(summary, memory.memory_id);
      } catch {
        // Embedding failure is non-critical — memory is still stored in DB
      }
    }

    return { memory, vector };
  }

  /**
   * Search memories by semantic similarity to a query string.
   * Returns matching long-term memory records ranked by relevance.
   */
  async semanticRecall(query: string, k = 5): Promise<Array<LongTermMemory & { similarity: number }>> {
    if (!this.semanticMemory) return [];

    const vectorResults = await this.semanticMemory.search(query, k);
    const results: Array<LongTermMemory & { similarity: number }> = [];

    for (const vr of vectorResults) {
      try {
        const mem = this.db.prepare(
          'SELECT * FROM cortex_memory_long WHERE memory_id = ?',
        ).get(vr.memory_id) as LongTermMemory | undefined;
        if (mem) {
          // Touch access count
          this.db.prepare(
            'UPDATE cortex_memory_long SET access_count = access_count + 1, last_accessed = ? WHERE memory_id = ?',
          ).run(new Date().toISOString(), mem.memory_id);
          results.push({ ...mem, similarity: vr.similarity ?? 0 });
        }
      } catch {
        // Individual lookup failure is non-critical
      }
    }

    return results;
  }

  /* ── patterns ── */

  recordObservation(
    type: string,
    description: string,
    evidence: unknown,
  ): BehavioralPattern {
    const now = new Date().toISOString();

    // Check for existing pattern
    const existing = this.db.prepare(`
      SELECT * FROM cortex_memory_patterns WHERE pattern_type = ? AND description = ? AND active = 1
    `).get(type, description) as BehavioralPattern | undefined;

    if (existing) {
      let evidenceArr: unknown[];
      try { evidenceArr = JSON.parse(existing.evidence_json); } catch { evidenceArr = []; }
      evidenceArr.push(evidence);
      if (evidenceArr.length > this.maxPatternEvidence) {
        evidenceArr = evidenceArr.slice(-this.maxPatternEvidence);
      }
      const newCount = existing.occurrence_count + 1;
      const confidence = Math.min(newCount / 5, 1.0);

      this.db.prepare(`
        UPDATE cortex_memory_patterns
        SET evidence_json = ?, occurrence_count = ?, confidence = ?, last_seen = ?
        WHERE pattern_id = ?
      `).run(JSON.stringify(evidenceArr), newCount, confidence, now, existing.pattern_id);

      return {
        ...existing,
        evidence_json: JSON.stringify(evidenceArr),
        occurrence_count: newCount,
        confidence,
        last_seen: now,
      };
    }

    const id = randomUUID();
    const row: BehavioralPattern = {
      pattern_id: id,
      pattern_type: type,
      description,
      evidence_json: JSON.stringify([evidence]),
      confidence: 0.2,
      occurrence_count: 1,
      first_seen: now,
      last_seen: now,
      active: 1,
    };

    this.db.prepare(`
      INSERT INTO cortex_memory_patterns
        (pattern_id, pattern_type, description, evidence_json, confidence,
         occurrence_count, first_seen, last_seen, active)
      VALUES (?, ?, ?, ?, ?, 1, ?, ?, 1)
    `).run(row.pattern_id, row.pattern_type, row.description,
           row.evidence_json, row.confidence, row.first_seen, row.last_seen);

    return row;
  }

  findPatterns(opts?: { type?: string; min_confidence?: number; active_only?: boolean }): BehavioralPattern[] {
    let sql = 'SELECT * FROM cortex_memory_patterns WHERE 1=1';
    const params: unknown[] = [];

    if (opts?.active_only !== false) {
      sql += ' AND active = 1';
    }
    if (opts?.type) {
      sql += ' AND pattern_type = ?';
      params.push(opts.type);
    }
    if (opts?.min_confidence !== undefined) {
      sql += ' AND confidence >= ?';
      params.push(opts.min_confidence);
    }
    sql += ' ORDER BY confidence DESC, occurrence_count DESC';

    return this.db.prepare(sql).all(...params) as BehavioralPattern[];
  }

  deactivatePattern(patternId: string): void {
    this.db.prepare('UPDATE cortex_memory_patterns SET active = 0 WHERE pattern_id = ?').run(patternId);
  }

  /* ── context aggregator ── */

  getContext(
    contextKey: string,
    opts?: { categories?: string[]; pattern_types?: string[] },
  ): MemoryContext {
    const short_term = this.recall(contextKey);
    const categories = opts?.categories ?? [];
    let long_term: LongTermMemory[] = [];
    if (categories.length > 0) {
      for (const cat of categories) {
        long_term = long_term.concat(this.recallLong(cat, { limit: 10 }));
      }
    } else {
      long_term = this.db.prepare(`
        SELECT * FROM cortex_memory_long ORDER BY importance DESC LIMIT 20
      `).all() as LongTermMemory[];
    }

    const patternOpts: { type?: string } = {};
    if (opts?.pattern_types && opts.pattern_types.length === 1) {
      patternOpts.type = opts.pattern_types[0];
    }
    const patterns = this.findPatterns(patternOpts);

    return { short_term, long_term, patterns };
  }

  /* ── lifecycle ── */

  startCleanupTimer(): void {
    if (this.cleanupTimer) return;
    this.cleanupTimer = setInterval(() => this.expireStale(), this.cleanupIntervalMs);
    if (this.cleanupTimer.unref) this.cleanupTimer.unref();
  }

  stopCleanupTimer(): void {
    if (this.cleanupTimer) {
      clearInterval(this.cleanupTimer);
      this.cleanupTimer = null;
    }
  }
}
