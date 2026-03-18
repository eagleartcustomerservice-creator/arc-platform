#!/usr/bin/env node
/**
 * sim-report.mjs
 *
 * Generate comprehensive metrics report from simulation data.
 *
 * Outputs:
 * - JSON report (reports/simulation/latest.json)
 * - Markdown summary (reports/simulation/latest.md)
 *
 * Metrics include:
 * - Order statistics (count, avg value, completion rate)
 * - Revenue breakdown (total, per artist, per product)
 * - Customer conversion metrics
 * - Artwork performance
 *
 * Usage:
 *   npm run sim:report
 *   node scripts/sim-report.mjs
 *
 * Prerequisites:
 *   - Completed simulation (run sim:run first)
 */

import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkdirSync, writeFileSync } from 'node:fs';
import Database from 'better-sqlite3';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const rootDir = resolve(__dirname, '..');

console.log('📊 Generating simulation metrics report...\n');

const dbPath = resolve(rootDir, 'db', 'arc.sqlite');
const db = new Database(dbPath);

const reportsDir = resolve(rootDir, 'reports', 'simulation');
mkdirSync(reportsDir, { recursive: true });

// ────────────────────────────────────────────────────────────────
// Data collection
// ────────────────────────────────────────────────────────────────

function getOrderMetrics() {
  const orderStats = db.prepare(`
    SELECT
      COUNT(*) as total_orders,
      SUM(total_usd) as total_revenue,
      AVG(total_usd) as avg_order_value,
      MIN(total_usd) as min_order,
      MAX(total_usd) as max_order
    FROM marketplace_orders
  `).get();

  const statusBreakdown = db.prepare(`
    SELECT status, COUNT(*) as count
    FROM marketplace_orders
    GROUP BY status
    ORDER BY count DESC
  `).all();

  return {
    ...orderStats,
    by_status: statusBreakdown,
  };
}

function getRevenueByArtist() {
  return db.prepare(`
    SELECT
      p.full_name as artist_name,
      COUNT(DISTINCT t.token_id) as tokens_sold,
      SUM(tt.sale_price_usd) as total_revenue,
      AVG(tt.sale_price_usd) as avg_sale_price
    FROM token_transfers tt
    JOIN tokens t ON tt.token_id = t.token_id
    JOIN master_assets m ON t.master_id = m.master_id
    JOIN people p ON m.creator_person_id = p.person_id
    WHERE tt.transfer_type = 'sale'
    GROUP BY p.person_id, p.full_name
    ORDER BY total_revenue DESC
  `).all();
}

function getTopArtworks() {
  return db.prepare(`
    SELECT
      m.title,
      p.full_name as artist_name,
      COUNT(tt.transfer_id) as sales_count,
      SUM(tt.sale_price_usd) as total_revenue,
      AVG(tt.sale_price_usd) as avg_price
    FROM token_transfers tt
    JOIN tokens t ON tt.token_id = t.token_id
    JOIN master_assets m ON t.master_id = m.master_id
    JOIN people p ON m.creator_person_id = p.person_id
    WHERE tt.transfer_type = 'sale'
    GROUP BY m.master_id, m.title, p.full_name
    ORDER BY total_revenue DESC
    LIMIT 10
  `).all();
}

function getCustomerMetrics() {
  const totalCustomers = db.prepare(`
    SELECT COUNT(*) as count
    FROM people
    WHERE identity_type = 'collector'
  `).get();

  const activeCustomers = db.prepare(`
    SELECT COUNT(DISTINCT buyer_person_id) as count
    FROM marketplace_orders
  `).get();

  const topBuyers = db.prepare(`
    SELECT
      p.full_name as customer_name,
      COUNT(*) as order_count,
      SUM(mo.total_usd) as total_spent
    FROM marketplace_orders mo
    JOIN people p ON mo.buyer_person_id = p.person_id
    GROUP BY mo.buyer_person_id, p.full_name
    ORDER BY total_spent DESC
    LIMIT 5
  `).all();

  return {
    total_customers: totalCustomers.count,
    active_customers: activeCustomers.count,
    conversion_rate: ((activeCustomers.count / totalCustomers.count) * 100).toFixed(2) + '%',
    top_buyers: topBuyers,
  };
}

