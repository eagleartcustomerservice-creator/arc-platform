/**
 * QueryCache Service
 *
 * In-memory cache for frequently accessed, rarely changed data.
 * Uses TTL (Time To Live) for automatic expiration.
 *
 * Cache Strategy:
 * - Master assets: 5 min TTL (frequently read, rarely changed)
 * - Chart of accounts: 1 hour TTL (static configuration)
 * - Token utility config: 30 min TTL (semi-static configuration)
 *
 * Features:
 * - Automatic expiration based on TTL
 * - Cache hit/miss tracking
 * - LRU eviction when max size reached
 * - Cache invalidation by key or pattern
 */

interface CacheEntry<T> {
  data: T;
  expires: number;
  key: string;
  created: number;
}

interface CacheStats {
  hits: number;
  misses: number;
  size: number;
  hitRatio: number;
  evictions: number;
}

export class QueryCache {
  private cache = new Map<string, CacheEntry<any>>();
  private hits = 0;
  private misses = 0;
  private evictions = 0;
  private maxSize: number;

  constructor(maxSize: number = 1000) {
    this.maxSize = maxSize;
  }

  /**
   * Get cached value by key
   */
  get<T>(key: string): T | null {
    const entry = this.cache.get(key);

    if (!entry) {
      this.misses++;
      return null;
    }

    // Check if expired
    if (Date.now() > entry.expires) {
      this.cache.delete(key);
      this.misses++;
      return null;
    }

    this.hits++;
    return entry.data as T;
  }

  /**
   * Set cached value with TTL
   */
  set<T>(key: string, data: T, ttlMs: number): void {
    // Evict oldest entry if at max size
    if (this.cache.size >= this.maxSize && !this.cache.has(key)) {
      this.evictOldest();
    }

    const entry: CacheEntry<T> = {
      key,
      data,
      expires: Date.now() + ttlMs,
      created: Date.now(),
    };

    this.cache.set(key, entry);
  }

  /**
   * Delete specific key
   */
  delete(key: string): boolean {
    return this.cache.delete(key);
  }

  /**
   * Delete all keys matching pattern (supports * wildcard)
   */
  deletePattern(pattern: string): number {
    const regex = new RegExp('^' + pattern.replace(/\*/g, '.*') + '$');
    let deleted = 0;

    for (const key of this.cache.keys()) {
      if (regex.test(key)) {
        this.cache.delete(key);
        deleted++;
      }
    }

    return deleted;
  }

  /**
   * Clear all cache entries
   */
  clear(): void {
    this.cache.clear();
    this.hits = 0;
    this.misses = 0;
    this.evictions = 0;
  }

  /**
   * Get cache statistics
   */
  getStats(): CacheStats {
    const total = this.hits + this.misses;
    return {
      hits: this.hits,
      misses: this.misses,
      size: this.cache.size,
      hitRatio: total > 0 ? this.hits / total : 0,
      evictions: this.evictions,
    };
  }

  /**
   * Check if key exists and is not expired
   */
  has(key: string): boolean {
    const entry = this.cache.get(key);
    if (!entry) return false;

    if (Date.now() > entry.expires) {
      this.cache.delete(key);
      return false;
    }

    return true;
  }

  /**
   * Get remaining TTL for key (in ms)
   */
  getTTL(key: string): number | null {
    const entry = this.cache.get(key);
    if (!entry) return null;

    const remaining = entry.expires - Date.now();
    return remaining > 0 ? remaining : null;
  }

  /**
   * Evict oldest entry (LRU)
   */
  private evictOldest(): void {
    let oldestKey: string | null = null;
    let oldestTime = Infinity;

    for (const [key, entry] of this.cache.entries()) {
      if (entry.created < oldestTime) {
        oldestTime = entry.created;
        oldestKey = key;
      }
    }

    if (oldestKey) {
      this.cache.delete(oldestKey);
      this.evictions++;
    }
  }

  /**
   * Clean up expired entries (call periodically)
   */
  cleanupExpired(): number {
    let cleaned = 0;
    const now = Date.now();

    for (const [key, entry] of this.cache.entries()) {
      if (now > entry.expires) {
        this.cache.delete(key);
        cleaned++;
      }
    }

    return cleaned;
  }
}

/**
 * Global cache instance with common TTLs
 */
export const globalCache = new QueryCache(1000);

/**
 * Cache TTL constants (in milliseconds)
 */
export const CacheTTL = {
  MASTER_ASSET: 5 * 60 * 1000, // 5 minutes
  CHART_OF_ACCOUNTS: 60 * 60 * 1000, // 1 hour
  TOKEN_UTILITY: 30 * 60 * 1000, // 30 minutes
  ACTIVE_LISTINGS: 1 * 60 * 1000, // 1 minute
  USER_PROFILE: 10 * 60 * 1000, // 10 minutes
  SEARCH_INDEX: 5 * 60 * 1000, // 5 minutes
};

/**
 * Cache key builders
 */
export const CacheKey = {
  masterAsset: (masterId: string) => `master:${masterId}`,
  chartOfAccounts: () => 'coa:all',
  tokenUtility: (tier: string) => `utility:${tier}`,
  activeListings: (page: number = 0) => `listings:active:${page}`,
  userProfile: (personId: string) => `user:${personId}`,
  searchIndex: (query: string) => `search:${query}`,
};

export default QueryCache;
