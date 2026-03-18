import Database from 'better-sqlite3';

/**
 * Business Metrics Service
 *
 * Tracks key business indicators and marketplace health:
 * - GMV (Gross Merchandise Value)
 * - Conversion rates
 * - Average Order Value (AOV)
 * - Artist earnings
 * - Platform revenue
 * - Marketplace health
 */

export interface BusinessMetrics {
  gmv: GMVMetrics;
  conversion: ConversionMetrics;
  revenue: RevenueMetrics;
  marketplace: MarketplaceMetrics;
  artists: ArtistMetrics;
  timestamp: string;
}

export interface GMVMetrics {
  today_usd: number;
  week_usd: number;
  month_usd: number;
  all_time_usd: number;
  orders_today: number;
  orders_week: number;
  orders_month: number;
}

export interface ConversionMetrics {
  cart_to_order_rate: number;
  listing_to_cart_rate: number;
  avg_order_value_usd: number;
  avg_items_per_order: number;
}

export interface RevenueMetrics {
  platform_fees_usd: number;
  artist_royalties_usd: number;
  fulfillment_costs_usd: number;
  stripe_fees_usd: number;
  net_revenue_usd: number;
}

export interface MarketplaceMetrics {
  active_listings: number;
  total_tokens_minted: number;
  tokens_listed_percent: number;
  avg_listing_price_usd: number;
  top_selling_tokens: Array<{
    token_id: string;
    title: string;
    sales_count: number;
    total_revenue_usd: number;
  }>;
}

export interface ArtistMetrics {
  active_artists: number;
  artists_with_sales: number;
  total_artists_paid_usd: number;
  avg_earnings_per_artist_usd: number;
  top_earning_artists: Array<{
    person_id: string;
    full_name: string;
    total_earnings_usd: number;
    sales_count: number;
  }>;
}

export class BusinessMetricsService {
  constructor(
    private db: Database.Database,
    private logger?: any,
  ) {
    this.logger = logger || console;
  }

  private readonly completedStatuses = ['settled', 'completed', 'confirmed', 'processing', 'shipped', 'delivered'];

  /**
   * Get all business metrics
   */
  getBusinessMetrics(): BusinessMetrics {
    return {
      gmv: this.getGMVMetrics(),
      conversion: this.getConversionMetrics(),
      revenue: this.getRevenueMetrics(),
      marketplace: this.getMarketplaceMetrics(),
      artists: this.getArtistMetrics(),
      timestamp: new Date().toISOString(),
    };
  }

  /**
   * Get GMV (Gross Merchandise Value) metrics
   */
  getGMVMetrics(): GMVMetrics {
    const statusParams = this.completedStatuses;
    const statusPlaceholders = statusParams.map(() => '?').join(', ');

    const today = this.db
      .prepare(
        `
      SELECT
        COUNT(*) as order_count,
        COALESCE(SUM(total_usd), 0) as gmv
      FROM marketplace_orders
      WHERE status IN (${statusPlaceholders})
        AND DATE(created_at) = DATE('now')
    `,
      )
      .get(...statusParams) as any;

    const week = this.db
      .prepare(
        `
      SELECT
        COUNT(*) as order_count,
        COALESCE(SUM(total_usd), 0) as gmv
      FROM marketplace_orders
      WHERE status IN (${statusPlaceholders})
        AND created_at >= DATE('now', '-7 days')
    `,
      )
      .get(...statusParams) as any;

    const month = this.db
      .prepare(
        `
      SELECT
        COUNT(*) as order_count,
        COALESCE(SUM(total_usd), 0) as gmv
      FROM marketplace_orders
      WHERE status IN (${statusPlaceholders})
        AND created_at >= DATE('now', '-30 days')
    `,
      )
      .get(...statusParams) as any;

    const allTime = this.db
      .prepare(
        `
      SELECT
        COALESCE(SUM(total_usd), 0) as gmv
      FROM marketplace_orders
      WHERE status IN (${statusPlaceholders})
    `,
      )
      .get(...statusParams) as any;

    return {
      today_usd: Number(today.gmv) || 0,
      week_usd: Number(week.gmv) || 0,
      month_usd: Number(month.gmv) || 0,
      all_time_usd: Number(allTime.gmv) || 0,
      orders_today: today.order_count || 0,
      orders_week: week.order_count || 0,
      orders_month: month.order_count || 0,
    };
  }

