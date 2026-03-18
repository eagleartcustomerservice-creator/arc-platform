#!/usr/bin/env node
/**
 * sim-run.mjs
 *
 * Execute end-to-end simulation flows on the ARC platform.
 *
 * Simulates:
 * - 10 customer purchases (cart → checkout → order)
 * - Token transfers (artist → customer)
 * - Order state progression
 * - Price history tracking
 *
 * Usage:
 *   npm run sim:run
 *   node scripts/sim-run.mjs
 *
 * Prerequisites:
 *   - Seeded database (run sim:seed first)
 *   - API server running (npm run dev:api)
 */

import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';
import { randomBytes } from 'node:crypto';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const rootDir = resolve(__dirname, '..');

const env = process.env.NODE_ENV || 'development';

if (env === 'production') {
  console.error('❌ FATAL: Cannot run sim:run in production environment');
  process.exit(1);
}

console.log('🎬 Running ARC Platform simulation...\n');

const dbPath = resolve(rootDir, 'db', 'arc.sqlite');
const db = new Database(dbPath);

// ────────────────────────────────────────────────────────────────
// Simulation configuration
// ────────────────────────────────────────────────────────────────

const SIM_CONFIG = {
  orderCount: 10,
  progressDelay: 500, // ms between state transitions
};

// ────────────────────────────────────────────────────────────────
// Helper functions
// ────────────────────────────────────────────────────────────────

function randomFrom(array) {
  return array[Math.floor(Math.random() * array.length)];
}

async function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function generateId(prefix) {
  return `${prefix}-${randomBytes(8).toString('hex')}`;
}

function generateOrderNumber() {
  const year = new Date().getFullYear();
  const seq = String(Math.floor(Math.random() * 99999) + 1).padStart(5, '0');
  return `ARC-${year}-${seq}`;
}

// ────────────────────────────────────────────────────────────────
// Data fetching
// ────────────────────────────────────────────────────────────────

function getCustomers() {
  return db.prepare(`
    SELECT person_id, full_name, email
    FROM people
    WHERE identity_type = 'collector'
    LIMIT 30
  `).all();
}

function getActiveListings() {
  return db.prepare(`
    SELECT
      l.listing_id,
      l.token_id,
      l.seller_person_id,
      l.price_usd,
      t.master_id,
      m.title,
      m.creator_person_id,
      p.full_name as artist_name
    FROM token_listings l
    JOIN tokens t ON l.token_id = t.token_id
    JOIN master_assets m ON t.master_id = m.master_id
    JOIN people p ON m.creator_person_id = p.person_id
    WHERE l.status = 'active'
    LIMIT 50
  `).all();
}

// ────────────────────────────────────────────────────────────────
// Purchase flow (cart → checkout → order → transfer)
// ────────────────────────────────────────────────────────────────

function createPurchase(customer, listing) {
  const cartId = generateId('cart');
  const sessionId = generateId('session');
  const orderId = generateId('order');
  const transferId = generateId('transfer');
  const orderNumber = generateOrderNumber();

  // 1. Create cart
  db.prepare(`
    INSERT INTO carts (cart_id, person_id, created_at, updated_at, expires_at)
    VALUES (?, ?, datetime('now'), datetime('now'), datetime('now', '+24 hours'))
  `).run(cartId, customer.person_id);

  // 2. Add item to cart
  db.prepare(`
    INSERT INTO cart_items (
      cart_item_id, cart_id, token_id, quantity, item_type, added_at
    )
    VALUES (?, ?, ?, 1, 'digital_edition', datetime('now'))
  `).run(generateId('item'), cartId, listing.token_id);

  // 3. Create checkout session
  db.prepare(`
    INSERT INTO checkout_sessions (
      session_id, cart_id, person_id, email, status,
      total_usd, tax_usd, shipping_usd, created_at
    )
    VALUES (?, ?, ?, ?, 'completed', ?, 0, 0, datetime('now'))
  `).run(
    sessionId,
    cartId,
    customer.person_id,
    customer.email,
    listing.price_usd
  );

  // 4. Create marketplace order
  const itemsJson = JSON.stringify([{
    token_id: listing.token_id,
    title: listing.title,
    artist: listing.artist_name,
    price_usd: listing.price_usd,
  }]);

  db.prepare(`
    INSERT INTO marketplace_orders (
      order_id, checkout_session_id, buyer_person_id, order_number,
      status, total_usd, items_json, created_at
    )
    VALUES (?, ?, ?, ?, 'confirmed', ?, ?, datetime('now'))
  `).run(
    orderId,
    sessionId,
    customer.person_id,
    orderNumber,
    listing.price_usd,
    itemsJson
  );

  // 5. Transfer token ownership
  db.prepare(`
    INSERT INTO token_transfers (
      transfer_id, token_id, from_person_id, to_person_id,
      transfer_type, sale_price_usd, transferred_at
    )
    VALUES (?, ?, ?, ?, 'sale', ?, datetime('now'))
  `).run(
    transferId,
    listing.token_id,
    listing.seller_person_id,
    customer.person_id,
    listing.price_usd
  );

  // 6. Update token owner
  db.prepare(`
    UPDATE tokens
    SET owner_person_id = ?, status = 'sold', updated_at = datetime('now')
    WHERE token_id = ?
  `).run(customer.person_id, listing.token_id);

  // 7. Mark listing as sold
  db.prepare(`
    UPDATE token_listings
    SET status = 'sold', sold_at = datetime('now')
    WHERE listing_id = ?
  `).run(listing.listing_id);

  // 8. Record price history
  db.prepare(`
    INSERT INTO token_price_history (
      history_id, token_id, price_usd, event_type, recorded_at
    )
    VALUES (?, ?, ?, 'sold', datetime('now'))
  `).run(generateId('price'), listing.token_id, listing.price_usd);

  return {
    orderId,
    orderNumber,
    customer: customer.full_name,
    artwork: listing.title,
    artist: listing.artist_name,
    amount: listing.price_usd,
  };
}

