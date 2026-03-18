/**
 * Revenue Distribution Service Tests (Sprint P9)
 *
 * Tests revenue processing, financial ledger writes, earnings calculations,
 * payout creation, and revenue split distribution.
 *
 * 20 tests across 5 describe blocks.
 */
import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'crypto';
import { migrate } from '../../dist-app/db/migrate.js';
import { RevenueService } from '../../dist-app/services/revenue.js';

const silentLogger = {
  info: () => {},
  error: () => {},
  warn: () => {},
  debug: () => {},
};

// ============================================================
// HELPERS
// ============================================================

/**
 * Seed a minimal master_asset + people row for revenue processing.
 */
function seedMasterAsset(db: any, overrides?: { masterId?: string; creatorId?: string }) {
  const masterId = overrides?.masterId || `ma-rev-${randomUUID().slice(0, 8)}`;
  const creatorId = overrides?.creatorId || `person-creator-${randomUUID().slice(0, 8)}`;
  const now = new Date().toISOString();

  // Ensure creator person exists
  db.prepare(`INSERT OR IGNORE INTO people (person_id, full_name, email, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?)`).run(creatorId, 'Test Creator', `${creatorId}@test.com`, now, now);

  // Create master asset (state must be valid CHECK value, requires era_id/lifecycle_phase/fingerprint_hash)
  db.prepare(`INSERT OR IGNORE INTO master_assets (
    master_id, title, creator_person_id, era_id, state, lifecycle_phase, fingerprint_hash, created_at, updated_at
  ) VALUES (?, ?, ?, 'era-test', 'activated', 'active_circulation', 'hash-test', ?, ?)`).run(masterId, 'Test Asset', creatorId, now, now);

  return { masterId, creatorId };
}

/**
 * Seed a buyer person.
 */
function seedPerson(db: any, personId?: string): string {
  const id = personId || `person-${randomUUID().slice(0, 8)}`;
  const now = new Date().toISOString();
  db.prepare(`INSERT OR IGNORE INTO people (person_id, full_name, email, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?)`).run(id, `Test User ${id}`, `${id}@test.com`, now, now);
  return id;
}

function makeSaleTransaction(
  db: any,
  overrides?: Partial<{
    orderId: string;
    transferId: string;
    buyerPersonId: string;
    sellerPersonId: string;
    tokenId: string;
    masterId: string;
    salePrice: number;
    paymentReference: string;
    eventId: string;
  }>
) {
  const { masterId, creatorId } = seedMasterAsset(db, {
    masterId: overrides?.masterId,
    creatorId: overrides?.sellerPersonId,
  });
  const buyerId = seedPerson(db, overrides?.buyerPersonId);

  return {
    orderId: overrides?.orderId || `order-${randomUUID().slice(0, 8)}`,
    transferId: overrides?.transferId || `transfer-${randomUUID().slice(0, 8)}`,
    buyerPersonId: buyerId,
    sellerPersonId: overrides?.sellerPersonId || creatorId,
    tokenId: overrides?.tokenId || `token-${randomUUID().slice(0, 8)}`,
    masterId,
    salePrice: overrides?.salePrice ?? 100.0,
    paymentReference: overrides?.paymentReference || `stripe:ch_${randomUUID().slice(0, 8)}`,
    eventId: overrides?.eventId || randomUUID(),
  };
}

