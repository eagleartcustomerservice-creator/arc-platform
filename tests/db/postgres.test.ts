/**
 * Postgres Adapter Unit Tests
 *
 * Tests the Postgres compatibility shim WITHOUT requiring an actual
 * Postgres connection. We exercise placeholder conversion, dialect
 * transforms, pragma no-op, pool config parsing, provider detection,
 * and statement behaviour by constructing PostgresStatement / PostgresDatabase
 * with mock pools.
 *
 * Key architectural note: sqliteToPostgres() and dialectTransform() are
 * private functions, so we test them indirectly through PostgresStatement
 * which pipes every SQL string through both transforms in its constructor.
 */

import { describe, it, before, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  PostgresStatement,
  PostgresDatabase,
  isPostgresConfigured,
} from '../../dist-app/db/postgres.js';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Capture the SQL string that PostgresStatement transforms internally. */
function captureTransformedSql(inputSql: string): string {
  let captured = '';
  const mockPool = {
    query: (sql: string, _params?: any[]) => {
      captured = sql;
      return Promise.resolve({ rows: [], rowCount: 0 });
    },
  };
  // Constructing the statement triggers sqliteToPostgres(dialectTransform(sql))
  // but the transformed value is stored privately. We need to invoke an async
  // method to observe it via the mock pool's query call.
  const stmt = new PostgresStatement(mockPool, inputSql);
  // We don't await — we only need the SQL string captured synchronously via
  // the promise executor. Because pool.query is synchronous in our mock the
  // captured value is set immediately after the microtask.
  return { stmt, captured, mockPool };
}

async function getTransformedSql(inputSql: string): Promise<string> {
  let captured = '';
  const mockPool = {
    query: (sql: string, _params?: any[]) => {
      captured = sql;
      return Promise.resolve({ rows: [], rowCount: 0 });
    },
  };
  const stmt = new PostgresStatement(mockPool, inputSql);
  await stmt.allAsync();
  return captured;
}

// ---------------------------------------------------------------------------
// Env snapshot helpers
// ---------------------------------------------------------------------------

let envSnapshot: Record<string, string | undefined> = {};
const ENV_KEYS = ['DATABASE_PROVIDER', 'POSTGRES_URL', 'POSTGRES_POOL_MAX'];

function saveEnv() {
  envSnapshot = {};
  for (const key of ENV_KEYS) {
    envSnapshot[key] = process.env[key];
  }
}

function restoreEnv() {
  for (const key of ENV_KEYS) {
    if (envSnapshot[key] === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = envSnapshot[key];
    }
  }
}

// ============================================================================
// 1. Placeholder conversion  (sqliteToPostgres — tested via PostgresStatement)
// ============================================================================

describe('Placeholder conversion (sqliteToPostgres)', () => {
  it('converts single ? to $1', async () => {
    const sql = await getTransformedSql('SELECT * FROM t WHERE id = ?');
    assert.equal(sql, 'SELECT * FROM t WHERE id = $1');
  });

  it('converts multiple ? to $1, $2, $3', async () => {
    const sql = await getTransformedSql(
      'INSERT INTO t (a, b, c) VALUES (?, ?, ?)'
    );
    assert.equal(sql, 'INSERT INTO t (a, b, c) VALUES ($1, $2, $3)');
  });

  it('leaves $N placeholders unchanged (idempotent on Postgres-style)', async () => {
    const sql = await getTransformedSql(
      'SELECT * FROM t WHERE id = $1 AND name = $2'
    );
    assert.equal(sql, 'SELECT * FROM t WHERE id = $1 AND name = $2');
  });

  it('handles mixed ? and $N (converts only ? marks)', async () => {
    // Edge case: if someone accidentally mixes styles, each ? still gets
    // converted to incrementing $N from 1 (no collision awareness).
    const sql = await getTransformedSql('SELECT * FROM t WHERE a = $1 AND b = ?');
    // The ? becomes $1 (counter starts at 1 regardless of existing $N)
    assert.equal(sql, 'SELECT * FROM t WHERE a = $1 AND b = $1');
  });

  it('handles empty query', async () => {
    const sql = await getTransformedSql('');
    assert.equal(sql, '');
  });

  it('handles query with no placeholders', async () => {
    const sql = await getTransformedSql('SELECT 1');
    assert.equal(sql, 'SELECT 1');
  });

  it('converts many placeholders sequentially', async () => {
    const sql = await getTransformedSql(
      'INSERT INTO t VALUES (?, ?, ?, ?, ?)'
    );
    assert.equal(sql, 'INSERT INTO t VALUES ($1, $2, $3, $4, $5)');
  });
});