// ────────────────────────────────────────────────────────────────
// Order progression (state machine simulation)
// ────────────────────────────────────────────────────────────────

const ORDER_STATES = [
  'confirmed',
  'processing',
  'shipped',
  'delivered',
];

async function progressOrder(orderId) {
  const updateState = db.prepare(`
    UPDATE marketplace_orders
    SET status = ?
    WHERE order_id = ?
  `);

  for (let i = 1; i < ORDER_STATES.length; i++) {
    const state = ORDER_STATES[i];
    updateState.run(state, orderId);

    await sleep(SIM_CONFIG.progressDelay);

    // Add slight randomness to simulate real-world variance
    if (Math.random() > 0.8) {
      await sleep(SIM_CONFIG.progressDelay);
    }
  }
}

// ────────────────────────────────────────────────────────────────
// Execute simulation
// ────────────────────────────────────────────────────────────────

async function runSimulation() {
  console.log('📊 Loading demo data...');

  const customers = getCustomers();
  const listings = getActiveListings();

  if (customers.length === 0 || listings.length === 0) {
    console.error('❌ No demo data found. Run sim:seed first.');
    process.exit(1);
  }

  console.log(`   ✅ Found ${customers.length} customers, ${listings.length} active listings\n`);

  console.log(`🛒 Creating ${SIM_CONFIG.orderCount} purchases...\n`);

  const orders = [];
  const usedListings = new Set();

  for (let i = 0; i < SIM_CONFIG.orderCount; i++) {
    // Pick unique listing for each purchase
    let listing;
    do {
      listing = randomFrom(listings);
    } while (usedListings.has(listing.listing_id));

    usedListings.add(listing.listing_id);

    const customer = randomFrom(customers);

    try {
      const order = createPurchase(customer, listing);
      orders.push(order);

      console.log(`   ${i + 1}. ${order.customer} → ${order.artwork} by ${order.artist}`);
      console.log(`      Order: ${order.orderNumber} | $${order.amount.toFixed(2)}`);
    } catch (err) {
      console.error(`   ❌ Failed to create purchase ${i + 1}:`, err.message);
    }
  }

  console.log('\n✅ Purchases created\n');
  console.log('🔄 Progressing orders through fulfillment pipeline...\n');

  // Progress all orders through state machine
  const progressPromises = orders.map((order, idx) => {
    return (async () => {
      console.log(`   [${idx + 1}] ${order.orderNumber}: ${ORDER_STATES[0]} → ...`);
      await progressOrder(order.orderId);
      console.log(`   [${idx + 1}] ${order.orderNumber}: ${ORDER_STATES[ORDER_STATES.length - 1]} ✅`);
    })();
  });

  await Promise.all(progressPromises);

  console.log('\n✅ Simulation complete!\n');

  // Summary
  const finalStates = db.prepare(`
    SELECT status, COUNT(*) as count
    FROM marketplace_orders
    GROUP BY status
  `).all();

  console.log('📈 Order status summary:');
  for (const { status, count } of finalStates) {
    console.log(`   ${status}: ${count}`);
  }

  const soldCount = db.prepare(`
    SELECT COUNT(*) as count
    FROM token_listings
    WHERE status = 'sold'
  `).get();

  console.log(`\n💰 Marketplace activity:`);
  console.log(`   Tokens sold: ${soldCount.count}`);

  console.log('\nNext steps:');
  console.log('  npm run sim:report   # Generate metrics report');
  console.log('  npm run dev:all      # View in portals\n');
}

// ────────────────────────────────────────────────────────────────
// Main
// ────────────────────────────────────────────────────────────────

try {
  await runSimulation();
} catch (err) {
  console.error('❌ Simulation failed:', err.message);
  console.error(err.stack);
  process.exit(1);
} finally {
  db.close();
}
