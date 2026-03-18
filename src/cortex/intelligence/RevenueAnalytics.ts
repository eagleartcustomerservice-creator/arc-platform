/**
 * RevenueAnalytics — revenue forecasting and portfolio analytics
 * from real transaction, listing, and fractional ownership data.
 */

import type { Database } from 'better-sqlite3';

// ── Types ──

export interface RevenueForecast {
  artist_id: string;
  monthly_totals: Array<{ month: string; total_cents: number }>;
  forecast: Array<{ month: string; predicted_cents: number }>;
  trend: 'growing' | 'stable' | 'declining';
  confidence: number;
}

export interface PortfolioAnalysis {
  artist_id: string;
  total_assets: number;
  active_listings: number;
  active_licenses: number;
  fractional_listings: number;
  total_revenue_cents: number;
  recommendations: string[];
}

export interface DemandSignal {
  type: 'high_trade_volume' | 'license_interest';
  entity_id: string;
  signal_strength: number;
  detail: string;
}

export interface EditionLifecycle {
  master_id: string;
  total_editions: number;
  sold_editions: number;
  sell_through: number;
  avg_price_cents: number;
  recommendation: 'close_edition' | 'reduce_price' | 'increase_price' | 'maintain';
  reasoning: string;
}

// ── Safe query ──

function safeQuery<T>(db: Database, fn: () => T, fallback: T): T {
  try {
    return fn();
  } catch {
    return fallback;
  }
}

// ── Simple linear regression ──

function linearRegression(xs: number[], ys: number[]): { slope: number; intercept: number; r2: number } {
  const n = xs.length;
  if (n < 2) return { slope: 0, intercept: ys[0] ?? 0, r2: 0 };
  const sumX = xs.reduce((a, b) => a + b, 0);
  const sumY = ys.reduce((a, b) => a + b, 0);
  const sumXY = xs.reduce((a, x, i) => a + x * ys[i], 0);
  const sumX2 = xs.reduce((a, x) => a + x * x, 0);
  const denom = n * sumX2 - sumX * sumX;
  if (denom === 0) return { slope: 0, intercept: sumY / n, r2: 0 };
  const slope = (n * sumXY - sumX * sumY) / denom;
  const intercept = (sumY - slope * sumX) / n;
  const meanY = sumY / n;
  const ssTot = ys.reduce((a, y) => a + (y - meanY) ** 2, 0);
  const ssRes = ys.reduce((a, y, i) => a + (y - (slope * xs[i] + intercept)) ** 2, 0);
  const r2 = ssTot > 0 ? 1 - ssRes / ssTot : 0;
  return { slope, intercept, r2 };
}

// ── Analytics ──

export class RevenueAnalytics {
  private db: Database;

  constructor(db: Database) {
    this.db = db;
  }

  /**
   * Forecast revenue for an artist using linear regression on monthly totals.
   */
  forecastRevenue(artistId: string, months?: number): RevenueForecast {
    const forecastMonths = months ?? 3;
    return safeQuery(this.db, () => {
      const rows = this.db.prepare(`
        SELECT strftime('%Y-%m', recorded_at) AS month,
               SUM(gross_revenue_cents) AS total_cents
        FROM revenue_transactions
        WHERE artist_id = ?
        GROUP BY month
        ORDER BY month ASC
      `).all(artistId) as any[];

      if (rows.length === 0) {
        return {
          artist_id: artistId,
          monthly_totals: [],
          forecast: [],
          trend: 'stable' as const,
          confidence: 0,
        };
      }

      const xs = rows.map((_: any, i: number) => i);
      const ys = rows.map((r: any) => r.total_cents);
      const { slope, intercept, r2 } = linearRegression(xs, ys);

      const forecast: Array<{ month: string; predicted_cents: number }> = [];
      const lastMonth = rows[rows.length - 1].month;
      const [lastY, lastM] = lastMonth.split('-').map(Number);
      for (let i = 1; i <= forecastMonths; i++) {
        const m = lastM + i;
        const year = lastY + Math.floor((m - 1) / 12);
        const month = ((m - 1) % 12) + 1;
        const predicted = Math.max(0, Math.round(slope * (rows.length - 1 + i) + intercept));
        forecast.push({ month: `${year}-${String(month).padStart(2, '0')}`, predicted_cents: predicted });
      }

      let trend: 'growing' | 'stable' | 'declining' = 'stable';
      if (slope > 100) trend = 'growing';
      else if (slope < -100) trend = 'declining';

      return {
        artist_id: artistId,
        monthly_totals: rows.map((r: any) => ({ month: r.month, total_cents: r.total_cents })),
        forecast,
        trend,
        confidence: Math.round(Math.max(0, r2) * 100) / 100,
      };
    }, {
      artist_id: artistId, monthly_totals: [], forecast: [],
      trend: 'stable' as const, confidence: 0,
    });
  }