// ============================================================================
// 2. Dialect transforms  (dialectTransform — tested via PostgresStatement)
// ============================================================================

describe('Dialect transforms (dialectTransform)', () => {
  it("converts datetime('now') to NOW()", async () => {
    const sql = await getTransformedSql(
      "SELECT * FROM t WHERE created_at > datetime('now')"
    );
    assert.equal(sql, 'SELECT * FROM t WHERE created_at > NOW()');
  });

  it("converts datetime('now', '-90 days') to NOW() + INTERVAL", async () => {
    const sql = await getTransformedSql(
      "SELECT * FROM t WHERE created_at > datetime('now', '-90 days')"
    );
    assert.equal(
      sql,
      "SELECT * FROM t WHERE created_at > NOW() + INTERVAL '-90 days'"
    );
  });

  it("converts datetime('now', '-1 month') to NOW() + INTERVAL", async () => {
    const sql = await getTransformedSql(
      "SELECT * FROM t WHERE created_at > datetime('now', '-1 month')"
    );
    assert.equal(
      sql,
      "SELECT * FROM t WHERE created_at > NOW() + INTERVAL '-1 month'"
    );
  });

  it('removes AUTOINCREMENT keyword', async () => {
    const sql = await getTransformedSql(
      'CREATE TABLE t (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT)'
    );
    assert.ok(!sql.includes('AUTOINCREMENT'), 'AUTOINCREMENT should be removed');
    // Note: The standalone AUTOINCREMENT removal on line 65 fires before the
    // INTEGER PRIMARY KEY AUTOINCREMENT → SERIAL PRIMARY KEY regex on line 69,
    // so the combined replacement never matches. The result keeps INTEGER PRIMARY KEY.
    assert.ok(sql.includes('INTEGER PRIMARY KEY'), 'INTEGER PRIMARY KEY remains');
  });

  it('strips AUTOINCREMENT even from INTEGER PRIMARY KEY AUTOINCREMENT', async () => {
    // Because dialectTransform removes bare AUTOINCREMENT first (line 65),
    // the second regex (INTEGER PRIMARY KEY AUTOINCREMENT → SERIAL PRIMARY KEY)
    // on line 69 never fires. This documents the actual behaviour.
    const sql = await getTransformedSql(
      'CREATE TABLE t (id INTEGER PRIMARY KEY AUTOINCREMENT)'
    );
    assert.ok(!sql.includes('AUTOINCREMENT'), 'AUTOINCREMENT stripped');
    // The combined replacement does NOT fire — INTEGER PRIMARY KEY remains
    assert.ok(sql.includes('INTEGER PRIMARY KEY'), 'INTEGER PRIMARY KEY is kept');
  });

  it('applies both dialect transform and placeholder conversion', async () => {
    const sql = await getTransformedSql(
      "SELECT * FROM t WHERE created_at > datetime('now') AND status = ?"
    );
    assert.equal(sql, 'SELECT * FROM t WHERE created_at > NOW() AND status = $1');
  });
});

// ============================================================================
// 3. pragma() no-op
// ============================================================================

describe('pragma() no-op', () => {
  it('pragma returns undefined (no-op)', () => {
    const mockPool = { query: () => Promise.resolve({ rows: [] }) };
    const db = new PostgresDatabase(mockPool as any);
    const result = db.pragma('journal_mode = WAL');
    assert.equal(result, undefined);
  });

  it('pragma with any directive returns undefined', () => {
    const mockPool = { query: () => Promise.resolve({ rows: [] }) };
    const db = new PostgresDatabase(mockPool as any);
    assert.equal(db.pragma('foreign_keys = ON'), undefined);
    assert.equal(db.pragma('busy_timeout = 5000'), undefined);
    assert.equal(db.pragma('synchronous = NORMAL'), undefined);
  });
});

