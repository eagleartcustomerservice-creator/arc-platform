/**
 * Report History and Trend Analysis
 *
 * Manages historical simulation reports for trend comparison.
 *
 * Features:
 * - Store multiple report versions with timestamps
 * - Compare metrics across runs
 * - Calculate trends (growth, decline, stability)
 * - Identify anomalies
 *
 * Storage:
 * - Development: File-based in reports/simulation/history/
 * - Production: Database table or object storage
 */

import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync } from 'fs';
import { resolve } from 'path';

export interface SimulationReport {
  generated_at: string;
  orders: {
    total_orders: number;
    total_revenue: number;
    avg_order_value: number;
    by_status: Array<{ status: string; count: number }>;
  };
  revenue_by_artist: Array<{
    artist_name: string;
    tokens_sold: number;
    total_revenue: number;
    avg_sale_price: number;
  }>;
  top_artworks: Array<{
    title: string;
    artist_name: string;
    sales_count: number;
    total_revenue: number;
    avg_price: number;
  }>;
  customers: {
    total_customers: number;
    active_customers: number;
    conversion_rate: string;
    top_buyers: Array<{
      customer_name: string;
      order_count: number;
      total_spent: number;
    }>;
  };
  listings: {
    total_listings: number;
    active_listings: number;
    sold_listings: number;
    sell_through_rate: string;
    avg_listing_price: number;
  };
}

export interface TrendData {
  metric: string;
  current: number;
  previous: number;
  change: number;
  change_percent: number;
  direction: 'up' | 'down' | 'stable';
}

export interface HistoricalComparison {
  current_report: SimulationReport;
  previous_report: SimulationReport | null;
  trends: TrendData[];
  generated_at: string;
}

/**
 * Save current report to history
 */
export function saveReportToHistory(report: SimulationReport): void {
  try {
    const historyDir = resolve(process.cwd(), '../../reports/simulation/history');

    // Ensure history directory exists
    if (!existsSync(historyDir)) {
      mkdirSync(historyDir, { recursive: true });
    }

    // Generate filename with timestamp
    const timestamp = new Date(report.generated_at).toISOString().replace(/[:.]/g, '-');
    const filename = `report-${timestamp}.json`;
    const filepath = resolve(historyDir, filename);

    // Save report
    writeFileSync(filepath, JSON.stringify(report, null, 2), 'utf-8');

    console.log(`[ReportHistory] Saved report to ${filename}`);

    // Keep only last 10 reports
    pruneOldReports(historyDir, 10);
  } catch (error) {
    console.error('[ReportHistory] Failed to save report:', error);
  }
}

/**
 * Get all historical reports
 */
export function getReportHistory(): SimulationReport[] {
  try {
    const historyDir = resolve(process.cwd(), '../../reports/simulation/history');

    if (!existsSync(historyDir)) {
      return [];
    }

    const files = readdirSync(historyDir)
      .filter((f) => f.startsWith('report-') && f.endsWith('.json'))
      .sort()
      .reverse(); // Most recent first

    return files.map((file) => {
      const filepath = resolve(historyDir, file);
      const data = readFileSync(filepath, 'utf-8');
      return JSON.parse(data) as SimulationReport;
    });
  } catch (error) {
    console.error('[ReportHistory] Failed to read history:', error);
    return [];
  }
}

/**
 * Compare current report with previous report
 */
export function compareReports(current: SimulationReport): HistoricalComparison {
  const history = getReportHistory();
  const previous = history.length > 1 ? history[1] : null; // Skip current (index 0), get previous (index 1)

  const trends: TrendData[] = [];

  if (previous) {
    // Compare key metrics
    trends.push(calculateTrend('Total Orders', current.orders.total_orders, previous.orders.total_orders));
    trends.push(calculateTrend('Total Revenue', current.orders.total_revenue, previous.orders.total_revenue));
    trends.push(calculateTrend('Avg Order Value', current.orders.avg_order_value, previous.orders.avg_order_value));
    trends.push(calculateTrend('Active Customers', current.customers.active_customers, previous.customers.active_customers));
    trends.push(calculateTrend('Total Listings', current.listings.total_listings, previous.listings.total_listings));
  }

  return {
    current_report: current,
    previous_report: previous,
    trends,
    generated_at: new Date().toISOString(),
  };
}

/**
 * Calculate trend between two values
 */
function calculateTrend(metric: string, current: number, previous: number): TrendData {
  const change = current - previous;
  const changePercent = previous !== 0 ? (change / previous) * 100 : 0;

  let direction: 'up' | 'down' | 'stable' = 'stable';
  if (Math.abs(changePercent) > 5) {
    // Consider 5% threshold for "stable"
    direction = change > 0 ? 'up' : 'down';
  }

  return {
    metric,
    current,
    previous,
    change,
    change_percent: changePercent,
    direction,
  };
}

/**
 * Prune old reports, keeping only the most recent N
 */
function pruneOldReports(historyDir: string, keepCount: number): void {
  try {
    const files = readdirSync(historyDir)
      .filter((f) => f.startsWith('report-') && f.endsWith('.json'))
      .sort()
      .reverse(); // Most recent first

    // Delete files beyond keepCount
    files.slice(keepCount).forEach((file) => {
      const filepath = resolve(historyDir, file);
      try {
        const fs = require('fs');
        fs.unlinkSync(filepath);
        console.log(`[ReportHistory] Pruned old report: ${file}`);
      } catch (error) {
        console.error(`[ReportHistory] Failed to delete ${file}:`, error);
      }
    });
  } catch (error) {
    console.error('[ReportHistory] Failed to prune reports:', error);
  }
}

/**
 * Get trend summary
 */
export function getTrendSummary(trends: TrendData[]): {
  improving: number;
  declining: number;
  stable: number;
  highlights: string[];
} {
  const improving = trends.filter((t) => t.direction === 'up').length;
  const declining = trends.filter((t) => t.direction === 'down').length;
  const stable = trends.filter((t) => t.direction === 'stable').length;

  const highlights: string[] = [];

  // Find biggest changes
  const sorted = [...trends].sort((a, b) => Math.abs(b.change_percent) - Math.abs(a.change_percent));

  if (sorted.length > 0) {
    const top = sorted[0];
    const direction = top.direction === 'up' ? 'increased' : top.direction === 'down' ? 'decreased' : 'remained stable';
    highlights.push(`${top.metric} ${direction} by ${Math.abs(top.change_percent).toFixed(1)}%`);
  }

  return {
    improving,
    declining,
    stable,
    highlights,
  };
}
