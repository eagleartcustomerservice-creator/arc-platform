import { EventEmitter, EventTypes } from './eventEmitter.js';

/**
 * Hub Event Bridge
 *
 * Domain-specific facade over EventEmitter. All new platform services
 * (exchange, licensing, community, creator, EFOS, trust) call these
 * typed helpers instead of constructing raw events. This ensures
 * consistent event_type, aggregate_type, and event_data shape flowing
 * into the domain_event spine — which feeds hub feed, atlas, reputation,
 * and discovery.
 */
export class HubEventBridge {
  private emitter: EventEmitter;

  constructor(db: any, logger?: any) {
    this.emitter = new EventEmitter(db, logger);
  }

  /* ── Exchange ─────────────────────────────────────────── */

  async emitOrderPlaced(data: {
    orderId: string;
    masterId: string;
    side: 'buy' | 'sell';
    orderType: string;
    quantity: number;
    priceUsd?: number;
    actorId: string;
  }): Promise<string> {
    return this.emitter.emit(
      EventTypes.EXCHANGE_ORDER_PLACED,
      'exchange_order',
      data.orderId,
      { master_id: data.masterId, side: data.side, order_type: data.orderType, quantity: data.quantity, price_usd: data.priceUsd },
      { actorId: data.actorId, actorType: 'person' },
    );
  }

  async emitOrderMatched(data: {
    tradeId: string;
    buyOrderId: string;
    sellOrderId: string;
    masterId: string;
    quantity: number;
    priceUsd: number;
    correlationId?: string;
  }): Promise<string> {
    return this.emitter.emit(
      EventTypes.EXCHANGE_ORDER_MATCHED,
      'exchange_trade',
      data.tradeId,
      { buy_order_id: data.buyOrderId, sell_order_id: data.sellOrderId, master_id: data.masterId, quantity: data.quantity, price_usd: data.priceUsd },
      { actorType: 'system', correlationId: data.correlationId },
    );
  }

  async emitTradeSettled(data: {
    tradeId: string;
    masterId: string;
    buyerId: string;
    sellerId: string;
    quantity: number;
    settlementUsd: number;
  }): Promise<string> {
    return this.emitter.emit(
      EventTypes.EXCHANGE_TRADE_SETTLED,
      'exchange_trade',
      data.tradeId,
      { master_id: data.masterId, buyer_id: data.buyerId, seller_id: data.sellerId, quantity: data.quantity, settlement_usd: data.settlementUsd },
      { actorType: 'system' },
    );
  }

  async emitHaltTriggered(data: {
    masterId: string;
    reason: string;
    priceMovePct: number;
    cooldownMinutes: number;
  }): Promise<string> {
    return this.emitter.emit(
      EventTypes.EXCHANGE_HALT_TRIGGERED,
      'exchange_instrument',
      data.masterId,
      { reason: data.reason, price_move_pct: data.priceMovePct, cooldown_minutes: data.cooldownMinutes },
      { actorType: 'system' },
    );
  }

  async emitSurveillanceAlert(data: {
    alertId: string;
    alertType: string;
    masterId: string;
    severity: string;
    details: Record<string, unknown>;
  }): Promise<string> {
    return this.emitter.emit(
      EventTypes.EXCHANGE_SURVEILLANCE_ALERT,
      'exchange_surveillance',
      data.alertId,
      { alert_type: data.alertType, master_id: data.masterId, severity: data.severity, ...data.details },
      { actorType: 'system' },
    );
  }

  /* ── Licensing ────────────────────────────────────────── */

  async emitLicensingDealCreated(data: {
    dealId: string;
    masterId: string;
    licensorId: string;
    licenseeId: string;
    dealType: string;
    termMonths: number;
  }): Promise<string> {
    return this.emitter.emit(
      EventTypes.LICENSING_DEAL_CREATED,
      'licensing_deal',
      data.dealId,
      { master_id: data.masterId, licensor_id: data.licensorId, licensee_id: data.licenseeId, deal_type: data.dealType, term_months: data.termMonths },
      { actorId: data.licensorId, actorType: 'person' },
    );
  }

  async emitLicensingDealSigned(data: {
    dealId: string;
    masterId: string;
    signedBy: string;
  }): Promise<string> {
    return this.emitter.emit(
      EventTypes.LICENSING_DEAL_SIGNED,
      'licensing_deal',
      data.dealId,
      { master_id: data.masterId },
      { actorId: data.signedBy, actorType: 'person' },
    );
  }