// ============================================================
// 1. PRIMARY SALE REVENUE DISTRIBUTION (5 tests)
// ============================================================
describe('Primary Sale Revenue Distribution', () => {
  let db: any;
  let svc: RevenueService;

  before(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
    svc = new RevenueService(db, silentLogger);
  });

  it('creates platform_fee and sale transactions for a primary sale', () => {
    const txn = makeSaleTransaction(db, { salePrice: 100.0 });
    svc.processSale(txn);

    // Platform fee = 10% of $100 = $10
    const platformFee: any = db.prepare(
      `SELECT * FROM financial_transactions WHERE related_order_id = ? AND transaction_type = 'platform_fee'`
    ).get(txn.orderId);
    assert.ok(platformFee, 'Platform fee transaction should exist');
    assert.equal(platformFee.amount_usd, 10.0);
    assert.equal(platformFee.to_person_id, 'platform');
    assert.equal(platformFee.status, 'completed');

    // Seller payout = $100 - $10 fee = $90
    const sellerTx: any = db.prepare(
      `SELECT * FROM financial_transactions WHERE related_order_id = ? AND transaction_type = 'sale'`
    ).get(txn.orderId);
    assert.ok(sellerTx, 'Seller sale transaction should exist');
    assert.equal(sellerTx.amount_usd, 90.0);
    assert.equal(sellerTx.to_person_id, txn.sellerPersonId);
    assert.equal(sellerTx.status, 'pending');
  });

  it('does NOT create royalty transaction on primary sale', () => {
    const txn = makeSaleTransaction(db, { salePrice: 50.0 });
    svc.processSale(txn);

    const royalties: any[] = db.prepare(
      `SELECT * FROM financial_transactions WHERE related_order_id = ? AND transaction_type = 'royalty'`
    ).all(txn.orderId);
    assert.equal(royalties.length, 0);
  });

  it('infers stripe payment method from reference', () => {
    const txn = makeSaleTransaction(db, { paymentReference: 'stripe:ch_abc123' });
    svc.processSale(txn);

    const fee: any = db.prepare(
      `SELECT * FROM financial_transactions WHERE related_order_id = ? AND transaction_type = 'platform_fee'`
    ).get(txn.orderId);
    assert.equal(fee.payment_method, 'stripe');
  });

  it('infers manual payment method from reference', () => {
    const txn = makeSaleTransaction(db, { paymentReference: 'manual:invoice-001' });
    svc.processSale(txn);

    const fee: any = db.prepare(
      `SELECT * FROM financial_transactions WHERE related_order_id = ? AND transaction_type = 'platform_fee'`
    ).get(txn.orderId);
    assert.equal(fee.payment_method, 'manual');
  });

  it('rejects sale with invalid price', () => {
    const txn = makeSaleTransaction(db, { salePrice: -10 });
    assert.throws(() => svc.processSale(txn), /Invalid salePrice/);
  });
});

