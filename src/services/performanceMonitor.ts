/**
 * Performance Monitor Service
 *
 * Tracks query performance, cache hit ratios, and system metrics.
 * Provides real-time performance monitoring and alerts for degradation.
 *
 * Features:
 * - Slow query logging (configurable threshold)
 * - Query performance metrics (avg, p95, p99)
 * - Cache hit/miss tracking
 * - Performance alerts
 * - Real-time dashboard data
 *
 * Usage:
 * ```typescript
 * const monitor = new PerformanceMonitor();
 *
 * // Log query performance
 * const start = performance.now();
 * const result = db.prepare('SELECT ...').all();
 * monitor.logQuery('SELECT tokens...', performance.now() - start);
 *
 * // Get metrics
 * const metrics = monitor.getMetrics();
 * ```
 */

export interface QueryMetrics {
  totalQueries: number;
  slowQueries: number;
  avgDuration: number;
  p50Duration: number;
  p95Duration: number;
  p99Duration: number;
  slowQueryThreshold: number;
  slowQueryPercentage: number;
}

export interface CacheMetrics {
  hits: number;
  misses: number;
  hitRatio: number;
  size: number;
  evictions: number;
}

export interface PerformanceMetrics {
  queries: QueryMetrics;
  cache: CacheMetrics;
  uptime: number;
  requestCount: number;
  errorCount: number;
}

export interface SlowQuery {
  sql: string;
  duration: number;
  timestamp: string;
}

export class PerformanceMonitor {
  private queryDurations: number[] = [];
  private slowQueries: SlowQuery[] = [];
  private totalQueries = 0;
  private slowQueryCount = 0;
  private slowQueryThreshold: number;
  private maxSlowQueries: number;
  private startTime: number;
  private requestCount = 0;
  private errorCount = 0;
  private cacheHits = 0;
  private cacheMisses = 0;

  constructor(slowQueryThreshold: number = 10, maxSlowQueries: number = 100) {
    this.slowQueryThreshold = slowQueryThreshold; // ms
    this.maxSlowQueries = maxSlowQueries;
    this.startTime = Date.now();
  }

  /**
   * Log a database query execution
   */
  logQuery(sql: string, duration: number): void {
    this.totalQueries++;
    this.queryDurations.push(duration);

    // Keep only last 10,000 durations for percentile calculations
    if (this.queryDurations.length > 10000) {
      this.queryDurations.shift();
    }

    // Log slow queries
    if (duration > this.slowQueryThreshold) {
      this.slowQueryCount++;

      const slowQuery: SlowQuery = {
        sql: sql.substring(0, 200), // Truncate long queries
        duration,
        timestamp: new Date().toISOString(),
      };

      this.slowQueries.push(slowQuery);

      // Keep only most recent slow queries
      if (this.slowQueries.length > this.maxSlowQueries) {
        this.slowQueries.shift();
      }

      // Slow query recorded in this.slowQueries — caller can inspect via getQueryMetrics().
    }
  }

  /**
   * Log cache hit
   */
  logCacheHit(): void {
    this.cacheHits++;
  }

  /**
   * Log cache miss
   */
  logCacheMiss(): void {
    this.cacheMisses++;
  }

  /**
   * Get internal cache hit/miss metrics
   */
  getInternalCacheMetrics(): { hits: number; misses: number; hitRate: number } {
    const total = this.cacheHits + this.cacheMisses;
    return {
      hits: this.cacheHits,
      misses: this.cacheMisses,
      hitRate: total > 0 ? this.cacheHits / total : 0,
    };
  }

  /**
   * Log request
   */
  logRequest(): void {
    this.requestCount++;
  }

  /**
   * Log error
   */
  logError(): void {
    this.errorCount++;
  }

