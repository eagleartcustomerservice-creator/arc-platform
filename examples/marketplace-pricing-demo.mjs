#!/usr/bin/env node
/**
 * Marketplace Pricing Demo
 *
 * Demonstrates the complete demand-driven pricing architecture:
 * 1. Edition-based gallery multipliers (OE: 3×, LE: 4×, ME: 6×)
 * 2. Scarcity multipliers based on edition size
 * 3. Automatic price escalation based on sales velocity
 * 4. Artist momentum tracking
 */

import Database from 'better-sqlite3';
import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';

// Create in-memory database for demo
const db = new Database(':memory:');
db.pragma('foreign_keys = ON');

console.log('🎨 ARC Marketplace Pricing - Demo\n');
console.log('=' .repeat(80));

// Run migrations (excluding broken migration 018)
console.log('\n📦 Setting up database schema...\n');

const migrationsDir = './db/migrations';
const migrations = readdirSync(migrationsDir)
  .filter(f => f.endsWith('.sql'))
  .filter(f => f !== '018_tokens_nft_chain_amoy.sql') // Skip broken migration
  .sort();

for (const migration of migrations) {
  const sql = readFileSync(join(migrationsDir, migration), 'utf-8');
  try {
    db.exec(sql);
    console.log(`✓ ${migration}`);
  } catch (err) {
    console.error(`✗ ${migration}:`, err.message);
  }
}

// Import service
const { default: MarketplacePricingService } = await import('../dist-app/services/marketplacePricing.js');
const pricingService = new MarketplacePricingService(db);

console.log('\n✅ Database schema initialized');
console.log('='.repeat(80));

// Create test artist and master asset
const testArtistId = 'artist-demo-' + Date.now();
const testMasterId = 'master-demo-' + Date.now();
const now = new Date().toISOString();

db.prepare(`
  INSERT INTO people (person_id, identity_type, full_name, created_at, updated_at)
  VALUES (?, 'artist', 'Demo Artist', ?, ?)
`).run(testArtistId, now, now);

db.prepare(`
  INSERT INTO master_assets (
    master_id, creator_person_id, title, era_id, state, lifecycle_phase,
    fingerprint_hash, asset_kind, created_at, updated_at
  )
  VALUES (?, ?, 'Sunset Over Silicon Valley', 'era1', 'captured', 'active_circulation', ?, 'master_capture', ?, ?)
`).run(testMasterId, testArtistId, 'f'.repeat(64), now, now);

console.log('\n📸 Test Artwork Created');
console.log('-'.repeat(80));
console.log(`Artist: Demo Artist`);
console.log(`Title: Sunset Over Silicon Valley`);
console.log(`Master ID: ${testMasterId}`);

// ============================================================================
// EXAMPLE 1: Open Edition Pricing
// ============================================================================

console.log('\n\n📊 Example 1: Open Edition Pricing');
console.log('-'.repeat(80));

const oeConfig = {
  master_id: testMasterId,
  edition_code: 'OE',
  size_name: '16x20',
  tier_code: 'E2',
  paper_code: 'C1-RAG'
};

const oePricing = pricingService.calculateArtworkPricing(oeConfig, 0);

console.log(`\nConfiguration:`);
console.log(`  Edition: Open Edition (OE)`);
console.log(`  Size: ${oePricing.size_name}`);
console.log(`  Tier: E2 (Epson SureColor Pro)`);
console.log(`  Paper: C1-RAG (Canson Rag Photographique)`);

console.log(`\nCost Foundation:`);
console.log(`  COGS: $${(oePricing.cogs_cents / 100).toFixed(2)}`);
console.log(`  Network Price (2.5× COGS): $${(oePricing.network_price_cents / 100).toFixed(2)}`);

console.log(`\nGallery Pricing:`);
console.log(`  Gallery Multiplier: ${oePricing.gallery_multiplier}× (OE standard)`);
console.log(`  Base Gallery Price: $${(oePricing.base_gallery_price_cents / 100).toFixed(2)}`);

console.log(`\nScarcity Adjustment:`);
console.log(`  Scarcity Multiplier: ${oePricing.scarcity_multiplier}× (unlimited edition)`);
console.log(`  Final Base Price: $${(oePricing.final_base_price_cents / 100).toFixed(2)}`);

console.log(`\nMarket Price:`);
console.log(`  Current Price: $${oePricing.current_price_usd.toFixed(2)}`);
console.log(`  Units Sold: ${oePricing.units_sold}`);

console.log(`\nMargins:`);
console.log(`  Gallery Margin: ${oePricing.gallery_margin_percent}%`);
console.log(`  Total Margin: ${oePricing.total_margin_percent}%`);

// ============================================================================
// EXAMPLE 2: Limited Edition with Scarcity Premium
// ============================================================================

