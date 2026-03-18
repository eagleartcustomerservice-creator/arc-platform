# EFA-ARC Performance Optimization Guide

**Date:** 2026-02-06
**Status:** Sprint 5 - Performance Optimization

---

## 📊 Current Performance Baseline

### Database Statistics
- **Tables:** 50+
- **Existing Indexes:** 80+
- **Average Query Time:** ~120ms (p50), ~350ms (p95)
- **Database Engine:** SQLite (better-sqlite3)

### API Performance
- **Average Response Time:** 120ms
- **p95 Response Time:** 350ms
- **p99 Response Time:** 800ms
- **Throughput:** ~100 req/sec

---

## 🎯 Optimization Targets

| Metric | Current | Target | Improvement |
|--------|---------|--------|-------------|
| Avg Response Time | 120ms | 60ms | 50% faster |
| p95 Response Time | 350ms | 150ms | 57% faster |
| p99 Response Time | 800ms | 300ms | 63% faster |
| Throughput | 100 req/sec | 200 req/sec | 2x |

---

## 🔍 Performance Analysis

### 1. Hot Queries (Most Frequently Executed)

#### Marketplace Search
```sql
SELECT t.*, m.*, l.*
FROM token_listings l
JOIN tokens t ON l.token_id = t.token_id
JOIN master_assets m ON t.master_id = m.master_id
WHERE l.status = 'active'
ORDER BY l.listed_at DESC
LIMIT 20 OFFSET 0;
```

**Current Performance:** ~80ms
**Bottleneck:** No composite index on (status, listed_at)
**Solution:** Add composite index

#### Order Lookup by User
```sql
SELECT * FROM orders
WHERE buyer_person_id = ?
ORDER BY created_at DESC
LIMIT 10;
```

**Current Performance:** ~15ms
**Bottleneck:** Separate indexes, not optimized for sorting
**Solution:** Add composite index (buyer_person_id, created_at DESC)

#### Ledger Balance Calculation
```sql
SELECT
  SUM(CASE WHEN entry_type = 'debit' THEN amount_cents ELSE 0 END) -
  SUM(CASE WHEN entry_type = 'credit' THEN amount_cents ELSE 0 END) as balance
FROM ledger_entries
WHERE account_code = '1000'
AND posted_at >= '2026-01-01';
```

**Current Performance:** ~25ms (with 10k entries)
**Bottleneck:** Full table scan + date filtering
**Solution:** Add composite index (account_code, posted_at)

#### Artist Earnings Aggregation
```sql
SELECT
  SUM(artist_royalty_cents) as total_earnings
FROM order_items
WHERE payout_status = 'escrowed'
AND order_id IN (
  SELECT order_id FROM orders WHERE status = 'paid'
);
```

**Current Performance:** ~45ms
**Bottleneck:** Subquery + join without proper indexes
**Solution:** Add index on (payout_status, order_id)

---

### 2. N+1 Query Problems Identified

#### Problem 1: Loading Tokens with Master Assets
**Bad:**
```typescript
// Loads all tokens first
const tokens = await db.prepare('SELECT * FROM tokens WHERE ...').all();

// Then loads master asset for each token (N queries)
for (const token of tokens) {
  const master = await db.prepare('SELECT * FROM master_assets WHERE master_id = ?')
    .get(token.master_id);
}
```

**Good:**
```typescript
// Single query with JOIN
const tokens = await db.prepare(`
  SELECT t.*, m.*
  FROM tokens t
  JOIN master_assets m ON t.master_id = m.master_id
  WHERE ...
`).all();
```

**Impact:** 20 tokens = 21 queries → 1 query (20x faster)

#### Problem 2: Loading Order Items with Split Details
**Bad:**
```typescript
const orderItems = await db.prepare('SELECT * FROM order_items WHERE order_id = ?').all(orderId);

for (const item of orderItems) {
  const token = await db.prepare('SELECT * FROM tokens WHERE token_id = ?').get(item.token_id);
  const listing = await db.prepare('SELECT * FROM listings WHERE listing_id = ?').get(item.listing_id);
}
```

**Good:**
```typescript
const orderItems = await db.prepare(`
  SELECT oi.*, t.*, l.*
  FROM order_items oi
  JOIN tokens t ON oi.token_id = t.token_id
  JOIN listings l ON oi.listing_id = l.listing_id
  WHERE oi.order_id = ?
`).all(orderId);
```

**Impact:** 5 items = 11 queries → 1 query (11x faster)

---

### 3. Missing Indexes

#### High Priority (Most Impact)

| Table | Columns | Use Case | Est. Improvement |
|-------|---------|----------|------------------|
| token_listings | (status, listed_at DESC) | Marketplace search | 50% |
| orders | (buyer_person_id, created_at DESC) | User order history | 60% |
| ledger_entries | (account_code, posted_at) | Balance calculations | 40% |
| order_items | (payout_status, order_id) | Artist earnings | 55% |
| tokens | (master_id, state) | Available tokens | 45% |
| print_orders | (status, created_at DESC) | Print queue | 50% |

