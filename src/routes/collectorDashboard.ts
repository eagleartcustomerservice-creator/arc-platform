/**
 * Collector Dashboard Routes
 *
 * Aggregated portfolio analytics for authenticated marketplace collectors.
 * Shows investment breakdown, holdings performance, recent activity, and trends.
 */

import type { FastifyPluginAsync } from 'fastify';
import type { Database } from 'better-sqlite3';
import { sendOk } from '../utils/response.js';

/* ── Month helpers ─────────────────────────────────────── */

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function monthLabel(key: string): string {
  const m = parseInt(key.split('-')[1], 10);
  return MONTH_NAMES[m - 1] || key;
}

function buildEmptyMonths(): { month_key: string; month_label: string; total_spent_usd: number; transaction_count: number }[] {
  const now = new Date();
  const buckets: { month_key: string; month_label: string; total_spent_usd: number; transaction_count: number }[] = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    buckets.push({ month_key: key, month_label: monthLabel(key), total_spent_usd: 0, transaction_count: 0 });
  }
  return buckets;
}

/* ── Prepared SQL ──────────────────────────────────────── */

const SQL_TOKEN_SUMMARY = `
  SELECT COUNT(*) AS token_count,
         COALESCE(SUM(t.price_usd), 0) AS token_purchase_total_usd
  FROM tokens t
  WHERE t.owner_person_id = ? AND t.status IN ('minted','sold','locked')
`;

const SQL_TOKEN_HOLDINGS = `
  SELECT t.token_id, t.master_id, t.edition_type, t.edition_number,
         t.price_usd AS purchase_price_usd,
         ma.title AS asset_title,
         p.full_name AS artist_name,
         COALESCE(
           (SELECT ph.price_usd FROM token_price_history ph
            WHERE ph.token_id = t.token_id ORDER BY ph.recorded_at DESC LIMIT 1),
           t.price_usd
         ) AS current_value_usd
  FROM tokens t
  JOIN master_assets ma ON t.master_id = ma.master_id
  LEFT JOIN people p ON ma.creator_person_id = p.person_id
  WHERE t.owner_person_id = ? AND t.status IN ('minted','sold','locked')
  ORDER BY current_value_usd DESC NULLS LAST
  LIMIT 20
`;

const SQL_PRINT_SUMMARY = `
  SELECT COUNT(*) AS print_count,
         COALESCE(SUM(po.cost_usd), 0) AS print_total_usd
  FROM print_orders po
  WHERE po.requester_person_id = ? AND po.status NOT IN ('cancelled','failed')
`;

const SQL_FRACTIONAL_SUMMARY = `
  SELECT COUNT(*) AS position_count,
         COALESCE(SUM(fs.purchase_price_usd), 0) AS fractional_invested_usd,
         COALESCE(SUM(fs.unrealized_gain_usd), 0) AS fractional_unrealized_gain_usd,
         COALESCE(SUM(fs.total_dividends_received_usd), 0) AS fractional_dividends_usd
  FROM fractional_shareholders fs
  WHERE fs.person_id = ?
`;

const SQL_RECENT_ACTIVITY = `
  SELECT * FROM (
    SELECT tt.transfer_id AS activity_id,
           'token_purchase' AS activity_type,
           COALESCE(tt.sale_price_usd, 0) AS amount_usd,
           ma.title AS asset_title,
           tt.transferred_at AS activity_at
    FROM token_transfers tt
    JOIN tokens tk ON tt.token_id = tk.token_id
    JOIN master_assets ma ON tk.master_id = ma.master_id
    WHERE tt.to_person_id = ? AND tt.transfer_type IN ('sale','mint','claim')

    UNION ALL

    SELECT tt.transfer_id AS activity_id,
           'token_sale' AS activity_type,
           COALESCE(tt.sale_price_usd, 0) AS amount_usd,
           ma.title AS asset_title,
           tt.transferred_at AS activity_at
    FROM token_transfers tt
    JOIN tokens tk ON tt.token_id = tk.token_id
    JOIN master_assets ma ON tk.master_id = ma.master_id
    WHERE tt.from_person_id = ? AND tt.transfer_type = 'sale'

    UNION ALL

    SELECT sd.dividend_id AS activity_id,
           'dividend' AS activity_type,
           sd.dividend_amount_usd AS amount_usd,
           ma.title AS asset_title,
           sd.created_at AS activity_at
    FROM shareholder_dividends sd
    JOIN fractional_listings fl ON sd.listing_id = fl.listing_id
    JOIN master_assets ma ON fl.master_id = ma.master_id
    WHERE sd.person_id = ? AND sd.payment_status = 'completed'

    UNION ALL

    SELECT st.transaction_id AS activity_id,
           CASE st.transaction_type
             WHEN 'purchase' THEN 'share_purchase'
             WHEN 'sale' THEN 'share_sale'
             ELSE st.transaction_type
           END AS activity_type,
           st.total_amount_usd AS amount_usd,
           ma.title AS asset_title,
           st.transaction_at AS activity_at
    FROM share_transactions st
    JOIN master_assets ma ON st.master_id = ma.master_id
    WHERE st.to_person_id = ? OR st.from_person_id = ?
  ) combined
  ORDER BY activity_at DESC
  LIMIT 20
`;

const SQL_MONTHLY_TREND = `
  SELECT strftime('%Y-%m', tt.transferred_at) AS month_key,
         COALESCE(SUM(tt.sale_price_usd), 0) AS total_spent_usd,
         COUNT(*) AS transaction_count
  FROM token_transfers tt
  WHERE tt.to_person_id = ?
    AND tt.transfer_type IN ('sale','mint','claim')
    AND tt.transferred_at >= date('now', '-6 months')
  GROUP BY month_key
  ORDER BY month_key ASC
`;

