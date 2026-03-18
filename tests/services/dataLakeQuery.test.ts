/**
 * DataLakeQuery Service — test suite
 *
 * Covers: initialize/close lifecycle, getDataLakeStats() (fs-based),
 *         runCustomQuery (in-memory DuckDB), and factory function.
 *
 * Note: DuckDB query methods (getUserGrowthMetrics, getRevenueMetrics, etc.)
 * depend on JSONL event files existing in the data lake directory. Those are
 * integration-level tests that require fixture files and are not tested here.
 * We focus on: lifecycle, stats (fs), and runCustomQuery.
 */

import { describe, it, before, after, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  DataLakeQuery,
  createDataLakeQuery,
} from '../../dist-app/services/dataLakeQuery.js';

// ─── Lifecycle ────────────────────────────────────────────────────────────────

describe('DataLakeQuery — lifecycle', () => {
  it('initialize() creates a DuckDB connection', async () => {
    const q = new DataLakeQuery();
    await q.initialize();
    // If initialized, runCustomQuery should work
    const result = await q.runCustomQuery('SELECT 42 as answer');
    assert.ok(Array.isArray(result));
    assert.equal(result[0].answer, 42);
    await q.close();
  });

  it('initialize() is idempotent — calling twice does not throw', async () => {
    const q = new DataLakeQuery();
    await q.initialize();
    await assert.doesNotReject(q.initialize());
    await q.close();
  });

  it('close() can be called on uninitialized instance without error', async () => {
    const q = new DataLakeQuery();
    await assert.doesNotReject(q.close());
  });

  it('close() cleans up — double close does not throw', async () => {
    const q = new DataLakeQuery();
    await q.initialize();
    await q.close();
    await assert.doesNotReject(q.close());
  });
});

// ─── runCustomQuery() ─────────────────────────────────────────────────────────

describe('DataLakeQuery — runCustomQuery()', () => {
  let q: DataLakeQuery;

  before(async () => {
    q = new DataLakeQuery();
    await q.initialize();
  });

  after(async () => {
    await q.close();
  });

  it('runs a simple SELECT and returns rows', async () => {
    const result = await q.runCustomQuery('SELECT 1 + 1 AS total');
    assert.ok(Array.isArray(result));
    assert.equal(result.length, 1);
    assert.equal(result[0].total, 2);
  });

  it('returns multiple rows from VALUES', async () => {
    const result = await q.runCustomQuery(
      "SELECT * FROM (VALUES (1, 'a'), (2, 'b'), (3, 'c')) AS t(num, letter)",
    );
    assert.equal(result.length, 3);
    assert.equal(Number(result[0].num), 1);
    assert.equal(result[2].letter, 'c');
  });

  it('returns empty array for queries with no results', async () => {
    const result = await q.runCustomQuery(
      "SELECT * FROM (VALUES (1)) AS t(x) WHERE x = 999",
    );
    assert.ok(Array.isArray(result));
    assert.equal(result.length, 0);
  });

  it('can run aggregation queries', async () => {
    const result = await q.runCustomQuery(
      "SELECT SUM(n) as total FROM (VALUES (10), (20), (30)) AS t(n)",
    );
    // DuckDB may return BigInt for integer results
    assert.equal(Number(result[0].total), 60);
  });

  it('can run string operations', async () => {
    const result = await q.runCustomQuery(
      "SELECT UPPER('hello') as up, LOWER('WORLD') as lo",
    );
    assert.equal(result[0].up, 'HELLO');
    assert.equal(result[0].lo, 'world');
  });

  it('throws on invalid SQL', async () => {
    await assert.rejects(
      q.runCustomQuery('SELECT * FROM nonexistent_table_xyz'),
      /nonexistent_table_xyz|does not exist|Table/i,
    );
  });
});

// ─── getDataLakeStats() ───────────────────────────────────────────────────────

