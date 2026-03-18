/**
 * Digital Token Pricing Demo
 *
 * Purpose: Demonstrate the complete dual-track value system
 * - Physical Print Pricing (COGS → Network → Gallery → Scarcity → Utility → Market)
 * - Digital Token Pricing (Digital COGS → Network → Gallery → Scarcity → Utility → Market)
 * - Unified Marketplace Catalog (physical + digital cross-reinforcing value)
 *
 * This demo shows how physical and digital tracks work in parallel,
 * each reinforcing the other instead of competing.
 */

import Database from 'better-sqlite3';
import { randomUUID } from 'crypto';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const dbPath = path.resolve(__dirname, '../arc-platform.db');

console.log('\n='.repeat(80));
console.log('DIGITAL TOKEN PRICING DEMO');
console.log('Dual-Track Value System: Physical Prints + Digital Tokens');
console.log('='.repeat(80));

// =============================================================================
// SETUP
// =============================================================================

const db = new Database(dbPath);
db.pragma('foreign_keys = ON');

// Create test master artwork if it doesn't exist
const masterId = 'master_demo_' + randomUUID();
db.prepare(`
  INSERT INTO masters (master_id, title, artist_name, capture_date)
  VALUES (?, ?, ?, ?)
`).run(masterId, 'Ethereal Dawn', 'Morgan Chen', '2024-01-15');

console.log('\n📸 Created Test Master Artwork:');
console.log(`   Title: Ethereal Dawn`);
console.log(`   Artist: Morgan Chen`);
console.log(`   Master ID: ${masterId}`);

// =============================================================================
// DIGITAL TOKEN TIER COGS
// =============================================================================

console.log('\n' + '='.repeat(80));
console.log('DIGITAL TOKEN TIER COGS');
console.log('='.repeat(80));

const digitalTiers = db.prepare(`
  SELECT
    tier_code,
    tier_name,
    blockchain_network,
    cost_multiplier,
    base_mint_cost_cents,
    metadata_storage_cents,
    archive_redundancy_cents,
    overhead_rate,
    ROUND((base_mint_cost_cents + metadata_storage_cents + archive_redundancy_cents) *
          (1 + overhead_rate) * cost_multiplier / 100.0, 2) as total_cogs_usd
  FROM digital_token_tiers
  ORDER BY cost_multiplier
`).all();

console.log('\n┌─────┬──────────────────┬─────────────┬────────┬────────┬─────────┬──────────┬─────────────┐');
console.log('│ Tier│ Name             │ Network     │ Mint   │ Storage│ Archive │ Overhead │ Total COGS  │');
console.log('├─────┼──────────────────┼─────────────┼────────┼────────┼─────────┼──────────┼─────────────┤');

digitalTiers.forEach(tier => {
  const mint = (tier.base_mint_cost_cents * tier.cost_multiplier / 100).toFixed(2);
  const storage = (tier.metadata_storage_cents * tier.cost_multiplier / 100).toFixed(2);
  const archive = (tier.archive_redundancy_cents * tier.cost_multiplier / 100).toFixed(2);
  const overhead = (tier.overhead_rate * 100).toFixed(0);

  console.log(
    `│ ${tier.tier_code.padEnd(4)}│` +
    ` ${tier.tier_name.padEnd(17)}│` +
    ` ${tier.blockchain_network.padEnd(12)}│` +
    ` $${mint.padStart(5)} │` +
    ` $${storage.padStart(5)} │` +
    ` $${archive.padStart(6)} │` +
    ` ${overhead.padStart(7)}% │` +
    ` $${String(tier.total_cogs_usd).padStart(10)} │`
  );
});

console.log('└─────┴──────────────────┴─────────────┴────────┴────────┴─────────┴──────────┴─────────────┘');

// =============================================================================
// PHYSICAL PRINT PRICING (For Comparison)
// =============================================================================

console.log('\n' + '='.repeat(80));
console.log('PHYSICAL PRINT PRICING (16×20, E2, C1-RAG)');
console.log('='.repeat(80));

