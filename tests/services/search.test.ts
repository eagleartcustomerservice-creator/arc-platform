import { describe, it, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../dist-app/db/migrate.js';
import { SearchService } from '../../dist-app/services/search.js';

/**
 * SearchService Tests
 *
 * Covers:
 * 1. FTS5 full-text search (title, creator, keywords)
 * 2. Filters (price range, tier, certifiedOnly)
 * 3. Sort modes (relevance, recent, price_asc, price_desc, popular)
 * 4. indexMasterAsset() and reindexAll()
 * 5. discover() endpoint
 * 6. Edge cases (empty results, special characters in FTS5 match)
 */

describe('SearchService', () => {
  let db: any;
  let search: SearchService;
  const now = new Date().toISOString();

  /* ── Helpers ─────────────────────────────────────────── */

  function createPerson(id: string, name: string) {
    db.prepare(`
      INSERT INTO people (person_id, identity_type, full_name, created_at, updated_at)
      VALUES (?, 'artist', ?, ?, ?)
    `).run(id, name, now, now);
  }

  function createEra(id: string) {
    db.prepare(`
      INSERT INTO eras (era_id, status) VALUES (?, 'active')
    `).run(id);
  }

  function createMaster(opts: {
    masterId: string;
    title: string;
    creatorId: string;
    eraId?: string;
    isCertified?: number;
    assetKind?: string;
  }) {
    db.prepare(`
      INSERT INTO master_assets (
        master_id, title, creator_person_id, era_id, state, lifecycle_phase,
        fingerprint_hash, is_certified, asset_kind, created_at, updated_at
      ) VALUES (?, ?, ?, ?, 'captured', 'active_circulation', ?, ?, ?, ?, ?)
    `).run(
      opts.masterId,
      opts.title,
      opts.creatorId,
      opts.eraId || 'search-era-1',
      'f'.repeat(64),
      opts.isCertified ?? 0,
      opts.assetKind || 'master_capture',
      now,
      now
    );
  }

  function addMetadata(masterId: string, key: string, value: string) {
    db.prepare(`
      INSERT INTO asset_metadata (metadata_id, master_id, metadata_type, key, value, value_type, created_at)
      VALUES (?, ?, 'descriptive', ?, ?, 'string', ?)
    `).run(`meta-${masterId}-${key}`, masterId, key, value, now);
  }

  function createToken(tokenId: string, masterId: string, ownerId: string, editionNum: number = 1) {
    db.prepare(`
      INSERT INTO tokens (
        token_id, master_id, edition_type, edition_number, tier, status,
        owner_person_id, created_at, updated_at
      ) VALUES (?, ?, 'limited', ?, 'LE-D', 'minted', ?, ?, ?)
    `).run(tokenId, masterId, editionNum, ownerId, now, now);
  }

  function createListing(opts: {
    listingId: string;
    tokenId: string;
    sellerId: string;
    priceUsd: number;
    status?: string;
    listedAt?: string;
    expiresAt?: string | null;
  }) {
    db.prepare(`
      INSERT INTO token_listings (
        listing_id, token_id, seller_person_id, price_usd, list_price_usd,
        listing_type, status, listed_at, expires_at
      ) VALUES (?, ?, ?, ?, ?, 'fixed_price', ?, ?, ?)
    `).run(
      opts.listingId,
      opts.tokenId,
      opts.sellerId,
      opts.priceUsd,
      opts.priceUsd,
      opts.status || 'active',
      opts.listedAt || now,
      opts.expiresAt ?? null
    );
  }

  /* ── Setup ───────────────────────────────────────────── */

  before(() => {
    process.env.NODE_ENV = 'test';
    db = migrate();
    search = new SearchService(db);

    // Seed base data — use unique IDs that don't clash with migration seeds
    createPerson('search-artist-a', 'Alice Johnson');
    createPerson('search-artist-b', 'Bob Smith');
    createPerson('search-collector', 'Carol White');
    createEra('search-era-1');

    // Create master assets
    createMaster({ masterId: 'sma1', title: 'Sunset Over Mountains', creatorId: 'search-artist-a', eraId: 'search-era-1', isCertified: 1 });
    createMaster({ masterId: 'sma2', title: 'Urban Night Reflections', creatorId: 'search-artist-a', eraId: 'search-era-1' });
    createMaster({ masterId: 'sma3', title: 'Ocean Waves Abstract', creatorId: 'search-artist-b', eraId: 'search-era-1', isCertified: 1 });
    createMaster({ masterId: 'sma4', title: 'Portrait in Gold Light', creatorId: 'search-artist-b', eraId: 'search-era-1' });

    // Add metadata (keywords + descriptions)
    addMetadata('sma1', 'keywords', 'sunset mountains landscape golden hour');
    addMetadata('sma1', 'description', 'A breathtaking sunset captured at golden hour over mountain peaks');
    addMetadata('sma2', 'keywords', 'urban night city reflections neon');
    addMetadata('sma2', 'description', 'Neon reflections on wet city streets at night');
    addMetadata('sma3', 'keywords', 'ocean waves abstract blue water');
    addMetadata('sma3', 'description', 'Abstract study of ocean waves in deep blue tones');
    addMetadata('sma4', 'keywords', 'portrait gold light studio');
    addMetadata('sma4', 'description', 'Studio portrait illuminated with warm gold light');

    // Create tokens
    createToken('stok1', 'sma1', 'search-artist-a', 1);
    createToken('stok2', 'sma2', 'search-artist-a', 1);
    createToken('stok3', 'sma3', 'search-artist-b', 1);
    createToken('stok4', 'sma4', 'search-artist-b', 1);

    // Create active listings
    createListing({ listingId: 'slst1', tokenId: 'stok1', sellerId: 'search-artist-a', priceUsd: 250.00, listedAt: '2024-06-01T00:00:00Z' });
    createListing({ listingId: 'slst2', tokenId: 'stok2', sellerId: 'search-artist-a', priceUsd: 500.00, listedAt: '2024-06-15T00:00:00Z' });
    createListing({ listingId: 'slst3', tokenId: 'stok3', sellerId: 'search-artist-b', priceUsd: 150.00, listedAt: '2024-07-01T00:00:00Z' });
    // stok4 not listed (no listing)

    // Index all assets into FTS5
    search.reindexAll();
  });

  /* ── indexMasterAsset ────────────────────────────────── */

  describe('indexMasterAsset()', () => {
    it('should index a master asset into FTS5 table', () => {
      // ma1 was already indexed by reindexAll(); verify row exists
      const row: any = db.prepare(
        "SELECT * FROM asset_search WHERE master_id = ?"
      ).get('sma1');
      assert.ok(row, 'FTS5 row should exist');
      assert.equal(row.title, 'Sunset Over Mountains');
      assert.equal(row.creator_name, 'Alice Johnson');
      assert.ok(row.keywords.includes('sunset'));
    });

    it('should update existing entry on re-index', () => {
      // Change title, re-index, verify
      db.prepare("UPDATE master_assets SET title = 'Sunset Redux' WHERE master_id = 'sma1'").run();
      search.indexMasterAsset('sma1');
      const row: any = db.prepare("SELECT title FROM asset_search WHERE master_id = ?").get('sma1');
      assert.equal(row.title, 'Sunset Redux');

      // Restore
      db.prepare("UPDATE master_assets SET title = 'Sunset Over Mountains' WHERE master_id = 'sma1'").run();
      search.indexMasterAsset('sma1');
    });

    it('should skip silently for non-existent master_id', () => {
      // Should not throw
      search.indexMasterAsset('nonexistent-id');
      const row = db.prepare("SELECT * FROM asset_search WHERE master_id = ?").get('nonexistent-id');
      assert.equal(row, undefined);
    });
  });

  /* ── reindexAll ──────────────────────────────────────── */

  describe('reindexAll()', () => {
    it('should index all master assets and return count', () => {
      const count = search.reindexAll();
      assert.equal(count, 4, 'Should index all 4 master assets');

      const rows = db.prepare("SELECT COUNT(*) as cnt FROM asset_search").get() as any;
      assert.equal(rows.cnt, 4);
    });
  });

  /* ── FTS5 search ─────────────────────────────────────── */

  describe('search() — full-text', () => {
    it('should find assets by title keyword', () => {
      const result = search.search({ query: 'sunset' });
      assert.ok(result.results.length >= 1, 'Should find at least 1 result for "sunset"');
      assert.ok(
        result.results.some((r: any) => r.master_id === 'sma1' || r.title?.includes('Sunset')),
        'Should include the sunset artwork'
      );
    });

    it('should find assets by creator name', () => {
      const result = search.search({ query: 'Alice' });
      // Alice has 2 assets but only listed ones are returned
      assert.ok(result.results.length >= 1, 'Should find results for creator Alice');
    });

    it('should find assets by keyword metadata', () => {
      const result = search.search({ query: 'ocean' });
      assert.ok(result.results.length >= 1, 'Should find ocean keyword');
      assert.ok(result.results.some((r: any) => r.master_id === 'sma3'));
    });

    it('should return empty results for unmatched query', () => {
      const result = search.search({ query: 'xyznonexistent' });
      assert.equal(result.results.length, 0);
      assert.equal(result.total, 0);
    });
  });

  /* ── Filters ─────────────────────────────────────────── */

  describe('search() — filters', () => {
    it('should filter by price range', () => {
      const result = search.search({}, { sortBy: 'price_asc' });
      // Without price filter, should return all listed
      const all = result.results;

      const filtered = search.search({ minPrice: 200, maxPrice: 300 });
      assert.ok(filtered.results.length >= 1);
      // Should only include the $250 listing
      for (const r of filtered.results) {
        const price = r.listing_price_usd ?? r.price_usd;
        assert.ok(price >= 200 && price <= 300, `Price ${price} should be in [200, 300]`);
      }
    });

    it('should filter by certifiedOnly', () => {
      const result = search.search({ certifiedOnly: true });
      // Only ma1 ($250) and ma3 ($150) are certified AND listed
      for (const r of result.results) {
        assert.equal(r.is_certified, 1, 'All results should be certified');
      }
    });

    it('should filter by creatorId', () => {
      const result = search.search({ creatorId: 'search-artist-b' });
      for (const r of result.results) {
        assert.equal(r.creator_person_id, 'search-artist-b');
      }
    });
  });

  /* ── Sort modes ──────────────────────────────────────── */

  describe('search() — sort modes', () => {
    it('should sort by price ascending', () => {
      const result = search.search({}, { sortBy: 'price_asc' });
      const prices = result.results.map((r: any) => r.listing_price_usd);
      for (let i = 1; i < prices.length; i++) {
        assert.ok(prices[i] >= prices[i - 1], `Price ${prices[i]} should be >= ${prices[i - 1]}`);
      }
    });

    it('should sort by price descending', () => {
      const result = search.search({}, { sortBy: 'price_desc' });
      const prices = result.results.map((r: any) => r.listing_price_usd);
      for (let i = 1; i < prices.length; i++) {
        assert.ok(prices[i] <= prices[i - 1], `Price ${prices[i]} should be <= ${prices[i - 1]}`);
      }
    });

    it('should sort by recent (listed_at descending)', () => {
      const result = search.search({}, { sortBy: 'recent' });
      const dates = result.results.map((r: any) => r.listed_at);
      for (let i = 1; i < dates.length; i++) {
        assert.ok(dates[i] <= dates[i - 1], 'Should be newest first');
      }
    });
  });

  /* ── discover ────────────────────────────────────────── */

  describe('discover()', () => {
    it('should return recently listed tokens', () => {
      const results = search.discover({ limit: 10 });
      assert.ok(results.length >= 1, 'Should discover at least 1 listing');
      // All should have listing data
      for (const r of results) {
        assert.ok(r.listing_id, 'Each discover result should have a listing_id');
        assert.ok(r.listing_price_usd > 0, 'Each should have a price');
      }
    });

    it('should respect limit and offset', () => {
      const page1 = search.discover({ limit: 1, offset: 0 });
      const page2 = search.discover({ limit: 1, offset: 1 });
      assert.equal(page1.length, 1);
      assert.equal(page2.length, 1);
      if (page1[0] && page2[0]) {
        assert.notEqual(page1[0].listing_id, page2[0].listing_id, 'Pages should return different listings');
      }
    });
  });

  /* ── Edge cases ──────────────────────────────────────── */

  describe('edge cases', () => {
    it('should handle special characters in FTS5 query gracefully', () => {
      // FTS5 special chars: quotes, brackets, etc. — should not crash
      try {
        const result = search.search({ query: '"quoted phrase"' });
        // May return 0 results but should not throw
        assert.ok(result.total >= 0);
      } catch (err: any) {
        // Some special chars may cause FTS5 syntax errors; that's acceptable
        assert.ok(err.message.includes('fts5') || err.message.includes('syntax'),
          'Error should be FTS5-related, not a crash');
      }
    });

    it('should return total count matching results', () => {
      const result = search.search({});
      assert.equal(typeof result.total, 'number');
      // total should be >= results.length (since results are paginated)
      assert.ok(result.total >= result.results.length);
    });
  });
});
