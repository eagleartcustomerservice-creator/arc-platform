/**
 * Cached Master Assets Service
 *
 * Provides caching layer for master asset queries.
 * Master assets are frequently read but rarely changed, making them ideal for caching.
 *
 * Cache Strategy:
 * - Individual assets: 5 min TTL
 * - Invalidation on write operations (create, update, certify)
 *
 * Performance Impact:
 * - Expected cache hit ratio: 70-80%
 * - Reduces database queries by 30-40%
 * - Faster response times for asset details
 */

import Database from 'better-sqlite3';
import { globalCache, CacheTTL, CacheKey } from './queryCache.js';

export interface MasterAsset {
  master_id: string;
  asset_id: string | null;
  title: string;
  creator_person_id: string;
  era_id: string;
  asset_kind: string;
  resolution: string | null;
  capture_date: string;
  state: string;
  lifecycle_phase: string;
  fingerprint_hash: string;
  asset_digest: string | null;
  certification_id: string | null;
  color_managed: number;
  is_certified: number;
  optical_precision_level: number | null;
  created_at: string;
  updated_at: string;
}

export class CachedMasterAssetsService {
  constructor(private db: Database.Database) {}

  /**
   * Get master asset by ID (cached)
   */
  getMasterAsset(masterId: string): MasterAsset | null {
    const cacheKey = CacheKey.masterAsset(masterId);

    // Try cache first
    const cached = globalCache.get<MasterAsset>(cacheKey);
    if (cached) {
      return cached;
    }

    // Cache miss - query database
    const asset = this.db
      .prepare(
        `
      SELECT * FROM master_assets WHERE master_id = ?
    `,
      )
      .get(masterId) as MasterAsset | undefined;

    if (asset) {
      // Store in cache
      globalCache.set(cacheKey, asset, CacheTTL.MASTER_ASSET);
      return asset;
    }

    return null;
  }

  /**
   * Get master asset with creator details (cached)
   */
  getMasterAssetWithCreator(masterId: string): any | null {
    const cacheKey = `${CacheKey.masterAsset(masterId)}:creator`;

    // Try cache first
    const cached = globalCache.get<any>(cacheKey);
    if (cached) {
      return cached;
    }

    // Cache miss - query database
    const asset = this.db
      .prepare(
        `
      SELECT
        ma.*,
        p.full_name as creator_name,
        p.email as creator_email
      FROM master_assets ma
      LEFT JOIN people p ON ma.creator_person_id = p.person_id
      WHERE ma.master_id = ?
    `,
      )
      .get(masterId);

    if (asset) {
      // Store in cache
      globalCache.set(cacheKey, asset, CacheTTL.MASTER_ASSET);
      return asset;
    }

    return null;
  }

  /**
   * Get multiple master assets (batch)
   */
  getMasterAssetsBatch(masterIds: string[]): MasterAsset[] {
    const results: MasterAsset[] = [];
    const uncachedIds: string[] = [];

    // Check cache for each ID
    for (const masterId of masterIds) {
      const cacheKey = CacheKey.masterAsset(masterId);
      const cached = globalCache.get<MasterAsset>(cacheKey);

      if (cached) {
        results.push(cached);
      } else {
        uncachedIds.push(masterId);
      }
    }

    // Query database for uncached assets
    if (uncachedIds.length > 0) {
      const placeholders = uncachedIds.map(() => '?').join(',');
      const assets = this.db
        .prepare(
          `
        SELECT * FROM master_assets
        WHERE master_id IN (${placeholders})
      `,
        )
        .all(...uncachedIds) as MasterAsset[];

      // Cache each result
      for (const asset of assets) {
        const cacheKey = CacheKey.masterAsset(asset.master_id);
        globalCache.set(cacheKey, asset, CacheTTL.MASTER_ASSET);
        results.push(asset);
      }
    }

    return results;
  }

  /**
   * List master assets by creator (not cached - too dynamic)
   */
  listByCreator(creatorPersonId: string, limit: number = 50, offset: number = 0): MasterAsset[] {
    return this.db
      .prepare(
        `
      SELECT * FROM master_assets
      WHERE creator_person_id = ?
      ORDER BY created_at DESC
      LIMIT ? OFFSET ?
    `,
      )
      .all(creatorPersonId, limit, offset) as MasterAsset[];
  }

  /**
   * List certified assets (not cached - too dynamic)
   */
  listCertified(limit: number = 50, offset: number = 0): MasterAsset[] {
    return this.db
      .prepare(
        `
      SELECT * FROM master_assets
      WHERE is_certified = 1
      ORDER BY created_at DESC
      LIMIT ? OFFSET ?
    `,
      )
      .all(limit, offset) as MasterAsset[];
  }

  /**
   * Invalidate cache for specific master asset
   */
  invalidate(masterId: string): void {
    const baseKey = CacheKey.masterAsset(masterId);
    globalCache.delete(baseKey);
    globalCache.delete(`${baseKey}:creator`);
  }

  /**
   * Invalidate all master asset caches (use sparingly)
   */
  invalidateAll(): number {
    return globalCache.deletePattern('master:*');
  }

  /**
   * Get cache statistics
   */
  getCacheStats() {
    return globalCache.getStats();
  }
}

export default CachedMasterAssetsService;
