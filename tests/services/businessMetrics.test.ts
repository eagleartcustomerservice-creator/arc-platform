import { describe, it, before, beforeEach } from 'node:test';
import assert from 'node:assert';
import Database from 'better-sqlite3';
import { migrate } from '../../dist-app/db/migrate.js';
import BusinessMetricsService from '../../dist-app/services/businessMetrics.js';

describe('BusinessMetricsService', () => {
  let db: Database.Database;
  let metrics: BusinessMetricsService;

  function createPerson(personId: string, identityType: 'artist' | 'collector', fullName: string, now: string) {
    db.prepare(`
      INSERT INTO people (person_id, identity_type, full_name, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?)
    `).run(personId, identityType, fullName, now, now);
  }

  function createMaster(masterId: string, artistId: string, now: string) {
    db.prepare(`
      INSERT INTO master_assets (
        master_id, title, creator_person_id, era_id, state, lifecycle_phase,
        fingerprint_hash, created_at, updated_at, asset_kind
      ) VALUES (?, ?, ?, 'era1', 'captured', 'active_circulation', ?, ?, ?, 'master_capture')
    `).run(masterId, `Master ${masterId}`, artistId, 'f'.repeat(64), now, now);
  }

  function createToken(tokenId: string, masterId: string, ownerId: string, editionNumber: number, now: string) {
    db.prepare(`
      INSERT INTO tokens (
        token_id, master_id, edition_type, edition_number, status,
        owner_person_id, created_at, updated_at
      ) VALUES (?, ?, 'limited', ?, 'minted', ?, ?, ?)
    `).run(tokenId, masterId, editionNumber, ownerId, now, now);
  }

  function createOrder(params: {
    orderId: string;
    checkoutId: string;
    cartId: string;
    buyerId: string;
    orderNumber: string;
    totalUsd: number;
    createdAt: string;
    status?: 'confirmed' | 'processing' | 'shipped' | 'delivered';
    itemsJson?: string;
  }) {
    const orderStatus = params.status || 'delivered';
    const itemsJson = params.itemsJson || '[]';

    db.prepare(`
      INSERT INTO carts (cart_id, person_id, session_id, created_at, updated_at, expires_at)
      VALUES (?, ?, NULL, ?, ?, datetime('now', '+1 day'))
    `).run(params.cartId, params.buyerId, params.createdAt, params.createdAt);

    db.prepare(`
      INSERT INTO checkout_sessions (
        session_id, cart_id, person_id, email, status, total_usd,
        tax_usd, shipping_usd, created_at, completed_at
      ) VALUES (?, ?, ?, NULL, 'completed', ?, 0, 0, ?, ?)
    `).run(params.checkoutId, params.cartId, params.buyerId, params.totalUsd, params.createdAt, params.createdAt);

    db.prepare(`
      INSERT INTO marketplace_orders (
        order_id, checkout_session_id, buyer_person_id, order_number,
        status, total_usd, items_json, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      params.orderId,
      params.checkoutId,
      params.buyerId,
      params.orderNumber,
      orderStatus,
      params.totalUsd,
      itemsJson,
      params.createdAt
    );
  }

  before(() => {
    process.env.NODE_ENV = 'test';
    db = migrate();
    metrics = new BusinessMetricsService(db);
  });

  beforeEach(() => {
    db.pragma('foreign_keys = OFF');
    db.exec('DELETE FROM payout_order_items');
    db.exec('DELETE FROM payout_items');
    db.exec('DELETE FROM payout_jobs');
    db.exec('DELETE FROM order_items');
    db.exec('DELETE FROM marketplace_orders');
    db.exec('DELETE FROM checkout_sessions');
    db.exec('DELETE FROM cart_items');
    db.exec('DELETE FROM carts');
    db.exec('DELETE FROM token_listings');
    db.exec('DELETE FROM tokens');
    db.exec('DELETE FROM master_assets');
    db.exec(`DELETE FROM people WHERE person_id != 'platform'`);
    db.pragma('foreign_keys = ON');
  });

  it('calculates GMV metrics', () => {
    const now = new Date().toISOString();
    const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

    createPerson('buyer1', 'collector', 'Buyer 1', now);
    createOrder({
      orderId: 'order1',
      checkoutId: 'checkout1',
      cartId: 'cart1',
      buyerId: 'buyer1',
      orderNumber: 'ORD-001',
      totalUsd: 100,
      createdAt: now
    });
    createOrder({
      orderId: 'order2',
      checkoutId: 'checkout2',
      cartId: 'cart2',
      buyerId: 'buyer1',
      orderNumber: 'ORD-002',
      totalUsd: 50,
      createdAt: yesterday
    });

    const gmv = metrics.getGMVMetrics();
    assert.ok(gmv.today_usd >= 100);
    assert.ok(gmv.week_usd >= 150);
    assert.ok(gmv.all_time_usd >= 150);
  });

  it('calculates conversion metrics', () => {
    const now = new Date().toISOString();

    createPerson('buyer2', 'collector', 'Buyer 2', now);
    createOrder({
      orderId: 'order3',
      checkoutId: 'checkout3',
      cartId: 'cart3',
      buyerId: 'buyer2',
      orderNumber: 'ORD-003',
      totalUsd: 100,
      createdAt: now,
      itemsJson: JSON.stringify([{ token_id: 't1' }])
    });
    createOrder({
      orderId: 'order4',
      checkoutId: 'checkout4',
      cartId: 'cart4',
      buyerId: 'buyer2',
      orderNumber: 'ORD-004',
      totalUsd: 200,
      createdAt: now,
      itemsJson: JSON.stringify([{ token_id: 't1' }, { token_id: 't2' }])
    });

    const conversion = metrics.getConversionMetrics();
    assert.ok(conversion.avg_order_value_usd > 0);
    assert.ok(conversion.avg_items_per_order > 0);
  });

  it('calculates revenue breakdown from order items', () => {
    const now = new Date().toISOString();

    createPerson('artist3', 'artist', 'Artist 3', now);
    createPerson('buyer3', 'collector', 'Buyer 3', now);
    createMaster('master3', 'artist3', now);
    createToken('token3', 'master3', 'artist3', 1, now);
    createOrder({
      orderId: 'order5',
      checkoutId: 'checkout5',
      cartId: 'cart5',
      buyerId: 'buyer3',
      orderNumber: 'ORD-005',
      totalUsd: 100,
      createdAt: now
    });

    db.prepare(`
      INSERT INTO order_items (
        order_item_id, order_id, token_id, artist_person_id,
        price_cents, platform_fee_cents, artist_royalty_cents, payout_status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run('item5', 'order5', 'token3', 'artist3', 10000, 1000, 1000, 'escrowed');

    const revenue = metrics.getRevenueMetrics();
    assert.equal(revenue.platform_fees_usd, 10);
    assert.equal(revenue.artist_royalties_usd, 10);
  });

  it('calculates marketplace metrics', () => {
    const now = new Date().toISOString();

    createPerson('artist4', 'artist', 'Artist 4', now);
    createMaster('master4', 'artist4', now);
    createToken('token4a', 'master4', 'artist4', 1, now);
    createToken('token4b', 'master4', 'artist4', 2, now);

    db.prepare(`
      INSERT INTO token_listings (
        listing_id, token_id, seller_person_id, price_usd, listing_type, status, listed_at
      ) VALUES (?, ?, ?, ?, 'fixed_price', 'active', ?)
    `).run('listing4', 'token4a', 'artist4', 100, now);

    const marketplace = metrics.getMarketplaceMetrics();
    assert.equal(marketplace.active_listings, 1);
    assert.equal(marketplace.total_tokens_minted, 2);
    assert.equal(marketplace.tokens_listed_percent, 50);
  });

  it('calculates artist metrics', () => {
    const now = new Date().toISOString();

    createPerson('artist6', 'artist', 'Artist 6', now);
    createPerson('buyer6', 'collector', 'Buyer 6', now);
    createMaster('master6', 'artist6', now);
    createToken('token6', 'master6', 'artist6', 1, now);
    createOrder({
      orderId: 'order6',
      checkoutId: 'checkout6',
      cartId: 'cart6',
      buyerId: 'buyer6',
      orderNumber: 'ORD-006',
      totalUsd: 100,
      createdAt: now
    });

    db.prepare(`
      INSERT INTO order_items (
        order_item_id, order_id, token_id, artist_person_id,
        price_cents, platform_fee_cents, artist_royalty_cents, payout_status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run('item6', 'order6', 'token6', 'artist6', 10000, 1000, 1000, 'paid');

    const artists = metrics.getArtistMetrics();
    assert.equal(artists.active_artists, 1);
    assert.equal(artists.artists_with_sales, 1);
    assert.equal(artists.total_artists_paid_usd, 10);
  });

  it('calculates custom period metrics', () => {
    const now = new Date().toISOString();
    const start = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
    const end = new Date(Date.now() + 60 * 1000).toISOString();

    createPerson('buyer7', 'collector', 'Buyer 7', now);
    createOrder({
      orderId: 'order7',
      checkoutId: 'checkout7',
      cartId: 'cart7',
      buyerId: 'buyer7',
      orderNumber: 'ORD-007',
      totalUsd: 75,
      createdAt: now
    });

    const period = metrics.getMetricsByPeriod(start, end);
    assert.ok(period.orders >= 1);
    assert.ok(period.gmv_usd >= 75);
  });
});
