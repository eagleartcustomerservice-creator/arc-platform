#!/usr/bin/env node
/**
 * Print COGS Calculator Example
 *
 * Demonstrates the print cost calculation system with realistic examples
 * across different print sizes, tiers, and paper types.
 */

import { migrate } from '../dist-app/db/migrate.js';
import PrintCOGSService from '../dist-app/services/printCOGS.js';

// Initialize database and service
const db = migrate();
const cogsService = new PrintCOGSService(db);

console.log('🖨️  ARC Print Network - COGS Calculator\n');
console.log('=' .repeat(80));

// Example 1: Calculate COGS for a specific print
console.log('\n📊 Example 1: Single Print COGS Calculation');
console.log('-'.repeat(80));

const example1 = cogsService.calculateCOGS('16x20', 'E2', 'C1-RAG', 1);

console.log(`\nConfiguration:`);
console.log(`  Size: ${example1.size_name} (${example1.width_inches}x${example1.height_inches})`);
console.log(`  Area: ${example1.area_sqft.toFixed(2)} sq ft`);
console.log(`  Tier: ${example1.tier_code} (Epson SureColor Pro)`);
console.log(`  Paper: ${example1.paper_code} (Canson Rag Photographique)`);
console.log(`  Quantity: ${example1.quantity}`);

console.log(`\nCost Breakdown (per unit):`);
console.log(`  Paper:    $${(example1.paper_cost_cents / 100).toFixed(2)}`);
console.log(`  Ink:      $${(example1.ink_cost_cents / 100).toFixed(2)}`);
console.log(`  Labor:    $${(example1.labor_cost_cents / 100).toFixed(2)}`);
console.log(`  Overhead: $${(example1.overhead_cost_cents / 100).toFixed(2)}`);
console.log(`  ───────────────`);
console.log(`  Total COGS: $${(example1.total_cogs_cents / 100).toFixed(2)}`);

console.log(`\nPricing Suggestions:`);
console.log(`  Wholesale: $${(example1.suggested_wholesale_cents / 100).toFixed(2)} (2.0x markup)`);
console.log(`  Retail:    $${(example1.suggested_retail_cents / 100).toFixed(2)} (2.5x markup)`);
console.log(`  Margin:    ${example1.margin_percent.toFixed(1)}%`);

// Example 2: Bulk order calculation
console.log('\n\n📦 Example 2: Bulk Order Calculation');
console.log('-'.repeat(80));

const example2 = cogsService.calculateCOGS('24x36', 'E3', 'C2-PLATINE', 25);

console.log(`\nConfiguration:`);
console.log(`  Size: ${example2.size_name} (Museum-grade)`);
console.log(`  Tier: ${example2.tier_code} (Epson Exhibition / Flagship)`);
console.log(`  Paper: ${example2.paper_code} (Canson Platine Fibre Rag)`);
console.log(`  Quantity: ${example2.quantity} prints`);

console.log(`\nPer-Unit Costs:`);
console.log(`  COGS per print: $${(example2.total_cogs_cents / 100).toFixed(2)}`);

console.log(`\nTotal Order:`);
console.log(`  Total Paper:    $${(example2.total_paper_cost_cents / 100).toFixed(2)}`);
console.log(`  Total Ink:      $${(example2.total_ink_cost_cents / 100).toFixed(2)}`);
console.log(`  Total Labor:    $${(example2.total_labor_cost_cents / 100).toFixed(2)}`);
console.log(`  Total Overhead: $${(example2.total_overhead_cost_cents / 100).toFixed(2)}`);
console.log(`  ────────────────────`);
console.log(`  Total COGS: $${(example2.total_cogs_all_units_cents / 100).toFixed(2)}`);

console.log(`\nRetail Pricing:`);
console.log(`  Price per print: $${(example2.suggested_retail_cents / 100).toFixed(2)}`);
console.log(`  Total retail value: $${(example2.suggested_retail_cents * example2.quantity / 100).toFixed(2)}`);

// Example 3: Pricing Matrix
console.log('\n\n📋 Example 3: Pricing Matrix (E2 Tier + C1 Paper)');
console.log('-'.repeat(80));

const matrix = cogsService.getPricingMatrix('E2', 'C1-RAG');

console.log(`\nSize        Area (sqft)   COGS     Wholesale  Retail   Margin`);
console.log('-'.repeat(80));

matrix.forEach(row => {
  console.log(
    `${row.size_name.padEnd(10)} ` +
    `${row.area_sqft.toFixed(2).padStart(5)} sqft  ` +
    `$${row.cogs_usd.toFixed(2).padStart(6)}  ` +
    `$${row.wholesale_usd.toFixed(2).padStart(7)}  ` +
    `$${row.retail_usd.toFixed(2).padStart(7)}  ` +
    `${row.margin_percent.toFixed(1)}%`
  );
});

// Example 4: Available Options
console.log('\n\n🎨 Example 4: Available Options');
console.log('-'.repeat(80));

const papers = cogsService.getAvailablePapers();
console.log(`\nAvailable Papers (${papers.length}):`);
papers.forEach(p => {
  console.log(`  ${p.paper_code}: ${p.paper_name} ($${(p.base_cost_per_sqft_cents / 100).toFixed(2)}/sqft)`);
});

const tiers = cogsService.getPrinterTiers();
console.log(`\nPrinter Tiers (${tiers.length}):`);
tiers.forEach(t => {
  console.log(`  ${t.tier_code}: ${t.printer_class} (${t.cost_multiplier}x multiplier)`);
});

const sizes = cogsService.getStandardSizes();
console.log(`\nStandard Sizes (${sizes.length}):`);
sizes.forEach(s => {
  console.log(`  ${s.size_name}: ${s.width_inches}x${s.height_inches}" (${s.area_sqft.toFixed(2)} sqft) - ${s.category}`);
});

// Example 5: Cost Comparison
console.log('\n\n💰 Example 5: Cost Comparison Across Tiers');
console.log('-'.repeat(80));
console.log(`\nSame print (16x20) on C1 paper across all tiers:\n`);

['E1', 'E2', 'E3'].forEach(tier => {
  const calc = cogsService.calculateCOGS('16x20', tier, 'C1-RAG', 1);
  console.log(`${tier} (${calc.tier_code}):`);
  console.log(`  COGS: $${(calc.total_cogs_cents / 100).toFixed(2)}`);
  console.log(`  Retail: $${(calc.suggested_retail_cents / 100).toFixed(2)}`);
  console.log(``);
});

console.log('\n' + '='.repeat(80));
console.log('✅ COGS Calculation Complete');
console.log('\nThese calculations provide the foundation for:');
console.log('  • Product catalog pricing');
console.log('  • Profitability analysis');
console.log('  • Volume discount structures');
console.log('  • Financial forecasting');
console.log('  • Margin optimization\n');
