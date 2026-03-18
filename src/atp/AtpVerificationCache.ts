import { createHash } from 'node:crypto';

export type AtpRequestType = 'fingerprint_match' | 'rights_check' | 'ownership_verify' | 'full_verify';

interface CacheEntry<T = unknown> {
  value: T;
  artworkId?: string;
  expiresAt: number;
}

const DEFAULT_MAX_ENTRIES = 10_000;

const TTL_BY_REQUEST_TYPE: Record<AtpRequestType, number> = {
  fingerprint_match: 60_000,
  rights_check: 300_000,
  ownership_verify: 300_000,
  full_verify: 120_000,
};

export class AtpVerificationCache {
  private cache: Map<string, CacheEntry> = new Map();
  private maxEntries: number;
  private hits = 0;
  private misses = 0;
  private evictions = 0;

  constructor(maxEntries?: number) {
    this.maxEntries = maxEntries ?? (Number(process.env.ATP_CACHE_MAX_ENTRIES) || DEFAULT_MAX_ENTRIES);
  }

  static computeQueryHash(requestType: AtpRequestType, params: Record<string, unknown>): string {
    const canonical = JSON.stringify({ requestType, ...params }, Object.keys({ requestType, ...params }).sort());
    return createHash('sha256').update(canonical).digest('hex');
  }

  get<T>(queryHash: string): T | null {
    const entry = this.cache.get(queryHash);
    if (!entry) {
      this.misses++;
      return null;
    }
    if (Date.now() > entry.expiresAt) {
      this.cache.delete(queryHash);
      this.misses++;
      return null;
    }
    // LRU touch: delete and re-insert to move to end
    this.cache.delete(queryHash);
    this.cache.set(queryHash, entry);
    this.hits++;
    return entry.value as T;
  }

  set<T>(queryHash: string, value: T, requestType: AtpRequestType, artworkId?: string): void {
    // If key exists, delete first (for LRU ordering)
    if (this.cache.has(queryHash)) {
      this.cache.delete(queryHash);
    }
    // Evict oldest if at capacity
    while (this.cache.size >= this.maxEntries) {
      const oldest = this.cache.keys().next().value;
      if (oldest !== undefined) {
        this.cache.delete(oldest);
        this.evictions++;
      }
    }
    const ttl = TTL_BY_REQUEST_TYPE[requestType];
    this.cache.set(queryHash, {
      value,
      artworkId,
      expiresAt: Date.now() + ttl,
    });
  }

  invalidateByArtwork(artworkId: string): number {
    let removed = 0;
    for (const [key, entry] of this.cache) {
      if (entry.artworkId === artworkId) {
        this.cache.delete(key);
        removed++;
      }
    }
    return removed;
  }

  clear(): void {
    this.cache.clear();
  }

  stats(): {
    size: number;
    max_size: number;
    hits: number;
    misses: number;
    hit_rate: number;
    evictions: number;
  } {
    const total = this.hits + this.misses;
    return {
      size: this.cache.size,
      max_size: this.maxEntries,
      hits: this.hits,
      misses: this.misses,
      hit_rate: total > 0 ? this.hits / total : 0,
      evictions: this.evictions,
    };
  }
}