// ============================================================
// 2. SECONDARY SALE (ROYALTIES) (4 tests)
// ============================================================
describe('Secondary Sale & Royalties', () => {
  let db: any;
  let svc: RevenueService;

  before(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
    svc = new RevenueService(db, silentLogger);
  });

  it('creates royalty transaction on secondary sale', () => {
    // Create master asset owned by creator-A
    const creatorId = seedPerson(db, `artist-${randomUUID().slice(0, 8)}`);
    const { masterId } = seedMasterAsset(db, { creatorId });

    // Secondary seller is a different person
    const sellerId = seedPerson(db);
    const buyerId = seedPerson(db);

    const txn = {
      orderId: `order-sec-${randomUUID().slice(0, 8)}`,
      transferId: `xfr-sec-${randomUUID().slice(0, 8)}`,
      buyerPersonId: buyerId,
      sellerPersonId: sellerId, // != creatorId → secondary
      tokenId: `tok-sec-${randomUUID().slice(0, 8)}`,
      masterId,
      salePrice: 200.0,
      paymentReference: `stripe:ch_sec_${randomUUID().slice(0, 8)}`,
      eventId: randomUUID(),
    };

    svc.processSale(txn);

    // Royalty = 10% of $200 = $20
    const royalty: any = db.prepare(
      `SELECT * FROM financial_transactions WHERE related_order_id = ? AND transaction_type = 'royalty'`
    ).get(txn.orderId);
    assert.ok(royalty, 'Royalty transaction should exist');
    assert.equal(royalty.amount_usd, 20.0);
    assert.equal(royalty.to_person_id, creatorId);
    assert.equal(royalty.status, 'pending');

    // Seller gets $200 - $20 fee - $20 royalty = $160
    const sellerTx: any = db.prepare(
      `SELECT * FROM financial_transactions WHERE related_order_id = ? AND transaction_type = 'sale'`
    ).get(txn.orderId);
    assert.equal(sellerTx.amount_usd, 160.0);
    assert.equal(sellerTx.to_person_id, sellerId);
  });

  it('rejects sale with missing eventId', () => {
    // Can't use makeSaleTransaction helper because || treats '' as falsy
    const creatorId = seedPerson(db, `artist-noevt-${randomUUID().slice(0, 8)}`);
    const { masterId } = seedMasterAsset(db, { creatorId });
    const buyerId = seedPerson(db);
    const txn = {
      orderId: `order-noevt-${randomUUID().slice(0, 8)}`,
      transferId: `xfr-noevt-${randomUUID().slice(0, 8)}`,
      buyerPersonId: buyerId,
      sellerPersonId: creatorId,
      tokenId: `tok-noevt-${randomUUID().slice(0, 8)}`,
      masterId,
      salePrice: 50.0,
      paymentReference: 'stripe:ch_noevt',
      eventId: '',
    };
    assert.throws(() => svc.processSale(txn), /eventId is required/);
  });

  it('rejects sale when master_asset is not found', () => {
    const buyerId = seedPerson(db);
    const txn = {
      orderId: `order-nomaster-${randomUUID().slice(0, 8)}`,
      transferId: `xfr-${randomUUID().slice(0, 8)}`,
      buyerPersonId: buyerId,
      sellerPersonId: buyerId,
      tokenId: `tok-${randomUUID().slice(0, 8)}`,
      masterId: 'nonexistent-master-id',
      salePrice: 50.0,
      paymentReference: 'stripe:ch_test',
      eventId: randomUUID(),
    };
    assert.throws(() => svc.processSale(txn), /Master asset.*not found/);
  });

  it('handles zero-price edge case', () => {
    const txn = makeSaleTransaction(db, { salePrice: 0 });
    assert.throws(() => svc.processSale(txn), /Invalid salePrice/);
  });
});