function getListingMetrics() {
  const listingStats = db.prepare(`
    SELECT
      COUNT(*) as total_listings,
      SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END) as active_listings,
      SUM(CASE WHEN status = 'sold' THEN 1 ELSE 0 END) as sold_listings,
      AVG(price_usd) as avg_listing_price
    FROM token_listings
  `).get();

  return {
    ...listingStats,
    sell_through_rate: ((listingStats.sold_listings / listingStats.total_listings) * 100).toFixed(2) + '%',
  };
}

function getPriceHistory() {
  return db.prepare(`
    SELECT
      event_type,
      COUNT(*) as event_count,
      AVG(price_usd) as avg_price,
      MIN(price_usd) as min_price,
      MAX(price_usd) as max_price
    FROM token_price_history
    GROUP BY event_type
    ORDER BY event_count DESC
  `).all();
}

// ────────────────────────────────────────────────────────────────
// Report generation
// ────────────────────────────────────────────────────────────────

const report = {
  generated_at: new Date().toISOString(),
  orders: getOrderMetrics(),
  revenue_by_artist: getRevenueByArtist(),
  top_artworks: getTopArtworks(),
  customers: getCustomerMetrics(),
  listings: getListingMetrics(),
  price_history: getPriceHistory(),
};

// Write JSON report
const jsonPath = resolve(reportsDir, 'latest.json');
writeFileSync(jsonPath, JSON.stringify(report, null, 2));
console.log(`✅ JSON report: ${jsonPath}`);

// Write Markdown summary
const mdPath = resolve(reportsDir, 'latest.md');
const markdown = `# ARC Platform Simulation Report

**Generated:** ${new Date(report.generated_at).toLocaleString()}

---

## 📦 Order Metrics

- **Total Orders:** ${report.orders.total_orders}
- **Total Revenue:** $${report.orders.total_revenue?.toFixed(2) || '0.00'}
- **Average Order Value:** $${report.orders.avg_order_value?.toFixed(2) || '0.00'}
- **Min/Max Order:** $${report.orders.min_order?.toFixed(2) || '0.00'} / $${report.orders.max_order?.toFixed(2) || '0.00'}

### Order Status Breakdown

${report.orders.by_status.map(s => `- **${s.status}:** ${s.count}`).join('\n')}

---

## 💰 Revenue by Artist

${report.revenue_by_artist.map((a, i) => `
${i + 1}. **${a.artist_name}**
   - Tokens Sold: ${a.tokens_sold}
   - Total Revenue: $${a.total_revenue.toFixed(2)}
   - Avg Sale Price: $${a.avg_sale_price.toFixed(2)}
`).join('\n')}

---

## 🎨 Top Performing Artworks

${report.top_artworks.map((a, i) => `
${i + 1}. **${a.title}** by ${a.artist_name}
   - Sales: ${a.sales_count}
   - Revenue: $${a.total_revenue.toFixed(2)}
   - Avg Price: $${a.avg_price.toFixed(2)}
`).join('\n')}

---

## 👥 Customer Metrics

- **Total Customers:** ${report.customers.total_customers}
- **Active Customers:** ${report.customers.active_customers}
- **Conversion Rate:** ${report.customers.conversion_rate}

### Top Buyers

${report.customers.top_buyers.map((c, i) => `
${i + 1}. **${c.customer_name}**
   - Orders: ${c.order_count}
   - Total Spent: $${c.total_spent.toFixed(2)}
`).join('\n')}

---

## 🏪 Marketplace Listings

- **Total Listings:** ${report.listings.total_listings}
- **Active Listings:** ${report.listings.active_listings}
- **Sold Listings:** ${report.listings.sold_listings}
- **Sell-Through Rate:** ${report.listings.sell_through_rate}
- **Avg Listing Price:** $${report.listings.avg_listing_price?.toFixed(2) || '0.00'}

---

## 📈 Price History Events

${report.price_history.map(p => `
- **${p.event_type}:** ${p.event_count} events
  - Avg: $${p.avg_price.toFixed(2)} | Min: $${p.min_price.toFixed(2)} | Max: $${p.max_price.toFixed(2)}
`).join('\n')}
`;

writeFileSync(mdPath, markdown);
console.log(`✅ Markdown report: ${mdPath}`);

// Print summary to console
console.log('\n' + '='.repeat(60));
console.log(markdown);
console.log('='.repeat(60) + '\n');

db.close();

console.log('📊 Report generation complete!\n');
console.log('View reports in the reports/simulation/ directory:');
console.log('  - latest.json (detailed data)');
console.log('  - latest.md (summary)\n');