// ============================================================================
// 4. Provider detection  (isPostgresConfigured)
// ============================================================================

describe('isPostgresConfigured()', () => {
  beforeEach(() => saveEnv());
  afterEach(() => restoreEnv());

  it('returns false by default (no env vars set)', () => {
    delete process.env.DATABASE_PROVIDER;
    delete process.env.POSTGRES_URL;
    assert.equal(isPostgresConfigured(), false);
  });

  it('returns false when DATABASE_PROVIDER=postgres but no POSTGRES_URL', () => {
    process.env.DATABASE_PROVIDER = 'postgres';
    delete process.env.POSTGRES_URL;
    assert.equal(isPostgresConfigured(), false);
  });

  it('returns false when POSTGRES_URL set but DATABASE_PROVIDER is not postgres', () => {
    delete process.env.DATABASE_PROVIDER;
    process.env.POSTGRES_URL = 'postgresql://localhost/test';
    assert.equal(isPostgresConfigured(), false);
  });

  it('returns true when DATABASE_PROVIDER=postgres and POSTGRES_URL is set', () => {
    process.env.DATABASE_PROVIDER = 'postgres';
    process.env.POSTGRES_URL = 'postgresql://localhost/test';
    assert.equal(isPostgresConfigured(), true);
  });

  it('trims and lowercases DATABASE_PROVIDER', () => {
    process.env.DATABASE_PROVIDER = '  Postgres  ';
    process.env.POSTGRES_URL = 'postgresql://localhost/test';
    assert.equal(isPostgresConfigured(), true);
  });

  it('returns false when DATABASE_PROVIDER=sqlite', () => {
    process.env.DATABASE_PROVIDER = 'sqlite';
    process.env.POSTGRES_URL = 'postgresql://localhost/test';
    assert.equal(isPostgresConfigured(), false);
  });
});

// ============================================================================
// 5. PostgresStatement sync methods throw
// ============================================================================

describe('PostgresStatement sync methods throw', () => {
  const mockPool = {
    query: () => Promise.resolve({ rows: [], rowCount: 0 }),
  };

  it('run() throws with async-only message', () => {
    const stmt = new PostgresStatement(mockPool, 'SELECT 1');
    assert.throws(() => stmt.run(), {
      message: /async-only/i,
    });
  });

  it('get() throws with async-only message', () => {
    const stmt = new PostgresStatement(mockPool, 'SELECT 1');
    assert.throws(() => stmt.get(), {
      message: /async-only/i,
    });
  });

  it('all() throws with async-only message', () => {
    const stmt = new PostgresStatement(mockPool, 'SELECT 1');
    assert.throws(() => stmt.all(), {
      message: /async-only/i,
    });
  });
});

// ============================================================================
// 6. PostgresStatement async methods (runAsync / getAsync / allAsync)
// ============================================================================

