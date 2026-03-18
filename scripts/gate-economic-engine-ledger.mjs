import { buildServer } from '../dist-app/server.js';
import { CAPABILITIES } from '../dist-app/auth/capabilities.js';
import { generateToken } from '../dist-app/auth/token.js';
import RevenueService from '../dist-app/services/revenue.js';
import { randomUUID } from 'crypto';

if (!process.env.NODE_ENV) {
  process.env.NODE_ENV = 'test';
}

function fail(message) {
  console.error(`GATE FAIL: ${message}`);
  process.exit(1);
}

function assert(condition, message) {
  if (!condition) fail(message);
}

function assertEqual(actual, expected, message) {
  if (actual !== expected) fail(`${message} (expected ${expected}, got ${actual})`);
}

function assertNear(actual, expected, epsilon, message) {
  if (Math.abs(Number(actual) - Number(expected)) > epsilon) {
    fail(`${message} (expected ~${expected}, got ${actual})`);
  }
}

const OPS_TOKEN = generateToken(
  'operator',
  [
    CAPABILITIES.OPS_MASTER_ASSETS_CREATE,
    CAPABILITIES.OPS_MASTER_ASSETS_UPDATE,
    CAPABILITIES.OPS_TOKENS_CREATE,
    CAPABILITIES.OPS_TOKENS_UPDATE,
    CAPABILITIES.OPS_LISTINGS_CREATE,
    CAPABILITIES.OPS_LISTINGS_ADMIN,
    CAPABILITIES.OPS_MARKETPLACE_SETTLE,
    CAPABILITIES.OPS_REVENUE_SPLITS_CREATE,
    CAPABILITIES.OPS_FINANCIALS_READ,
    CAPABILITIES.OPS_FINANCIALS_CREATE,
    CAPABILITIES.OPS_FINANCIALS_WRITE
  ],
  ['operator']
);

const BUYER1_TOKEN = generateToken(
  'buyer1',
  [
    CAPABILITIES.MARKETPLACE_CART_CREATE,
    CAPABILITIES.MARKETPLACE_CART_UPDATE,
    CAPABILITIES.MARKETPLACE_CHECKOUT_CREATE,
    CAPABILITIES.MARKETPLACE_CHECKOUT_UPDATE
  ],
  ['customer']
);

const BUYER2_TOKEN = generateToken(
  'buyer2',
  [
    CAPABILITIES.MARKETPLACE_CART_CREATE,
    CAPABILITIES.MARKETPLACE_CART_UPDATE,
    CAPABILITIES.MARKETPLACE_CHECKOUT_CREATE,
    CAPABILITIES.MARKETPLACE_CHECKOUT_UPDATE
  ],
  ['customer']
);

function header(token) {
  return { authorization: `Bearer ${token}` };
}

function sumAmounts(rows) {
  return rows.reduce((sum, r) => sum + Number(r.amount_usd || 0), 0);
}

const app = await buildServer();
await app.ready();