// ============================================================
// 3. REVENUE SPLITS (4 tests)
// ============================================================
describe('Revenue Splits', () => {
  let db: any;
  let svc: RevenueService;

  before(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
    svc = new RevenueService(db, silentLogger);
  });

  it('applies configured net-basis revenue split', () => {
    const creatorId = seedPerson(db, `artist-split-${randomUUID().slice(0, 8)}`);
    const { masterId } = seedMasterAsset(db, { creatorId });
    const splitRecipient = seedPerson(db, `collab-${randomUUID().slice(0, 8)}`);

    // Configure 20% net split for primary_sale
    db.prepare(`INSERT INTO revenue_splits (split_id, master_id, split_type, recipient_person_id, split_percentage, split_basis, active, created_at)
      VALUES (?, ?, 'primary_sale', ?, 20, 'net', 1, datetime('now'))`).run(
      `split-${randomUUID().slice(0, 8)}`, masterId, splitRecipient
    );

    const buyerId = seedPerson(db);
    const txn = {
      orderId: `order-split-${randomUUID().slice(0, 8)}`,
      transferId: `xfr-split-${randomUUID().slice(0, 8)}`,
      buyerPersonId: buyerId,
      sellerPersonId: creatorId,
      tokenId: `tok-split-${randomUUID().slice(0, 8)}`,
      masterId,
      salePrice: 100.0,
      paymentReference: 'stripe:ch_split',
      eventId: randomUUID(),
    };

    svc.processSale(txn);

    // Net after platform fee = $100 - $10 = $90
    // Split = 20% of $90 = $18
    // Seller gets $90 - $18 = $72
    const allSales: any[] = db.prepare(
      `SELECT * FROM financial_transactions WHERE related_order_id = ? AND transaction_type = 'sale' ORDER BY amount_usd ASC`
    ).all(txn.orderId);

    assert.equal(allSales.length, 2, 'Should have seller + split recipient');

    const splitTx = allSales.find((t: any) => t.to_person_id === splitRecipient);
    assert.ok(splitTx, 'Split recipient transaction should exist');
    assert.equal(splitTx.amount_usd, 18.0);

    const sellerTx = allSales.find((t: any) => t.to_person_id === creatorId);
    assert.ok(sellerTx, 'Seller transaction should exist');
    assert.equal(sellerTx.amount_usd, 72.0);
  });

  it('applies configured gross-basis revenue split', () => {
    const creatorId = seedPerson(db, `artist-gross-${randomUUID().slice(0, 8)}`);
    const { masterId } = seedMasterAsset(db, { creatorId });
    const splitRecipient = seedPerson(db, `collab-gross-${randomUUID().slice(0, 8)}`);

    // 10% gross split
    db.prepare(`INSERT INTO revenue_splits (split_id, master_id, split_type, recipient_person_id, split_percentage, split_basis, active, created_at)
      VALUES (?, ?, 'primary_sale', ?, 10, 'gross', 1, datetime('now'))`).run(
      `split-gross-${randomUUID().slice(0, 8)}`, masterId, splitRecipient
    );

    const buyerId = seedPerson(db);
    const txn = {
      orderId: `order-gross-${randomUUID().slice(0, 8)}`,
      transferId: `xfr-gross-${randomUUID().slice(0, 8)}`,
      buyerPersonId: buyerId,
      sellerPersonId: creatorId,
      tokenId: `tok-gross-${randomUUID().slice(0, 8)}`,
      masterId,
      salePrice: 100.0,
      paymentReference: 'stripe:ch_gross',
      eventId: randomUUID(),
    };

    svc.processSale(txn);

    // Gross split = 10% of $100 = $10
    // Seller net after platform fee ($10) = $90
    // Seller after split = $90 - $10 = $80
    const splitTx: any = db.prepare(
      `SELECT * FROM financial_transactions WHERE related_order_id = ? AND transaction_type = 'sale' AND to_person_id = ?`
    ).get(txn.orderId, splitRecipient);
    assert.equal(splitTx.amount_usd, 10.0);

    const sellerTx: any = db.prepare(
      `SELECT * FROM financial_transactions WHERE related_order_id = ? AND transaction_type = 'sale' AND to_person_id = ?`
    ).get(txn.orderId, creatorId);
    assert.equal(sellerTx.amount_usd, 80.0);
  });

  it('ignores inactive splits', () => {
    const creatorId = seedPerson(db, `artist-inactive-${randomUUID().slice(0, 8)}`);
    const { masterId } = seedMasterAsset(db, { creatorId });
    const splitRecipient = seedPerson(db);

    // Configure inactive split
    db.prepare(`INSERT INTO revenue_splits (split_id, master_id, split_type, recipient_person_id, split_percentage, split_basis, active, created_at)
      VALUES (?, ?, 'primary_sale', ?, 20, 'net', 0, datetime('now'))`).run(
      `split-inactive-${randomUUID().slice(0, 8)}`, masterId, splitRecipient
    );

    const buyerId = seedPerson(db);
    const txn = {
      orderId: `order-inactive-${randomUUID().slice(0, 8)}`,
      transferId: `xfr-inactive-${randomUUID().slice(0, 8)}`,
      buyerPersonId: buyerId,
      sellerPersonId: creatorId,
      tokenId: `tok-inactive-${randomUUID().slice(0, 8)}`,
      masterId,
      salePrice: 100.0,
      paymentReference: 'stripe:ch_inactive',
      eventId: randomUUID(),
    };

    svc.processSale(txn);

    // Only 2 transactions: platform_fee + seller sale (no split)
    const allTx: any[] = db.prepare(
      `SELECT * FROM financial_transactions WHERE related_order_id = ?`
    ).all(txn.orderId);
    assert.equal(allTx.length, 2);
  });

  it('throws when splits exceed seller proceeds', () => {
    const creatorId = seedPerson(db, `artist-overflow-${randomUUID().slice(0, 8)}`);
    const { masterId } = seedMasterAsset(db, { creatorId });
    const splitRecipient = seedPerson(db);

    // Configure 95% gross split — exceeds available seller proceeds (gross = $100 × 0.95 = $95 > $90 available)
    db.prepare(`INSERT INTO revenue_splits (split_id, master_id, split_type, recipient_person_id, split_percentage, split_basis, active, created_at)
      VALUES (?, ?, 'primary_sale', ?, 95, 'gross', 1, datetime('now'))`).run(
      `split-overflow-${randomUUID().slice(0, 8)}`, masterId, splitRecipient
    );

    const buyerId = seedPerson(db);
    const txn = {
      orderId: `order-overflow-${randomUUID().slice(0, 8)}`,
      transferId: `xfr-overflow-${randomUUID().slice(0, 8)}`,
      buyerPersonId: buyerId,
      sellerPersonId: creatorId,
      tokenId: `tok-overflow-${randomUUID().slice(0, 8)}`,
      masterId,
      salePrice: 100.0,
      paymentReference: 'stripe:ch_overflow',
      eventId: randomUUID(),
    };

    assert.throws(() => svc.processSale(txn), /splits exceed available seller proceeds/);
  });
});