  async emitLicensingRoyaltyPaid(data: {
    paymentId: string;
    dealId: string;
    recipientId: string;
    amountUsd: number;
  }): Promise<string> {
    return this.emitter.emit(
      EventTypes.LICENSING_ROYALTY_PAID,
      'licensing_payment',
      data.paymentId,
      { deal_id: data.dealId, recipient_id: data.recipientId, amount_usd: data.amountUsd },
      { actorType: 'system' },
    );
  }

  async emitLicensingViolation(data: {
    violationId: string;
    dealId: string;
    masterId: string;
    violationType: string;
    detectedBy: string;
  }): Promise<string> {
    return this.emitter.emit(
      EventTypes.LICENSING_VIOLATION_DETECTED,
      'licensing_violation',
      data.violationId,
      { deal_id: data.dealId, master_id: data.masterId, violation_type: data.violationType },
      { actorId: data.detectedBy, actorType: 'system' },
    );
  }

  /* ── Community ────────────────────────────────────────── */

  async emitPostCreated(data: {
    postId: string;
    authorId: string;
    postType: string;
    title?: string;
  }): Promise<string> {
    return this.emitter.emit(
      EventTypes.COMMUNITY_POST_CREATED,
      'community_post',
      data.postId,
      { post_type: data.postType, title: data.title },
      { actorId: data.authorId, actorType: 'person' },
    );
  }

  async emitReactionAdded(data: {
    targetId: string;
    targetType: string;
    reactionType: string;
    actorId: string;
  }): Promise<string> {
    return this.emitter.emit(
      EventTypes.COMMUNITY_REACTION_ADDED,
      data.targetType,
      data.targetId,
      { reaction_type: data.reactionType },
      { actorId: data.actorId, actorType: 'person' },
    );
  }

  async emitFollowCreated(data: {
    followerId: string;
    followeeId: string;
  }): Promise<string> {
    return this.emitter.emit(
      EventTypes.COMMUNITY_FOLLOW_CREATED,
      'person',
      data.followeeId,
      { follower_id: data.followerId },
      { actorId: data.followerId, actorType: 'person' },
    );
  }

  async emitBadgeEarned(data: {
    personId: string;
    badgeSlug: string;
    badgeName: string;
  }): Promise<string> {
    return this.emitter.emit(
      EventTypes.COMMUNITY_BADGE_EARNED,
      'person',
      data.personId,
      { badge_slug: data.badgeSlug, badge_name: data.badgeName },
      { actorId: data.personId, actorType: 'person' },
    );
  }

  async emitGalleryPublished(data: {
    galleryId: string;
    curatorId: string;
    title: string;
    assetCount: number;
  }): Promise<string> {
    return this.emitter.emit(
      EventTypes.COMMUNITY_GALLERY_PUBLISHED,
      'community_gallery',
      data.galleryId,
      { title: data.title, asset_count: data.assetCount },
      { actorId: data.curatorId, actorType: 'person' },
    );
  }

  /* ── Creator ──────────────────────────────────────────── */

  async emitWorkPublished(data: {
    masterId: string;
    creatorId: string;
    title: string;
    medium?: string;
  }): Promise<string> {
    return this.emitter.emit(
      EventTypes.CREATOR_WORK_PUBLISHED,
      'master_asset',
      data.masterId,
      { title: data.title, medium: data.medium },
      { actorId: data.creatorId, actorType: 'person' },
    );
  }

  async emitCreatorVerified(data: {
    personId: string;
    verificationType: string;
  }): Promise<string> {
    return this.emitter.emit(
      EventTypes.CREATOR_VERIFICATION_COMPLETED,
      'person',
      data.personId,
      { verification_type: data.verificationType },
      { actorId: data.personId, actorType: 'person' },
    );
  }

  async emitCreatorPayout(data: {
    payoutId: string;
    creatorId: string;
    amountUsd: number;
    source: string;
  }): Promise<string> {
    return this.emitter.emit(
      EventTypes.CREATOR_PAYOUT_INITIATED,
      'creator_payout',
      data.payoutId,
      { amount_usd: data.amountUsd, source: data.source },
      { actorId: data.creatorId, actorType: 'person' },
    );
  }

  /* ── EFOS / Sublimation ───────────────────────────────── */

  async emitEfosJobSubmitted(data: {
    jobId: string;
    masterId: string;
    submittedBy: string;
    substrate: string;
  }): Promise<string> {
    return this.emitter.emit(
      EventTypes.EFOS_JOB_SUBMITTED,
      'efos_job',
      data.jobId,
      { master_id: data.masterId, substrate: data.substrate },
      { actorId: data.submittedBy, actorType: 'person' },
    );
  }