try {
  const db = app.db;

  // Seed actors + collaborators
  db.prepare(
    `
      INSERT OR IGNORE INTO people (person_id, identity_type, full_name, created_at, updated_at)
      VALUES
        ('operator', 'institutional', 'Gate Operator', datetime('now'), datetime('now')),
        ('artist1', 'artist', 'Gate Artist', datetime('now'), datetime('now')),
        ('collab1', 'artist', 'Gate Collaborator', datetime('now'), datetime('now')),
        ('buyer1', 'collector', 'Gate Buyer 1', datetime('now'), datetime('now')),
        ('buyer2', 'collector', 'Gate Buyer 2', datetime('now'), datetime('now'))
    `
  ).run();
  db.prepare(`INSERT OR IGNORE INTO eras (era_id, status) VALUES ('era-gate', 'active')`).run();

  const masterId = `master-${randomUUID()}`;
  const masterCreate = await app.inject({
    method: 'POST',
    url: '/v1/ops/master-assets',
    headers: header(OPS_TOKEN),
    payload: {
      master_id: masterId,
      title: 'Gate Economic Engine Asset',
      creator_person_id: 'artist1',
      era_id: 'era-gate',
      asset_kind: 'digital_born'
    }
  });
  assertEqual(masterCreate.statusCode, 200, 'Master asset create should succeed');

  // Seed CAPTURE-01 prerequisites: approved session + QC passed + at least one file
  const sessionId = `session-${randomUUID()}`;
  const nowIso = new Date().toISOString();
  db.prepare(
    `
      INSERT INTO capture_sessions_v2 (
        session_id, master_id, photographer_person_id, session_type,
        status, started_at, completed_at, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `
  ).run(sessionId, masterId, 'artist1', 'museum_grade', 'approved', nowIso, nowIso, nowIso);

  db.prepare(
    `
      INSERT INTO qc_checkpoints (
        checkpoint_id, session_id, inspector_person_id, checkpoint_type,
        passed, score, notes, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `
  ).run(randomUUID(), sessionId, 'operator', 'color_accuracy', 1, 99, null, nowIso);

  const fileId = randomUUID();
  db.prepare(
    `
      INSERT INTO asset_files (
        file_id, parent_file_id, master_id, session_id, file_role,
        file_path, file_size_bytes, resolution, color_profile,
        content_hash_sha256, content_hash_sha512, is_deprecated, uploaded_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
    `
  ).run(
    fileId,
    null,
    masterId,
    sessionId,
    'raw_source',
    `/tmp/${fileId}.bin`,
    1,
    '1x1',
    'sRGB',
    'b'.repeat(64),
    'c'.repeat(128),
    nowIso
  );

  const certify = await app.inject({
    method: 'PATCH',
    url: `/v1/ops/master-assets/${masterId}/certify`,
    headers: header(OPS_TOKEN),
    payload: {
      certification_id: `cert-${randomUUID()}`,
      asset_digest: 'a'.repeat(64),
      color_managed: true,
      optical_precision_level: 4
    }
  });
  assertEqual(certify.statusCode, 200, 'Master asset certify should succeed');

  const tokenId = `token-${randomUUID()}`;
  const mint = await app.inject({
    method: 'POST',
    url: '/v1/ops/tokens',
    headers: header(OPS_TOKEN),
    payload: {
      token_id: tokenId,
      master_id: masterId,
      edition_type: 'limited',
      edition_size: 100,
      edition_number: 1,
      rights_tier: 'personal',
      price_usd: 100.0
    }
  });
  assertEqual(mint.statusCode, 200, 'Token mint should succeed');

  // Configure a primary-sale split: 5% gross to collab1 (deducted from seller proceeds)
  const splitRes = await app.inject({
    method: 'POST',
    url: '/v1/ops/revenue/splits',
    headers: header(OPS_TOKEN),
    payload: {
      master_id: masterId,
      split_type: 'primary_sale',
      recipient_person_id: 'collab1',
      split_percentage: 5,
      split_basis: 'gross'
    }
  });
  assertEqual(splitRes.statusCode, 200, 'Revenue split create should succeed');

  // Primary sale (artist1 -> buyer1) at $100.00
  const listingPrimary = await app.inject({
    method: 'POST',
    url: '/v1/ops/listings',
    headers: header(OPS_TOKEN),
    payload: {
      token_id: tokenId,
      price_usd: 100.0,
      listing_type: 'fixed_price'
    }
  });
  assertEqual(listingPrimary.statusCode, 201, 'Primary listing create should succeed');

  const cart1 = await app.inject({
    method: 'POST',
    url: '/v1/marketplace/cart',
    headers: header(BUYER1_TOKEN),
    payload: { person_id: 'buyer1' }
  });
  assert(cart1.statusCode === 200 || cart1.statusCode === 201, 'Cart creation (buyer1) should succeed');
  const cart1Id = JSON.parse(cart1.body)?.data?.cart_id;
  assert(typeof cart1Id === 'string' && cart1Id.length > 0, 'Cart ID (buyer1) should be present');

  const add1 = await app.inject({
    method: 'POST',
    url: `/v1/marketplace/cart/${cart1Id}/items`,
    headers: header(BUYER1_TOKEN),
    payload: {
      token_id: tokenId,
      item_type: 'digital_edition'
    }
  });
  assert(add1.statusCode === 200 || add1.statusCode === 201, 'Add to cart (buyer1) should succeed');

  const checkout1 = await app.inject({
    method: 'POST',
    url: '/v1/marketplace/checkout',
    headers: header(BUYER1_TOKEN),
    payload: {
      cart_id: cart1Id,
      person_id: 'buyer1',
      email: 'buyer1@example.com',
      shipping_address: {
        city: 'Portland',
        state: 'OR',
        zip: '97201',
        country: 'US'
      }
    }
  });
  assert(checkout1.statusCode === 200 || checkout1.statusCode === 201, 'Checkout (buyer1) should succeed');
  const checkout1Id = JSON.parse(checkout1.body)?.data?.session_id;
  assert(typeof checkout1Id === 'string' && checkout1Id.length > 0, 'Checkout session ID (buyer1) should be present');

  const primaryPaymentIntentId = 'manual:check:GATE-ECON-PRIMARY-1';
  const settle1 = await app.inject({
    method: 'POST',
    url: '/v1/ops/marketplace/manual-settle',
    headers: header(OPS_TOKEN),
    payload: {
      checkout_session_id: checkout1Id,
      payment_reference: 'GATE-ECON-PRIMARY-1',
      payment_method: 'check',
      notes: 'economic gate primary sale'
    }
  });
  assertEqual(settle1.statusCode, 200, 'Manual settlement (primary) should succeed');
  const order1 = JSON.parse(settle1.body)?.data;
  assert(typeof order1?.order_id === 'string', 'Primary order_id should be present');

  const tx1 = db
    .prepare(
      `
        SELECT transaction_id, event_id, settled_event_id, transaction_type, from_person_id, to_person_id, amount_usd, status, payment_method, external_reference, settled_at
        FROM financial_transactions
        WHERE related_order_id = ?
        ORDER BY transaction_type, to_person_id
      `
    )
    .all(order1.order_id);

  const platformFees1 = tx1.filter((t) => t.transaction_type === 'platform_fee');
  const royalties1 = tx1.filter((t) => t.transaction_type === 'royalty');
  const sales1 = tx1.filter((t) => t.transaction_type === 'sale');

  assertEqual(platformFees1.length, 1, 'Primary sale should create 1 platform_fee transaction');
  assertEqual(royalties1.length, 0, 'Primary sale should not create royalty transaction');
  assertEqual(sales1.length, 2, 'Primary sale should create 2 sale transactions (seller + split)');

  assertEqual(platformFees1[0].to_person_id, 'platform', 'platform_fee should pay to platform identity');
  assertEqual(platformFees1[0].status, 'completed', 'platform_fee should be completed');
  assertEqual(platformFees1[0].payment_method, 'manual', 'platform_fee payment_method should be manual');
  assertEqual(platformFees1[0].external_reference, primaryPaymentIntentId, 'platform_fee external_reference should equal payment intent id');
  assertNear(platformFees1[0].amount_usd, 10.0, 0.001, 'platform_fee amount should be 10%');

  const sellerSale1 = sales1.find((t) => t.to_person_id === 'artist1');
  const collabSale1 = sales1.find((t) => t.to_person_id === 'collab1');
  assert(sellerSale1, 'Primary sale should include seller proceeds to artist1');
  assert(collabSale1, 'Primary sale should include split proceeds to collab1');
  assertEqual(sellerSale1.status, 'pending', 'Seller proceeds should be pending');
  assertEqual(collabSale1.status, 'pending', 'Split proceeds should be pending');
  assertNear(sellerSale1.amount_usd, 85.0, 0.001, 'Seller proceeds should be $85.00');
  assertNear(collabSale1.amount_usd, 5.0, 0.001, 'Split proceeds should be $5.00');
  assertEqual(sellerSale1.external_reference, primaryPaymentIntentId, 'Seller proceeds external_reference should equal payment intent id');
  assertEqual(collabSale1.external_reference, primaryPaymentIntentId, 'Split proceeds external_reference should equal payment intent id');
  assertNear(sumAmounts(tx1), 100.0, 0.001, 'Primary sale ledger should conserve funds (sum to sale price)');

  const settleEvent1 = db
    .prepare(
      `
        SELECT event_id
        FROM audit_events
        WHERE object_type = 'marketplace_order'
          AND object_id = ?
          AND action = 'settle'
        ORDER BY timestamp ASC
        LIMIT 1
      `
    )
    .get(order1.order_id);
  assert(typeof settleEvent1?.event_id === 'string' && settleEvent1.event_id.length > 0, 'Primary settlement event_id should exist');
  for (const row of tx1) {
    assertEqual(row.event_id, settleEvent1.event_id, 'Primary ledger row event_id should match settlement event');
  }

  const reconcile1 = await app.inject({
    method: 'GET',
    url: `/v1/ops/financials/reconcile/order/${order1.order_id}`,
    headers: header(OPS_TOKEN)
  });
  assertEqual(reconcile1.statusCode, 200, 'Order reconciliation (primary) should succeed');
  const reconcile1Body = JSON.parse(reconcile1.body);
  assertEqual(reconcile1Body?.ok, true, 'Order reconciliation (primary) should return ok=true');
  assertEqual(reconcile1Body?.data?.summary?.ok, true, 'Order reconciliation (primary) summary should be ok');
  assertEqual(
    reconcile1Body?.data?.summary?.expected_settlement_event_id,
    settleEvent1.event_id,
    'Order reconciliation (primary) should report expected settlement event id'
  );

  // Secondary sale (buyer1 -> buyer2) at $120.00 with 10% royalty to artist1
  const reset = await app.inject({
    method: 'PATCH',
    url: `/v1/ops/tokens/${tokenId}/reserve`,
    headers: header(OPS_TOKEN),
    payload: {
      status: 'minted',
      owner_person_id: 'buyer1'
    }
  });
  assertEqual(reset.statusCode, 200, 'Token status reset to minted should succeed');

  const listingSecondary = await app.inject({
    method: 'POST',
    url: '/v1/ops/listings',
    headers: header(OPS_TOKEN),
    payload: {
      token_id: tokenId,
      price_usd: 120.0,
      listing_type: 'fixed_price'
    }
  });
  assertEqual(listingSecondary.statusCode, 201, 'Secondary listing create should succeed');

  const cart2 = await app.inject({
    method: 'POST',
    url: '/v1/marketplace/cart',
    headers: header(BUYER2_TOKEN),
    payload: { person_id: 'buyer2' }
  });
  assert(cart2.statusCode === 200 || cart2.statusCode === 201, 'Cart creation (buyer2) should succeed');
  const cart2Id = JSON.parse(cart2.body)?.data?.cart_id;
  assert(typeof cart2Id === 'string' && cart2Id.length > 0, 'Cart ID (buyer2) should be present');

  const add2 = await app.inject({
    method: 'POST',
    url: `/v1/marketplace/cart/${cart2Id}/items`,
    headers: header(BUYER2_TOKEN),
    payload: {
      token_id: tokenId,
      item_type: 'digital_edition'
    }
  });
  assert(add2.statusCode === 200 || add2.statusCode === 201, 'Add to cart (buyer2) should succeed');

  const checkout2 = await app.inject({
    method: 'POST',
    url: '/v1/marketplace/checkout',
    headers: header(BUYER2_TOKEN),
    payload: {
      cart_id: cart2Id,
      person_id: 'buyer2',
      email: 'buyer2@example.com',
      shipping_address: {
        city: 'Portland',
        state: 'OR',
        zip: '97201',
        country: 'US'
      }
    }
  });
  assert(checkout2.statusCode === 200 || checkout2.statusCode === 201, 'Checkout (buyer2) should succeed');
  const checkout2Id = JSON.parse(checkout2.body)?.data?.session_id;
  assert(typeof checkout2Id === 'string' && checkout2Id.length > 0, 'Checkout session ID (buyer2) should be present');

  const secondaryPaymentIntentId = 'manual:wire:GATE-ECON-SECONDARY-1';
  const settle2 = await app.inject({
    method: 'POST',
    url: '/v1/ops/marketplace/manual-settle',
    headers: header(OPS_TOKEN),
    payload: {
      checkout_session_id: checkout2Id,
      payment_reference: 'GATE-ECON-SECONDARY-1',
      payment_method: 'wire',
      notes: 'economic gate secondary sale'
    }
  });
  assertEqual(settle2.statusCode, 200, 'Manual settlement (secondary) should succeed');
  const order2 = JSON.parse(settle2.body)?.data;
  assert(typeof order2?.order_id === 'string', 'Secondary order_id should be present');

  const tx2 = db
    .prepare(
      `
        SELECT transaction_id, event_id, settled_event_id, transaction_type, from_person_id, to_person_id, amount_usd, status, payment_method, external_reference, settled_at
        FROM financial_transactions
        WHERE related_order_id = ?
        ORDER BY transaction_type, to_person_id
      `
    )
    .all(order2.order_id);

  const platformFees2 = tx2.filter((t) => t.transaction_type === 'platform_fee');
  const royalties2 = tx2.filter((t) => t.transaction_type === 'royalty');
  const sales2 = tx2.filter((t) => t.transaction_type === 'sale');

  assertEqual(platformFees2.length, 1, 'Secondary sale should create 1 platform_fee transaction');
  assertEqual(royalties2.length, 1, 'Secondary sale should create 1 royalty transaction');
  assertEqual(sales2.length, 1, 'Secondary sale should create 1 sale transaction (seller proceeds)');

  assertEqual(platformFees2[0].to_person_id, 'platform', 'platform_fee (secondary) should pay to platform');
  assertEqual(platformFees2[0].status, 'completed', 'platform_fee (secondary) should be completed');
  assertEqual(platformFees2[0].external_reference, secondaryPaymentIntentId, 'platform_fee (secondary) external_reference should match');
  assertNear(platformFees2[0].amount_usd, 12.0, 0.001, 'platform_fee (secondary) should be 10% of $120');

  assertEqual(royalties2[0].to_person_id, 'artist1', 'royalty should be paid to original creator');
  assertEqual(royalties2[0].status, 'pending', 'royalty should be pending');
  assertEqual(royalties2[0].external_reference, secondaryPaymentIntentId, 'royalty external_reference should match payment intent id');
  assertNear(royalties2[0].amount_usd, 12.0, 0.001, 'royalty should be 10% of $120');

  assertEqual(sales2[0].to_person_id, 'buyer1', 'seller proceeds should be paid to current owner/seller');
  assertEqual(sales2[0].status, 'pending', 'seller proceeds (secondary) should be pending');
  assertEqual(sales2[0].external_reference, secondaryPaymentIntentId, 'seller proceeds (secondary) external_reference should match');
  assertNear(sales2[0].amount_usd, 96.0, 0.001, 'seller proceeds (secondary) should be $96.00');
  assertNear(sumAmounts(tx2), 120.0, 0.001, 'Secondary sale ledger should conserve funds (sum to sale price)');

  const settleEvent2 = db
    .prepare(
      `
        SELECT event_id
        FROM audit_events
        WHERE object_type = 'marketplace_order'
          AND object_id = ?
          AND action = 'settle'
        ORDER BY timestamp ASC
        LIMIT 1
      `
    )
    .get(order2.order_id);
  assert(typeof settleEvent2?.event_id === 'string' && settleEvent2.event_id.length > 0, 'Secondary settlement event_id should exist');
  for (const row of tx2) {
    assertEqual(row.event_id, settleEvent2.event_id, 'Secondary ledger row event_id should match settlement event');
  }

  const reconcile2 = await app.inject({
    method: 'GET',
    url: `/v1/ops/financials/reconcile/order/${order2.order_id}`,
    headers: header(OPS_TOKEN)
  });
  assertEqual(reconcile2.statusCode, 200, 'Order reconciliation (secondary) should succeed');
  const reconcile2Body = JSON.parse(reconcile2.body);
  assertEqual(reconcile2Body?.ok, true, 'Order reconciliation (secondary) should return ok=true');
  assertEqual(reconcile2Body?.data?.summary?.ok, true, 'Order reconciliation (secondary) summary should be ok');
  assertEqual(
    reconcile2Body?.data?.summary?.expected_settlement_event_id,
    settleEvent2.event_id,
    'Order reconciliation (secondary) should report expected settlement event id'
  );

  // Ledger immutability (DB-enforced): amounts cannot be rewritten; deletes are forbidden.
  let updateThrew = false;
  try {
    db.prepare(`UPDATE financial_transactions SET amount_usd = amount_usd + 1 WHERE transaction_id = ?`).run(platformFees1[0].transaction_id);
  } catch {
    updateThrew = true;
  }
  assert(updateThrew, 'Updating ledger amount_usd should throw (immutable fields)');

  let deleteThrew = false;
  try {
    db.prepare(`DELETE FROM financial_transactions WHERE transaction_id = ?`).run(platformFees1[0].transaction_id);
  } catch {
    deleteThrew = true;
  }
  assert(deleteThrew, 'Deleting ledger rows should throw (append-only)');

  // Settlement semantics: completed requires settled_at; pending must not have settled_at.
  let badCompletionThrew = false;
  try {
    db.prepare(`UPDATE financial_transactions SET status = 'completed' WHERE transaction_id = ?`).run(collabSale1.transaction_id);
  } catch {
    badCompletionThrew = true;
  }
  assert(badCompletionThrew, 'Setting status=completed without settled_at should throw');

  let badSettledAtThrew = false;
  try {
    db.prepare(`UPDATE financial_transactions SET settled_at = ? WHERE transaction_id = ?`).run(new Date().toISOString(), collabSale1.transaction_id);
  } catch {
    badSettledAtThrew = true;
  }
  assert(badSettledAtThrew, 'Setting settled_at while status is pending should throw');

  // Allowed update: mark as completed with settlement fields (used by payouts and ops remediation)
  const settleNow = new Date().toISOString();
  const remediationEventId = randomUUID();
  db.prepare(`UPDATE financial_transactions SET status = 'completed', settled_at = ?, settled_event_id = ? WHERE transaction_id = ?`).run(
    settleNow,
    remediationEventId,
    collabSale1.transaction_id
  );
  const collabAfter = db
    .prepare(`SELECT status, settled_at, settled_event_id FROM financial_transactions WHERE transaction_id = ?`)
    .get(collabSale1.transaction_id);
  assertEqual(collabAfter.status, 'completed', 'Status update to completed should succeed when settled_at is set');
  assert(typeof collabAfter.settled_at === 'string' && collabAfter.settled_at.length > 0, 'settled_at should be set for completed rows');
  assertEqual(collabAfter.settled_event_id, remediationEventId, 'settled_event_id should be set for completed rows');

  // Ledger idempotency: replaying processSale with the same external_reference must fail (unique index)
  const transfer1 = db
    .prepare(
      `
        SELECT transfer_id
        FROM token_transfers
        WHERE token_id = ? AND transaction_ref = ?
        ORDER BY transferred_at ASC
        LIMIT 1
      `
    )
    .get(tokenId, primaryPaymentIntentId);

  assert(typeof transfer1?.transfer_id === 'string', 'Primary transfer_id should exist');

  const revenueService = new RevenueService(db, app.log);
  const txCountBefore = db.prepare('SELECT COUNT(*) as c FROM financial_transactions WHERE related_order_id = ?').get(order1.order_id).c;

  let threw = false;
  try {
    revenueService.processSale({
      orderId: order1.order_id,
      transferId: transfer1.transfer_id,
      buyerPersonId: 'buyer1',
      sellerPersonId: 'artist1',
      tokenId,
      masterId,
      salePrice: 100.0,
      paymentReference: primaryPaymentIntentId,
      eventId: randomUUID()
    });
  } catch {
    threw = true;
  }
  assert(threw, 'processSale replay should throw due to idempotency constraint');

  const txCountAfter = db.prepare('SELECT COUNT(*) as c FROM financial_transactions WHERE related_order_id = ?').get(order1.order_id).c;
  assertEqual(txCountAfter, txCountBefore, 'processSale replay should not create new transactions');

  // Payout: payout all pending for artist1 and mark included rows completed.
  const pendingBefore = db
    .prepare(
      `
        SELECT SUM(amount_usd) as total
        FROM financial_transactions
        WHERE to_person_id = ?
          AND status = 'pending'
          AND transaction_type IN ('sale','royalty')
      `
    )
    .get('artist1');
  const pendingTotal = Number(pendingBefore?.total || 0);
  assertNear(pendingTotal, 97.0, 0.001, 'artist1 pending balance should be $97.00 before payout');

  const payoutRes = await app.inject({
    method: 'POST',
    url: '/v1/ops/financials/payouts',
    headers: header(OPS_TOKEN),
    payload: {
      artist_person_id: 'artist1',
      amount: pendingTotal
    }
  });
  assertEqual(payoutRes.statusCode, 200, 'Payout initiation should succeed');
  const payoutBody = JSON.parse(payoutRes.body);
  assertEqual(payoutBody?.ok, true, 'Payout response should be ok');
  const payoutRef = payoutBody?.data?.payout_reference;
  const earningId = payoutBody?.data?.earning_id;
  assert(typeof payoutRef === 'string' && payoutRef.startsWith('manual:payout:'), 'Payout reference should be manual:payout:*');
  assert(typeof earningId === 'string' && earningId.length > 0, 'Earning ID should be present');

  const payoutTx = db.prepare(
    `
      SELECT *
      FROM financial_transactions
      WHERE transaction_type = 'payout'
        AND to_person_id = ?
        AND external_reference = ?
    `
  ).get('artist1', payoutRef);
  assert(payoutTx, 'Payout transaction should be recorded');
  assertEqual(payoutTx.from_person_id, 'platform', 'Payout should come from platform');
  assertEqual(payoutTx.status, 'completed', 'Payout transaction should be completed');
  assertNear(payoutTx.amount_usd, 97.0, 0.001, 'Payout amount should equal pending balance');

  const payoutEvent = db
    .prepare(
      `
        SELECT event_id
        FROM audit_events
        WHERE object_type = 'artist_earning'
          AND object_id = ?
          AND action = 'payout'
        ORDER BY timestamp ASC
        LIMIT 1
      `
    )
    .get(earningId);
  assert(typeof payoutEvent?.event_id === 'string' && payoutEvent.event_id.length > 0, 'Payout event_id should exist');
  assertEqual(payoutTx.event_id, payoutEvent.event_id, 'Payout transaction event_id should match payout audit event');
  assertEqual(payoutTx.settled_event_id, payoutEvent.event_id, 'Payout transaction settled_event_id should match payout audit event');

  // All artist1 obligations should be settled by the payout event, but retain their original event_id (settlement)
  const artistRows = db
    .prepare(
      `
        SELECT transaction_type, status, event_id, settled_event_id
        FROM financial_transactions
        WHERE to_person_id = ?
          AND transaction_type IN ('sale','royalty')
      `
    )
    .all('artist1');
  assert(artistRows.length >= 2, 'artist1 should have at least 2 obligation rows (sale + royalty)');
  for (const row of artistRows) {
    assertEqual(row.status, 'completed', 'artist1 obligations should be completed after payout');
    assertEqual(row.settled_event_id, payoutEvent.event_id, 'artist1 obligations should be settled by payout event');
    assert(row.event_id !== payoutEvent.event_id, 'artist1 obligation event_id should not be overwritten by payout event');
  }

  const pendingAfter = db
    .prepare(
      `
        SELECT SUM(amount_usd) as total
        FROM financial_transactions
        WHERE to_person_id = ?
          AND status = 'pending'
          AND transaction_type IN ('sale','royalty')
      `
    )
    .get('artist1');
  assertNear(Number(pendingAfter?.total || 0), 0, 0.001, 'artist1 pending balance should be 0 after payout');

  const unpaidAfter = db
    .prepare(
      `
        SELECT COUNT(*) as c
        FROM financial_transactions
        WHERE to_person_id = ?
          AND status = 'pending'
          AND transaction_type IN ('sale','royalty')
      `
    )
    .get('artist1').c;
  assertEqual(unpaidAfter, 0, 'All sale/royalty rows for artist1 should be completed after payout');

  // Re-running payout should fail (no pending)
  const payoutReplay = await app.inject({
    method: 'POST',
    url: '/v1/ops/financials/payouts',
    headers: header(OPS_TOKEN),
    payload: {
      artist_person_id: 'artist1',
      amount: 97.0
    }
  });
  assertEqual(payoutReplay.statusCode, 400, 'Second payout should fail with 400 when no pending balance exists');
} finally {
  await app.close();
}

console.log('GATE PASS: economic-engine-ledger');
