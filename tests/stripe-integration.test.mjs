#!/usr/bin/env node
/**
 * Stripe Integration Test
 * Tests both Stripe-disabled (graceful fallback) and webhook behavior
 */

import { buildServer } from '../dist-app/server.js';

const GREEN = '\x1b[32m';
const RED = '\x1b[31m';
const YELLOW = '\x1b[33m';
const RESET = '\x1b[0m';

function success(msg) {
  console.log(`${GREEN}✓${RESET} ${msg}`);
}

function error(msg) {
  console.log(`${RED}✗${RESET} ${msg}`);
}

function section(msg) {
  console.log(`\n${YELLOW}${msg}${RESET}`);
}

async function testStripeIntegration() {
  console.log('\n🧪 Testing Stripe Integration\n');
  process.env.AUTH_BOOTSTRAP_SECRET = process.env.AUTH_BOOTSTRAP_SECRET || 'test-bootstrap-secret-2026';
  const operatorPassword = 'Operator1!SecurePass';

  const app = await buildServer();
  await app.listen({ port: 0, host: '127.0.0.1' });

  try {
    const db = app.db;
    const now = new Date().toISOString();

    // Setup test people
    section('1. Setup Test Data');
    const people = [
      { person_id: 'artist1', full_name: 'Test Artist', email: 'artist@test.com', identity_type: 'artist' },
      { person_id: 'buyer1', full_name: 'Test Buyer', email: 'buyer@test.com', identity_type: 'collector' },
      { person_id: 'operator1', full_name: 'Operator', email: 'op@test.com', identity_type: 'lab_technician' }
    ];

    for (const p of people) {
      const exists = db.prepare('SELECT 1 FROM people WHERE person_id = ?').get(p.person_id);
      if (!exists) {
        db.prepare('INSERT INTO people (person_id, full_name, email, identity_type, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)')
          .run(p.person_id, p.full_name, p.email, p.identity_type, now, now);
      }
    }
    success('Test people created');

    const bootstrapRes = await app.inject({
      method: 'POST',
      url: '/auth/password/bootstrap',
      headers: {
        'x-auth-bootstrap': process.env.AUTH_BOOTSTRAP_SECRET
      },
      payload: {
        person_id: 'operator1',
        password: operatorPassword
      }
    });
    if (bootstrapRes.statusCode !== 200) {
      throw new Error(`credential bootstrap failed: ${bootstrapRes.statusCode} ${bootstrapRes.payload}`);
    }

    // Get auth token
    const authRes = await app.inject({
      method: 'POST',
      url: '/auth/token',
      payload: {
        person_id: 'operator1',
        password: operatorPassword,
        caps_requested: [
          'cap:ops.marketplace.settle',
          'cap:ops.master_assets.create',
          'cap:ops.master_assets.update',
          'cap:ops.tokens.create',
          'cap:ops.listings.create',
          'cap:marketplace.cart.create',
          'cap:marketplace.cart.update',
          'cap:marketplace.checkout.create',
          'cap:ops.capture_sessions.create',
          'cap:ops.capture_sessions.update',
          'cap:ops.certifications.create'
        ]
      }
    });

    const { access_token } = JSON.parse(authRes.payload);
    const headers = { Authorization: `Bearer ${access_token}` };
    success('Auth token generated');

    // Create era first
    section('2. Create Test Artwork');
    const eraExists = db.prepare('SELECT 1 FROM eras WHERE era_id = ?').get('era-test-1');
    if (!eraExists) {
      db.prepare('INSERT INTO eras (era_id, status) VALUES (?, ?)')
        .run('era-test-1', 'active');
    }

    const masterId = `master-stripe-test-${Date.now()}`;
    await app.inject({
      method: 'POST',
      url: '/ops/master-assets',
      headers,
      payload: {
        master_id: masterId,
        era_id: 'era-test-1',
        title: 'Stripe Integration Test',
        creator_person_id: 'artist1',
        asset_kind: 'digital_born'
      }
    });

    // Directly certify master for test (bypass complex certification flow)
    db.prepare('UPDATE master_assets SET is_certified = 1 WHERE master_id = ?').run(masterId);
    success('Master certified (test bypass)');

    const tokenRes = await app.inject({
      method: 'POST',
      url: '/ops/tokens',
      headers,
      payload: {
        master_id: masterId,
        edition_type: 'limited',
        edition_size: 100,
        price_usd: 100,
        tier: 'LE-D',
        utility_level: 'member'
      }
    });
    const token = JSON.parse(tokenRes.payload).data;

    await app.inject({
      method: 'POST',
      url: '/ops/listings',
      headers,
      payload: { token_id: token.token_id, price_usd: 150.00 }
    });
    success(`Token listed: ${token.token_id}`);

    // Test checkout with Stripe disabled (should gracefully fallback)
    section('3. Test Checkout (Stripe Disabled - Graceful Fallback)');
    const cartRes = await app.inject({
      method: 'POST',
      url: '/marketplace/cart',
      headers,
      payload: { person_id: 'buyer1' }
    });
    const cart = JSON.parse(cartRes.payload).data;

    await app.inject({
      method: 'POST',
      url: `/marketplace/cart/${cart.cart_id}/items`,
      headers,
      payload: { token_id: token.token_id, item_type: 'digital_edition' }
    });

    const checkoutRes = await app.inject({
      method: 'POST',
      url: '/marketplace/checkout',
      headers,
      payload: {
        cart_id: cart.cart_id,
        person_id: 'buyer1',
        email: 'buyer@test.com'
      }
    });

    const checkoutData = JSON.parse(checkoutRes.payload);

    if (checkoutRes.statusCode === 200 && checkoutData.data.manual_settlement_required) {
      success('✓ Checkout gracefully falls back to manual settlement when Stripe disabled');
      success(`  Session ID: ${checkoutData.data.session_id}`);
      success(`  Message: "${checkoutData.message}"`);

      // Now test manual settlement
      section('4. Test Manual Settlement (Fallback Path)');
      const settleRes = await app.inject({
        method: 'POST',
        url: '/ops/marketplace/manual-settle',
        headers,
        payload: {
          checkout_session_id: checkoutData.data.session_id,
          payment_reference: 'STRIPE-TEST-CHECK-001',
          payment_method: 'check',
          notes: 'Stripe integration test - manual fallback'
        }
      });

      if (settleRes.statusCode === 200) {
        const order = JSON.parse(settleRes.payload).data;
        success(`✓ Manual settlement succeeded: ${order.order_number}`);
        success(`  Payment reference: manual:check:STRIPE-TEST-CHECK-001`);
      } else {
        error('Manual settlement failed');
        console.log(JSON.parse(settleRes.payload));
        return false;
      }
    } else {
      error('Expected manual settlement fallback but got different response');
      console.log('Status:', checkoutRes.statusCode);
      console.log('Response:', checkoutData);
      return false;
    }

    // Test Stripe webhook endpoint behavior when disabled
    section('5. Test Stripe Webhook (Disabled State)');
    const webhookRes = await app.inject({
      method: 'POST',
      url: '/webhooks/stripe',
      headers: { 'stripe-signature': 'dummy' },
      payload: { type: 'payment_intent.succeeded' }
    });

    if (webhookRes.statusCode === 400) {
      const webhookData = JSON.parse(webhookRes.payload);
      if (webhookData.error === 'Stripe webhooks not configured') {
        success('✓ Webhook correctly rejects requests when Stripe disabled');
        success(`  Message: "${webhookData.message}"`);
      } else {
        error('Unexpected webhook error response');
        console.log(webhookData);
        return false;
      }
    } else {
      error('Webhook should return 400 when Stripe disabled');
      console.log('Status:', webhookRes.statusCode);
      return false;
    }

    console.log(`\n${GREEN}🎉 All Stripe integration tests passed!${RESET}`);
    console.log(`\n${YELLOW}ℹ️  Test Summary:${RESET}`);
    console.log('   ✓ Graceful fallback to manual settlement when Stripe disabled');
    console.log('   ✓ Checkout endpoint returns manual_settlement_required flag');
    console.log('   ✓ Manual settlement works as fallback payment method');
    console.log('   ✓ Webhook endpoint properly rejects requests when disabled');
    console.log(`\n${YELLOW}ℹ️  To Enable Stripe:${RESET}`);
    console.log('   - STRIPE_ENABLED=true');
    console.log('   - STRIPE_SECRET_KEY=sk_test_...');
    console.log('   - STRIPE_WEBHOOK_SECRET=whsec_...');
    console.log('\n   See docs/STRIPE-INTEGRATION.md for complete setup.\n');

    return true;

  } catch (err) {
    error(`Test error: ${err.message}`);
    console.error(err);
    return false;
  } finally {
    await app.close();
  }
}

testStripeIntegration()
  .then(success => process.exit(success ? 0 : 1))
  .catch(err => {
    console.error('Fatal error:', err);
    process.exit(1);
  });