/* ── Route Plugin ──────────────────────────────────────── */

const routes: FastifyPluginAsync = async (fastify) => {
  const db = (fastify as any).db as Database;

  const stmtTokenSummary = db.prepare(SQL_TOKEN_SUMMARY);
  const stmtTokenHoldings = db.prepare(SQL_TOKEN_HOLDINGS);
  const stmtPrintSummary = db.prepare(SQL_PRINT_SUMMARY);
  const stmtFractionalSummary = db.prepare(SQL_FRACTIONAL_SUMMARY);
  const stmtRecentActivity = db.prepare(SQL_RECENT_ACTIVITY);
  const stmtMonthlyTrend = db.prepare(SQL_MONTHLY_TREND);

  // GET /marketplace/collector/dashboard
  fastify.get('/marketplace/collector/dashboard', async (request, reply) => {
    const personId = request.actor!.actor_person_id;

    // Q1: Token holdings summary
    const tokenSummary = stmtTokenSummary.get(personId) as {
      token_count: number; token_purchase_total_usd: number;
    } | undefined;
    const tokenCount = tokenSummary?.token_count ?? 0;
    const tokenInvested = tokenSummary?.token_purchase_total_usd ?? 0;

    // Q2: Token holdings with current value
    const holdings = stmtTokenHoldings.all(personId) as Array<{
      token_id: string; master_id: string; edition_type: string;
      edition_number: number | null; purchase_price_usd: number | null;
      asset_title: string; artist_name: string | null;
      current_value_usd: number | null;
    }>;

    // Q3: Print orders summary
    const printSummary = stmtPrintSummary.get(personId) as {
      print_count: number; print_total_usd: number;
    } | undefined;
    const printCount = printSummary?.print_count ?? 0;
    const printInvested = printSummary?.print_total_usd ?? 0;

    // Q4: Fractional positions
    const fracSummary = stmtFractionalSummary.get(personId) as {
      position_count: number; fractional_invested_usd: number;
      fractional_unrealized_gain_usd: number; fractional_dividends_usd: number;
    } | undefined;
    const fracPositions = fracSummary?.position_count ?? 0;
    const fracInvested = fracSummary?.fractional_invested_usd ?? 0;
    const fracGain = fracSummary?.fractional_unrealized_gain_usd ?? 0;
    const fracDividends = fracSummary?.fractional_dividends_usd ?? 0;

    // Q5: Recent activity
    const activity = stmtRecentActivity.all(
      personId, personId, personId, personId, personId,
    ) as Array<{
      activity_id: string; activity_type: string;
      amount_usd: number; asset_title: string; activity_at: string;
    }>;

    // Q6: Monthly trend (fill empty months)
    const trendRows = stmtMonthlyTrend.all(personId) as Array<{
      month_key: string; total_spent_usd: number; transaction_count: number;
    }>;
    const trendMap = new Map(trendRows.map((r) => [r.month_key, r]));
    const monthlyTrend = buildEmptyMonths().map((bucket) => {
      const row = trendMap.get(bucket.month_key);
      return row
        ? { ...bucket, total_spent_usd: row.total_spent_usd, transaction_count: row.transaction_count }
        : bucket;
    });

    // ── Compute aggregates ────────────────────────────────
    const totalInvested = tokenInvested + printInvested + fracInvested;

    // Estimated value: sum current token values + fractional (invested + unrealized gain)
    const tokenEstimatedValue = holdings.reduce(
      (sum, h) => sum + (h.current_value_usd ?? h.purchase_price_usd ?? 0), 0,
    );
    // For tokens beyond top-20, approximate with their purchase price
    const remainingTokenValue = tokenCount > holdings.length
      ? tokenInvested - holdings.reduce((s, h) => s + (h.purchase_price_usd ?? 0), 0)
      : 0;
    const estimatedValue = tokenEstimatedValue + Math.max(0, remainingTokenValue) + printInvested + fracInvested + fracGain;

    const gainLoss = estimatedValue - totalInvested;
    const gainLossPct = totalInvested > 0 ? (gainLoss / totalInvested) * 100 : 0;

    const topHoldings = holdings.slice(0, 6).map((h) => ({
      token_id: h.token_id,
      asset_title: h.asset_title,
      artist_name: h.artist_name ?? 'Unknown',
      edition_type: h.edition_type,
      purchase_price_usd: h.purchase_price_usd ?? 0,
      current_value_usd: h.current_value_usd ?? 0,
      gain_loss_usd: (h.current_value_usd ?? 0) - (h.purchase_price_usd ?? 0),
    }));

    return sendOk(reply, {
      portfolio: {
        total_invested_usd: Math.round(totalInvested * 100) / 100,
        estimated_value_usd: Math.round(estimatedValue * 100) / 100,
        gain_loss_usd: Math.round(gainLoss * 100) / 100,
        gain_loss_pct: Math.round(gainLossPct * 100) / 100,
        holdings_count: tokenCount + fracPositions,
      },
      breakdown: {
        digital_tokens: { count: tokenCount, total_usd: Math.round(tokenInvested * 100) / 100 },
        physical_prints: { count: printCount, total_usd: Math.round(printInvested * 100) / 100 },
        fractional_shares: {
          count: fracPositions,
          total_usd: Math.round(fracInvested * 100) / 100,
          dividends_usd: Math.round(fracDividends * 100) / 100,
        },
      },
      top_holdings: topHoldings,
      recent_activity: activity,
      monthly_trend: monthlyTrend,
    });
  });
};

export default routes;
