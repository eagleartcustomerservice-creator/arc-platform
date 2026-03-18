#!/usr/bin/env node
/**
 * Utility-Enhanced Pricing Demo
 *
 * Demonstrates the five-layer pricing model with token utility integration:
 * 1. COGS → Network Price (2.5×)
 * 2. Network → Gallery Base (3-6× by edition)
 * 3. Gallery → Scarcity-Adjusted (1-3× by edition size)
 * 4. Scarcity → Utility-Adjusted (1.0-1.3× by utility entitlements)
 * 5. Utility → Current Market (demand escalation)
 */

import Database from 'better-sqlite3';
import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';

// Create in-memory database
const db = new Database(':memory:');
db.pragma('foreign_keys = ON');

console.log('🎨 ARC Token Utility + Marketplace Pricing Demo\n');
console.log('=' .repeat(80));

// Run migrations (excluding broken migration 018)
console.log('\n📦 Loading migrations...\n');

const migrationsDir = './db/migrations';
const migrations = readdirSync(migrationsDir)
  .filter(f => f.endsWith('.sql'))
  .filter(f => f !== '018_tokens_nft_chain_amoy.sql')
  .sort();

for (const migration of migrations) {
  const sql = readFileSync(join(migrationsDir, migration), 'utf-8');
  try {
    db.exec(sql);
    if (migration === '034_token_utility_entitlements.sql') {
      console.log(`✓ ${migration} (UTILITY LAYER)`);
    } else {
      console.log(`✓ ${migration}`);
    }
  } catch (err) {
    console.error(`✗ ${migration}:`, err.message);
  }
}

// Import service
const { default: MarketplacePricingService } = await import('../dist-app/services/marketplacePricing.js');
const pricingService = new MarketplacePricingService(db);

console.log('\n✅ Database schema initialized with utility layer');
console.log('='.repeat(80));

// Create test data
const testArtistId = 'artist-util-' + Date.now();
const testMasterId = 'master-util-' + Date.now();
const now = new Date().toISOString();

db.prepare(`
  INSERT INTO people (person_id, identity_type, full_name, created_at, updated_at)
  VALUES (?, 'artist', 'Utility Demo Artist', ?, ?)
`).run(testArtistId, now, now);

db.prepare(`
  INSERT INTO master_assets (
    master_id, creator_person_id, title, era_id, state, lifecycle_phase,
    fingerprint_hash, asset_kind, created_at, updated_at
  )
  VALUES (?, ?, 'Digital Masterwork with Utility', 'era1', 'captured', 'active_circulation', ?, 'master_capture', ?, ?)
`).run(testMasterId, testArtistId, 'f'.repeat(64), now, now);

console.log('\n📸 Test Artwork Created');
console.log('-'.repeat(80));
console.log(`Title: Digital Masterwork with Utility`);

// ============================================================================
// UTILITY COMPARISON: Same print across all editions
// ============================================================================

console.log('\n\n📊 Five-Layer Pricing Model Demonstration');
console.log('='.repeat(80));
console.log('\n16×20 Print on E2 (Pro) + C1-RAG (Canson Rag)');
console.log('Edition comparison showing utility reinforcement:\n');

const editions = ['OE', 'LE', 'ME'];
const editionConfigs = {
  'OE': { edition_size: null, description: 'Open Edition (unlimited)' },
  'LE': { edition_size: 100, description: 'Limited Edition (100 prints)' },
  'ME': { edition_size: 5, description: 'Master Edition (5 prints)' }
};

console.log('Edition | COGS    | Network | Gallery | Scarcity | Utility  | Market  | Utility');
console.log('        |         | (2.5×)  | (mult)  | (mult)   | (mult)   | Price   | Score');
console.log('--------|---------|---------|---------|----------|----------|---------|--------');

const pricingResults = {};

for (const editionCode of editions) {
  const config = editionConfigs[editionCode];

  const pricing = pricingService.calculateArtworkPricing({
    master_id: testMasterId,
    edition_code: editionCode,
    edition_size: config.edition_size,
    size_name: '16x20',
    tier_code: 'E2',
    paper_code: 'C1-RAG'
  }, 0);

  pricingResults[editionCode] = pricing;

  console.log(
    `${editionCode.padEnd(7)} | ` +
    `$${(pricing.cogs_cents / 100).toFixed(2).padStart(6)} | ` +
    `$${(pricing.network_price_cents / 100).toFixed(2).padStart(6)} | ` +
    `${pricing.gallery_multiplier.toFixed(1)}×    | ` +
    `${pricing.scarcity_multiplier.toFixed(1)}×     | ` +
    `${pricing.utility_multiplier.toFixed(1)}×     | ` +
    `$${pricing.current_price_usd.toFixed(2).padStart(6)} | ` +
    `${pricing.utility_depth_score}/100`
  );
}

// ============================================================================
// UTILITY BREAKDOWN BY EDITION
// ============================================================================