// Calculate physical print pricing for 16×20, E2, C1-RAG
const physicalPricing = {
  OE: calculatePhysicalPricing('OE', 0),
  LE: calculatePhysicalPricing('LE', 100),
  ME: calculatePhysicalPricing('ME', 25)
};

console.log('\n┌─────────┬─────────┬─────────┬─────────┬──────────┬──────────┬──────────┬─────────┐');
console.log('│ Edition │ COGS    │ Network │ Gallery │ Scarcity │ Utility  │ Market   │ Utility │');
console.log('│         │         │ (2.5×)  │ (mult)  │ (mult)   │ (mult)   │ Price    │ Score   │');
console.log('├─────────┼─────────┼─────────┼─────────┼──────────┼──────────┼──────────┼─────────┤');

['OE', 'LE', 'ME'].forEach(edition => {
  const p = physicalPricing[edition];
  console.log(
    `│ ${edition.padEnd(8)}│` +
    ` $${p.cogs.toFixed(2).padStart(6)} │` +
    ` $${p.network.toFixed(2).padStart(6)} │` +
    ` ${String(p.galleryMult).padStart(5)}×  │` +
    ` ${String(p.scarcityMult).padStart(6)}×  │` +
    ` ${String(p.utilityMult).padStart(6)}×  │` +
    ` $${p.market.toFixed(2).padStart(7)} │` +
    ` ${String(p.utilityScore).padStart(3)}/100│`
  );
});

console.log('└─────────┴─────────┴─────────┴─────────┴──────────┴──────────┴──────────┴─────────┘');

// =============================================================================
// DIGITAL TOKEN PRICING (Parallel to Physical)
// =============================================================================

console.log('\n' + '='.repeat(80));
console.log('DIGITAL TOKEN PRICING (D2 Tier - Premium)');
console.log('='.repeat(80));

// Create digital token pricing for OE, LE, ME on D2 tier
const digitalPricing = {
  OE: createDigitalTokenPricing(masterId, 'OE', 'D2', null, 0),
  LE: createDigitalTokenPricing(masterId, 'LE', 'D2', 100, 0),
  ME: createDigitalTokenPricing(masterId, 'ME', 'D2', 25, 0)
};

console.log('\n┌─────────┬─────────┬─────────┬─────────┬──────────┬──────────┬──────────┬─────────┐');
console.log('│ Edition │ D-COGS  │ Network │ Gallery │ Scarcity │ Utility  │ Market   │ Utility │');
console.log('│         │         │ (2.5×)  │ (mult)  │ (mult)   │ (mult)   │ Price    │ Score   │');
console.log('├─────────┼─────────┼─────────┼─────────┼──────────┼──────────┼──────────┼─────────┤');

['OE', 'LE', 'ME'].forEach(edition => {
  const d = digitalPricing[edition];
  console.log(
    `│ ${edition.padEnd(8)}│` +
    ` $${d.cogs.toFixed(2).padStart(6)} │` +
    ` $${d.network.toFixed(2).padStart(6)} │` +
    ` ${String(d.galleryMult).padStart(5)}×  │` +
    ` ${String(d.scarcityMult).padStart(6)}×  │` +
    ` ${String(d.utilityMult).padStart(6)}×  │` +
    ` $${d.market.toFixed(2).padStart(7)} │` +
    ` ${String(d.utilityScore).padStart(3)}/100│`
  );
});

console.log('└─────────┴─────────┴─────────┴─────────┴──────────┴──────────┴──────────┴─────────┘');

// =============================================================================
// VALUE COMPARISON: PHYSICAL VS DIGITAL
// =============================================================================

console.log('\n' + '='.repeat(80));
console.log('VALUE COMPARISON: PHYSICAL vs DIGITAL');
console.log('='.repeat(80));

console.log('\n┌─────────┬──────────────┬──────────────┬──────────────────┬───────────────────┐');
console.log('│ Edition │ Physical     │ Digital      │ Digital/Physical │ Value Proposition │');
console.log('│         │ Market Price │ Market Price │ Ratio            │                   │');
console.log('├─────────┼──────────────┼──────────────┼──────────────────┼───────────────────┤');