  /**
   * Get conversion metrics
   */
  getConversionMetrics(): ConversionMetrics {
    const statusParams = this.completedStatuses;
    const statusPlaceholders = statusParams.map(() => '?').join(', ');

    // Cart to order conversion
    const cartStats = this.db
      .prepare(
        `
      SELECT
        COUNT(DISTINCT CASE WHEN status != 'abandoned' THEN checkout_session_id END) as active_carts,
        COUNT(DISTINCT CASE WHEN status IN (${statusPlaceholders}) THEN checkout_session_id END) as completed_orders
      FROM marketplace_orders
      WHERE created_at >= DATE('now', '-30 days')
    `,
      )
      .get(...statusParams) as any;

    const cartToOrderRate =
      cartStats.active_carts > 0 ? (cartStats.completed_orders / cartStats.active_carts) * 100 : 0;

    // Average order value
    const aovStats = this.db
      .prepare(
        `
      SELECT
        AVG(total_usd) as avg_order_value,
        AVG(item_count) as avg_items_per_order
      FROM (
        SELECT
          order_id,
          total_usd,
          json_array_length(items_json) as item_count
        FROM marketplace_orders
        WHERE status IN (${statusPlaceholders})
          AND created_at >= DATE('now', '-30 days')
      )
    `,
      )
      .get(...statusParams) as any;

    // Listing to cart rate (approximate)
    const listingStats = this.db
      .prepare(
        `
      SELECT COUNT(*) as active_listings FROM token_listings WHERE status = 'active'
    `,
      )
      .get() as any;

    const listingToCartRate =
      listingStats.active_listings > 0 && cartStats.active_carts > 0
        ? (cartStats.active_carts / listingStats.active_listings) * 100
        : 0;

    return {
      cart_to_order_rate: Number(cartToOrderRate.toFixed(2)),
      listing_to_cart_rate: Number(listingToCartRate.toFixed(2)),
      avg_order_value_usd: Number((aovStats.avg_order_value || 0).toFixed(2)),
      avg_items_per_order: Number((aovStats.avg_items_per_order || 0).toFixed(2)),
    };
  }

  /**
   * Get revenue breakdown metrics
   */
  getRevenueMetrics(): RevenueMetrics {
    const statusParams = this.completedStatuses;
    const statusPlaceholders = statusParams.map(() => '?').join(', ');

    // Get revenue from order items (last 30 days)
    const revenueStats = this.db
      .prepare(
        `
      SELECT
        COALESCE(SUM(platform_fee_cents), 0) as platform_fees,
        COALESCE(SUM(artist_royalty_cents), 0) as artist_royalties
      FROM order_items oi
      JOIN marketplace_orders mo ON oi.order_id = mo.order_id
      WHERE mo.status IN (${statusPlaceholders})
        AND mo.created_at >= DATE('now', '-30 days')
    `,
      )
      .get(...statusParams) as any;

    // Estimate fulfillment costs (if tracked)
    const fulfillmentStats = this.db
      .prepare(
        `
      SELECT COALESCE(COUNT(*) * 5000, 0) as estimated_fulfillment
      FROM print_queue
      WHERE state IN ('printed', 'shipped', 'delivered')
        AND created_at >= DATE('now', '-30 days')
    `,
      )
      .get() as any;

    // Estimate Stripe fees (2.9% + 30¢)
    const gmvMonth = this.getGMVMetrics().month_usd;
    const stripeFees = gmvMonth * 0.029 + this.getGMVMetrics().orders_month * 0.3;

    const platformFees = (revenueStats.platform_fees || 0) / 100;
    const artistRoyalties = (revenueStats.artist_royalties || 0) / 100;
    const fulfillmentCosts = (fulfillmentStats.estimated_fulfillment || 0) / 100;

    return {
      platform_fees_usd: Number(platformFees.toFixed(2)),
      artist_royalties_usd: Number(artistRoyalties.toFixed(2)),
      fulfillment_costs_usd: Number(fulfillmentCosts.toFixed(2)),
      stripe_fees_usd: Number(stripeFees.toFixed(2)),
      net_revenue_usd: Number((platformFees - stripeFees - fulfillmentCosts).toFixed(2)),
    };
  }

  /**
   * Get marketplace health metrics
   */
  getMarketplaceMetrics(): MarketplaceMetrics {
    const statusParams = this.completedStatuses;
    const statusPlaceholders = statusParams.map(() => '?').join(', ');

    const listingStats = this.db
      .prepare(
        `
      SELECT COUNT(*) as active_listings
      FROM token_listings
      WHERE status = 'active'
    `,
      )
      .get() as any;

    const tokenStats = this.db
      .prepare(
        `
      SELECT
        COUNT(*) as total_tokens,
        COUNT(CASE WHEN token_id IN (
          SELECT token_id FROM token_listings WHERE status = 'active'
        ) THEN 1 END) as listed_tokens
      FROM tokens
    `,
      )
      .get() as any;

    const avgPriceStats = this.db
      .prepare(
        `
      SELECT AVG(price_usd) as avg_price
      FROM token_listings
      WHERE status = 'active' AND price_usd > 0
    `,
      )
      .get() as any;

    const topTokens = this.db
      .prepare(
        `
      SELECT
        t.token_id,
        ma.title,
        COUNT(DISTINCT oi.order_id) as sales_count,
        SUM(oi.price_cents) / 100.0 as total_revenue_usd
      FROM tokens t
      JOIN master_assets ma ON t.master_id = ma.master_id
      JOIN order_items oi ON t.token_id = oi.token_id
      JOIN marketplace_orders mo ON oi.order_id = mo.order_id
      WHERE mo.status IN (${statusPlaceholders})
        AND mo.created_at >= DATE('now', '-30 days')
      GROUP BY t.token_id, ma.title
      ORDER BY sales_count DESC
      LIMIT 10
    `,
      )
      .all(...statusParams) as any[];

    const tokensListedPercent =
      tokenStats.total_tokens > 0 ? (tokenStats.listed_tokens / tokenStats.total_tokens) * 100 : 0;

    return {
      active_listings: listingStats.active_listings || 0,
      total_tokens_minted: tokenStats.total_tokens || 0,
      tokens_listed_percent: Number(tokensListedPercent.toFixed(2)),
      avg_listing_price_usd: Number((avgPriceStats.avg_price || 0).toFixed(2)),
      top_selling_tokens: topTokens.map((t) => ({
        token_id: t.token_id,
        title: t.title,
        sales_count: t.sales_count,
        total_revenue_usd: Number(t.total_revenue_usd.toFixed(2)),
      })),
    };
  }