  /**
   * Analyze portfolio composition and generate recommendations.
   */
  analyzePortfolio(artistId: string): PortfolioAnalysis {
    return safeQuery(this.db, () => {
      const assetCount = (this.db.prepare(
        'SELECT COUNT(*) AS cnt FROM master_assets WHERE creator_person_id = ?',
      ).get(artistId) as any).cnt;

      const listingCount = safeQuery(this.db, () => (this.db.prepare(
        "SELECT COUNT(*) AS cnt FROM listings WHERE master_id IN (SELECT master_id FROM master_assets WHERE creator_person_id = ?) AND status = 'active'",
      ).get(artistId) as any).cnt, 0);

      const licenseCount = safeQuery(this.db, () => (this.db.prepare(
        "SELECT COUNT(*) AS cnt FROM license_agreements WHERE master_id IN (SELECT master_id FROM master_assets WHERE creator_person_id = ?) AND status = 'active'",
      ).get(artistId) as any).cnt, 0);

      const fractionalCount = safeQuery(this.db, () => (this.db.prepare(
        "SELECT COUNT(*) AS cnt FROM fractional_listings WHERE master_id IN (SELECT master_id FROM master_assets WHERE creator_person_id = ?) AND status IN ('active', 'fully_funded')",
      ).get(artistId) as any).cnt, 0);

      const revenueRow = safeQuery(this.db, () => this.db.prepare(
        'SELECT SUM(gross_revenue_cents) AS total FROM revenue_transactions WHERE artist_id = ?',
      ).get(artistId) as any, { total: 0 });

      const recommendations: string[] = [];
      const leveraged = listingCount + licenseCount + fractionalCount;
      if (assetCount > 0 && leveraged / assetCount < 0.5) {
        recommendations.push('Consider licensing or listing more assets');
      }
      if (licenseCount === 0 && assetCount > 0) {
        recommendations.push('Explore licensing opportunities');
      }
      if (fractionalCount === 0 && assetCount > 0) {
        recommendations.push('Explore fractional ownership for high-value pieces');
      }

      return {
        artist_id: artistId,
        total_assets: assetCount,
        active_listings: listingCount,
        active_licenses: licenseCount,
        fractional_listings: fractionalCount,
        total_revenue_cents: revenueRow?.total ?? 0,
        recommendations,
      };
    }, {
      artist_id: artistId, total_assets: 0, active_listings: 0,
      active_licenses: 0, fractional_listings: 0, total_revenue_cents: 0,
      recommendations: [],
    });
  }