console.log('\n\n🔍 Utility Entitlement Breakdown');
console.log('='.repeat(80));

// Check edition classes utility profiles
const editionClasses = db.prepare(`
  SELECT
    edition_code,
    edition_name,
    access_tier,
    viewing_tier,
    licensing_eligible,
    utility_multiplier
  FROM edition_classes
  ORDER BY utility_multiplier ASC
`).all();

editionClasses.forEach(ec => {
  console.log(`\n${ec.edition_code} - ${ec.edition_name}:`);
  console.log(`  Access Tier: ${ec.access_tier.toUpperCase()}`);
  console.log(`  Viewing Tier: ${ec.viewing_tier}`);
  console.log(`  Licensing: ${ec.licensing_eligible ? '✓ Eligible' : '✗ Not eligible'}`);
  console.log(`  Utility Multiplier: ${ec.utility_multiplier}× (${((ec.utility_multiplier - 1) * 100).toFixed(0)}% premium)`);

  // Get utility depth score
  const editionPricing = pricingResults[ec.edition_code];
  if (editionPricing) {
    console.log(`  Utility Depth Score: ${editionPricing.utility_depth_score}/100`);
  }
});

// ============================================================================
// UTILITY ACCESS LAYER
// ============================================================================

console.log('\n\n🎫 Access Layer (Who Can Do What)');
console.log('='.repeat(80));

console.log(`
OE - VIEWER / PARTICIPANT
  ✓ Platform access
  ✓ Collection visibility
  ✓ Event participation (drops, previews)
  ✗ Early access
  ✗ Governance rights
  → Purpose: Onboarding, network effects

LE - MEMBER / CONTRIBUTOR
  ✓ All OE access
  ✓ Early access to drops
  ✓ Artist updates & archives
  ✓ Governance-lite (polls, signals)
  → Purpose: Loyalty, community stabilization

ME - STEWARD / PARTNER
  ✓ All LE access
  ✓ Priority access to new Masterworks
  ✓ Direct artist communication
  ✓ Governance authority (curated votes)
  → Purpose: Institutional alignment, stewardship
`);

// ============================================================================
// UTILITY VIEWING LAYER
// ============================================================================

console.log('\n🖼️  Viewing Layer (Where and How Work Lives)');
console.log('='.repeat(80));

console.log(`
OE - STANDARD VIEWING
  Platforms: Web, Mobile
  Resolution: 1080p
  Attribution: None
  Placement: Standard gallery

LE - PREMIUM VIEWING
  Platforms: Web, Mobile, Smart TV
  Resolution: 4K
  Attribution: Collector name shown
  Placement: Featured in member galleries

ME - CANONICAL VIEWING
  Platforms: All (Web, Mobile, TV, Museum displays)
  Resolution: Master quality
  Attribution: Provenance badge
  Placement: Permanent archive reference
  → Establishes canonical version hierarchy
`);

// ============================================================================
// UTILITY LICENSING LAYER
// ============================================================================

console.log('\n💰 Licensing Layer (Monetization Without Dilution)');
console.log('='.repeat(80));

console.log(`
OE - NO LICENSING
  Licensing Rights: None
  Purpose: Ownership ≠ usage rights
  → Prevents value leakage, keeps open editions liquid

LE - CONDITIONAL LICENSING
  Licensing Rights: Limited scope (editorial, display)
  Requirements: Platform-mediated, time-bound
  Revenue Split: ~50/50 artist/holder
  → Controlled monetization, scarcity preservation

ME - MASTER LICENSING ELIGIBILITY
  Licensing Rights: Commercial, derivative, AI training
  Requirements: Platform-governed
  Revenue Split: Negotiated (typically 40/60)
  → Long-term yield generation, institutional-grade
`);

// ============================================================================
// PRICING IMPACT ANALYSIS
// ============================================================================

console.log('\n\n💹 Pricing Impact Analysis');
console.log('='.repeat(80));

console.log('\n16×20 Limited Edition Pricing Layers:\n');

const lePrice = pricingResults['LE'];
console.log(`Layer 1 - COGS:              $${(lePrice.cogs_cents / 100).toFixed(2)}`);
console.log(`Layer 2 - Network (2.5×):     $${(lePrice.network_price_cents / 100).toFixed(2)}`);
console.log(`Layer 3 - Gallery (4.0×):     $${(lePrice.base_gallery_price_cents / 100).toFixed(2)}`);
console.log(`Layer 4 - Scarcity (${lePrice.scarcity_multiplier}×):   $${(lePrice.final_base_price_cents / 100).toFixed(2)}`);
console.log(`Layer 5 - Utility (${lePrice.utility_multiplier}×):    $${(lePrice.utility_adjusted_price_cents / 100).toFixed(2)} ⬅ NEW`);
console.log(`Final   - Market Price:       $${lePrice.current_price_usd.toFixed(2)}`);

