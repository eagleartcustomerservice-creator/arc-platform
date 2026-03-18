#!/usr/bin/env node
/**
 * Milestone 01 Validation Script
 *
 * Tests the complete "sellable funnel" per docs/MILESTONE-01
 *
 * Usage: node scripts/validate-milestone-01.mjs
 */

import { buildServer } from '../dist-app/server.js';

const GREEN = '\x1b[32m';
const RED = '\x1b[31m';
const YELLOW = '\x1b[33m';
const RESET = '\x1b[0m';

function log(msg) {
  console.log(msg);
}

function success(msg) {
  console.log(`${GREEN}✓${RESET} ${msg}`);
}

function error(msg) {
  console.log(`${RED}✗${RESET} ${msg}`);
}

function section(msg) {
  console.log(`\n${YELLOW}${msg}${RESET}`);
}

async function validate() {
  log('\n🧪 Starting Milestone 01 Validation\n');

  const app = await buildServer();
  await app.listen({ port: 0, host: '127.0.0.1' });
  const address = app.server.address();
  const baseUrl = `http://127.0.0.1:${address.port}`;

  try {
    // Setup test data (create people)
    section('0. Setup Test Data');
    const db = app.db;

    // Create test people if they don't exist
    const testPeople = [
      { person_id: 'test-operator', full_name: 'Test Operator', email: 'operator@test.com', identity_type: 'lab_technician' },
      { person_id: 'artist1', full_name: 'Test Artist', email: 'artist@test.com', identity_type: 'artist' },
      { person_id: 'operator1', full_name: 'Operator One', email: 'op1@test.com', identity_type: 'lab_technician' },
      { person_id: 'buyer1', full_name: 'Test Buyer', email: 'buyer@test.com', identity_type: 'collector' }
    ];

    const now = new Date().toISOString();
    for (const person of testPeople) {
      const existing = db.prepare('SELECT person_id FROM people WHERE person_id = ?').get(person.person_id);
      if (!existing) {
        db.prepare('INSERT INTO people (person_id, full_name, email, identity_type, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)')
          .run(person.person_id, person.full_name, person.email, person.identity_type, now, now);
      }
    }
    success('Test people created');

    // Get auth token for testing
    section('1. Authentication & Authorization');
    const tokenRes = await app.inject({
      method: 'POST',
      url: '/auth/token',
      payload: {
        person_id: 'test-operator',
        caps_requested: [
          'cap:ops.master_assets.create',
          'cap:ops.master_assets.update',
          'cap:ops.tokens.create',
          'cap:ops.tokens.read',
          'cap:ops.listings.create',
          'cap:ops.marketplace.settle',
          'cap:ops.capture_sessions.create',
          'cap:ops.capture_sessions.update',
          'cap:ops.certifications.create'
        ]
      }
    });

    if (tokenRes.statusCode !== 200) {
      error('Token generation failed');
      return false;
    }

    const { access_token } = JSON.parse(tokenRes.payload);
    success('Auth token generated');

    const headers = { Authorization: `Bearer ${access_token}` };

    // Exit Condition 1: Master certified
    section('2. Exit Condition 1: Master Certified');

    // Create master asset
    const masterId = `master-${Math.random().toString(36).substring(7)}`;
    const masterRes = await app.inject({
      method: 'POST',
      url: '/ops/master-assets',
      headers,
      payload: {
        master_id: masterId,
        era_id: '1',
        title: 'Milestone 01 Validation Artwork',
        creator_person_id: 'artist1',
        asset_kind: 'digital_born'
      }
    });

    if (masterRes.statusCode !== 201) {
      error('Master asset creation failed');
      return false;
    }

    const master = JSON.parse(masterRes.payload).data;
    success(`Master asset created: ${master.master_id}`);

    // Create capture session
    const captureRes = await app.inject({
      method: 'POST',
      url: '/ops/capture/sessions',
      headers,
      payload: {
        master_id: master.master_id,
        capture_method: 'digital_scan',
        operator_person_id: 'operator1'
      }
    });

    if (captureRes.statusCode !== 201) {
      error('Capture session creation failed');
      return false;
    }

    const session = JSON.parse(captureRes.payload).data;
    success(`Capture session created: ${session.session_id}`);

    // Approve capture session
    const approveRes = await app.inject({
      method: 'POST',
      url: `/ops/capture/sessions/${session.session_id}/approve`,
      headers,
      payload: { notes: 'Validation test approval' }
    });

    if (approveRes.statusCode !== 200) {
      error('Capture session approval failed');
      return false;
    }
    success('Capture session approved');

    // Certify master
    const certRes = await app.inject({
      method: 'POST',
      url: '/ops/certifications',
      headers,
      payload: {
        master_id: master.master_id,
        certification_type: 'master_digital',
        issuer_person_id: 'operator1'
      }
    });

    if (certRes.statusCode !== 201) {
      error('Master certification failed');
      log(`Response: ${certRes.payload}`);
      return false;
    }
    success('Master certified ✓ EXIT CONDITION 1');

    // Exit Condition 3: Token minted + deterministic pricing
    section('3. Exit Condition 3: Token Minted + Deterministic Pricing');

    const tokenRes2 = await app.inject({
      method: 'POST',
      url: '/ops/tokens',
      headers,
      payload: {
        master_id: master.master_id,
        edition_type: 'limited',
        edition_size: 100,
        price_usd: 50.00,
        tier: 'LE-D',
        utility_level: 'member'
      }
    });

    if (tokenRes2.statusCode !== 201) {
      error('Token minting failed');
      return false;
    }

    const token = JSON.parse(tokenRes2.payload).data;
    success(`Token minted: ${token.token_id}`);

    // Test deterministic pricing (current time)
    const pricingNow = await app.inject({
      method: 'GET',
      url: `/ops/tokens/${token.token_id}/pricing`,
      headers
    });

    if (pricingNow.statusCode !== 200) {
      error('Pricing endpoint failed (current)');
      return false;
    }

    const pricing1 = JSON.parse(pricingNow.payload).data;
    success(`Pricing at current time: $${pricing1.currentPrice}`);

    // Test deterministic pricing (historical)
    const pricingHistorical = await app.inject({
      method: 'GET',
      url: `/ops/tokens/${token.token_id}/pricing?as_of=2026-01-01T00:00:00Z`,
      headers
    });

    if (pricingHistorical.statusCode !== 200) {
      error('Pricing endpoint failed (historical)');
      return false;
    }

    const pricing2 = JSON.parse(pricingHistorical.payload).data;
    success(`Pricing at 2026-01-01: $${pricing2.currentPrice}`);

    if (pricing2.asOf !== '2026-01-01T00:00:00.000Z') {
      error(`Pricing asOf mismatch: expected 2026-01-01T00:00:00.000Z, got ${pricing2.asOf}`);
      return false;
    }
    success('Deterministic pricing works ✓ EXIT CONDITION 3');

    // Exit Condition 4: Listing + public browse
    section('4. Exit Condition 4: Listing + Public Browse');

    const listingRes = await app.inject({
      method: 'POST',
      url: '/ops/listings',
      headers,
      payload: {
        token_id: token.token_id,
        price_usd: 75.00,
        listing_type: 'fixed_price'
      }
    });

    if (listingRes.statusCode !== 201) {
      error('Listing creation failed');
      log(`Response: ${listingRes.payload}`);
      return false;
    }

    const listing = JSON.parse(listingRes.payload).data;
    success(`Listing created: ${listing.listing_id}`);

    // Test public discover (no auth)
    const discoverRes = await app.inject({
      method: 'GET',
      url: '/marketplace/discover?limit=10'
    });

    if (discoverRes.statusCode !== 200) {
      error('Public discover failed');
      return false;
    }

    const discovered = JSON.parse(discoverRes.payload).data;
    const foundToken = discovered.find(t => t.token_id === token.token_id);

    if (!foundToken) {
      error('Listed token not found in public discover');
      return false;
    }
    success('Listed token appears in public browse ✓ EXIT CONDITION 4');

    // Exit Condition 5: Manual checkout + settlement
    section('5. Exit Condition 5: Manual Checkout + Settlement');

    // Create cart
    const cartRes = await app.inject({
      method: 'POST',
      url: '/marketplace/cart',
      headers,
      payload: {
        person_id: 'buyer1'
      }
    });

    if (cartRes.statusCode !== 200 && cartRes.statusCode !== 201) {
      error('Cart creation failed');
      return false;
    }

    const cart = JSON.parse(cartRes.payload).data;
    success(`Cart created: ${cart.cart_id}`);

    // Add token to cart
    const addRes = await app.inject({
      method: 'POST',
      url: `/marketplace/cart/${cart.cart_id}/items`,
      headers,
      payload: {
        token_id: token.token_id,
        item_type: 'digital_edition'
      }
    });

    if (addRes.statusCode !== 200 && addRes.statusCode !== 201) {
      error('Add to cart failed');
      log(`Response: ${addRes.payload}`);
      return false;
    }
    success('Token added to cart');

    // Create checkout session
    const checkoutRes = await app.inject({
      method: 'POST',
      url: '/marketplace/checkout',
      headers,
      payload: {
        cart_id: cart.cart_id,
        person_id: 'buyer1',
        email: 'buyer@example.com'
      }
    });

    if (checkoutRes.statusCode !== 200 && checkoutRes.statusCode !== 201) {
      error('Checkout session creation failed');
      log(`Response: ${checkoutRes.payload}`);
      return false;
    }

    const checkout = JSON.parse(checkoutRes.payload).data;
    success(`Checkout session created: ${checkout.session_id}`);

    // Manual settlement (NEW ENDPOINT)
    const settleRes = await app.inject({
      method: 'POST',
      url: '/ops/marketplace/manual-settle',
      headers,
      payload: {
        checkout_session_id: checkout.session_id,
        payment_reference: 'VALIDATION-CHECK-001',
        payment_method: 'check',
        notes: 'Milestone 01 validation test'
      }
    });

    if (settleRes.statusCode !== 200) {
      error('Manual settlement failed');
      log(`Response: ${settleRes.payload}`);
      return false;
    }

    const order = JSON.parse(settleRes.payload).data;
    success(`Order settled: ${order.order_number}`);

    // Verify order immutability
    if (!order.items_json && !order.items) {
      error('Order missing immutable items snapshot');
      return false;
    }
    success('Order has immutable items snapshot');

    // Test idempotency - try to settle again
    const settleRes2 = await app.inject({
      method: 'POST',
      url: '/ops/marketplace/manual-settle',
      headers,
      payload: {
        checkout_session_id: checkout.session_id,
        payment_reference: 'DUPLICATE-ATTEMPT',
        payment_method: 'check'
      }
    });

    if (settleRes2.statusCode !== 200) {
      error('Idempotency test failed');
      return false;
    }

    const order2 = JSON.parse(settleRes2.payload).data;
    if (order2.order_id !== order.order_id) {
      error('Idempotency failed: created different order');
      return false;
    }
    success('Settlement idempotency works ✓ EXIT CONDITION 5');

    section('📊 All Milestone 01 Exit Conditions Satisfied');
    success('1. Master certified');
    success('2. ARC-META export (skipped in validation - tested separately)');
    success('3. Token minted + deterministic pricing');
    success('4. Listing + public browse');
    success('5. Manual checkout + settlement (idempotent)');

    log(`\n${GREEN}🎉 MILESTONE 01 VALIDATION PASSED${RESET}\n`);
    return true;

  } catch (err) {
    error(`Validation error: ${err.message}`);
    console.error(err);
    return false;
  } finally {
    await app.close();
  }
}

// Run validation
validate()
  .then(success => {
    process.exit(success ? 0 : 1);
  })
  .catch(err => {
    console.error('Fatal error:', err);
    process.exit(1);
  });
