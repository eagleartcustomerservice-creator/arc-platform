import type { CircuitBreakerService } from './circuitBreakerService.js';
import type { PositionLimitService } from './positionLimitService.js';

export interface PreTradeCheckResult {
  approved: boolean;
  rejections: string[];
}

export class PreTradeRiskCheck {
  private db: any;
  private logger: any;
  private circuitBreaker: CircuitBreakerService;
  private positionLimits: PositionLimitService;

  constructor(db: any, logger: any, circuitBreaker: CircuitBreakerService, positionLimits: PositionLimitService) {
    this.db = db;
    this.logger = logger || console;
    this.circuitBreaker = circuitBreaker;
    this.positionLimits = positionLimits;
  }

  validateOrder(order: {
    listingId: string;
    personId: string;
    orderType: 'buy' | 'sell';
    shares: number;
    pricePerShare: number;
    kycLevel?: string;
  }): PreTradeCheckResult {
    const rejections: string[] = [];

    // 1. Circuit breaker check
    if (this.circuitBreaker.isHalted(order.listingId)) {
      rejections.push('TRADING_HALTED: Circuit breaker is active for this listing');
    }

    // 2. Listing active check
    const listing = this.db.prepare(
      'SELECT status FROM fractional_listings WHERE listing_id = ?',
    ).get(order.listingId) as any;

    if (!listing) {
      rejections.push('LISTING_NOT_FOUND: Listing does not exist');
    } else if (listing.status !== 'active' && listing.status !== 'fully_funded') {
      rejections.push(`LISTING_NOT_ACTIVE: Listing status is ${listing.status}`);
    }

    // 3. Position limit check (buy orders only)
    if (order.orderType === 'buy') {
      const posCheck = this.positionLimits.checkPositionLimit(
        order.listingId, order.personId, order.shares, order.kycLevel ?? 'none',
      );
      if (!posCheck.allowed) {
        rejections.push(`POSITION_LIMIT: ${posCheck.reason}`);
      }
    }

    // 4. Seller has sufficient shares (sell orders)
    if (order.orderType === 'sell') {
      const held = this.db.prepare(
        'SELECT shares_owned FROM fractional_shareholders WHERE listing_id = ? AND person_id = ?',
      ).get(order.listingId, order.personId) as any;

      if (!held || held.shares_owned < order.shares) {
        rejections.push(`INSUFFICIENT_SHARES: Hold ${held?.shares_owned ?? 0}, trying to sell ${order.shares}`);
      }
    }

    // 5. Minimum order value
    const orderValue = order.shares * order.pricePerShare;
    const config = this.db.prepare(
      "SELECT config_value FROM platform_config WHERE config_key = 'min_order_value_usd'",
    ).get() as any;
    const minValue = config ? parseFloat(config.config_value) : 1.0;

    if (orderValue < minValue) {
      rejections.push(`MIN_ORDER_VALUE: Order value $${orderValue.toFixed(2)} below minimum $${minValue.toFixed(2)}`);
    }

    // 6. Negative/zero validation
    if (order.shares <= 0) rejections.push('INVALID_QUANTITY: Shares must be > 0');
    if (order.pricePerShare <= 0) rejections.push('INVALID_PRICE: Price must be > 0');

    if (rejections.length > 0) {
      this.logger.warn?.({ listing_id: order.listingId, person_id: order.personId, rejections }, 'Pre-trade risk check rejected');
    }

    return { approved: rejections.length === 0, rejections };
  }
}
