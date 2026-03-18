#!/usr/bin/env node
/**
 * Quick test for manual settlement endpoint
 * Verifies the new /ops/marketplace/manual-settle endpoint works
 */

import { buildServer } from '../dist-app/server.js';

async function testManualSettlement() {
  console.log('Testing manual settlement endpoint...\n');
  process.env.AUTH_BOOTSTRAP_SECRET = process.env.AUTH_BOOTSTRAP_SECRET || 'test-bootstrap-secret-2026';
  const operatorPassword = 'Operator1!SecurePass';

  const app = await buildServer();
  await app.listen({ port: 0, host: '127.0.0.1' });

  try {
    const db = app.db;
    const now = new Date().toISOString();

    // Setup: Create test people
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
      console.error('❌ Credential bootstrap failed:', bootstrapRes.statusCode, bootstrapRes.payload);
      return false;
    }

    // Get auth token
    const authRes = await app.inject({
      method: 'POST',
      url: '/auth/token',
      payload: {
        person_id: 'operator1',
        password: operatorPassword,
        caps_requested: ['cap:ops.marketplace.settle', 'cap:ops.master_assets.create', 'cap:ops.tokens.create', 'cap:ops.listings.create', 'cap:marketplace.cart.create', 'cap:marketplace.cart.update', 'cap:marketplace.checkout.create']
      }
    });

    const { access_token } = JSON.parse(authRes.payload);
    const headers = { Authorization: `Bearer ${access_token}` };

    // Create era first
    const eraExists = db.prepare('SELECT 1 FROM eras WHERE era_id = ?').get('era-test-1');
    if (!eraExists) {
      db.prepare('INSERT INTO eras (era_id, status) VALUES (?, ?)')
        .run('era-test-1', 'active');
    }

    // Create master -> token -> listing
    const masterId = `master-test-${Date.now()}`;
    await app.inject({
      method: 'POST',
      url: '/ops/master-assets',
      headers,
      payload: { master_id: masterId, era_id: 'era-test-1', title: 'Test', creator_person_id: 'artist1', asset_kind: 'digital_born' }
    });

    const tokenRes = await app.inject({
      method: 'POST',
      url: '/ops/tokens',
      headers,
      payload: { master_id: masterId, edition_type: 'limited', edition_size: 100, price_usd: 100, tier: 'LE-D', utility_level: 'member' }
    });
    const token = JSON.parse(tokenRes.payload).data;

    await app.inject({
      method: 'POST',
      url: '/ops/listings',
      headers,
      payload: { token_id: token.token_id, price_usd: 150.00 }
    });

    // Create cart and checkout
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
      payload: { cart_id: cart.cart_id, person_id: 'buyer1', email: 'buyer@test.com' }
    });

    if (checkoutRes.statusCode >= 400) {
      console.log('ℹ️  Checkout failed (expected - Stripe disabled):', checkoutRes.statusCode);
      console.log('   This is why manual settlement is needed!\n');
    }

    // Manually settle
    console.log('Testing manual settlement...');
    const settleRes = await app.inject({
      method: 'POST',
      url: '/ops/marketplace/manual-settle',
      headers,
      payload: {
        checkout_session_id: JSON.parse(checkoutRes.payload).data.session_id,
        payment_reference: 'TEST-CHECK-001',
        payment_method: 'check',
        notes: 'Manual settlement test'
      }
    });

    if (settleRes.statusCode !== 200) {
      console.error('❌ Manual settlement failed:', settleRes.statusCode);
      console.error(JSON.parse(settleRes.payload));
      return false;
    }

    const order = JSON.parse(settleRes.payload).data;
    console.log('✅ Manual settlement successful!');
    console.log(`   Order: ${order.order_number}`);
    console.log(`   Total: $${order.total_usd}`);
    console.log(`   Payment: manual:check:TEST-CHECK-001`);

    // Test idempotency
    console.log('\nTesting idempotency...');
    const settleRes2 = await app.inject({
      method: 'POST',
      url: '/ops/marketplace/manual-settle',
      headers,
      payload: {
        checkout_session_id: JSON.parse(checkoutRes.payload).data.session_id,
        payment_reference: 'DUPLICATE-ATTEMPT',
        payment_method: 'check'
      }
    });

    const order2 = JSON.parse(settleRes2.payload).data;
    if (order2.order_id === order.order_id) {
      console.log('✅ Idempotency works - returned same order');
    } else {
      console.error('❌ Idempotency failed - created new order');
      return false;
    }

    console.log('\n🎉 All manual settlement tests passed!\n');
    return true;

  } catch (err) {
    console.error('❌ Test error:', err.message);
    return false;
  } finally {
    await app.close();
  }
}

testManualSettlement()
  .then(success => process.exit(success ? 0 : 1))
  .catch(err => {
    console.error('Fatal error:', err);
    process.exit(1);
  });