  async emitEfosCalibration(data: {
    jobId: string;
    passed: boolean;
    deltaE: number;
    profileId?: string;
  }): Promise<string> {
    const eventType = data.passed ? EventTypes.EFOS_CALIBRATION_PASSED : EventTypes.EFOS_CALIBRATION_FAILED;
    return this.emitter.emit(
      eventType,
      'efos_job',
      data.jobId,
      { delta_e: data.deltaE, profile_id: data.profileId },
      { actorType: 'system' },
    );
  }

  async emitSublimationCompleted(data: {
    jobId: string;
    masterId: string;
    nodeId: string;
    durationSeconds: number;
  }): Promise<string> {
    return this.emitter.emit(
      EventTypes.EFOS_SUBLIMATION_COMPLETED,
      'efos_job',
      data.jobId,
      { master_id: data.masterId, node_id: data.nodeId, duration_seconds: data.durationSeconds },
      { actorType: 'system' },
    );
  }

  async emitWatermarkApplied(data: {
    masterId: string;
    watermarkId: string;
    method: string;
  }): Promise<string> {
    return this.emitter.emit(
      EventTypes.EFOS_WATERMARK_APPLIED,
      'master_asset',
      data.masterId,
      { watermark_id: data.watermarkId, method: data.method },
      { actorType: 'system' },
    );
  }

  /* ── Trust / Moderation ───────────────────────────────── */

  async emitTrustScanCompleted(data: {
    scanId: string;
    masterId: string;
    result: 'approved' | 'blocked' | 'review';
    scanType: string;
    confidence: number;
  }): Promise<string> {
    const eventType = data.result === 'blocked'
      ? EventTypes.TRUST_SCAN_BLOCKED
      : data.result === 'approved'
        ? EventTypes.TRUST_SCAN_APPROVED
        : EventTypes.TRUST_SCAN_COMPLETED;
    return this.emitter.emit(
      eventType,
      'trust_scan',
      data.scanId,
      { master_id: data.masterId, scan_type: data.scanType, result: data.result, confidence: data.confidence },
      { actorType: 'system' },
    );
  }

  async emitRiskScored(data: {
    masterId: string;
    riskScore: number;
    riskLevel: string;
    factors: Record<string, unknown>;
  }): Promise<string> {
    return this.emitter.emit(
      EventTypes.TRUST_RISK_SCORED,
      'master_asset',
      data.masterId,
      { risk_score: data.riskScore, risk_level: data.riskLevel, factors: data.factors },
      { actorType: 'system' },
    );
  }

  async emitCertificateIssued(data: {
    certificateId: string;
    masterId: string;
    artistId: string;
    certificateType: string;
  }): Promise<string> {
    return this.emitter.emit(
      EventTypes.TRUST_CERTIFICATE_ISSUED,
      'trust_certificate',
      data.certificateId,
      { master_id: data.masterId, certificate_type: data.certificateType },
      { actorId: data.artistId, actorType: 'person' },
    );
  }

  async emitArtworkRegistered(data: {
    registrationId: string;
    masterId: string;
    artistId: string;
    registryType: string;
  }): Promise<string> {
    return this.emitter.emit(
      EventTypes.TRUST_ARTWORK_REGISTERED,
      'trust_registration',
      data.registrationId,
      { master_id: data.masterId, registry_type: data.registryType },
      { actorId: data.artistId, actorType: 'person' },
    );
  }

  async emitProvenanceLogged(data: {
    masterId: string;
    action: string;
    actorId?: string;
    details: Record<string, unknown>;
  }): Promise<string> {
    return this.emitter.emit(
      EventTypes.TRUST_PROVENANCE_LOGGED,
      'master_asset',
      data.masterId,
      { action: data.action, ...data.details },
      { actorId: data.actorId, actorType: data.actorId ? 'person' : 'system' },
    );
  }

  /* ── Orders / Print ────────────────────────────────────── */

  async emitOrderCreated(data: {
    orderId: string;
    buyerId: string;
    totalUsd: number;
    itemCount: number;
  }): Promise<string> {
    return this.emitter.emit(
      EventTypes.ORDER_CREATED,
      'order',
      data.orderId,
      { total_usd: data.totalUsd, item_count: data.itemCount },
      { actorId: data.buyerId, actorType: 'person' },
    );
  }

  async emitOrderPaid(data: {
    orderId: string;
    buyerId: string;
    amountUsd: number;
    method: string;
  }): Promise<string> {
    return this.emitter.emit(
      EventTypes.ORDER_PAID,
      'order',
      data.orderId,
      { amount_usd: data.amountUsd, method: data.method },
      { actorId: data.buyerId, actorType: 'person' },
    );
  }