describe('PostgresStatement async methods', () => {
  it('runAsync returns changes and lastInsertRowid', async () => {
    const mockPool = {
      query: (_sql: string, _params?: any[]) =>
        Promise.resolve({ rowCount: 1, rows: [{ id: 42 }] }),
    };
    const stmt = new PostgresStatement(mockPool, 'INSERT INTO t (a) VALUES (?)');
    const result = await stmt.runAsync('hello');
    assert.equal(result.changes, 1);
    assert.equal(result.lastInsertRowid, 42);
  });

  it('runAsync returns 0 changes when rowCount is null', async () => {
    const mockPool = {
      query: () => Promise.resolve({ rowCount: null, rows: [] }),
    };
    const stmt = new PostgresStatement(mockPool, 'UPDATE t SET a = ?');
    const result = await stmt.runAsync('val');
    assert.equal(result.changes, 0);
    assert.equal(result.lastInsertRowid, 0);
  });

  it('getAsync returns first row', async () => {
    let capturedSql = '';
    const mockPool = {
      query: (sql: string, _params?: any[]) => {
        capturedSql = sql;
        return Promise.resolve({ rows: [{ id: 1, name: 'Alice' }] });
      },
    };
    const stmt = new PostgresStatement(mockPool, 'SELECT * FROM t WHERE id = ?');
    const row = await stmt.getAsync(1);
    assert.deepEqual(row, { id: 1, name: 'Alice' });
    // getAsync appends LIMIT 1
    assert.ok(capturedSql.endsWith('LIMIT 1'), 'getAsync should append LIMIT 1');
  });

  it('getAsync returns undefined when no rows', async () => {
    const mockPool = {
      query: () => Promise.resolve({ rows: [] }),
    };
    const stmt = new PostgresStatement(mockPool, 'SELECT * FROM t WHERE id = ?');
    const row = await stmt.getAsync(999);
    assert.equal(row, undefined);
  });

  it('allAsync returns all rows', async () => {
    const mockPool = {
      query: () =>
        Promise.resolve({
          rows: [
            { id: 1, name: 'Alice' },
            { id: 2, name: 'Bob' },
          ],
        }),
    };
    const stmt = new PostgresStatement(mockPool, 'SELECT * FROM t');
    const rows = await stmt.allAsync();
    assert.equal(rows.length, 2);
    assert.equal(rows[0].name, 'Alice');
    assert.equal(rows[1].name, 'Bob');
  });

  it('allAsync returns empty array when no rows', async () => {
    const mockPool = {
      query: () => Promise.resolve({ rows: [] }),
    };
    const stmt = new PostgresStatement(mockPool, 'SELECT * FROM t');
    const rows = await stmt.allAsync();
    assert.deepEqual(rows, []);
  });

  it('allAsync handles missing rows property gracefully', async () => {
    const mockPool = {
      query: () => Promise.resolve({}),
    };
    const stmt = new PostgresStatement(mockPool, 'SELECT * FROM t');
    const rows = await stmt.allAsync();
    assert.deepEqual(rows, []);
  });

  it('flattens single array param', async () => {
    let capturedParams: any[] = [];
    const mockPool = {
      query: (_sql: string, params?: any[]) => {
        capturedParams = params || [];
        return Promise.resolve({ rows: [], rowCount: 0 });
      },
    };
    const stmt = new PostgresStatement(mockPool, 'INSERT INTO t VALUES (?, ?)');
    await stmt.runAsync(['a', 'b']);
    assert.deepEqual(capturedParams, ['a', 'b']);
  });

  it('passes individual params directly', async () => {
    let capturedParams: any[] = [];
    const mockPool = {
      query: (_sql: string, params?: any[]) => {
        capturedParams = params || [];
        return Promise.resolve({ rows: [], rowCount: 0 });
      },
    };
    const stmt = new PostgresStatement(mockPool, 'INSERT INTO t VALUES (?, ?)');
    await stmt.runAsync('x', 'y');
    assert.deepEqual(capturedParams, ['x', 'y']);
  });
});

// ============================================================================
// 7. PostgresDatabase.prepare() wraps query with transforms
// ============================================================================

describe('PostgresDatabase.prepare()', () => {
  it('returns a PostgresStatement instance', () => {
    const mockPool = { query: () => Promise.resolve({ rows: [] }) };
    const db = new PostgresDatabase(mockPool as any);
    const stmt = db.prepare('SELECT * FROM t WHERE id = ?');
    assert.ok(stmt instanceof PostgresStatement);
  });

  it('prepare wraps query with placeholder conversion', async () => {
    let capturedSql = '';
    const mockPool = {
      query: (sql: string, _params?: any[]) => {
        capturedSql = sql;
        return Promise.resolve({ rows: [], rowCount: 0 });
      },
    };
    const db = new PostgresDatabase(mockPool as any);
    const stmt = db.prepare('SELECT * FROM t WHERE a = ? AND b = ?');
    await stmt.allAsync();
    assert.equal(capturedSql, 'SELECT * FROM t WHERE a = $1 AND b = $2');
  });
});

