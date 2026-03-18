/**
 * Test Data Setup Helpers
 *
 * Creates valid test data that matches the actual database schema.
 */

import { randomUUID } from 'node:crypto';
import type Database from 'better-sqlite3';

export interface TestSetup {
  personId1: string;
  personId2: string;
  masterId: string;
  listingId: string;
  eraId: string;
}

/**
 * Creates a complete test setup for marketplace testing:
 * - 2 people (buyer and seller)
 * - 1 era
 * - 1 master asset
 * - 1 fractional listing
 * - Seller gets initial shares
 */
export function createMarketplaceTestSetup(db: Database.Database): TestSetup {
  const personId1 = randomUUID();
  const personId2 = randomUUID();
  const eraId = randomUUID();
  const masterId = randomUUID();
  const listingId = randomUUID();

  // Create buyer (person1)
  db.prepare(
    `INSERT INTO people (person_id, full_name, identity_type, created_at, updated_at)
     VALUES (?, 'Test Buyer', 'collector', datetime('now'), datetime('now'))`
  ).run(personId1);

  // Create seller (person2)
  db.prepare(
    `INSERT INTO people (person_id, full_name, identity_type, created_at, updated_at)
     VALUES (?, 'Test Seller', 'collector', datetime('now'), datetime('now'))`
  ).run(personId2);

  // Create era
  db.prepare(
    `INSERT INTO eras (era_id, status) VALUES (?, 'active')`
  ).run(eraId);

  // Create master asset
  db.prepare(
    `INSERT INTO master_assets (
      master_id, title, creator_person_id, era_id, state, lifecycle_phase,
      fingerprint_hash, created_at, updated_at
    ) VALUES (?, 'Test Artwork', ?, ?, 'activated', 'active_circulation', 'test-hash', datetime('now'), datetime('now'))`
  ).run(masterId, personId2, eraId);

  // Create fractional listing
  db.prepare(
    `INSERT INTO fractional_listings (
      listing_id, master_id, total_shares, sold_shares,
      price_per_share_usd, artist_person_id, status,
      listing_title, created_at, updated_at
    ) VALUES (?, ?, 10000, 0, 100.00, ?, 'active', 'Test Listing', datetime('now'), datetime('now'))`
  ).run(listingId, masterId, personId2);

  // Give seller initial shares to sell
  db.prepare(
    `INSERT INTO fractional_shareholders (
      shareholder_id, listing_id, person_id, shares_owned, purchase_price_usd, purchased_at
    ) VALUES (?, ?, ?, 1000, 100000.00, datetime('now'))`
  ).run(randomUUID(), listingId, personId2);

  return {
    personId1,
    personId2,
    masterId,
    listingId,
    eraId,
  };
}