['OE', 'LE', 'ME'].forEach(edition => {
  const p = physicalPricing[edition];
  const d = digitalPricing[edition];
  const ratio = ((d.market / p.market) * 100).toFixed(1);

  let proposition;
  if (edition === 'OE') {
    proposition = 'Low barrier entry';
  } else if (edition === 'LE') {
    proposition = 'Balanced value';
  } else {
    proposition = 'Premium utility';
  }

  console.log(
    `│ ${edition.padEnd(8)}│` +
    ` $${p.market.toFixed(2).padStart(11)} │` +
    ` $${d.market.toFixed(2).padStart(11)} │` +
    ` ${ratio.padStart(14)}%  │` +
    ` ${proposition.padEnd(18)}│`
  );
});

console.log('└─────────┴──────────────┴──────────────┴──────────────────┴───────────────────┘');

console.log('\n💡 Key Insights:');
console.log('   • Digital tokens priced relative to physical prints');
console.log('   • Same six-layer pricing model ensures consistency');
console.log('   • Utility entitlements shared across both tracks');
console.log('   • Digital COGS reflects blockchain + storage costs');
console.log('   • Cross-reinforcing value: physical validates digital, digital amplifies physical');

// =============================================================================
// UNIFIED MARKETPLACE CATALOG
// =============================================================================

console.log('\n' + '='.repeat(80));
console.log('UNIFIED MARKETPLACE CATALOG');
console.log('='.repeat(80));

const catalog = db.prepare(`
  SELECT
    m.title,
    m.artist_name,
    ec.edition_code,
    ec.edition_cap,
    ap.current_price_cents as physical_price,
    ap.units_sold as physical_sold,
    dtp.current_price_cents as digital_price,
    dtp.tokens_sold as digital_sold,
    ec.access_tier,
    ec.viewing_tier,
    ec.licensing_eligible,
    ec.utility_multiplier
  FROM masters m
  LEFT JOIN artwork_pricing ap ON m.master_id = ap.master_id
  LEFT JOIN digital_token_pricing dtp ON m.master_id = dtp.master_id
  LEFT JOIN edition_classes ec ON ap.edition_class_id = ec.edition_class_id
  WHERE m.master_id = ?
  ORDER BY ap.current_price_cents
`).all(masterId);

console.log('\n┌────────┬──────────┬─────────────┬─────────────┬──────────┬───────────┬──────────────┐');
console.log('│ Edition│ Ed. Cap  │ Physical    │ Digital     │ Access   │ Viewing   │ Licensing    │');
console.log('│        │          │ Price/Sold  │ Price/Sold  │          │           │              │');
console.log('├────────┼──────────┼─────────────┼─────────────┼──────────┼───────────┼──────────────┤');

catalog.forEach(item => {
  const cap = item.edition_cap ? String(item.edition_cap) : 'Unlimited';
  const physPrice = item.physical_price ? `$${(item.physical_price / 100).toFixed(2)}` : 'N/A';
  const physSold = item.physical_sold || 0;
  const digPrice = item.digital_price ? `$${(item.digital_price / 100).toFixed(2)}` : 'N/A';
  const digSold = item.digital_sold || 0;
  const license = item.licensing_eligible ? 'Yes' : 'No';

  console.log(
    `│ ${item.edition_code.padEnd(7)}│` +
    ` ${cap.padEnd(9)}│` +
    ` ${physPrice.padStart(7)}/${String(physSold).padStart(2)} │` +
    ` ${digPrice.padStart(7)}/${String(digSold).padStart(2)} │` +
    ` ${item.access_tier.padEnd(9)}│` +
    ` ${item.viewing_tier.padEnd(10)}│` +
    ` ${license.padEnd(13)}│`
  );
});

console.log('└────────┴──────────┴─────────────┴─────────────┴──────────┴───────────┴──────────────┘');

// =============================================================================
// SIMULATE SALES AND DEMAND ESCALATION
// =============================================================================

console.log('\n' + '='.repeat(80));
console.log('SIMULATING SALES: DIGITAL TOKEN DEMAND ESCALATION');
console.log('='.repeat(80));