  /**
   * Detect marketplace and licensing demand signals.
   */
  detectDemandSignals(limit?: number): DemandSignal[] {
    const n = limit ?? 20;
    const signals: DemandSignal[] = [];

    // High fractional trade volume (5+ trades in 30 days)
    safeQuery(this.db, () => {
      const cutoff = new Date(Date.now() - 30 * 86400000).toISOString();
      const rows = this.db.prepare(`
        SELECT t.listing_id, COUNT(*) AS trade_count
        FROM fractional_trades t
        WHERE t.traded_at >= ?
        GROUP BY t.listing_id
        HAVING trade_count >= 5
        ORDER BY trade_count DESC
        LIMIT ?
      `).all(cutoff, n) as any[];

      for (const r of rows) {
        signals.push({
          type: 'high_trade_volume',
          entity_id: r.listing_id,
          signal_strength: Math.min(1, r.trade_count / 20),
          detail: `${r.trade_count} trades in last 30 days`,
        });
      }
    }, undefined);

    // License interest (2+ new licenses in 90 days)
    safeQuery(this.db, () => {
      const cutoff = new Date(Date.now() - 90 * 86400000).toISOString();
      const rows = this.db.prepare(`
        SELECT l.master_id, COUNT(*) AS license_count
        FROM licensing_licenses l
        WHERE l.created_at >= ?
        GROUP BY l.master_id
        HAVING license_count >= 2
        ORDER BY license_count DESC
        LIMIT ?
      `).all(cutoff, n) as any[];

      for (const r of rows) {
        signals.push({
          type: 'license_interest',
          entity_id: r.master_id,
          signal_strength: Math.min(1, r.license_count / 10),
          detail: `${r.license_count} new licenses in last 90 days`,
        });
      }
    }, undefined);

    return signals.slice(0, n);
  }

  /**
   * Analyze edition lifecycle for a master asset.
   */
  analyzeEdition(masterId: string): EditionLifecycle | null {
    return safeQuery(this.db, () => {
      const listing = this.db.prepare(`
        SELECT listing_id, edition_total, price_cents
        FROM listings
        WHERE master_id = ?
        ORDER BY created_at DESC LIMIT 1
      `).get(masterId) as any;

      if (!listing) return null;

      const soldRow = this.db.prepare(`
        SELECT COUNT(*) AS cnt, AVG(total_cents) AS avg_price
        FROM orders
        WHERE listing_id = ? AND status = 'completed'
      `).get(listing.listing_id) as any;

      const totalEditions = listing.edition_total ?? 1;
      const soldEditions = soldRow?.cnt ?? 0;
      const sellThrough = totalEditions > 0 ? soldEditions / totalEditions : 0;
      const avgPrice = soldRow?.avg_price ?? listing.price_cents ?? 0;

      let recommendation: EditionLifecycle['recommendation'] = 'maintain';
      let reasoning = 'Edition performing within normal parameters';

      if (sellThrough > 0.9) {
        recommendation = 'close_edition';
        reasoning = 'Over 90% sell-through — consider closing edition';
      } else if (sellThrough < 0.3) {
        recommendation = 'reduce_price';
        reasoning = 'Under 30% sell-through — consider price reduction';
      }

      return {
        master_id: masterId,
        total_editions: totalEditions,
        sold_editions: soldEditions,
        sell_through: Math.round(sellThrough * 100) / 100,
        avg_price_cents: Math.round(avgPrice),
        recommendation,
        reasoning,
      };
    }, null);
  }

  /**
   * Platform-wide revenue summary for the last N days.
   */
  getPlatformSummary(days?: number): { total_revenue_cents: number; transaction_count: number; avg_transaction_cents: number; top_categories: Array<{ category: string; total_cents: number }> } {
    const d = days ?? 30;
    return safeQuery(this.db, () => {
      const cutoff = new Date(Date.now() - d * 86400000).toISOString();

      const summary = this.db.prepare(`
        SELECT SUM(gross_revenue_cents) AS total, COUNT(*) AS cnt
        FROM revenue_transactions WHERE recorded_at >= ?
      `).get(cutoff) as any;

      const cats = this.db.prepare(`
        SELECT category_code AS category, SUM(gross_revenue_cents) AS total_cents
        FROM revenue_transactions WHERE recorded_at >= ?
        GROUP BY category_code ORDER BY total_cents DESC LIMIT 5
      `).all(cutoff) as any[];

      const totalRev = summary?.total ?? 0;
      const txCount = summary?.cnt ?? 0;

      return {
        total_revenue_cents: totalRev,
        transaction_count: txCount,
        avg_transaction_cents: txCount > 0 ? Math.round(totalRev / txCount) : 0,
        top_categories: cats.map((c: any) => ({ category: c.category, total_cents: c.total_cents })),
      };
    }, { total_revenue_cents: 0, transaction_count: 0, avg_transaction_cents: 0, top_categories: [] });
  }
}
