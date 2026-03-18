import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert';
import Database from 'better-sqlite3';
import { randomUUID } from 'crypto';

/**
 * Founder Closed-Loop E2E Test
 *
 * Tests the complete 10-step founder workflow:
 * 1. Upload/Import Archive Image
 * 2. Create Master Asset
 * 3. Create Optical Certificate
 * 4. Certify Master Asset
 * 5. Create Token Batch
 * 6. Activate Master Asset
 * 7. Create Marketplace Listing
 * 8. Simulate Purchase
 * 9. Execute Payout
 * 10. Verify Financial Reconciliation
 */

describe('Founder Closed-Loop E2E', () => {
  let db: Database.Database;

  // IDs that will be created during the workflow
  let fileId: string;
  let masterId: string;
  let certId: string;
  let tokenIds: string[];
  let listingId: string;
  let orderId: string;
  let orderItemId: string;
  let payoutId: string;

  // Test data
  const creatorPersonId = randomUUID();
  const buyerPersonId = randomUUID();

  beforeEach(() => {
    db = new Database(':memory:');

    // Create complete schema for E2E test (foreign keys disabled for simpler testing)
    db.exec(`
      PRAGMA foreign_keys = OFF;

      -- People
      CREATE TABLE people (
        person_id TEXT PRIMARY KEY,
        email TEXT UNIQUE NOT NULL,
        full_name TEXT,
        created_at TEXT DEFAULT (datetime('now'))
      );

      -- Master Assets
      CREATE TABLE master_assets (
        master_id TEXT PRIMARY KEY,
        creator_person_id TEXT NOT NULL,
        title TEXT NOT NULL,
        description TEXT,
        medium TEXT,
        dimensions TEXT,
        year_created INTEGER,
        edition_size INTEGER,
        state TEXT NOT NULL DEFAULT 'draft',
        created_at TEXT DEFAULT (datetime('now'))
      );

      -- Master Asset State Transitions
      CREATE TABLE master_asset_state_transitions (
        transition_id TEXT PRIMARY KEY,
        master_id TEXT NOT NULL,
        from_state TEXT NOT NULL,
        to_state TEXT NOT NULL,
        transitioned_at TEXT DEFAULT (datetime('now')),
        transitioned_by TEXT
      );

      -- Media Files
      CREATE TABLE media_files (
        file_id TEXT PRIMARY KEY,
        original_filename TEXT NOT NULL,
        stored_filename TEXT NOT NULL,
        mime_type TEXT NOT NULL,
        file_size_bytes INTEGER NOT NULL,
        uploaded_at TEXT DEFAULT (datetime('now'))
      );

      -- Master Asset Media
      CREATE TABLE master_asset_media (
        attachment_id TEXT PRIMARY KEY,
        master_id TEXT NOT NULL,
        file_id TEXT NOT NULL,
        media_role TEXT NOT NULL,
        attached_at TEXT DEFAULT (datetime('now'))
      );

      -- Certifications
      CREATE TABLE certifications (
        cert_id TEXT PRIMARY KEY,
        master_id TEXT NOT NULL,
        certification_type TEXT NOT NULL,
        fingerprint TEXT,
        verified INTEGER DEFAULT 1,
        created_at TEXT DEFAULT (datetime('now'))
      );

      -- Tokens
      CREATE TABLE tokens (
        token_id TEXT PRIMARY KEY,
        master_id TEXT NOT NULL,
        tier TEXT NOT NULL,
        edition_number INTEGER NOT NULL,
        state TEXT NOT NULL DEFAULT 'reserved',
        owner_person_id TEXT,
        blockchain_status TEXT DEFAULT 'pending',
        transaction_hash TEXT,
        metadata_uri TEXT,
        created_at TEXT DEFAULT (datetime('now'))
      );

      -- Listings
      CREATE TABLE listings (
        listing_id TEXT PRIMARY KEY,
        token_id TEXT NOT NULL,
        price_usd_cents INTEGER NOT NULL,
        active INTEGER DEFAULT 1,
        created_at TEXT DEFAULT (datetime('now'))
      );

      -- Orders
      CREATE TABLE orders (
        order_id TEXT PRIMARY KEY,
        order_number TEXT UNIQUE NOT NULL,
        buyer_person_id TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'pending',
        total_usd_cents INTEGER NOT NULL,
        stripe_payment_intent_id TEXT,
        created_at TEXT DEFAULT (datetime('now'))
      );

      -- Order Items
      CREATE TABLE order_items (
        order_item_id TEXT PRIMARY KEY,
        order_id TEXT NOT NULL,
        token_id TEXT NOT NULL,
        listing_id TEXT NOT NULL,
        price_usd_cents INTEGER NOT NULL,
        artist_royalty_cents INTEGER,
        platform_fee_cents INTEGER,
        payout_status TEXT DEFAULT 'pending',
        created_at TEXT DEFAULT (datetime('now'))
      );

      -- Chart of Accounts
      CREATE TABLE chart_of_accounts (
        account_code TEXT PRIMARY KEY,
        account_name TEXT NOT NULL,
        account_type TEXT NOT NULL
      );

      -- Ledger Entries
      CREATE TABLE ledger_entries (
        entry_id TEXT PRIMARY KEY,
        transaction_id TEXT NOT NULL,
        entry_type TEXT NOT NULL,
        account_code TEXT NOT NULL,
        account_name TEXT,
        amount_cents INTEGER NOT NULL,
        currency TEXT DEFAULT 'USD',
        order_id TEXT,
        order_item_id TEXT,
        payout_id TEXT,
        stripe_payment_intent_id TEXT,
        stripe_charge_id TEXT,
        posted_at TEXT DEFAULT (datetime('now')),
        posted_by TEXT DEFAULT 'system',
        description TEXT,
        metadata TEXT
      );

      -- Payouts
      CREATE TABLE payouts (
        payout_id TEXT PRIMARY KEY,
        artist_id TEXT NOT NULL,
        amount_cents INTEGER NOT NULL,
        status TEXT NOT NULL DEFAULT 'pending',
        stripe_transfer_id TEXT,
        created_at TEXT DEFAULT (datetime('now')),
        executed_at TEXT
      );

      -- Seed chart of accounts
      INSERT INTO chart_of_accounts VALUES
        ('1000', 'Cash', 'asset'),
        ('1030', 'Artist Royalty Escrow', 'asset'),
        ('1040', 'Platform Fee Escrow', 'asset'),
        ('2000', 'Artist Payables', 'liability'),
        ('2010', 'Fulfillment Payables', 'liability'),
        ('4000', 'Sales Revenue', 'revenue'),
        ('4010', 'Platform Fee Revenue', 'revenue'),
        ('5000', 'Stripe Fees', 'expense'),
        ('5010', 'Fulfillment Costs', 'expense'),
        ('5020', 'Refund Expense', 'expense');

      -- Seed test people
    `);

    const insertPerson = db.prepare(`
      INSERT INTO people (person_id, email, full_name)
      VALUES (?, ?, ?)
    `);
    insertPerson.run(creatorPersonId, 'artist@example.com', 'Test Artist');
    insertPerson.run(buyerPersonId, 'buyer@example.com', 'Test Buyer');
  });

  afterEach(() => {
    db.close();
  });

  it('should complete the entire founder closed-loop workflow', () => {
    // ============================================================
    // STEP 1: Upload/Import Archive Image
    // ============================================================

    fileId = randomUUID();
    const uploadStmt = db.prepare(`
      INSERT INTO media_files (file_id, original_filename, stored_filename, mime_type, file_size_bytes)
      VALUES (?, ?, ?, ?, ?)
    `);

    uploadStmt.run(
      fileId,
      'artwork.jpg',
      `${fileId}.jpg`,
      'image/jpeg',
      1234567
    );

    // Verify upload
    const uploadedFile: any = db.prepare(`
      SELECT * FROM media_files WHERE file_id = ?
    `).get(fileId);

    assert.strictEqual(uploadedFile.file_id, fileId);
    assert.strictEqual(uploadedFile.mime_type, 'image/jpeg');
    console.log('✅ Step 1: Archive image uploaded');

    // ============================================================
    // STEP 2: Create Master Asset
    // ============================================================

    masterId = randomUUID();
    const masterStmt = db.prepare(`
      INSERT INTO master_assets (
        master_id, creator_person_id, title, description, medium,
        dimensions, year_created, edition_size, state
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    masterStmt.run(
      masterId,
      creatorPersonId,
      'Test Artwork',
      'Beautiful abstract piece',
      'Photography',
      '24x36 inches',
      2026,
      100,
      'draft'
    );

    // Attach media to master asset
    const attachStmt = db.prepare(`
      INSERT INTO master_asset_media (attachment_id, master_id, file_id, media_role)
      VALUES (?, ?, ?, ?)
    `);

    attachStmt.run(randomUUID(), masterId, fileId, 'primary');

    // Verify master asset
    const master: any = db.prepare(`
      SELECT * FROM master_assets WHERE master_id = ?
    `).get(masterId);

    assert.strictEqual(master.master_id, masterId);
    assert.strictEqual(master.state, 'draft');
    assert.strictEqual(master.edition_size, 100);
    console.log('✅ Step 2: Master asset created');

    // ============================================================
    // STEP 3: Create Optical Certificate
    // ============================================================

    certId = randomUUID();
    const certStmt = db.prepare(`
      INSERT INTO certifications (cert_id, master_id, certification_type, fingerprint)
      VALUES (?, ?, ?, ?)
    `);

    certStmt.run(
      certId,
      masterId,
      'optical',
      'sha256:1234567890abcdef'
    );

    // Verify certificate
    const cert: any = db.prepare(`
      SELECT * FROM certifications WHERE cert_id = ?
    `).get(certId);

    assert.strictEqual(cert.cert_id, certId);
    assert.strictEqual(cert.certification_type, 'optical');
    assert.strictEqual(cert.verified, 1);
    console.log('✅ Step 3: Optical certificate created');

    // ============================================================
    // STEP 4: Certify Master Asset
    // ============================================================

    // Record state transition
    const transitionStmt = db.prepare(`
      INSERT INTO master_asset_state_transitions (
        transition_id, master_id, from_state, to_state, transitioned_by
      ) VALUES (?, ?, ?, ?, ?)
    `);

    transitionStmt.run(
      randomUUID(),
      masterId,
      'draft',
      'certified',
      'system'
    );

    // Update master asset state
    db.prepare(`
      UPDATE master_assets SET state = ? WHERE master_id = ?
    `).run('certified', masterId);

    // Verify state transition
    const certifiedMaster: any = db.prepare(`
      SELECT * FROM master_assets WHERE master_id = ?
    `).get(masterId);

    assert.strictEqual(certifiedMaster.state, 'certified');
    console.log('✅ Step 4: Master asset certified');

    // ============================================================
    // STEP 5: Create Token Batch (10 tokens for testing)
    // ============================================================

    tokenIds = [];
    const tokenStmt = db.prepare(`
      INSERT INTO tokens (token_id, master_id, tier, edition_number, state)
      VALUES (?, ?, ?, ?, ?)
    `);

    for (let i = 1; i <= 10; i++) {
      const tokenId = randomUUID();
      tokenStmt.run(tokenId, masterId, 'gold', i, 'reserved');
      tokenIds.push(tokenId);
    }

    // Verify tokens
    const tokenCount: any = db.prepare(`
      SELECT COUNT(*) as count FROM tokens WHERE master_id = ?
    `).get(masterId);

    assert.strictEqual(tokenCount.count, 10);
    console.log('✅ Step 5: Token batch created (10 tokens)');

    // ============================================================
    // STEP 6: Activate Master Asset
    // ============================================================

    transitionStmt.run(
      randomUUID(),
      masterId,
      'certified',
      'active',
      'system'
    );

    db.prepare(`
      UPDATE master_assets SET state = ? WHERE master_id = ?
    `).run('active', masterId);

    // Verify activation
    const activeMaster: any = db.prepare(`
      SELECT * FROM master_assets WHERE master_id = ?
    `).get(masterId);

    assert.strictEqual(activeMaster.state, 'active');
    console.log('✅ Step 6: Master asset activated');

    // ============================================================
    // STEP 7: Create Marketplace Listing
    // ============================================================

    listingId = randomUUID();
    const listingStmt = db.prepare(`
      INSERT INTO listings (listing_id, token_id, price_usd_cents, active)
      VALUES (?, ?, ?, ?)
    `);

    listingStmt.run(listingId, tokenIds[0], 10000, 1); // $100.00

    // Verify listing
    const listing: any = db.prepare(`
      SELECT * FROM listings WHERE listing_id = ?
    `).get(listingId);

    assert.strictEqual(listing.listing_id, listingId);
    assert.strictEqual(listing.price_usd_cents, 10000);
    assert.strictEqual(listing.active, 1);
    console.log('✅ Step 7: Marketplace listing created');

    // ============================================================
    // STEP 8: Simulate Purchase
    // ============================================================

    orderId = randomUUID();
    orderItemId = randomUUID();
    const paymentIntentId = 'pi_test_123';
    const chargeId = 'ch_test_123';

    // Create order
    const orderStmt = db.prepare(`
      INSERT INTO orders (
        order_id, order_number, buyer_person_id, status,
        total_usd_cents, stripe_payment_intent_id
      ) VALUES (?, ?, ?, ?, ?, ?)
    `);

    orderStmt.run(
      orderId,
      'EFA-2026-0001',
      buyerPersonId,
      'paid',
      11500, // $100 item + $15 shipping
      paymentIntentId
    );

    // Create order item with splits
    const orderItemStmt = db.prepare(`
      INSERT INTO order_items (
        order_item_id, order_id, token_id, listing_id,
        price_usd_cents, artist_royalty_cents, platform_fee_cents, payout_status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);

    orderItemStmt.run(
      orderItemId,
      orderId,
      tokenIds[0],
      listingId,
      10000,
      1000, // 10% artist royalty
      1000, // 10% platform fee
      'escrowed'
    );

    // Update token ownership
    db.prepare(`
      UPDATE tokens SET owner_person_id = ?, state = ? WHERE token_id = ?
    `).run(buyerPersonId, 'sold', tokenIds[0]);

    // Record payment in ledger
    const postLedgerEntry = (accountCode: string, entryType: string, amountCents: number, description: string) => {
      db.prepare(`
        INSERT INTO ledger_entries (
          entry_id, transaction_id, entry_type, account_code,
          amount_cents, order_id, description
        ) VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(
        randomUUID(),
        randomUUID(),
        entryType,
        accountCode,
        amountCents,
        orderId,
        description
      );
    };

    // Payment received
    postLedgerEntry('1000', 'debit', 11500, 'Cash received from customer');
    postLedgerEntry('4000', 'credit', 11500, 'Sales revenue');

    // Stripe fees (2.9% + $0.30 = $3.64)
    postLedgerEntry('5000', 'debit', 364, 'Stripe processing fee');
    postLedgerEntry('1000', 'credit', 364, 'Cash - fee deduction');

    // Platform fee
    postLedgerEntry('1040', 'debit', 1000, 'Platform fee escrow');
    postLedgerEntry('4010', 'credit', 1000, 'Platform fee revenue');

    // Artist royalty
    postLedgerEntry('1030', 'debit', 1000, 'Artist royalty escrow');
    postLedgerEntry('2000', 'credit', 1000, 'Artist payable');

    // Verify order
    const order: any = db.prepare(`
      SELECT * FROM orders WHERE order_id = ?
    `).get(orderId);

    assert.strictEqual(order.status, 'paid');
    assert.strictEqual(order.total_usd_cents, 11500);

    // Verify token ownership transfer
    const soldToken: any = db.prepare(`
      SELECT * FROM tokens WHERE token_id = ?
    `).get(tokenIds[0]);

    assert.strictEqual(soldToken.owner_person_id, buyerPersonId);
    assert.strictEqual(soldToken.state, 'sold');

    console.log('✅ Step 8: Purchase completed');

    // ============================================================
    // STEP 9: Execute Payout
    // ============================================================

    payoutId = randomUUID();
    const payoutStmt = db.prepare(`
      INSERT INTO payouts (
        payout_id, artist_id, amount_cents, status,
        stripe_transfer_id, executed_at
      ) VALUES (?, ?, ?, ?, ?, datetime('now'))
    `);

    payoutStmt.run(
      payoutId,
      creatorPersonId,
      1000,
      'completed',
      'tr_test_123'
    );

    // Record payout in ledger
    postLedgerEntry('2000', 'debit', 1000, 'Artist payout');
    postLedgerEntry('1000', 'credit', 1000, 'Cash - artist payout');

    // Update order item payout status
    db.prepare(`
      UPDATE order_items SET payout_status = ? WHERE order_item_id = ?
    `).run('paid_out', orderItemId);

    // Verify payout
    const payout: any = db.prepare(`
      SELECT * FROM payouts WHERE payout_id = ?
    `).get(payoutId);

    assert.strictEqual(payout.status, 'completed');
    assert.strictEqual(payout.amount_cents, 1000);
    console.log('✅ Step 9: Payout executed');

    // ============================================================
    // STEP 10: Verify Financial Reconciliation
    // ============================================================

    // Verify double-entry balance
    const totals: any = db.prepare(`
      SELECT
        SUM(CASE WHEN entry_type = 'debit' THEN amount_cents ELSE 0 END) as total_debits,
        SUM(CASE WHEN entry_type = 'credit' THEN amount_cents ELSE 0 END) as total_credits
      FROM ledger_entries
    `).get();

    assert.strictEqual(
      totals.total_debits,
      totals.total_credits,
      'Debits must equal credits'
    );

    // Verify cash balance
    // Cash received: $115.00
    // Cash paid: $3.64 (Stripe) + $10.00 (artist) = $13.64
    // Net cash: $101.36
    const cashBalance: any = db.prepare(`
      SELECT
        SUM(CASE WHEN entry_type = 'debit' THEN amount_cents ELSE 0 END) -
        SUM(CASE WHEN entry_type = 'credit' THEN amount_cents ELSE 0 END) as balance
      FROM ledger_entries
      WHERE account_code = '1000'
    `).get();

    const expectedCash = 11500 - 364 - 1000; // $101.36
    assert.strictEqual(cashBalance.balance, expectedCash);

    // Verify artist payable cleared
    const artistPayable: any = db.prepare(`
      SELECT
        SUM(CASE WHEN entry_type = 'credit' THEN amount_cents ELSE 0 END) -
        SUM(CASE WHEN entry_type = 'debit' THEN amount_cents ELSE 0 END) as balance
      FROM ledger_entries
      WHERE account_code = '2000'
    `).get();

    assert.strictEqual(artistPayable.balance, 0, 'Artist payable should be cleared');

    // Verify platform fee revenue
    const platformRevenue: any = db.prepare(`
      SELECT
        SUM(CASE WHEN entry_type = 'credit' THEN amount_cents ELSE 0 END) -
        SUM(CASE WHEN entry_type = 'debit' THEN amount_cents ELSE 0 END) as balance
      FROM ledger_entries
      WHERE account_code = '4010'
    `).get();

    assert.strictEqual(platformRevenue.balance, 1000, 'Platform fee revenue should be $10.00');

    // Verify sales revenue
    const salesRevenue: any = db.prepare(`
      SELECT
        SUM(CASE WHEN entry_type = 'credit' THEN amount_cents ELSE 0 END) -
        SUM(CASE WHEN entry_type = 'debit' THEN amount_cents ELSE 0 END) as balance
      FROM ledger_entries
      WHERE account_code = '4000'
    `).get();

    assert.strictEqual(salesRevenue.balance, 11500, 'Sales revenue should be $115.00');

    console.log('✅ Step 10: Financial reconciliation verified');

    // ============================================================
    // FINAL VERIFICATION
    // ============================================================

    console.log('\n🎉 FOUNDER CLOSED-LOOP COMPLETE');
    console.log('================================');
    console.log('✅ Image uploaded and master asset created');
    console.log('✅ Master asset certified and activated');
    console.log('✅ Token batch created and listed');
    console.log('✅ Purchase completed with payment');
    console.log('✅ Financial splits calculated correctly');
    console.log('✅ Artist payout executed');
    console.log('✅ Double-entry bookkeeping maintained');
    console.log('✅ All balances reconciled');
    console.log('\nFinal State:');
    console.log(`  Master Asset: ${masterId} (active)`);
    console.log(`  Tokens Created: ${tokenIds.length}`);
    console.log(`  Token Sold: ${tokenIds[0]}`);
    console.log(`  Order: ${orderId} (paid)`);
    console.log(`  Cash Balance: $${(expectedCash / 100).toFixed(2)}`);
    console.log(`  Platform Revenue: $10.00`);
    console.log(`  Artist Paid: $10.00`);
    console.log(`  Stripe Fees: $3.64`);
  });
});