console.log('\n\n📊 Example 2: Limited Edition (50 prints)');
console.log('-'.repeat(80));

const leConfig = {
  master_id: testMasterId,
  edition_code: 'LE',
  edition_size: 50,
  size_name: '24x36',
  tier_code: 'E3',
  paper_code: 'C2-PLATINE'
};

const lePricing = pricingService.calculateArtworkPricing(leConfig, 0);

console.log(`\nConfiguration:`);
console.log(`  Edition: Limited Edition (LE) - 50 prints`);
console.log(`  Size: ${lePricing.size_name}`);
console.log(`  Tier: E3 (Epson Exhibition / Flagship)`);
console.log(`  Paper: C2-PLATINE (Canson Platine Fibre Rag)`);

console.log(`\nCost Foundation:`);
console.log(`  COGS: $${(lePricing.cogs_cents / 100).toFixed(2)}`);
console.log(`  Network Price: $${(lePricing.network_price_cents / 100).toFixed(2)}`);

console.log(`\nGallery Pricing:`);
console.log(`  Gallery Multiplier: ${lePricing.gallery_multiplier}× (LE premium)`);
console.log(`  Base Gallery Price: $${(lePricing.base_gallery_price_cents / 100).toFixed(2)}`);

console.log(`\nScarcity Adjustment:`);
console.log(`  Scarcity Multiplier: ${lePricing.scarcity_multiplier}× (edition of 50)`);
console.log(`  Final Base Price: $${(lePricing.final_base_price_cents / 100).toFixed(2)}`);

console.log(`\nMarket Price:`);
console.log(`  Current Price: $${lePricing.current_price_usd.toFixed(2)}`);
console.log(`  Gallery Margin: ${lePricing.gallery_margin_percent}%`);

// ============================================================================
// EXAMPLE 3: Master Edition with Maximum Scarcity
// ============================================================================

console.log('\n\n📊 Example 3: Master Edition (5 prints)');
console.log('-'.repeat(80));

const meConfig = {
  master_id: testMasterId,
  edition_code: 'ME',
  edition_size: 5,
  size_name: '36x48',
  tier_code: 'E3',
  paper_code: 'C2-PLATINE'
};

const mePricing = pricingService.calculateArtworkPricing(meConfig, 0);

console.log(`\nConfiguration:`);
console.log(`  Edition: Master Edition (ME) - 5 prints`);
console.log(`  Size: ${mePricing.size_name}`);
console.log(`  Tier: E3 (Museum Quality)`);
console.log(`  Paper: C2-PLATINE (Ultra-premium)`);

console.log(`\nCost Foundation:`);
console.log(`  COGS: $${(mePricing.cogs_cents / 100).toFixed(2)}`);
console.log(`  Network Price: $${(mePricing.network_price_cents / 100).toFixed(2)}`);

console.log(`\nGallery Pricing:`);
console.log(`  Gallery Multiplier: ${mePricing.gallery_multiplier}× (ME institutional)`);
console.log(`  Base Gallery Price: $${(mePricing.base_gallery_price_cents / 100).toFixed(2)}`);

console.log(`\nScarcity Adjustment:`);
console.log(`  Scarcity Multiplier: ${mePricing.scarcity_multiplier}× (max scarcity)`);
console.log(`  Final Base Price: $${(mePricing.final_base_price_cents / 100).toFixed(2)}`);

console.log(`\nMarket Price:`);
console.log(`  Current Price: $${mePricing.current_price_usd.toFixed(2)}`);
console.log(`  Gallery Margin: ${mePricing.gallery_margin_percent}%`);

// ============================================================================
// EXAMPLE 4: Demand Escalation Simulation
// ============================================================================

console.log('\n\n🔥 Example 4: Demand Escalation Simulation');
console.log('-'.repeat(80));

// Create a pricing config we can track
const escalationPricingId = pricingService.upsertArtworkPricing({
  master_id: testMasterId,
  edition_code: 'LE',
  edition_size: 100,
  size_name: '16x20',
  tier_code: 'E2',
  paper_code: 'C1-RAG'
});

// Enable auto escalation
db.prepare(`
  UPDATE artwork_pricing
  SET auto_escalation_enabled = 1
  WHERE pricing_id = ?
`).run(escalationPricingId);

console.log(`\nTracking pricing_id: ${escalationPricingId}`);
console.log(`\nSales Progression:`);
console.log(`Units | Price     | Status`);
console.log(`------|-----------|----------------------------------`);

const escalationMilestones = [0, 5, 10, 15, 25, 30, 50, 75, 100, 150, 250];

