#!/usr/bin/env node
/**
 * Ledger Completeness Gate
 *
 * Validates that all financial operations create corresponding ledger entries.
 * Checks that every financial event in the system has proper ledger coverage.
 */

import Database from 'better-sqlite3';
import { readFileSync } from 'fs';
import { join } from 'path';

const db = new Database(join(process.cwd(), 'db', 'arc.sqlite'));

console.log('🔍 Ledger Completeness Gate\n');

let hasErrors = false;

// ========================================================================
// Check 1: All settled orders have ledger entries
// ========================================================================
console.log('Check 1: Order settlement coverage...');

const settledOrders = db.prepare(`
  SELECT order_id, total_usd, status
  FROM marketplace_orders
  WHERE status IN ('settled', 'completed')
`).all();

const ordersWithLedgerEntries = db.prepare(`
  SELECT DISTINCT order_id
  FROM ledger_entries
  WHERE order_id IS NOT NULL
`).all();

const ledgerOrderIds = new Set(ordersWithLedgerEntries.map(o => o.order_id));
const ordersWithoutLedger = settledOrders.filter(o => !ledgerOrderIds.has(o.order_id));

if (ordersWithoutLedger.length > 0) {
  console.error(`  ✗ FAIL: ${ordersWithoutLedger.length} settled orders have NO ledger entries`);
  ordersWithoutLedger.slice(0, 5).forEach(o => {
    console.error(`    - Order ${o.order_id}: $${o.total_usd}`);
  });
  hasErrors = true;
} else {
  console.log(`  ✓ PASS: All ${settledOrders.length} settled orders have ledger entries`);
}

// ========================================================================
// Check 2: All ledger entries balance (double-entry)
// ========================================================================
console.log('\nCheck 2: Transaction balance validation...');

const unbalancedTransactions = db.prepare(`
  SELECT * FROM v_unbalanced_transactions
`).all();

if (unbalancedTransactions.length > 0) {
  console.error(`  ✗ FAIL: ${unbalancedTransactions.length} unbalanced transactions found`);
  unbalancedTransactions.slice(0, 5).forEach(t => {
    console.error(`    - Transaction ${t.transaction_id}: debits=${t.total_debits}, credits=${t.total_credits}`);
  });
  hasErrors = true;
} else {
  console.log('  ✓ PASS: All transactions are balanced');
}

// ========================================================================
// Check 3: Account balance integrity
// ========================================================================
console.log('\nCheck 3: Account balance integrity...');

const balances = db.prepare(`
  SELECT * FROM v_account_balances
  WHERE balance_cents != 0
`).all();

console.log(`  Total accounts with non-zero balances: ${balances.length}`);

// Validate critical accounts exist
const criticalAccounts = ['1000', '4000', '5000']; // Cash, Revenue, Expenses
const missingAccounts = criticalAccounts.filter(code =>
  !balances.some(b => b.account_code === code)
);

if (missingAccounts.length > 0 && settledOrders.length > 0) {
  console.warn(`  ⚠ WARNING: Expected accounts have zero balances: ${missingAccounts.join(', ')}`);
  console.warn('    This might be expected if no transactions have occurred.');
}

console.log('  ✓ PASS: Account balances calculated successfully');

// ========================================================================
// Check 4: Payment intent to ledger mapping
// ========================================================================
console.log('\nCheck 4: Payment intent coverage...');

const paymentIntents = db.prepare(`
  SELECT stripe_payment_intent_id, order_id
  FROM marketplace_orders
  WHERE stripe_payment_intent_id IS NOT NULL
    AND status IN ('settled', 'completed')
`).all();

const intentsWithLedger = db.prepare(`
  SELECT DISTINCT stripe_payment_intent_id
  FROM ledger_entries
  WHERE stripe_payment_intent_id IS NOT NULL
`).all();

const ledgerIntentIds = new Set(intentsWithLedger.map(i => i.stripe_payment_intent_id));
const intentsWithoutLedger = paymentIntents.filter(
  pi => !ledgerIntentIds.has(pi.stripe_payment_intent_id)
);

if (intentsWithoutLedger.length > 0) {
  console.error(`  ✗ FAIL: ${intentsWithoutLedger.length} payment intents have NO ledger entries`);
  intentsWithoutLedger.slice(0, 5).forEach(pi => {
    console.error(`    - ${pi.stripe_payment_intent_id} for order ${pi.order_id}`);
  });
  hasErrors = true;
} else {
  console.log(`  ✓ PASS: All ${paymentIntents.length} payment intents have ledger entries`);
}

// ========================================================================
// Check 5: Order items with royalties have ledger entries
// ========================================================================
console.log('\nCheck 5: Artist royalty coverage...');

const itemsWithRoyalties = db.prepare(`
  SELECT order_item_id, order_id, artist_royalty_cents
  FROM order_items
  WHERE artist_royalty_cents > 0
    AND payout_status IN ('escrowed', 'paid')
`).all();

const itemsInLedger = db.prepare(`
  SELECT DISTINCT order_item_id
  FROM ledger_entries
  WHERE order_item_id IS NOT NULL
`).all();

const ledgerItemIds = new Set(itemsInLedger.map(i => i.order_item_id));
const itemsWithoutLedger = itemsWithRoyalties.filter(
  item => !ledgerItemIds.has(item.order_item_id)
);

if (itemsWithoutLedger.length > 0) {
  console.error(`  ✗ FAIL: ${itemsWithoutLedger.length} royalty-bearing items have NO ledger entries`);
  itemsWithoutLedger.slice(0, 5).forEach(item => {
    console.error(`    - Item ${item.order_item_id}: ${item.artist_royalty_cents} cents royalty`);
  });
  hasErrors = true;
} else {
  console.log(`  ✓ PASS: All ${itemsWithRoyalties.length} items with royalties have ledger entries`);
}

// ========================================================================
// Check 6: Ledger entry audit fields
// ========================================================================
console.log('\nCheck 6: Ledger entry audit completeness...');

const entriesWithoutAudit = db.prepare(`
  SELECT COUNT(*) as count
  FROM ledger_entries
  WHERE posted_by IS NULL OR posted_at IS NULL
`).get();

if (entriesWithoutAudit.count > 0) {
  console.error(`  ✗ FAIL: ${entriesWithoutAudit.count} ledger entries missing audit fields`);
  hasErrors = true;
} else {
  console.log('  ✓ PASS: All ledger entries have complete audit fields');
}

// ========================================================================
// Summary
// ========================================================================
console.log('\n' + '='.repeat(60));

if (hasErrors) {
  console.error('\n❌ LEDGER COMPLETENESS GATE: FAILED');
  console.error('Ledger coverage is incomplete. Review errors above.\n');
  process.exit(1);
} else {
  console.log('\n✅ LEDGER COMPLETENESS GATE: PASSED');
  console.log('All financial operations have proper ledger coverage.\n');

  // Display summary stats
  console.log('Summary:');
  console.log(`  - Settled orders: ${settledOrders.length}`);
  console.log(`  - Ledger transactions: ${db.prepare('SELECT COUNT(DISTINCT transaction_id) as count FROM ledger_entries').get().count}`);
  console.log(`  - Total ledger entries: ${db.prepare('SELECT COUNT(*) as count FROM ledger_entries').get().count}`);
  console.log(`  - Accounts with balances: ${balances.length}`);
  console.log('');

  process.exit(0);
}