describe('DataLakeQuery — getDataLakeStats()', () => {
  // DATA_LAKE_ROOT is a module-level constant evaluated at import time,
  // so we use the actual default path (process.cwd()/data-lake) for tests.
  const lakeRoot = path.join(process.cwd(), 'data-lake');
  const testEventsRoot = path.join(lakeRoot, 'events');
  // Unique test prefix to avoid collisions with any real data
  const TEST_PREFIX = 'arc-test-';

  afterEach(() => {
    // Clean up only our test category directories
    if (fs.existsSync(testEventsRoot)) {
      for (const entry of fs.readdirSync(testEventsRoot)) {
        if (entry.startsWith(`category=${TEST_PREFIX}`)) {
          fs.rmSync(path.join(testEventsRoot, entry), { recursive: true, force: true });
        }
      }
    }
  });

  it('returns zero stats when events directory does not exist', async () => {
    // Use a non-existent sub-path to test missing directory
    const q = new DataLakeQuery();
    // When no data-lake/events directory, stats should be zeros
    // This only holds if the directory genuinely doesn't exist
    if (!fs.existsSync(testEventsRoot)) {
      const stats = await q.getDataLakeStats();
      assert.equal(stats.total_categories, 0);
      assert.equal(stats.total_files, 0);
      assert.equal(Number(stats.total_size_mb), 0);
      assert.deepEqual(stats.categories, []);
    } else {
      // events dir exists (has real data), just verify shape
      const stats = await q.getDataLakeStats();
      assert.ok('total_categories' in stats);
      assert.ok('total_files' in stats);
      assert.ok('total_size_mb' in stats);
      assert.ok(Array.isArray(stats.categories));
    }
  });

  it('total_size_mb is returned as a string from toFixed(2)', async () => {
    const q = new DataLakeQuery();
    const stats = await q.getDataLakeStats();
    // The service uses .toFixed(2) which returns a string
    assert.equal(typeof stats.total_size_mb, 'string');
  });

  it('counts one test category when one category directory exists', async () => {
    const categoryName = `${TEST_PREFIX}user`;
    const dateDir = path.join(testEventsRoot, `category=${categoryName}`, 'date=2026-01-01');
    fs.mkdirSync(dateDir, { recursive: true });
    fs.writeFileSync(path.join(dateDir, 'events.jsonl'), '{"event_type":"user.created"}\n');

    const q = new DataLakeQuery();
    const stats = await q.getDataLakeStats();

    const testCat = stats.categories.find((c: any) => c.category === categoryName);
    assert.ok(testCat, `Should find test category '${categoryName}'`);
    assert.equal(testCat.files, 1);
    assert.ok(stats.total_categories >= 1);
    assert.ok(stats.total_files >= 1);
  });

  it('counts multiple files in the same test category', async () => {
    const categoryName = `${TEST_PREFIX}nft`;
    const dateDir = path.join(testEventsRoot, `category=${categoryName}`, 'date=2026-01-01');
    fs.mkdirSync(dateDir, { recursive: true });

    for (let i = 0; i < 3; i++) {
      fs.writeFileSync(path.join(dateDir, `events-${i}.jsonl`), '{"event_type":"nft.mint"}\n');
    }

    const q = new DataLakeQuery();
    const stats = await q.getDataLakeStats();

    const testCat = stats.categories.find((c: any) => c.category === categoryName);
    assert.ok(testCat, 'Should find nft test category');
    assert.equal(testCat.files, 3);
  });

  it('counts multiple test categories', async () => {
    for (const name of ['transaction', 'artwork']) {
      const categoryName = `${TEST_PREFIX}${name}`;
      const dateDir = path.join(testEventsRoot, `category=${categoryName}`, 'date=2026-01-01');
      fs.mkdirSync(dateDir, { recursive: true });
      fs.writeFileSync(path.join(dateDir, 'events.jsonl'), `{"event_category":"${name}"}\n`);
    }

    const q = new DataLakeQuery();
    const stats = await q.getDataLakeStats();

    const catNames = stats.categories.map((c: any) => c.category);
    assert.ok(catNames.includes(`${TEST_PREFIX}transaction`));
    assert.ok(catNames.includes(`${TEST_PREFIX}artwork`));
  });

  it('ignores non-directory items in events folder', async () => {
    fs.mkdirSync(testEventsRoot, { recursive: true });
    // Write a file directly in events/ (not a directory)
    const testFile = path.join(testEventsRoot, `${TEST_PREFIX}readme.txt`);
    fs.writeFileSync(testFile, 'ignore me');

    const q = new DataLakeQuery();
    const stats = await q.getDataLakeStats();

    // The test file should not appear as a category
    const found = stats.categories.find((c: any) => c.category === `${TEST_PREFIX}readme.txt`);
    assert.equal(found, undefined, 'Plain files should not be counted as categories');

    // Cleanup
    fs.rmSync(testFile, { force: true });
  });
});

// ─── factory function ─────────────────────────────────────────────────────────

describe('DataLakeQuery — createDataLakeQuery()', () => {
  it('returns an initialized DataLakeQuery instance', async () => {
    const q = await createDataLakeQuery();
    assert.ok(q instanceof DataLakeQuery);

    // Should be able to run queries immediately
    const result = await q.runCustomQuery('SELECT 99 AS val');
    assert.equal(result[0].val, 99);

    await q.close();
  });
});