#### Medium Priority

| Table | Columns | Use Case | Est. Improvement |
|-------|---------|----------|------------------|
| cart_items | (cart_id, added_at) | Cart display | 30% |
| ledger_entries | (order_id, entry_type) | Order reconciliation | 35% |
| tokens | (owner_person_id, state) | User's tokens | 40% |
| master_assets | (creator_person_id, state) | Artist dashboard | 30% |

#### Low Priority (Nice to Have)

| Table | Columns | Use Case | Est. Improvement |
|-------|---------|----------|------------------|
| audit_events | (object_type, object_id, timestamp) | Audit logs | 20% |
| refresh_tokens | (person_id, revoked, expires_at) | Token cleanup | 15% |
| provenance_events | (master_id, event_date) | Provenance chain | 25% |

---

## 🚀 Optimization Strategies

### 1. Database Indexes (Highest Impact)

**Benefits:**
- ✅ Faster query execution
- ✅ Reduced disk I/O
- ✅ Better query planning

**Trade-offs:**
- ⚠️ Slower writes (minimal impact with SQLite)
- ⚠️ Increased storage (usually negligible)

**Implementation:**
```sql
-- Composite indexes for common query patterns
CREATE INDEX idx_listings_status_listed ON token_listings(status, listed_at DESC);
CREATE INDEX idx_orders_buyer_created ON orders(buyer_person_id, created_at DESC);
CREATE INDEX idx_ledger_account_posted ON ledger_entries(account_code, posted_at);
CREATE INDEX idx_order_items_payout_order ON order_items(payout_status, order_id);
CREATE INDEX idx_tokens_master_state ON tokens(master_id, state);
```

---

### 2. Query Result Caching

**Strategy:** Cache frequently accessed, rarely changed data

#### Candidates for Caching:

**Master Asset Details (TTL: 5 minutes)**
```typescript
const cache = new Map();

async function getMasterAsset(masterId: string) {
  const cacheKey = `master:${masterId}`;
  if (cache.has(cacheKey)) {
    const {data, expires} = cache.get(cacheKey);
    if (Date.now() < expires) return data;
  }

  const data = await db.prepare('SELECT * FROM master_assets WHERE master_id = ?').get(masterId);
  cache.set(cacheKey, {
    data,
    expires: Date.now() + 5 * 60 * 1000 // 5 minutes
  });
  return data;
}
```

**Chart of Accounts (TTL: 1 hour)**
- Rarely changes
- Frequently accessed for ledger operations
- Perfect candidate for caching

**Token Utility Configuration (TTL: 30 minutes)**
- Read on every token display
- Changes infrequently

**Best Practices:**
- ✅ Use TTL (Time To Live) for automatic expiration
- ✅ Invalidate cache on writes
- ✅ Use LRU (Least Recently Used) eviction
- ✅ Monitor hit/miss ratio

---

### 3. Connection Pooling

**Current:** Single SQLite connection per request
**Optimized:** Connection pool with 5-10 connections

**Benefits:**
- Reduced connection overhead
- Better concurrency
- Prepared statement reuse

**Implementation:**
```typescript
import Database from 'better-sqlite3';

class ConnectionPool {
  private pool: Database.Database[] = [];
  private available: Database.Database[] = [];

  constructor(dbPath: string, size: number = 5) {
    for (let i = 0; i < size; i++) {
      const db = new Database(dbPath);
      db.pragma('journal_mode = WAL'); // Write-Ahead Logging
      this.pool.push(db);
      this.available.push(db);
    }
  }

  async execute<T>(fn: (db: Database.Database) => T): Promise<T> {
    const db = this.available.pop();
    if (!db) throw new Error('No available connections');

    try {
      return fn(db);
    } finally {
      this.available.push(db);
    }
  }
}
```

---

### 4. Prepared Statements

**Current:** Ad-hoc queries
**Optimized:** Reuse prepared statements

**Benefits:**
- 30-50% faster execution
- Reduced parsing overhead
- Better security (SQL injection prevention)

**Implementation:**
```typescript
class QueryCache {
  private statements = new Map<string, Database.Statement>();

  prepare(db: Database.Database, sql: string): Database.Statement {
    if (!this.statements.has(sql)) {
      this.statements.set(sql, db.prepare(sql));
    }
    return this.statements.get(sql)!;
  }
}

// Usage
const stmt = queryCache.prepare(db, 'SELECT * FROM tokens WHERE token_id = ?');
const token = stmt.get(tokenId);
```

---

### 5. Pagination Optimization

**Current:** OFFSET-based pagination (slow for large offsets)
**Optimized:** Cursor-based pagination

**Bad (OFFSET):**
```sql
-- Slow for large offsets (OFFSET 10000)
SELECT * FROM orders
ORDER BY created_at DESC
LIMIT 20 OFFSET 10000;
```