// ============================================================
// 4. EARNINGS & PENDING BALANCE (4 tests)
// ============================================================
describe('Earnings & Pending Balance', () => {
  let db: any;
  let svc: RevenueService;

  before(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
    svc = new RevenueService(db, silentLogger);
  });

  it('getPendingBalance returns sum of pending sale/royalty transactions', () => {
    const artistId = seedPerson(db, `artist-bal-${randomUUID().slice(0, 8)}`);

    // Before any sales, balance should be 0
    assert.equal(svc.getPendingBalance(artistId), 0);

    // Process two primary sales to this artist
    const { masterId } = seedMasterAsset(db, { creatorId: artistId });
    for (let i = 0; i < 2; i++) {
      const buyerId = seedPerson(db);
      svc.processSale({
        orderId: `order-bal-${i}-${randomUUID().slice(0, 8)}`,
        transferId: `xfr-bal-${i}-${randomUUID().slice(0, 8)}`,
        buyerPersonId: buyerId,
        sellerPersonId: artistId,
        tokenId: `tok-bal-${i}-${randomUUID().slice(0, 8)}`,
        masterId,
        salePrice: 100.0,
        paymentReference: `stripe:ch_bal_${i}`,
        eventId: randomUUID(),
      });
    }

    // Each sale: $100 - $10 fee = $90 pending. Two sales = $180
    const balance = svc.getPendingBalance(artistId);
    assert.equal(balance, 180.0);
  });

  it('calculateEarnings returns zero when no completed transactions exist', () => {
    const artistId = seedPerson(db, `artist-earn-empty-${randomUUID().slice(0, 8)}`);
    const result = svc.calculateEarnings(artistId, '2024-01-01', '2025-01-01');
    assert.equal(result.total_sales_usd, 0);
    assert.equal(result.total_royalties_usd, 0);
    assert.equal(result.net_earnings_usd, 0);
  });

  it('calculateEarnings sums only completed settled transactions in period', () => {
    const artistId = seedPerson(db, `artist-earn-settled-${randomUUID().slice(0, 8)}`);
    const now = new Date().toISOString();
    const eventId = randomUUID();

    // Insert a completed sale transaction directly
    db.prepare(`INSERT INTO financial_transactions (
      event_id, settled_event_id, transaction_id, transaction_type, from_person_id, to_person_id,
      amount_usd, currency, status, created_at, settled_at
    ) VALUES (?, ?, ?, 'sale', 'buyer1', ?, 50.0, 'USD', 'completed', ?, ?)`).run(
      eventId, eventId, `txn-earn-${randomUUID().slice(0, 8)}`, artistId, now, now
    );

    // Insert a pending sale (should NOT count)
    const eventId2 = randomUUID();
    db.prepare(`INSERT INTO financial_transactions (
      event_id, transaction_id, transaction_type, from_person_id, to_person_id,
      amount_usd, currency, status, created_at
    ) VALUES (?, ?, 'sale', 'buyer2', ?, 30.0, 'USD', 'pending', ?)`).run(
      eventId2, `txn-earn-pend-${randomUUID().slice(0, 8)}`, artistId, now
    );

    const result = svc.calculateEarnings(artistId, '2024-01-01', '2099-01-01');
    assert.equal(result.total_sales_usd, 50.0);
    assert.equal(result.net_earnings_usd, 50.0);
  });

  it('getConfig returns seeded platform_config values', () => {
    const feePercent = svc.getConfig('platform_fee_percentage', 0);
    assert.equal(feePercent, 10.0);

    const royaltyPercent = svc.getConfig('artist_royalty_percentage', 0);
    assert.equal(royaltyPercent, 10.0);

    const minPayout = svc.getConfig('payout_minimum_usd', 0);
    assert.equal(minPayout, 25.0);

    // Unknown key → returns default
    const unknown = svc.getConfig('nonexistent_key', 42);
    assert.equal(unknown, 42);
  });
});