for (const unitsSold of escalationMilestones) {
  if (unitsSold === 0) {
    const pricing = pricingService.calculateArtworkPricing({
      master_id: testMasterId,
      edition_code: 'LE',
      edition_size: 100,
      size_name: '16x20',
      tier_code: 'E2',
      paper_code: 'C1-RAG'
    }, unitsSold);
    console.log(`  ${String(unitsSold).padStart(3)}  | $${pricing.current_price_usd.toFixed(2).padStart(7)} | Initial price`);
  } else {
    // Simulate sales up to this point
    const currentUnits = db.prepare(`
      SELECT units_sold FROM artwork_pricing WHERE pricing_id = ?
    `).get(escalationPricingId);

    const salesToMake = unitsSold - currentUnits.units_sold;
    let escalated = false;

    for (let i = 0; i < salesToMake; i++) {
      const result = pricingService.recordSale(escalationPricingId);
      if (result.price_escalated) {
        escalated = true;
      }
    }

    const pricingAfter = db.prepare(`
      SELECT current_price_cents FROM artwork_pricing WHERE pricing_id = ?
    `).get(escalationPricingId);

    const status = escalated ? '🚀 PRICE INCREASED' : '';
    console.log(`  ${String(unitsSold).padStart(3)}  | $${(pricingAfter.current_price_cents / 100).toFixed(2).padStart(7)} | ${status}`);
  }
}

// ============================================================================
// EXAMPLE 5: Artist Momentum Tracking
// ============================================================================

console.log('\n\n⚡ Example 5: Artist Momentum');
console.log('-'.repeat(80));

// Update artist momentum based on sales
pricingService.updateArtistMomentum(testArtistId);

const momentum = db.prepare(`
  SELECT * FROM artist_momentum WHERE artist_person_id = ?
`).get(testArtistId);

if (momentum) {
  console.log(`\nArtist: Demo Artist`);
  console.log(`Momentum Tier: ${momentum.momentum_tier.toUpperCase()}`);
  console.log(`Elasticity Factor: ${momentum.elasticity_factor.toFixed(1)}`);
  console.log(`Total Sales: ${momentum.total_sales}`);
  console.log(`Avg Sale Velocity: ${momentum.avg_sale_velocity.toFixed(2)} sales/day`);
  console.log(`Momentum Score: ${(momentum.momentum_score * 100).toFixed(1)}%`);

  console.log(`\nElasticity Impact:`);
  console.log(`  Higher elasticity = faster price increases with demand`);
  console.log(`  Current elasticity: ${momentum.elasticity_factor}×`);

  if (momentum.momentum_tier === 'emerging') {
    console.log(`  Status: Building reputation (0.6× elasticity)`);
  } else if (momentum.momentum_tier === 'established') {
    console.log(`  Status: Established artist (0.7× elasticity)`);
  } else if (momentum.momentum_tier === 'high_momentum') {
    console.log(`  Status: Growing demand (0.8× elasticity)`);
  } else if (momentum.momentum_tier === 'viral') {
    console.log(`  Status: VIRAL SUCCESS (1.0× max elasticity)`);
  }
}

// ============================================================================
// EXAMPLE 6: Marketplace Catalog
// ============================================================================

console.log('\n\n🛒 Example 6: Marketplace Catalog');
console.log('-'.repeat(80));

const catalog = pricingService.getMarketplaceCatalog({
  artist_id: testArtistId
});

console.log(`\nAvailable Artworks: ${catalog.length}`);
console.log(`\nCatalog Entries:`);
catalog.forEach((item, index) => {
  console.log(`\n  ${index + 1}. ${item.edition_name} - ${item.size_name}`);
  console.log(`     Price: $${item.current_price_usd?.toFixed(2) || 'N/A'}`);
  console.log(`     Units Sold: ${item.units_sold || 0}`);
  console.log(`     Tier: ${item.tier_code}`);
});

// ============================================================================
// Summary
// ============================================================================

console.log('\n\n' + '='.repeat(80));
console.log('✅ MARKETPLACE PRICING DEMO COMPLETE');
console.log('='.repeat(80));

console.log(`\n📈 Key Takeaways:`);
console.log(`  1. COGS discipline: Every price starts with real production costs`);
console.log(`  2. Network layer: 2.5× markup funds infrastructure`);
console.log(`  3. Gallery multipliers: 3-6× based on edition class (OE/LE/ME)`);
console.log(`  4. Scarcity premium: 1-3× based on edition size`);
console.log(`  5. Demand escalation: Automatic price increases at sales milestones`);
console.log(`  6. Artist momentum: Performance-based elasticity (0.6-1.0)`);

console.log(`\n🎯 This is a MARKETPLACE, not a print shop`);
console.log(`  - Prices artwork, not paper`);
console.log(`  - Rewards scarcity and demand`);
console.log(`  - Tracks artist performance`);
console.log(`  - Automatically adjusts to market dynamics\n`);