  /**
   * Get query metrics
   */
  getQueryMetrics(): QueryMetrics {
    if (this.queryDurations.length === 0) {
      return {
        totalQueries: this.totalQueries,
        slowQueries: this.slowQueryCount,
        avgDuration: 0,
        p50Duration: 0,
        p95Duration: 0,
        p99Duration: 0,
        slowQueryThreshold: this.slowQueryThreshold,
        slowQueryPercentage: 0,
      };
    }

    // Sort for percentile calculations
    const sorted = [...this.queryDurations].sort((a, b) => a - b);
    const len = sorted.length;

    const avgDuration = this.queryDurations.reduce((sum, d) => sum + d, 0) / len;
    const p50Duration = sorted[Math.floor(len * 0.5)];
    const p95Duration = sorted[Math.floor(len * 0.95)];
    const p99Duration = sorted[Math.floor(len * 0.99)];
    const slowQueryPercentage = this.totalQueries > 0 ? (this.slowQueryCount / this.totalQueries) * 100 : 0;

    return {
      totalQueries: this.totalQueries,
      slowQueries: this.slowQueryCount,
      avgDuration,
      p50Duration,
      p95Duration,
      p99Duration,
      slowQueryThreshold: this.slowQueryThreshold,
      slowQueryPercentage,
    };
  }

  /**
   * Get cache metrics (from external cache)
   */
  getCacheMetrics(cacheStats?: {
    hits: number;
    misses: number;
    size: number;
    hitRatio: number;
    evictions: number;
  }): CacheMetrics {
    if (!cacheStats) {
      return {
        hits: 0,
        misses: 0,
        hitRatio: 0,
        size: 0,
        evictions: 0,
      };
    }

    return {
      hits: cacheStats.hits,
      misses: cacheStats.misses,
      hitRatio: cacheStats.hitRatio,
      size: cacheStats.size,
      evictions: cacheStats.evictions,
    };
  }

  /**
   * Get all performance metrics
   */
  getMetrics(
    cacheStats?: any,
  ): PerformanceMetrics & { internalCache: { hits: number; misses: number; hitRate: number } } {
    const uptime = Date.now() - this.startTime;

    return {
      queries: this.getQueryMetrics(),
      cache: this.getCacheMetrics(cacheStats),
      internalCache: this.getInternalCacheMetrics(),
      uptime,
      requestCount: this.requestCount,
      errorCount: this.errorCount,
    };
  }

  /**
   * Get recent slow queries
   */
  getSlowQueries(limit: number = 50): SlowQuery[] {
    return this.slowQueries.slice(-limit);
  }

  /**
   * Check if performance is degraded
   */
  isPerformanceDegraded(): boolean {
    const metrics = this.getQueryMetrics();

    // Performance is degraded if:
    // - More than 1% of queries are slow
    // - p95 duration exceeds 2x threshold
    // - Average duration exceeds threshold
    return (
      metrics.slowQueryPercentage > 1.0 ||
      metrics.p95Duration > this.slowQueryThreshold * 2 ||
      metrics.avgDuration > this.slowQueryThreshold
    );
  }

  /**
   * Get performance health status
   */
  getHealthStatus(): 'healthy' | 'degraded' | 'critical' {
    const metrics = this.getQueryMetrics();

    // Critical: >5% slow queries or p95 > 5x threshold
    if (metrics.slowQueryPercentage > 5.0 || metrics.p95Duration > this.slowQueryThreshold * 5) {
      return 'critical';
    }

    // Degraded: >1% slow queries or p95 > 2x threshold
    if (this.isPerformanceDegraded()) {
      return 'degraded';
    }

    return 'healthy';
  }

  /**
   * Reset metrics (for testing or rotation)
   */
  reset(): void {
    this.queryDurations = [];
    this.slowQueries = [];
    this.totalQueries = 0;
    this.slowQueryCount = 0;
    this.requestCount = 0;
    this.errorCount = 0;
    this.cacheHits = 0;
    this.cacheMisses = 0;
    this.startTime = Date.now();
  }

  /**
   * Set slow query threshold
   */
  setSlowQueryThreshold(threshold: number): void {
    this.slowQueryThreshold = threshold;
  }
}

/**
 * Global performance monitor instance
 */
export const globalMonitor = new PerformanceMonitor(10); // 10ms threshold

export default PerformanceMonitor;