// ============================================================
// 5. PAYOUT CREATION (3 tests)
// ============================================================
describe('Payout Creation', () => {
  let db: any;
  let svc: RevenueService;

  before(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
    svc = new RevenueService(db, silentLogger);
  });

  it('createPayout settles pending transactions and writes artist_earnings', () => {
    const artistId = seedPerson(db, `artist-payout-${randomUUID().slice(0, 8)}`);
    const { masterId } = seedMasterAsset(db, { creatorId: artistId });

    // Process a sale to create pending balance
    const buyerId = seedPerson(db);
    svc.processSale({
      orderId: `order-payout-${randomUUID().slice(0, 8)}`,
      transferId: `xfr-payout-${randomUUID().slice(0, 8)}`,
      buyerPersonId: buyerId,
      sellerPersonId: artistId,
      tokenId: `tok-payout-${randomUUID().slice(0, 8)}`,
      masterId,
      salePrice: 100.0,
      paymentReference: 'stripe:ch_payout',
      eventId: randomUUID(),
    });

    // Pending balance = $90
    const balance = svc.getPendingBalance(artistId);
    assert.equal(balance, 90.0);

    // Create payout for exact pending amount
    const earningId = svc.createPayout(artistId, 90.0, { eventId: randomUUID() });
    assert.ok(earningId, 'Should return earning_id');

    // Pending balance should now be 0
    assert.equal(svc.getPendingBalance(artistId), 0);

    // artist_earnings row should exist
    const earning: any = db.prepare(
      `SELECT * FROM artist_earnings WHERE earning_id = ?`
    ).get(earningId);
    assert.ok(earning);
    assert.equal(earning.payout_status, 'paid');
    assert.equal(earning.net_earnings_usd, 90.0);
  });

  it('rejects payout when no pending balance', () => {
    const artistId = seedPerson(db, `artist-nopayout-${randomUUID().slice(0, 8)}`);
    assert.throws(
      () => svc.createPayout(artistId, 10.0, { eventId: randomUUID() }),
      /No pending balance/
    );
  });

  it('rejects partial payout (must match exact pending balance)', () => {
    const artistId = seedPerson(db, `artist-partial-${randomUUID().slice(0, 8)}`);
    const { masterId } = seedMasterAsset(db, { creatorId: artistId });
    const buyerId = seedPerson(db);

    svc.processSale({
      orderId: `order-partial-${randomUUID().slice(0, 8)}`,
      transferId: `xfr-partial-${randomUUID().slice(0, 8)}`,
      buyerPersonId: buyerId,
      sellerPersonId: artistId,
      tokenId: `tok-partial-${randomUUID().slice(0, 8)}`,
      masterId,
      salePrice: 100.0,
      paymentReference: 'stripe:ch_partial',
      eventId: randomUUID(),
    });

    // Try to payout only $50 when $90 is pending
    assert.throws(
      () => svc.createPayout(artistId, 50.0, { eventId: randomUUID() }),
      /Partial payouts are not supported/
    );
  });
});