console.log(`\nUtility Premium: +$${((lePrice.utility_adjusted_price_cents - lePrice.final_base_price_cents) / 100).toFixed(2)} (+${((lePrice.utility_multiplier - 1) * 100).toFixed(0)}%)`);

// ============================================================================
// UTILITY VS NO UTILITY COMPARISON
// ============================================================================

console.log('\n\n📈 Utility Impact: With vs Without');
console.log('='.repeat(80));

console.log('\nRevenue comparison for 100-print Limited Edition:\n');

const withoutUtility = lePrice.final_base_price_cents * 100 / 100; // $156.69 each
const withUtility = lePrice.utility_adjusted_price_cents * 100 / 100; // $172.36 each
const utilityBoost = withUtility - withoutUtility;

console.log(`Without Utility Layer: $${withoutUtility.toFixed(2)} total`);
console.log(`With Utility Layer:    $${withUtility.toFixed(2)} total`);
console.log(`Utility Revenue Boost: +$${utilityBoost.toFixed(2)} (+${((utilityBoost / withoutUtility) * 100).toFixed(1)}%)`);

// ============================================================================
// UTILITY FEEDBACK LOOP
// ============================================================================

console.log('\n\n🔄 Utility Feedback Loop');
console.log('='.repeat(80));

console.log(`
Utility Usage → Perceived Value ↑ → Demand ↑ → Price Escalation ↑

Example Flow:
  1. ME holder uses commercial licensing → generates revenue
  2. Revenue → signals artwork value → increases demand
  3. Demand → triggers price escalation → raises all edition prices
  4. Higher prices → attract more ME seekers → reinforces utility value

This creates a self-reinforcing value system where:
  • Physical prints drive initial value (COGS discipline)
  • Edition scarcity creates tier separation
  • Digital utility reinforces and amplifies scarcity
  • Market demand escalates prices automatically
  • Utility feedback strengthens entire loop
`);

// ============================================================================
// UTILITY DEPTH SCORES
// ============================================================================

console.log('\n\n🎯 Utility Depth Score Breakdown (0-100 scale)');
console.log('='.repeat(80));

console.log(`
Scoring System:
  Access Layer:   0-60 points (viewer=10, member=30, steward=60)
  Viewing Layer:  0-25 points (standard=5, premium=15, canonical=25)
  Licensing Layer: 0-15 points (none=0, limited=10, commercial=15)

Edition Scores:
  OE: ${pricingResults['OE'].utility_depth_score}/100 (10 + 5 + 0)   = Viewer + Standard + No Licensing
  LE: ${pricingResults['LE'].utility_depth_score}/100 (30 + 15 + 10) = Member + Premium + Limited Licensing
  ME: ${pricingResults['ME'].utility_depth_score}/100 (60 + 25 + 15) = Steward + Canonical + Commercial Licensing

Higher scores = More utility value = Higher price premiums
`);

// ============================================================================
// STRATEGIC IMPLICATIONS
// ============================================================================

console.log('\n\n🎯 Strategic Implications');
console.log('='.repeat(80));

console.log(`
✅ SCARCITY DISCIPLINE MAINTAINED
   Utility never dilutes scarcity - it reinforces it
   OE/LE/ME tiers remain clearly separated

✅ EDITION SEPARATION STRENGTHENED
   Each tier has distinct utility profile
   Clear value proposition: OE (access) → LE (capability) → ME (authority)

✅ VALUE FEEDBACK LOOP ESTABLISHED
   Utility usage → demand signal → price escalation
   Circular reinforcement of artwork value

✅ INSTITUTIONAL POSITIONING ENABLED
   ME licensing rights = long-term yield mechanism
   Makes digital ownership institutionally viable

✅ ANTI-DILUTION PROTECTION
   OE gets access, not extraction rights
   Prevents value leakage from unlimited editions
`);

// ============================================================================
// Summary
// ============================================================================

console.log('\n\n' + '='.repeat(80));
console.log('✅ UTILITY-ENHANCED MARKETPLACE PRICING COMPLETE');
console.log('='.repeat(80));

console.log(`
📊 Five-Layer Pricing Model:
   1. COGS (production reality)
   2. Network Price (2.5× infrastructure)
   3. Gallery Base (3-6× edition positioning)
   4. Scarcity-Adjusted (1-3× edition size premium)
   5. Utility-Adjusted (1.0-1.3× entitlement reinforcement)
   6. Current Market (demand escalation)

🎫 Utility Entitlements:
   • Access: viewer → member → steward
   • Viewing: standard → premium → canonical
   • Licensing: none → limited → commercial

💰 Financial Impact:
   • OE: 1.0× utility multiplier (baseline)
   • LE: 1.1× utility multiplier (+10% premium)
   • ME: 1.3× utility multiplier (+30% premium)

🔄 Feedback Loop:
   Utility reinforces scarcity → Scarcity drives demand → Demand escalates price

🎯 Result: A marketplace that rewards scarcity, utility, and demand simultaneously.
`);