const lePricingId = digitalPricing.LE.pricingId;

console.log('\n📈 Simulating 50 digital token sales (LE edition):\n');
console.log('Sales | New Price | Escalation | Reason');
console.log('------|-----------|------------|----------------------------------------');

const salesMilestones = [0, 10, 25, 50];
let previousPrice = digitalPricing.LE.market;

salesMilestones.forEach((salesCount, index) => {
  if (index === 0) {
    console.log(`  ${String(salesCount).padStart(3)} | $${previousPrice.toFixed(2).padStart(8)} |      0%    | Initial price`);
    return;
  }

  const salesToMake = salesCount - salesMilestones[index - 1];

  for (let i = 0; i < salesToMake; i++) {
    const tokenId = `token_${randomUUID()}`;
    recordDigitalSale(lePricingId, tokenId, salesCount + i);
  }

  const updatedPricing = db.prepare(`
    SELECT current_price_cents, demand_index
    FROM digital_token_pricing
    WHERE pricing_id = ?
  `).get(lePricingId);

  const newPrice = updatedPricing.current_price_cents / 100;
  const escalation = ((newPrice - previousPrice) / previousPrice * 100).toFixed(1);

  let reason;
  if (salesCount === 10) reason = 'Demand threshold: +5%';
  else if (salesCount === 25) reason = 'Demand threshold: +10%';
  else if (salesCount === 50) reason = 'Demand threshold: +20%';

  console.log(`  ${String(salesCount).padStart(3)} | $${newPrice.toFixed(2).padStart(8)} | +${escalation.padStart(5)}%  | ${reason}`);

  previousPrice = newPrice;
});

// =============================================================================
// REVENUE ANALYTICS
// =============================================================================

console.log('\n' + '='.repeat(80));
console.log('DIGITAL TOKEN REVENUE ANALYTICS');
console.log('='.repeat(80));

const revenueAnalytics = db.prepare(`
  SELECT
    ec.edition_code,
    dtp.tokens_sold,
    dtp.total_revenue_cents,
    dtp.artist_payout_cents,
    dtp.platform_fee_cents,
    dtp.gross_margin_cents,
    dtp.gross_margin_pct,
    dtp.current_price_cents
  FROM digital_token_pricing dtp
  JOIN edition_classes ec ON dtp.edition_class_id = ec.edition_class_id
  WHERE dtp.master_id = ?
  ORDER BY ec.edition_code
`).all(masterId);

console.log('\n┌─────────┬────────┬────────────┬──────────────┬──────────────┬──────────────┐');
console.log('│ Edition │ Tokens │ Revenue    │ Artist       │ Platform     │ Gross        │');
console.log('│         │ Sold   │            │ Payout (70%) │ Fee (30%)    │ Margin       │');
console.log('├─────────┼────────┼────────────┼──────────────┼──────────────┼──────────────┤');

revenueAnalytics.forEach(item => {
  const revenue = (item.total_revenue_cents / 100).toFixed(2);
  const artist = (item.artist_payout_cents / 100).toFixed(2);
  const platform = (item.platform_fee_cents / 100).toFixed(2);
  const margin = (item.gross_margin_cents / 100).toFixed(2);

  console.log(
    `│ ${item.edition_code.padEnd(8)}│` +
    ` ${String(item.tokens_sold).padStart(7)}│` +
    ` $${revenue.padStart(9)} │` +
    ` $${artist.padStart(11)} │` +
    ` $${platform.padStart(11)} │` +
    ` $${margin.padStart(11)} │`
  );
});

console.log('└─────────┴────────┴────────────┴──────────────┴──────────────┴──────────────┘');

// =============================================================================
// STRATEGIC SUMMARY
// =============================================================================

console.log('\n' + '='.repeat(80));
console.log('STRATEGIC SUMMARY: DUAL-TRACK VALUE SYSTEM');
console.log('='.repeat(80));

