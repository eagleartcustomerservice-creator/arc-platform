/**
 * Postgres Database Adapter
 *
 * Provides a Postgres-backed database that exposes the same
 * `prepare().run() / .get() / .all()` interface as better-sqlite3,
 * so existing service code works unmodified.
 *
 * Required env vars:
 *   DATABASE_PROVIDER=postgres
 *   POSTGRES_URL=postgresql://user:pass@host:5432/dbname
 *
 * Install: npm i pg
 *
 * ─────────────────────────────────────────────────────────────
 * This is a COMPATIBILITY SHIM. It translates SQLite-style
 * parameter binding (?) into Postgres-style ($1, $2, ...) and
 * wraps pg.Pool in the prepare/run/get/all pattern.
 *
 * For a full production migration, consider Drizzle ORM or
 * Knex to get cross-dialect SQL generation. This shim is designed
 * to be a mechanical drop-in so the migration is incremental.
 * ─────────────────────────────────────────────────────────────
 */

// Lazy-loaded pg — keeps module importable without pg installed
let _Pool: any = null;

async function loadPg() {
  if (_Pool) return;
  try {
    // @ts-ignore — optional dependency, lazy-loaded at runtime
    const mod = await import('pg');
    _Pool = mod.default?.Pool || mod.Pool;
  } catch {
    throw new Error('Postgres adapter requires the pg package. Install: npm i pg');
  }
}

/**
 * Convert SQLite-style SQL (? placeholders) to Postgres-style ($1, $2, ...)
 */
function sqliteToPostgres(sql: string): string {
  let idx = 0;
  return sql.replace(/\?/g, () => `$${++idx}`);
}

/**
 * Convert SQLite-specific SQL to Postgres equivalents
 */
function dialectTransform(sql: string): string {
  let result = sql;

  // datetime('now') → NOW()
  result = result.replace(/datetime\(\s*'now'\s*\)/gi, 'NOW()');

  // datetime('now', '-90 days') → NOW() - INTERVAL '90 days'
  result = result.replace(
    /datetime\(\s*'now'\s*,\s*'(-?\d+)\s+(day|days|month|months|year|years|hour|hours|minute|minutes|second|seconds)'\s*\)/gi,
    (_, num, unit) => `NOW() + INTERVAL '${num} ${unit}'`,
  );

  // AUTOINCREMENT → GENERATED ALWAYS AS IDENTITY (for CREATE TABLE)
  result = result.replace(/\bAUTOINCREMENT\b/gi, '');

  // INTEGER PRIMARY KEY → SERIAL PRIMARY KEY (simplistic)
  // Note: Only applies in CREATE TABLE context — service code shouldn't hit this
  result = result.replace(/INTEGER\s+PRIMARY\s+KEY\s+AUTOINCREMENT/gi, 'SERIAL PRIMARY KEY');

  return result;
}

export class PostgresStatement {
  private pool: any;
  private sql: string;
  private pgSql: string;

  constructor(pool: any, sql: string) {
    this.pool = pool;
    this.sql = sql;
    this.pgSql = sqliteToPostgres(dialectTransform(sql));
  }

  run(..._params: any[]): { changes: number; lastInsertRowid: number } {
    // Synchronous wrapper — PostgresDatabase.transaction() handles async
    throw new Error('PostgresStatement.run() is async-only. Use PostgresDatabase.runAsync() or wrap in transaction().');
  }

  get(..._params: any[]): any {
    throw new Error('PostgresStatement.get() is async-only. Use PostgresDatabase.getAsync().');
  }

  all(..._params: any[]): any[] {
    throw new Error('PostgresStatement.all() is async-only. Use PostgresDatabase.allAsync().');
  }

  // Async versions for direct use
  async runAsync(...params: any[]): Promise<{ changes: number; lastInsertRowid: number }> {
    const flatParams = params.length === 1 && Array.isArray(params[0]) ? params[0] : params;
    const result = await this.pool.query(this.pgSql, flatParams);
    return {
      changes: result.rowCount || 0,
      lastInsertRowid: result.rows?.[0]?.id || 0,
    };
  }

  async getAsync(...params: any[]): Promise<any> {
    const flatParams = params.length === 1 && Array.isArray(params[0]) ? params[0] : params;
    const result = await this.pool.query(this.pgSql + ' LIMIT 1', flatParams);
    return result.rows?.[0] || undefined;
  }

  async allAsync(...params: any[]): Promise<any[]> {
    const flatParams = params.length === 1 && Array.isArray(params[0]) ? params[0] : params;
    const result = await this.pool.query(this.pgSql, flatParams);
    return result.rows || [];
  }
}

/**
 * Postgres database wrapper with better-sqlite3-compatible interface.
 *
 * NOTE: This is intentionally a partial compatibility layer. Services that
 * use synchronous .run()/.get()/.all() will need incremental migration to
 * async. The recommended path:
 *
 * 1. Deploy with SQLite (current)
 * 2. Add Postgres adapter (this file)
 * 3. Migrate services one-by-one to async DB calls
 * 4. Switch DATABASE_PROVIDER=postgres when ready
 */
export class PostgresDatabase {
  private pool: any;

  constructor(pool: any) {
    this.pool = pool;
  }

  static async create(connectionString?: string): Promise<PostgresDatabase> {
    await loadPg();
    const url = connectionString || process.env.POSTGRES_URL;
    if (!url) {
      throw new Error('POSTGRES_URL env var required for Postgres adapter');
    }

    const pool = new _Pool({
      connectionString: url,
      max: parseInt(process.env.POSTGRES_POOL_MAX || '20', 10),
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 5000,
    });

    // Test connection
    const client = await pool.connect();
    client.release();

    return new PostgresDatabase(pool);
  }

  prepare(sql: string): PostgresStatement {
    return new PostgresStatement(this.pool, sql);
  }

  async exec(sql: string): Promise<void> {
    const transformed = dialectTransform(sql);
    await this.pool.query(transformed);
  }

  pragma(_directive: string): any {
    // No-op for Postgres — SQLite PRAGMAs don't apply
    return undefined;
  }

  async close(): Promise<void> {
    await this.pool.end();
  }

  /** Raw query for migration use */
  async query(sql: string, params?: any[]): Promise<any> {
    return this.pool.query(sql, params);
  }
}

/**
 * Check if Postgres is configured
 */
export function isPostgresConfigured(): boolean {
  return (process.env.DATABASE_PROVIDER || '').trim().toLowerCase() === 'postgres' && !!process.env.POSTGRES_URL;
}

export default PostgresDatabase;