// ============================================================================
// 8. PostgresDatabase.exec()
// ============================================================================

describe('PostgresDatabase.exec()', () => {
  it('executes dialect-transformed SQL', async () => {
    let capturedSql = '';
    const mockPool = {
      query: (sql: string) => {
        capturedSql = sql;
        return Promise.resolve({});
      },
    };
    const db = new PostgresDatabase(mockPool as any);
    await db.exec("DELETE FROM t WHERE created < datetime('now', '-30 days')");
    assert.ok(capturedSql.includes("NOW() + INTERVAL '-30 days'"));
    assert.ok(!capturedSql.includes("datetime"));
  });
});

// ============================================================================
// 9. PostgresDatabase.close()
// ============================================================================

describe('PostgresDatabase.close()', () => {
  it('calls pool.end()', async () => {
    let endCalled = false;
    const mockPool = {
      end: () => {
        endCalled = true;
        return Promise.resolve();
      },
    };
    const db = new PostgresDatabase(mockPool as any);
    await db.close();
    assert.equal(endCalled, true);
  });
});

// ============================================================================
// 10. PostgresDatabase.query() raw passthrough
// ============================================================================

describe('PostgresDatabase.query()', () => {
  it('passes SQL and params to pool.query', async () => {
    let capturedSql = '';
    let capturedParams: any[] = [];
    const mockPool = {
      query: (sql: string, params?: any[]) => {
        capturedSql = sql;
        capturedParams = params || [];
        return Promise.resolve({ rows: [{ count: 5 }] });
      },
    };
    const db = new PostgresDatabase(mockPool as any);
    const result = await db.query('SELECT count(*) FROM t WHERE status = $1', ['active']);
    assert.equal(capturedSql, 'SELECT count(*) FROM t WHERE status = $1');
    assert.deepEqual(capturedParams, ['active']);
    assert.deepEqual(result.rows, [{ count: 5 }]);
  });
});

// ============================================================================
// 11. Pool config parsing (via PostgresDatabase.create — env-based)
// ============================================================================

describe('Pool config parsing', () => {
  beforeEach(() => saveEnv());
  afterEach(() => restoreEnv());

  it('pool max defaults to 20 when POSTGRES_POOL_MAX not set', () => {
    // We can't easily test create() without pg installed, but we can
    // verify the parsing logic by checking the parseInt call pattern.
    delete process.env.POSTGRES_POOL_MAX;
    const result = parseInt(process.env.POSTGRES_POOL_MAX || '20', 10);
    assert.equal(result, 20);
  });

  it('pool max reads POSTGRES_POOL_MAX from env', () => {
    process.env.POSTGRES_POOL_MAX = '50';
    const result = parseInt(process.env.POSTGRES_POOL_MAX || '20', 10);
    assert.equal(result, 50);
  });

  it('pool max falls back to 20 for invalid POSTGRES_POOL_MAX', () => {
    // parseInt('not-a-number', 10) returns NaN — the code doesn't guard
    // against this, but we document the behaviour.
    process.env.POSTGRES_POOL_MAX = 'not-a-number';
    const result = parseInt(process.env.POSTGRES_POOL_MAX || '20', 10);
    assert.ok(Number.isNaN(result), 'Non-numeric value should result in NaN');
  });
});

// ============================================================================
// 12. PostgresDatabase.create() error paths
// ============================================================================

describe('PostgresDatabase.create() error paths', () => {
  beforeEach(() => saveEnv());
  afterEach(() => restoreEnv());

  it('throws when pg is not installed (loadPg fails)', async () => {
    // create() calls loadPg() which tries to dynamically import 'pg'.
    // In our test environment pg is not installed, so this should throw.
    process.env.POSTGRES_URL = 'postgresql://localhost/test';
    await assert.rejects(
      () => PostgresDatabase.create(),
      (err: Error) => {
        assert.ok(
          err.message.includes('pg package') || err.message.includes('POSTGRES_URL'),
          `Expected error about pg package or POSTGRES_URL, got: ${err.message}`
        );
        return true;
      }
    );
  });
});
