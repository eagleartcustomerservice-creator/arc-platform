import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert';
import PerformanceMonitor from '../../dist-app/services/performanceMonitor.js';

describe('PerformanceMonitor', () => {
  let monitor: PerformanceMonitor;

  beforeEach(() => {
    monitor = new PerformanceMonitor(10); // 10ms threshold
  });

  describe('Query Logging', () => {
    it('should log fast queries without warnings', () => {
      monitor.logQuery('SELECT * FROM tokens WHERE token_id = ?', 2.5);
      monitor.logQuery('SELECT * FROM master_assets WHERE master_id = ?', 1.8);
      monitor.logQuery('SELECT * FROM people WHERE person_id = ?', 0.5);

      const metrics = monitor.getQueryMetrics();
      assert.strictEqual(metrics.totalQueries, 3);
      assert.strictEqual(metrics.slowQueries, 0);
      assert.strictEqual(metrics.slowQueryPercentage, 0);
    });

    it('should log slow queries and track count', () => {
      monitor.logQuery('SELECT * FROM tokens', 15.5); // Slow
      monitor.logQuery('SELECT * FROM master_assets', 2.0); // Fast
      monitor.logQuery('SELECT * FROM people', 25.3); // Slow
      monitor.logQuery('SELECT * FROM orders', 3.2); // Fast

      const metrics = monitor.getQueryMetrics();
      assert.strictEqual(metrics.totalQueries, 4);
      assert.strictEqual(metrics.slowQueries, 2);
      assert.strictEqual(metrics.slowQueryPercentage, 50);
    });

    it('should track slow query details', () => {
      const sql = 'SELECT * FROM tokens JOIN master_assets';
      monitor.logQuery(sql, 15.5);

      const slowQueries = monitor.getSlowQueries();
      assert.strictEqual(slowQueries.length, 1);
      assert.ok(slowQueries[0].sql.includes('SELECT * FROM tokens'));
      assert.strictEqual(slowQueries[0].duration, 15.5);
      assert.ok(slowQueries[0].timestamp);
    });

    it('should truncate long SQL queries', () => {
      const longSql = 'SELECT * FROM tokens WHERE '.repeat(50); // >200 chars
      monitor.logQuery(longSql, 15.0);

      const slowQueries = monitor.getSlowQueries();
      assert.ok(slowQueries[0].sql.length <= 200);
    });

    it('should limit stored slow queries', () => {
      const smallMonitor = new PerformanceMonitor(1, 10); // Max 10 slow queries

      // Log 15 slow queries
      for (let i = 0; i < 15; i++) {
        smallMonitor.logQuery(`SELECT ${i}`, 5.0);
      }

      const slowQueries = smallMonitor.getSlowQueries();
      assert.ok(slowQueries.length <= 10);
    });
  });

  describe('Query Metrics', () => {
    it('should calculate average duration correctly', () => {
      monitor.logQuery('Q1', 10.0);
      monitor.logQuery('Q2', 20.0);
      monitor.logQuery('Q3', 30.0);

      const metrics = monitor.getQueryMetrics();
      assert.strictEqual(metrics.avgDuration, 20.0);
    });

    it('should calculate percentiles correctly', () => {
      // Log 100 queries with known distribution
      for (let i = 1; i <= 100; i++) {
        monitor.logQuery(`Q${i}`, i); // 1ms to 100ms
      }

      const metrics = monitor.getQueryMetrics();
      // Percentiles are calculated with Math.floor, so p50 of 100 items is index 50 (value 51)
      assert.ok(metrics.p50Duration >= 50 && metrics.p50Duration <= 51);
      assert.ok(metrics.p95Duration >= 95 && metrics.p95Duration <= 96);
      assert.ok(metrics.p99Duration >= 99 && metrics.p99Duration <= 100);
    });

    it('should handle empty query list', () => {
      const metrics = monitor.getQueryMetrics();
      assert.strictEqual(metrics.totalQueries, 0);
      assert.strictEqual(metrics.avgDuration, 0);
      assert.strictEqual(metrics.p50Duration, 0);
      assert.strictEqual(metrics.p95Duration, 0);
      assert.strictEqual(metrics.p99Duration, 0);
    });

    it('should maintain rolling window of durations', () => {
      const largeMonitor = new PerformanceMonitor(10);

      // Log more than 10,000 queries (window size)
      for (let i = 0; i < 15000; i++) {
        largeMonitor.logQuery(`Q${i}`, i % 100);
      }

      const metrics = largeMonitor.getQueryMetrics();
      assert.strictEqual(metrics.totalQueries, 15000);
      // Duration array should be capped at 10,000
    });
  });

  describe('Cache Metrics', () => {
    it('should return cache metrics from external stats', () => {
      const cacheStats = {
        hits: 1000,
        misses: 200,
        size: 500,
        hitRatio: 0.833,
        evictions: 50
      };

      const metrics = monitor.getCacheMetrics(cacheStats);
      assert.strictEqual(metrics.hits, 1000);
      assert.strictEqual(metrics.misses, 200);
      assert.strictEqual(metrics.hitRatio, 0.833);
      assert.strictEqual(metrics.size, 500);
      assert.strictEqual(metrics.evictions, 50);
    });

    it('should return empty metrics when no cache stats provided', () => {
      const metrics = monitor.getCacheMetrics();
      assert.strictEqual(metrics.hits, 0);
      assert.strictEqual(metrics.misses, 0);
      assert.strictEqual(metrics.hitRatio, 0);
      assert.strictEqual(metrics.size, 0);
    });
  });

  describe('Overall Metrics', () => {
    it('should combine query and cache metrics', () => {
      monitor.logQuery('Q1', 5.0);
      monitor.logQuery('Q2', 15.0);
      monitor.logRequest();
      monitor.logRequest();
      monitor.logError();

      const cacheStats = { hits: 100, misses: 20, size: 50, hitRatio: 0.833, evictions: 5 };
      const metrics = monitor.getMetrics(cacheStats);

      assert.strictEqual(metrics.queries.totalQueries, 2);
      assert.strictEqual(metrics.cache.hits, 100);
      assert.strictEqual(metrics.requestCount, 2);
      assert.strictEqual(metrics.errorCount, 1);
      assert.ok(metrics.uptime >= 0); // Uptime can be 0 on fast machines
    });
  });

  describe('Health Status', () => {
    it('should report healthy when performance is good', () => {
      // Log 100 fast queries
      for (let i = 0; i < 100; i++) {
        monitor.logQuery(`Q${i}`, 2.0); // 2ms - fast
      }

      assert.strictEqual(monitor.getHealthStatus(), 'healthy');
      assert.strictEqual(monitor.isPerformanceDegraded(), false);
    });

    it('should report degraded when >1% queries are slow', () => {
      // 99 fast, 2 slow = 2% slow
      for (let i = 0; i < 99; i++) {
        monitor.logQuery(`Q${i}`, 2.0);
      }
      monitor.logQuery('Slow1', 15.0);
      monitor.logQuery('Slow2', 20.0);

      assert.strictEqual(monitor.getHealthStatus(), 'degraded');
      assert.strictEqual(monitor.isPerformanceDegraded(), true);
    });

    it('should report critical when >5% queries are slow', () => {
      // 90 fast, 10 slow = 10% slow
      for (let i = 0; i < 90; i++) {
        monitor.logQuery(`Q${i}`, 2.0);
      }
      for (let i = 0; i < 10; i++) {
        monitor.logQuery(`Slow${i}`, 15.0);
      }

      assert.strictEqual(monitor.getHealthStatus(), 'critical');
    });

    it('should report degraded when p95 exceeds 2x threshold', () => {
      // Create distribution where p95 is high
      for (let i = 0; i < 95; i++) {
        monitor.logQuery(`Q${i}`, 5.0); // Fast
      }
      for (let i = 0; i < 5; i++) {
        monitor.logQuery(`Slow${i}`, 25.0); // 2.5x threshold
      }

      const metrics = monitor.getQueryMetrics();
      assert.ok(metrics.p95Duration > 20); // 2x threshold
      assert.strictEqual(monitor.isPerformanceDegraded(), true);
    });

    it('should report critical when p95 exceeds 5x threshold', () => {
      // Create distribution where p95 is very high
      for (let i = 0; i < 95; i++) {
        monitor.logQuery(`Q${i}`, 5.0);
      }
      for (let i = 0; i < 5; i++) {
        monitor.logQuery(`Slow${i}`, 60.0); // 6x threshold
      }

      assert.strictEqual(monitor.getHealthStatus(), 'critical');
    });
  });

  describe('Configuration', () => {
    it('should allow updating slow query threshold', () => {
      monitor.setSlowQueryThreshold(20);

      monitor.logQuery('Q1', 15.0); // Now fast (< 20ms)
      monitor.logQuery('Q2', 25.0); // Slow (> 20ms)

      const metrics = monitor.getQueryMetrics();
      assert.strictEqual(metrics.slowQueries, 1);
      assert.strictEqual(metrics.slowQueryThreshold, 20);
    });

    it('should initialize with custom threshold', () => {
      const customMonitor = new PerformanceMonitor(5);

      customMonitor.logQuery('Q1', 3.0); // Fast
      customMonitor.logQuery('Q2', 7.0); // Slow

      const metrics = customMonitor.getQueryMetrics();
      assert.strictEqual(metrics.slowQueries, 1);
      assert.strictEqual(metrics.slowQueryThreshold, 5);
    });
  });

  describe('Reset', () => {
    it('should reset all metrics', () => {
      monitor.logQuery('Q1', 15.0);
      monitor.logQuery('Q2', 20.0);
      monitor.logRequest();
      monitor.logError();

      monitor.reset();

      const metrics = monitor.getQueryMetrics();
      assert.strictEqual(metrics.totalQueries, 0);
      assert.strictEqual(metrics.slowQueries, 0);

      const allMetrics = monitor.getMetrics();
      assert.strictEqual(allMetrics.requestCount, 0);
      assert.strictEqual(allMetrics.errorCount, 0);
    });

    it('should clear slow queries on reset', () => {
      monitor.logQuery('Slow', 15.0);
      assert.strictEqual(monitor.getSlowQueries().length, 1);

      monitor.reset();
      assert.strictEqual(monitor.getSlowQueries().length, 0);
    });
  });

  describe('Request and Error Tracking', () => {
    it('should track requests', () => {
      monitor.logRequest();
      monitor.logRequest();
      monitor.logRequest();

      const metrics = monitor.getMetrics();
      assert.strictEqual(metrics.requestCount, 3);
    });

    it('should track errors', () => {
      monitor.logError();
      monitor.logError();

      const metrics = monitor.getMetrics();
      assert.strictEqual(metrics.errorCount, 2);
    });

    it('should track uptime', async () => {
      const start = Date.now();
      await new Promise(resolve => setTimeout(resolve, 100));

      const metrics = monitor.getMetrics();
      assert.ok(metrics.uptime >= 100);
      assert.ok(metrics.uptime < 200); // Should be close to 100ms
    });
  });

  describe('Slow Query Retrieval', () => {
    it('should return limited number of slow queries', () => {
      for (let i = 0; i < 20; i++) {
        monitor.logQuery(`Slow${i}`, 15.0);
      }

      const slowQueries = monitor.getSlowQueries(10);
      assert.strictEqual(slowQueries.length, 10);
    });

    it('should return most recent slow queries', () => {
      monitor.logQuery('Slow1', 15.0);
      monitor.logQuery('Slow2', 20.0);
      monitor.logQuery('Slow3', 25.0);

      const slowQueries = monitor.getSlowQueries();
      assert.strictEqual(slowQueries.length, 3);
      assert.ok(slowQueries[2].sql.includes('Slow3')); // Most recent last
    });
  });
});
