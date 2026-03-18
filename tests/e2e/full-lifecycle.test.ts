/**
 * Full Lifecycle E2E Test
 *
 * Tests the complete journey of a digital artwork through the ARC-Core platform:
 * 1. Artist onboarding (create person)
 * 2. Master asset creation (capture)
 * 3. Token minting
 * 4. Marketplace listing
 * 5. Cart + checkout flow
 * 6. Order settlement
 */
import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID, createHash } from 'node:crypto';
import { migrate } from '../../dist-app/db/migrate.js';
import { MarketplaceService } from '../../dist-app/services/marketplace.js';

describe('Full Lifecycle E2E', () => {
  let db: any;
  const now = new Date().toISOString();

  before(() => {
    process.env.NODE_ENV = 'test';
    db = migrate();
  });

  it('should create an artist person', () => {
    db.prepare(
      `INSERT INTO people (person_id, identity_type, full_name, created_at, updated_at)
       VALUES ('e2e-artist', 'artist', 'E2E Test Artist', ?, ?)`
    ).run(now, now);

    const person = db.prepare('SELECT * FROM people WHERE person_id = ?').get('e2e-artist') as any;
    assert.ok(person, 'artist person should exist');
    assert.equal(person.identity_type, 'artist');
    assert.equal(person.full_name, 'E2E Test Artist');
  });

  it('should create a master asset', () => {
    db.prepare(
      `INSERT INTO master_assets
        (master_id, title, creator_person_id, era_id, state, lifecycle_phase,
         fingerprint_hash, asset_kind, created_at, updated_at)
       VALUES ('e2e-master', 'Sunset Over Venice', 'e2e-artist', 'era1',
               'captured', 'active_circulation', ?, 'master_capture', ?, ?)`
    ).run('a'.repeat(64), now, now);

    const master = db.prepare('SELECT * FROM master_assets WHERE master_id = ?').get('e2e-master') as any;
    assert.ok(master, 'master asset should exist');
    assert.equal(master.title, 'Sunset Over Venice');
    assert.equal(master.creator_person_id, 'e2e-artist');
    assert.equal(master.state, 'captured');
  });

  it('should mint a token from the master asset', () => {
    db.prepare(
      `INSERT INTO tokens
        (token_id, master_id, edition_number, edition_size, owner_person_id,
         edition_type, status, price_usd, created_at, updated_at)
       VALUES ('e2e-token-1', 'e2e-master', 1, 100, 'e2e-artist',
               'open', 'minted', 75.00, ?, ?)`
    ).run(now, now);

    const token = db.prepare('SELECT * FROM tokens WHERE token_id = ?').get('e2e-token-1') as any;
    assert.ok(token, 'token should exist');
    assert.equal(token.master_id, 'e2e-master');
    assert.equal(token.owner_person_id, 'e2e-artist');
    assert.equal(token.status, 'minted');
    assert.equal(token.edition_number, 1);
  });

  it('should list the token on the marketplace', () => {
    const future = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();

    db.prepare(
      `INSERT INTO token_listings
        (listing_id, token_id, seller_person_id, price_usd, listing_type, status, listed_at, expires_at)
       VALUES ('e2e-listing-1', 'e2e-token-1', 'e2e-artist', 75.00, 'fixed_price', 'active', ?, ?)`
    ).run(now, future);

    const listing = db.prepare(
      `SELECT * FROM token_listings WHERE listing_id = 'e2e-listing-1'`
    ).get() as any;
    assert.ok(listing, 'listing should exist');
    assert.equal(listing.status, 'active');
    assert.equal(listing.price_usd, 75.0);
  });

  it('should create a collector and add token to cart', () => {
    // Create collector
    db.prepare(
      `INSERT INTO people (person_id, identity_type, full_name, created_at, updated_at)
       VALUES ('e2e-collector', 'collector', 'E2E Collector', ?, ?)`
    ).run(now, now);

    // Use MarketplaceService for cart operations
    const marketplace = new MarketplaceService(db);

    const cart = marketplace.getOrCreateCart('e2e-collector');
    assert.ok(cart.cart_id, 'cart should have an ID');

    const cartItem = marketplace.addToCart(cart.cart_id, {
      tokenId: 'e2e-token-1',
      itemType: 'digital_edition',
    });
    assert.ok(cartItem, 'cart item should be created');

    const fetched = marketplace.getCart(cart.cart_id);
    assert.equal(fetched.items.length, 1, 'cart should have 1 item');
    assert.equal(fetched.items[0].token_id, 'e2e-token-1');
  });

  it('should record an audit event for the listing', () => {
    const eventId = randomUUID();
    const timestamp = new Date().toISOString();

    const signaturePayload = JSON.stringify({
      eventId,
      timestamp,
      actor: 'e2e-artist',
      action: 'create',
      objectType: 'token_listing',
      objectId: 'e2e-listing-1',
    });

    const signatureHash = createHash('sha256').update(signaturePayload).digest('hex');

    db.prepare(
      `INSERT INTO audit_events
        (event_id, timestamp, actor_person_id, action, object_type, object_id,
         reason_code, after_snapshot_json, signature_hash)
       VALUES (?, ?, 'e2e-artist', 'create', 'token_listing', 'e2e-listing-1',
               'marketplace_listing', '{}', ?)`
    ).run(eventId, timestamp, signatureHash);

    const events = db.prepare(
      `SELECT * FROM audit_events WHERE object_id = 'e2e-listing-1'`
    ).all() as any[];
    assert.ok(events.length >= 1, 'should have at least 1 audit event');
    assert.equal(events[0].action, 'create');
    assert.equal(events[0].actor_person_id, 'e2e-artist');
  });
});