console.log('\n✅ Implementation Complete:');
console.log('   1. Digital Token Tiers (D1, D2, D3) with blockchain-specific costs');
console.log('   2. Six-Layer Pricing Model (mirroring physical prints)');
console.log('   3. Utility Entitlements (shared across physical + digital)');
console.log('   4. Demand Escalation (automatic price increases at sales thresholds)');
console.log('   5. Unified Marketplace Catalog (physical + digital inventory)');

console.log('\n🎯 Value Architecture:');
console.log('   • Physical Track: Material scarcity + tangible ownership + gallery presence');
console.log('   • Digital Track: Programmable utility + instant access + blockchain provenance');
console.log('   • Cross-Reinforcement: Physical validates digital, digital amplifies physical');
console.log('   • Unified Pricing: Same six-layer model ensures consistency and fairness');

console.log('\n💰 Revenue Model:');
console.log('   • 70% to artist (consistent across physical + digital)');
console.log('   • 30% platform fee (covers operations + network costs)');
console.log('   • Automatic demand escalation increases value over time');
console.log('   • Utility premiums reward deeper engagement (OE: 1.0×, LE: 1.1×, ME: 1.3×)');

console.log('\n🚀 Next Steps:');
console.log('   1. Deploy digital token minting infrastructure');
console.log('   2. Integrate with blockchain networks (Polygon, Ethereum L2, Ethereum)');
console.log('   3. Build digital gallery for token viewing and utility activation');
console.log('   4. Launch unified marketplace with physical + digital catalog');

console.log('\n' + '='.repeat(80));

// Cleanup
db.close();

// =============================================================================
// HELPER FUNCTIONS
// =============================================================================

function calculatePhysicalPricing(editionCode, editionCap) {
  // For 16×20, E2, C1-RAG
  const cogs = 11.19;
  const network = cogs * 2.5;

  const galleryMults = { OE: 3.0, LE: 4.0, ME: 6.0 };
  const galleryMult = galleryMults[editionCode];
  const gallery = network * galleryMult;

  const scarcityMult = 1.0; // No scarcity for initial pricing
  const scarcityAdjusted = gallery * scarcityMult;

  const utilityMults = { OE: 1.0, LE: 1.1, ME: 1.3 };
  const utilityMult = utilityMults[editionCode];
  const utilityAdjusted = scarcityAdjusted * utilityMult;

  const market = utilityAdjusted;

  const utilityScores = { OE: 15, LE: 55, ME: 100 };
  const utilityScore = utilityScores[editionCode];

  return {
    cogs,
    network,
    galleryMult,
    gallery,
    scarcityMult,
    scarcityAdjusted,
    utilityMult,
    utilityAdjusted,
    market,
    utilityScore
  };
}