  async emitPrintOrderCreated(data: {
    orderId: string;
    masterId: string;
    submittedBy: string;
    quantity: number;
  }): Promise<string> {
    return this.emitter.emit(
      EventTypes.PRINT_ORDER_CREATED,
      'print_order',
      data.orderId,
      { master_id: data.masterId, quantity: data.quantity },
      { actorId: data.submittedBy, actorType: 'person' },
    );
  }

  /* ── Tokens ───────────────────────────────────────────── */

  async emitTokenMinted(data: {
    tokenId: string;
    masterId: string;
    ownerId: string;
    editionType: string;
  }): Promise<string> {
    return this.emitter.emit(
      EventTypes.TOKEN_MINTED,
      'token',
      data.tokenId,
      { master_id: data.masterId, edition_type: data.editionType },
      { actorId: data.ownerId, actorType: 'person' },
    );
  }

  async emitTokenListed(data: {
    tokenId: string;
    masterId: string;
    sellerId: string;
    priceUsd: number;
  }): Promise<string> {
    return this.emitter.emit(
      EventTypes.TOKEN_LISTED,
      'token',
      data.tokenId,
      { master_id: data.masterId, price_usd: data.priceUsd },
      { actorId: data.sellerId, actorType: 'person' },
    );
  }

  async emitTokenSold(data: {
    tokenId: string;
    masterId: string;
    buyerId: string;
    sellerId: string;
    priceUsd: number;
  }): Promise<string> {
    return this.emitter.emit(
      EventTypes.TOKEN_SOLD,
      'token',
      data.tokenId,
      { master_id: data.masterId, buyer_id: data.buyerId, seller_id: data.sellerId, price_usd: data.priceUsd },
      { actorType: 'system' },
    );
  }

  /* ── Marketplace ──────────────────────────────────────── */

  async emitCartCheckout(data: {
    orderId: string;
    buyerId: string;
    itemCount: number;
    totalUsd: number;
  }): Promise<string> {
    return this.emitter.emit(
      EventTypes.MARKETPLACE_CART_CHECKOUT,
      'marketplace_order',
      data.orderId,
      { item_count: data.itemCount, total_usd: data.totalUsd },
      { actorId: data.buyerId, actorType: 'person' },
    );
  }

  async emitListingCreated(data: {
    listingId: string;
    masterId: string;
    sellerId: string;
    priceUsd: number;
  }): Promise<string> {
    return this.emitter.emit(
      EventTypes.MARKETPLACE_LISTING_CREATED,
      'marketplace_listing',
      data.listingId,
      { master_id: data.masterId, price_usd: data.priceUsd },
      { actorId: data.sellerId, actorType: 'person' },
    );
  }

  /* ── Payments ─────────────────────────────────────────── */

  async emitPaymentReceived(data: {
    transactionId: string;
    orderId: string;
    payerId: string;
    amountUsd: number;
    method: string;
  }): Promise<string> {
    return this.emitter.emit(
      EventTypes.FINANCIAL_PAYMENT_RECEIVED,
      'financial_transaction',
      data.transactionId,
      { order_id: data.orderId, amount_usd: data.amountUsd, method: data.method },
      { actorId: data.payerId, actorType: 'person' },
    );
  }

  /* ── Admin Actions ────────────────────────────────────── */

  async emitAdminAction(data: {
    actionId: string;
    actionType: string;
    entityType: string;
    entityId: string;
    adminId: string;
    details?: Record<string, unknown>;
  }): Promise<string> {
    return this.emitter.emit(
      EventTypes.ADMIN_ACTION,
      data.entityType,
      data.entityId,
      { action_type: data.actionType, action_id: data.actionId, ...data.details },
      { actorId: data.adminId, actorType: 'person' },
    );
  }

  /* ── Generic / Raw ────────────────────────────────────── */

  /**
   * Emit a raw event for domains not covered by typed helpers.
   * Prefer typed helpers above when available.
   */
  async emitRaw(
    eventType: string,
    aggregateType: string,
    aggregateId: string,
    eventData: Record<string, any>,
    options?: { actorId?: string; actorType?: 'person' | 'system' | 'integration'; correlationId?: string; causationId?: string },
  ): Promise<string> {
    return this.emitter.emit(eventType, aggregateType, aggregateId, eventData, options);
  }

  /* ── Query Passthrough ────────────────────────────────── */

  getRecentEvents(limit?: number) {
    return this.emitter.getRecentEvents(limit);
  }

  getEventCounts(startDate?: Date, endDate?: Date) {
    return this.emitter.getEventCounts(startDate, endDate);
  }
}

export default HubEventBridge;