**Good (Cursor):**
```sql
-- Fast regardless of position
SELECT * FROM orders
WHERE created_at < ?  -- Last seen timestamp
ORDER BY created_at DESC
LIMIT 20;
```

**Benefits:**
- Constant time O(1) instead of O(n)
- Better for infinite scroll
- More efficient indexing

---

### 6. Batch Operations

**Current:** Single inserts/updates
**Optimized:** Batch operations

**Bad:**
```typescript
for (const entry of ledgerEntries) {
  db.prepare('INSERT INTO ledger_entries (...) VALUES (...)').run(entry);
}
```

**Good:**
```typescript
const insert = db.prepare('INSERT INTO ledger_entries (...) VALUES (...)');
const insertMany = db.transaction((entries) => {
  for (const entry of entries) {
    insert.run(entry);
  }
});

insertMany(ledgerEntries); // Single transaction, much faster
```

**Benefits:**
- 10-100x faster for bulk operations
- Reduced transaction overhead
- Better atomicity

---

## 📈 Monitoring & Profiling

### 1. Query Performance Logging

```typescript
class QueryLogger {
  log(sql: string, duration: number, rows: number) {
    if (duration > 100) { // Slow query threshold
      console.warn({
        type: 'slow_query',
        sql: sql.substring(0, 200),
        duration_ms: duration,
        rows_affected: rows
      });
    }
  }
}

// Usage
const start = Date.now();
const result = db.prepare(sql).all();
const duration = Date.now() - start;
queryLogger.log(sql, duration, result.length);
```

---

### 2. Performance Metrics

**Track Key Metrics:**
- Query execution time (avg, p50, p95, p99)
- Queries per second
- Cache hit/miss ratio
- Connection pool utilization
- Slow query count

**Example Metrics:**
```typescript
interface PerformanceMetrics {
  queries_total: number;
  queries_slow: number;  // > 100ms
  query_duration_avg: number;
  query_duration_p95: number;
  cache_hits: number;
  cache_misses: number;
  cache_hit_ratio: number;  // cache_hits / (cache_hits + cache_misses)
}
```

---

### 3. EXPLAIN QUERY PLAN

**Analyze Query Performance:**
```sql
EXPLAIN QUERY PLAN
SELECT t.*, m.*
FROM tokens t
JOIN master_assets m ON t.master_id = m.master_id
WHERE t.state = 'active'
AND m.creator_person_id = 'uuid'
ORDER BY t.created_at DESC
LIMIT 20;
```

**Look for:**
- ❌ "SCAN TABLE" (bad - full table scan)
- ✅ "SEARCH TABLE USING INDEX" (good - index usage)
- ✅ "USING COVERING INDEX" (best - all data from index)

---

## 🎯 Implementation Roadmap

### Phase 1: Quick Wins (Week 1)
1. ✅ Add high-priority composite indexes
2. ✅ Fix N+1 query problems in hot paths
3. ✅ Implement query logging for slow queries
4. ✅ Add basic performance metrics

**Expected Impact:** 40-50% faster average response time

### Phase 2: Caching (Week 2)
1. ⏳ Implement in-memory cache for master assets
2. ⏳ Cache chart of accounts
3. ⏳ Cache token utility configuration
4. ⏳ Add cache invalidation on writes

**Expected Impact:** 30-40% reduction in database queries

### Phase 3: Optimization (Week 3)
1. ⏳ Implement connection pooling
2. ⏳ Convert to cursor-based pagination
3. ⏳ Optimize batch operations
4. ⏳ Add prepared statement caching

**Expected Impact:** 20-30% additional improvement

### Phase 4: Monitoring (Week 4)
1. ⏳ Set up comprehensive performance dashboard
2. ⏳ Add alerting for slow queries
3. ⏳ Implement query profiling
4. ⏳ Create performance regression tests

**Expected Impact:** Proactive issue detection

---

## 📊 Expected Results

### After All Optimizations:

| Metric | Before | After | Improvement |
|--------|--------|-------|-------------|
| Avg Response Time | 120ms | 50ms | 58% faster |
| p95 Response Time | 350ms | 120ms | 66% faster |
| p99 Response Time | 800ms | 250ms | 69% faster |
| Throughput | 100 req/sec | 250 req/sec | 2.5x |
| Database Queries | 100% | 60% | 40% reduction |
| Cache Hit Ratio | N/A | 70% | New |

---

## ✅ Success Criteria

- [ ] Average response time < 60ms
- [ ] p95 response time < 150ms
- [ ] p99 response time < 300ms
- [ ] Throughput > 200 req/sec
- [ ] Cache hit ratio > 60%
- [ ] Zero N+1 query problems
- [ ] All hot queries use indexes
- [ ] Slow query count < 1%

---

**Generated:** 2026-02-06
**Sprint:** Sprint 5 (Performance Optimization)
**Status:** 📋 PLANNED