function createDigitalTokenPricing(masterId, editionCode, tierCode, editionCap, tokensSold) {
  const editionClass = db.prepare(`
    SELECT edition_class_id, gallery_multiplier, utility_multiplier
    FROM edition_classes
    WHERE edition_code = ?
  `).get(editionCode);

  const tier = db.prepare(`
    SELECT
      tier_id,
      base_mint_cost_cents,
      metadata_storage_cents,
      archive_redundancy_cents,
      overhead_rate,
      cost_multiplier,
      network_markup
    FROM digital_token_tiers
    WHERE tier_code = ?
  `).get(tierCode);

  // Calculate Digital COGS
  const mintCost = Math.round(tier.base_mint_cost_cents * tier.cost_multiplier);
  const storageCost = Math.round(tier.metadata_storage_cents * tier.cost_multiplier);
  const archiveCost = Math.round(tier.archive_redundancy_cents * tier.cost_multiplier);
  const subtotal = mintCost + storageCost + archiveCost;
  const overheadCost = Math.round(subtotal * tier.overhead_rate);
  const totalCOGS = subtotal + overheadCost;

  // Six-layer pricing
  const network = Math.round(totalCOGS * tier.network_markup);
  const gallery = Math.round(network * editionClass.gallery_multiplier);
  const scarcityMult = 1.0; // No scarcity initially
  const scarcityAdjusted = Math.round(gallery * scarcityMult);
  const utilityAdjusted = Math.round(scarcityAdjusted * editionClass.utility_multiplier);
  const market = utilityAdjusted; // No demand escalation initially

  const utilityScores = { OE: 15, LE: 55, ME: 100 };

  // Insert into database
  const pricingId = `dtp_${randomUUID()}`;

  db.prepare(`
    INSERT INTO digital_token_pricing (
      pricing_id, master_id, edition_class_id, tier_id,
      mint_cost_cents, storage_cost_cents, archive_cost_cents,
      overhead_cost_cents, total_digital_cogs_cents,
      network_price_cents, gallery_multiplier, base_gallery_price_cents,
      scarcity_multiplier, scarcity_adjusted_price_cents,
      utility_multiplier, utility_depth_score, utility_adjusted_price_cents,
      current_price_cents, demand_index,
      edition_cap, tokens_sold
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    pricingId, masterId, editionClass.edition_class_id, tier.tier_id,
    mintCost, storageCost, archiveCost, overheadCost, totalCOGS,
    network, editionClass.gallery_multiplier, gallery,
    scarcityMult, scarcityAdjusted,
    editionClass.utility_multiplier, utilityScores[editionCode], utilityAdjusted,
    market, 0.0,
    editionCap, tokensSold
  );

  return {
    pricingId,
    cogs: totalCOGS / 100,
    network: network / 100,
    galleryMult: editionClass.gallery_multiplier,
    gallery: gallery / 100,
    scarcityMult,
    scarcityAdjusted: scarcityAdjusted / 100,
    utilityMult: editionClass.utility_multiplier,
    utilityAdjusted: utilityAdjusted / 100,
    market: market / 100,
    utilityScore: utilityScores[editionCode]
  };
}

function recordDigitalSale(pricingId, tokenId, tokenNumber) {
  const pricing = db.prepare(`
    SELECT current_price_cents, total_digital_cogs_cents, network_price_cents, tokens_sold
    FROM digital_token_pricing
    WHERE pricing_id = ?
  `).get(pricingId);

  const saleId = `dts_${randomUUID()}`;

  db.prepare(`
    INSERT INTO digital_token_sales (
      sale_id, pricing_id, token_id, token_number,
      sale_price_cents, digital_cogs_cents, network_price_cents,
      gross_revenue_cents, artist_payout_cents, platform_fee_cents,
      blockchain_network
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    saleId, pricingId, tokenId, tokenNumber,
    pricing.current_price_cents, pricing.total_digital_cogs_cents, pricing.network_price_cents,
    pricing.current_price_cents,
    Math.round(pricing.current_price_cents * 0.7),
    Math.round(pricing.current_price_cents * 0.3),
    'Ethereum L2'
  );

  // Update pricing with new sales count and demand escalation
  const newTokensSold = pricing.tokens_sold + 1;
  let demandIncrease = 0;

  if (newTokensSold >= 500) demandIncrease = 100;
  else if (newTokensSold >= 250) demandIncrease = 60;
  else if (newTokensSold >= 100) demandIncrease = 35;
  else if (newTokensSold >= 50) demandIncrease = 20;
  else if (newTokensSold >= 25) demandIncrease = 10;
  else if (newTokensSold >= 10) demandIncrease = 5;

  // Recalculate current price with demand escalation
  const utilityAdjustedPrice = db.prepare(`
    SELECT utility_adjusted_price_cents FROM digital_token_pricing WHERE pricing_id = ?
  `).get(pricingId).utility_adjusted_price_cents;

  const newCurrentPrice = Math.round(utilityAdjustedPrice * (1 + demandIncrease / 100));

  db.prepare(`
    UPDATE digital_token_pricing
    SET
      tokens_sold = ?,
      current_price_cents = ?,
      demand_index = ?,
      total_revenue_cents = total_revenue_cents + ?,
      artist_payout_cents = artist_payout_cents + ?,
      platform_fee_cents = platform_fee_cents + ?
    WHERE pricing_id = ?
  `).run(
    newTokensSold,
    newCurrentPrice,
    demandIncrease,
    pricing.current_price_cents,
    Math.round(pricing.current_price_cents * 0.7),
    Math.round(pricing.current_price_cents * 0.3),
    pricingId
  );
}
