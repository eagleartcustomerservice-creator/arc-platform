import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert';
import QueryCache, { CacheTTL, CacheKey } from '../../dist-app/services/queryCache.js';

describe('QueryCache', () => {
  let cache: QueryCache;

  beforeEach(() => {
    cache = new QueryCache(100); // Small max size for testing
  });

  describe('Basic Operations', () => {
    it('should set and get cached value', () => {
      cache.set('test-key', { foo: 'bar' }, 1000);
      const value = cache.get('test-key');

      assert.strictEqual(value?.foo, 'bar');
    });

    it('should return null for non-existent key', () => {
      const value = cache.get('non-existent');
      assert.strictEqual(value, null);
    });

    it('should return null for expired key', async () => {
      cache.set('expiring-key', 'value', 10); // 10ms TTL
      await new Promise(resolve => setTimeout(resolve, 20)); // Wait 20ms

      const value = cache.get('expiring-key');
      assert.strictEqual(value, null);
    });

    it('should delete specific key', () => {
      cache.set('key1', 'value1', 1000);
      cache.set('key2', 'value2', 1000);

      const deleted = cache.delete('key1');
      assert.strictEqual(deleted, true);
      assert.strictEqual(cache.get('key1'), null);
      assert.strictEqual(cache.get('key2'), 'value2');
    });

    it('should check if key exists', () => {
      cache.set('exists', 'yes', 1000);

      assert.strictEqual(cache.has('exists'), true);
      assert.strictEqual(cache.has('not-exists'), false);
    });

    it('should get remaining TTL', async () => {
      cache.set('ttl-key', 'value', 1000); // 1 second TTL

      const ttl = cache.getTTL('ttl-key');
      assert.ok(ttl && ttl > 900 && ttl <= 1000);

      // Wait and check again
      await new Promise(resolve => setTimeout(resolve, 600));
      const ttl2 = cache.getTTL('ttl-key');
      assert.ok(ttl2 && ttl2 < 500);
    });
  });

  describe('Pattern Deletion', () => {
    it('should delete keys matching pattern', () => {
      cache.set('master:123', 'asset1', 1000);
      cache.set('master:456', 'asset2', 1000);
      cache.set('master:789', 'asset3', 1000);
      cache.set('user:abc', 'user1', 1000);

      const deleted = cache.deletePattern('master:*');
      assert.strictEqual(deleted, 3);

      assert.strictEqual(cache.get('master:123'), null);
      assert.strictEqual(cache.get('master:456'), null);
      assert.strictEqual(cache.get('master:789'), null);
      assert.strictEqual(cache.get('user:abc'), 'user1');
    });

    it('should handle exact pattern without wildcard', () => {
      cache.set('exact-key', 'value', 1000);
      cache.set('exact-key-2', 'value2', 1000);

      const deleted = cache.deletePattern('exact-key');
      assert.strictEqual(deleted, 1);
      assert.strictEqual(cache.get('exact-key'), null);
      assert.strictEqual(cache.get('exact-key-2'), 'value2');
    });

    it('should handle complex patterns', () => {
      cache.set('master:123:creator', 'data1', 1000);
      cache.set('master:456:creator', 'data2', 1000);
      cache.set('master:123:details', 'data3', 1000);

      const deleted = cache.deletePattern('master:*:creator');
      assert.strictEqual(deleted, 2);
    });
  });

  describe('Cache Statistics', () => {
    it('should track hits and misses', () => {
      cache.set('key1', 'value1', 1000);

      cache.get('key1'); // Hit
      cache.get('key1'); // Hit
      cache.get('key2'); // Miss
      cache.get('key3'); // Miss

      const stats = cache.getStats();
      assert.strictEqual(stats.hits, 2);
      assert.strictEqual(stats.misses, 2);
      assert.strictEqual(stats.hitRatio, 0.5);
      assert.strictEqual(stats.size, 1);
    });

    it('should track evictions', () => {
      const smallCache = new QueryCache(3); // Max 3 entries

      smallCache.set('key1', 'value1', 1000);
      smallCache.set('key2', 'value2', 1000);
      smallCache.set('key3', 'value3', 1000);
      smallCache.set('key4', 'value4', 1000); // Should evict key1

      const stats = smallCache.getStats();
      assert.strictEqual(stats.evictions, 1);
      assert.strictEqual(stats.size, 3);
      assert.strictEqual(smallCache.get('key1'), null); // Evicted
      assert.strictEqual(smallCache.get('key4'), 'value4'); // New
    });

    it('should calculate hit ratio correctly', () => {
      cache.set('key1', 'value1', 1000);

      for (let i = 0; i < 9; i++) {
        cache.get('key1'); // 9 hits
      }
      cache.get('key2'); // 1 miss

      const stats = cache.getStats();
      assert.strictEqual(stats.hitRatio, 0.9);
    });
  });

  describe('LRU Eviction', () => {
    it('should evict oldest entry when at max size', () => {
      const lruCache = new QueryCache(3);

      lruCache.set('oldest', 'value1', 1000);
      lruCache.set('middle', 'value2', 1000);
      lruCache.set('newest', 'value3', 1000);

      // Adding 4th entry should evict oldest
      lruCache.set('latest', 'value4', 1000);

      assert.strictEqual(lruCache.get('oldest'), null);
      assert.strictEqual(lruCache.get('middle'), 'value2');
      assert.strictEqual(lruCache.get('newest'), 'value3');
      assert.strictEqual(lruCache.get('latest'), 'value4');
    });

    it('should not evict when updating existing key', () => {
      const lruCache = new QueryCache(2);

      lruCache.set('key1', 'value1', 1000);
      lruCache.set('key2', 'value2', 1000);

      // Update key1 (should not trigger eviction)
      lruCache.set('key1', 'updated', 1000);

      const stats = lruCache.getStats();
      assert.strictEqual(stats.evictions, 0);
      assert.strictEqual(lruCache.get('key1'), 'updated');
      assert.strictEqual(lruCache.get('key2'), 'value2');
    });
  });

  describe('Cleanup Operations', () => {
    it('should clean up expired entries', async () => {
      cache.set('expires-soon', 'value1', 10); // 10ms TTL
      cache.set('expires-later', 'value2', 1000); // 1s TTL
      cache.set('expires-much-later', 'value3', 2000); // 2s TTL

      await new Promise(resolve => setTimeout(resolve, 20)); // Wait 20ms

      const cleaned = cache.cleanupExpired();
      assert.strictEqual(cleaned, 1);

      const stats = cache.getStats();
      assert.strictEqual(stats.size, 2);
    });

    it('should clear all entries', () => {
      cache.set('key1', 'value1', 1000);
      cache.set('key2', 'value2', 1000);
      cache.set('key3', 'value3', 1000);

      cache.clear();

      const stats = cache.getStats();
      assert.strictEqual(stats.size, 0);
      assert.strictEqual(stats.hits, 0);
      assert.strictEqual(stats.misses, 0);
      assert.strictEqual(stats.evictions, 0);
    });
  });

  describe('Complex Data Types', () => {
    it('should cache objects', () => {
      const obj = {
        master_id: 'asset-123',
        title: 'Test Asset',
        is_certified: true,
        tags: ['tag1', 'tag2']
      };

      cache.set('object-key', obj, 1000);
      const retrieved = cache.get('object-key');

      assert.deepStrictEqual(retrieved, obj);
    });

    it('should cache arrays', () => {
      const arr = [1, 2, 3, 4, 5];

      cache.set('array-key', arr, 1000);
      const retrieved = cache.get('array-key');

      assert.deepStrictEqual(retrieved, arr);
    });

    it('should cache nested structures', () => {
      const nested = {
        master: {
          id: '123',
          creator: {
            person_id: 'abc',
            name: 'Artist'
          }
        },
        tokens: [
          { token_id: 't1', edition: 1 },
          { token_id: 't2', edition: 2 }
        ]
      };

      cache.set('nested-key', nested, 1000);
      const retrieved = cache.get('nested-key');

      assert.deepStrictEqual(retrieved, nested);
    });
  });

  describe('Cache Key Builders', () => {
    it('should build master asset keys', () => {
      const key = CacheKey.masterAsset('asset-123');
      assert.strictEqual(key, 'master:asset-123');
    });

    it('should build chart of accounts key', () => {
      const key = CacheKey.chartOfAccounts();
      assert.strictEqual(key, 'coa:all');
    });

    it('should build token utility keys', () => {
      const key = CacheKey.tokenUtility('ME-D');
      assert.strictEqual(key, 'utility:ME-D');
    });

    it('should build active listings keys', () => {
      const key1 = CacheKey.activeListings();
      const key2 = CacheKey.activeListings(5);
      assert.strictEqual(key1, 'listings:active:0');
      assert.strictEqual(key2, 'listings:active:5');
    });
  });

  describe('Cache TTL Constants', () => {
    it('should have correct TTL values', () => {
      assert.strictEqual(CacheTTL.MASTER_ASSET, 5 * 60 * 1000); // 5 minutes
      assert.strictEqual(CacheTTL.CHART_OF_ACCOUNTS, 60 * 60 * 1000); // 1 hour
      assert.strictEqual(CacheTTL.TOKEN_UTILITY, 30 * 60 * 1000); // 30 minutes
      assert.strictEqual(CacheTTL.ACTIVE_LISTINGS, 1 * 60 * 1000); // 1 minute
      assert.strictEqual(CacheTTL.USER_PROFILE, 10 * 60 * 1000); // 10 minutes
    });
  });
});