  /**
   * Get artist performance metrics
   */
  getArtistMetrics(): ArtistMetrics {
    const statusParams = this.completedStatuses;
    const statusPlaceholders = statusParams.map(() => '?').join(', ');

    const artistStats = this.db
      .prepare(
        `
      SELECT
        COUNT(DISTINCT p.person_id) as active_artists,
        COUNT(DISTINCT CASE
          WHEN EXISTS (
            SELECT 1 FROM order_items oi
            JOIN marketplace_orders mo ON oi.order_id = mo.order_id
            WHERE oi.artist_person_id = p.person_id
              AND mo.status IN (${statusPlaceholders})
          ) THEN p.person_id
        END) as artists_with_sales
      FROM people p
      WHERE p.identity_type = 'artist'
    `,
      )
      .get(...statusParams) as any;

    const earningsStats = this.db
      .prepare(
        `
      SELECT
        COALESCE(SUM(artist_royalty_cents), 0) / 100.0 as total_paid
      FROM order_items oi
      JOIN marketplace_orders mo ON oi.order_id = mo.order_id
      WHERE mo.status IN (${statusPlaceholders})
        AND oi.payout_status = 'paid'
    `,
      )
      .get(...statusParams) as any;

    const topArtists = this.db
      .prepare(
        `
      SELECT
        p.person_id,
        p.full_name,
        SUM(oi.artist_royalty_cents) / 100.0 as total_earnings_usd,
        COUNT(DISTINCT oi.order_id) as sales_count
      FROM people p
      JOIN order_items oi ON p.person_id = oi.artist_person_id
      JOIN marketplace_orders mo ON oi.order_id = mo.order_id
      WHERE mo.status IN (${statusPlaceholders})
        AND mo.created_at >= DATE('now', '-30 days')
      GROUP BY p.person_id, p.full_name
      ORDER BY total_earnings_usd DESC
      LIMIT 10
    `,
      )
      .all(...statusParams) as any[];

    const avgEarnings =
      artistStats.artists_with_sales > 0 ? earningsStats.total_paid / artistStats.artists_with_sales : 0;

    return {
      active_artists: artistStats.active_artists || 0,
      artists_with_sales: artistStats.artists_with_sales || 0,
      total_artists_paid_usd: Number((earningsStats.total_paid || 0).toFixed(2)),
      avg_earnings_per_artist_usd: Number(avgEarnings.toFixed(2)),
      top_earning_artists: topArtists.map((a) => ({
        person_id: a.person_id,
        full_name: a.full_name,
        total_earnings_usd: Number(a.total_earnings_usd.toFixed(2)),
        sales_count: a.sales_count,
      })),
    };
  }

  /**
   * Get metrics for a specific time period
   */
  getMetricsByPeriod(startDate: string, endDate: string): any {
    const statusParams = this.completedStatuses;
    const statusPlaceholders = statusParams.map(() => '?').join(', ');

    const gmv = this.db
      .prepare(
        `
      SELECT
        COUNT(*) as order_count,
        COALESCE(SUM(total_usd), 0) as gmv
      FROM marketplace_orders
      WHERE status IN (${statusPlaceholders})
        AND created_at >= ? AND created_at < ?
    `,
      )
      .get(...statusParams, startDate, endDate) as any;

    const revenue = this.db
      .prepare(
        `
      SELECT
        COALESCE(SUM(platform_fee_cents), 0) as platform_fees,
        COALESCE(SUM(artist_royalty_cents), 0) as artist_royalties
      FROM order_items oi
      JOIN marketplace_orders mo ON oi.order_id = mo.order_id
      WHERE mo.status IN (${statusPlaceholders})
        AND mo.created_at >= ? AND mo.created_at < ?
    `,
      )
      .get(...statusParams, startDate, endDate) as any;

    return {
      period: { start: startDate, end: endDate },
      orders: gmv.order_count || 0,
      gmv_usd: Number((gmv.gmv || 0).toFixed(2)),
      platform_fees_usd: Number(((revenue.platform_fees || 0) / 100).toFixed(2)),
      artist_royalties_usd: Number(((revenue.artist_royalties || 0) / 100).toFixed(2)),
    };
  }
}

export default BusinessMetricsService;
