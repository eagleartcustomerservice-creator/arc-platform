/**
 * Time-Based Utility Service
 *
 * Purpose: Manage temporal scarcity and time-based utility unlocks
 * Time replaces hype as the unlock mechanism.
 *
 * Core Principle:
 * - Reward continuous ownership duration
 * - No activity farming
 * - No arbitrary milestones
 * - Transfer resets time state
 *
 * Time States:
 * - T0 (0-3 months):    1.0× multiplier
 * - T1 (3-12 months):   1.1× multiplier
 * - T2 (12-36 months):  1.25× multiplier
 * - T3 (36+ months):    1.5× multiplier
 */

import Database from 'better-sqlite3';
import { randomUUID } from 'crypto';

// =============================================================================
// TYPES
// =============================================================================

interface TimeState {
  state_id: string;
  state_code: string;
  state_name: string;
  min_hold_days: number;
  max_hold_days: number | null;
  time_multiplier: number;
  display_order: number;
}

interface TimeUtilityUnlock {
  unlock_id: string;
  edition_class_id: string;
  time_state_id: string;
  unlock_name: string;
  unlock_description: string;
  unlock_category: string;
  grants_preview_access: boolean;
  grants_voting_weight: number;
  grants_licensing_eligibility: boolean;
  grants_governance_rights: boolean;
  grants_upgrade_path: boolean;
  grants_priority_drops: boolean;
  grants_derivative_approval: boolean;
  grants_stewardship_rights: boolean;
  requires_continuous_hold: boolean;
  revoked_on_transfer: boolean;
}

interface TokenHoldTracking {
  tracking_id: string;
  token_id: string;
  token_type: 'physical' | 'digital';
  master_id: string;
  edition_class_id: string;
  current_holder_id: string;
  wallet_address?: string;
  hold_start_date: string;
  total_hold_days: number;
  current_time_state_id: string;
  transfer_count: number;
  last_transfer_date?: string;
  time_multiplier: number;
  unlocked_utility_count: number;
  is_active: boolean;
}

interface CompositeValueIndex {
  demand_index: number;
  avg_hold_days: number;
  avg_time_multiplier: number;
  holder_retention_rate: number;
  composite_index: number;
  time_adjusted_price_cents: number;
}

// =============================================================================
// TIME-BASED UTILITY SERVICE
// =============================================================================

export default class TimeBasedUtilityService {
  private db: Database.Database;

  constructor(db: Database.Database) {
    this.db = db;
  }

  // ===========================================================================
  // TOKEN HOLD TRACKING
  // ===========================================================================

  /**
   * Start tracking hold duration for a new token
   */
  startHoldTracking(data: {
    token_id: string;
    token_type: 'physical' | 'digital';
    master_id: string;
    edition_class_id: string;
    holder_id: string;
    wallet_address?: string;
  }): string {
    const trackingId = `tht_${randomUUID()}`;
    const holdStartDate = new Date().toISOString();

    // Get initial time state (T0)
    const initialState = this.db
      .prepare(
        `
      SELECT state_id FROM time_states
      WHERE state_code = 'T0'
    `,
      )
      .get() as { state_id: string };

    this.db
      .prepare(
        `
      INSERT INTO token_hold_tracking (
        tracking_id,
        token_id,
        token_type,
        master_id,
        edition_class_id,
        current_holder_id,
        wallet_address,
        hold_start_date,
        total_hold_days,
        current_time_state_id,
        time_multiplier
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `,
      )
      .run(
        trackingId,
        data.token_id,
        data.token_type,
        data.master_id,
        data.edition_class_id,
        data.holder_id,
        data.wallet_address || null,
        holdStartDate,
        0,
        initialState.state_id,
        1.0,
      );

    // Grant T0 utilities
    this.grantTimeUtilities(trackingId, data.edition_class_id, initialState.state_id);

    return trackingId;
  }

  /**
   * Update hold duration and time state for a token
   * Called daily by cron job
   */
  updateHoldDuration(trackingId: string): void {
    const tracking = this.getHoldTracking(trackingId);
    if (!tracking) {
      throw new Error(`Hold tracking not found: ${trackingId}`);
    }

    // Calculate hold days
    const holdStartDate = new Date(tracking.hold_start_date);
    const now = new Date();
    const totalHoldDays = Math.floor((now.getTime() - holdStartDate.getTime()) / (1000 * 60 * 60 * 24));

    // Determine current time state based on hold days
    const timeState = this.db
      .prepare(
        `
      SELECT * FROM time_states
      WHERE min_hold_days <= ?
        AND (max_hold_days IS NULL OR max_hold_days >= ?)
      ORDER BY min_hold_days DESC
      LIMIT 1
    `,
      )
      .get(totalHoldDays, totalHoldDays) as TimeState | undefined;

    if (!timeState) {
      throw new Error(`No time state found for ${totalHoldDays} days`);
    }

    // Check if time state changed
    const stateChanged = tracking.current_time_state_id !== timeState.state_id;

    // Update tracking
    this.db
      .prepare(
        `
      UPDATE token_hold_tracking
      SET
        total_hold_days = ?,
        current_time_state_id = ?,
        time_multiplier = ?
      WHERE tracking_id = ?
    `,
      )
      .run(totalHoldDays, timeState.state_id, timeState.time_multiplier, trackingId);

    // If state advanced, grant new utilities
    if (stateChanged) {
      this.grantTimeUtilities(trackingId, tracking.edition_class_id, timeState.state_id);
    }
  }

  /**
   * Record token transfer and reset hold duration
   */
  recordTransfer(data: {
    tracking_id: string;
    from_holder_id: string;
    to_holder_id: string;
    from_wallet_address?: string;
    to_wallet_address?: string;
    transaction_hash?: string;
    blockchain_network?: string;
    transfer_price_cents?: number;
    is_sale: boolean;
  }): string {
    const tracking = this.getHoldTracking(data.tracking_id);
    if (!tracking) {
      throw new Error(`Hold tracking not found: ${data.tracking_id}`);
    }

    // Get current time state name
    const currentState = this.db
      .prepare(
        `
      SELECT state_code FROM time_states
      WHERE state_id = ?
    `,
      )
      .get(tracking.current_time_state_id) as { state_code: string };

    // Count utilities to be revoked
    const utilitiesToRevoke = this.db
      .prepare(
        `
      SELECT COUNT(*) as count
      FROM token_utility_state tus
      JOIN time_utility_unlocks tuu ON tus.unlock_id = tuu.unlock_id
      WHERE tus.tracking_id = ?
        AND tus.is_active = TRUE
        AND tuu.revoked_on_transfer = TRUE
    `,
      )
      .get(data.tracking_id) as { count: number };

    // Create transfer event
    const transferId = `tte_${randomUUID()}`;
    this.db
      .prepare(
        `
      INSERT INTO token_transfer_events (
        transfer_id,
        tracking_id,
        from_holder_id,
        to_holder_id,
        from_wallet_address,
        to_wallet_address,
        hold_days_at_transfer,
        time_state_at_transfer,
        utilities_revoked_count,
        transaction_hash,
        blockchain_network,
        transfer_price_cents,
        is_sale
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `,
      )
      .run(
        transferId,
        data.tracking_id,
        data.from_holder_id,
        data.to_holder_id,
        data.from_wallet_address || null,
        data.to_wallet_address || null,
        tracking.total_hold_days,
        currentState.state_code,
        utilitiesToRevoke.count,
        data.transaction_hash || null,
        data.blockchain_network || null,
        data.transfer_price_cents || null,
        data.is_sale ? 1 : 0,
      );

    // Revoke time-based utilities
    this.db
      .prepare(
        `
      UPDATE token_utility_state
      SET
        is_active = FALSE,
        revoked_at = datetime('now')
      WHERE tracking_id = ?
        AND is_active = TRUE
        AND unlock_id IN (
          SELECT unlock_id FROM time_utility_unlocks
          WHERE revoked_on_transfer = TRUE
        )
    `,
      )
      .run(data.tracking_id);

    // Reset hold duration and time state to T0
    const initialState = this.db
      .prepare(
        `
      SELECT state_id FROM time_states
      WHERE state_code = 'T0'
    `,
      )
      .get() as { state_id: string };

    const newHoldStartDate = new Date().toISOString();

    this.db
      .prepare(
        `
      UPDATE token_hold_tracking
      SET
        current_holder_id = ?,
        wallet_address = ?,
        hold_start_date = ?,
        total_hold_days = 0,
        current_time_state_id = ?,
        transfer_count = transfer_count + 1,
        last_transfer_date = datetime('now'),
        time_multiplier = 1.0
      WHERE tracking_id = ?
    `,
      )
      .run(
        data.to_holder_id,
        data.to_wallet_address || null,
        newHoldStartDate,
        initialState.state_id,
        data.tracking_id,
      );

    // Grant T0 utilities to new holder
    this.grantTimeUtilities(data.tracking_id, tracking.edition_class_id, initialState.state_id);

    return transferId;
  }

  /**
   * Grant time-based utilities for a specific time state
   */
  private grantTimeUtilities(trackingId: string, editionClassId: string, timeStateId: string): void {
    // Get all unlocks for this edition + time state
    const unlocks = this.db
      .prepare(
        `
      SELECT unlock_id FROM time_utility_unlocks
      WHERE edition_class_id = ? AND time_state_id = ?
    `,
      )
      .all(editionClassId, timeStateId) as { unlock_id: string }[];

    // Grant each unlock
    unlocks.forEach((unlock) => {
      const stateId = `tus_${randomUUID()}`;

      this.db
        .prepare(
          `
        INSERT INTO token_utility_state (
          state_id,
          tracking_id,
          unlock_id,
          is_active
        ) VALUES (?, ?, ?, TRUE)
      `,
        )
        .run(stateId, trackingId, unlock.unlock_id);
    });

    // Update unlocked utility count
    const count = this.db
      .prepare(
        `
      SELECT COUNT(*) as count
      FROM token_utility_state
      WHERE tracking_id = ? AND is_active = TRUE
    `,
      )
      .get(trackingId) as { count: number };

    this.db
      .prepare(
        `
      UPDATE token_hold_tracking
      SET unlocked_utility_count = ?
      WHERE tracking_id = ?
    `,
      )
      .run(count.count, trackingId);
  }

  // ===========================================================================
  // COMPOSITE VALUE INDEX (DEMAND × TIME)
  // ===========================================================================

  /**
   * Calculate composite value index for a pricing config
   * Combines market demand with holder conviction (time)
   */
  calculateCompositeIndex(
    pricingId: string,
    pricingType: 'physical' | 'digital',
    demandIndex: number,
    _unitsSold: number,
  ): CompositeValueIndex {
    // Get all active tokens for this pricing
    const holdStats = this.db
      .prepare(
        `
      SELECT
        AVG(tht.total_hold_days) as avg_hold_days,
        AVG(tht.time_multiplier) as avg_time_multiplier,
        COUNT(tht.tracking_id) as total_tokens,
        SUM(CASE WHEN tht.transfer_count = 0 THEN 1 ELSE 0 END) as original_holders
      FROM token_hold_tracking tht
      WHERE tht.is_active = TRUE
        AND tht.token_id IN (
          SELECT po.token_id
          FROM print_orders po
          WHERE po.order_id = ? AND ? = 'physical'
          UNION ALL
          SELECT dts.token_id
          FROM digital_token_sales dts
          WHERE dts.pricing_id = ? AND ? = 'digital'
        )
    `,
      )
      .get(pricingId, pricingType, pricingId, pricingType) as
      | {
          avg_hold_days: number;
          avg_time_multiplier: number;
          total_tokens: number;
          original_holders: number;
        }
      | undefined;

    const avgHoldDays = holdStats?.avg_hold_days || 0;
    const avgTimeMultiplier = holdStats?.avg_time_multiplier || 1.0;
    const holderRetentionRate =
      holdStats && holdStats.total_tokens > 0 ? holdStats.original_holders / holdStats.total_tokens : 0;

    // Composite index = demand × time
    const compositeIndex = demandIndex * avgTimeMultiplier;

    return {
      demand_index: demandIndex,
      avg_hold_days: avgHoldDays,
      avg_time_multiplier: avgTimeMultiplier,
      holder_retention_rate: holderRetentionRate,
      composite_index: compositeIndex,
      time_adjusted_price_cents: 0, // Calculated separately
    };
  }

  /**
   * Record composite value index snapshot
   */
  recordCompositeIndex(
    pricingId: string,
    pricingType: 'physical' | 'digital',
    index: CompositeValueIndex,
    timeAdjustedPriceCents: number,
  ): string {
    const indexId = `cvi_${randomUUID()}`;

    this.db
      .prepare(
        `
      INSERT INTO composite_value_index (
        index_id,
        pricing_id,
        pricing_type,
        demand_index,
        units_sold,
        avg_hold_days,
        avg_time_multiplier,
        holder_retention_rate,
        time_adjusted_price_cents
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `,
      )
      .run(
        indexId,
        pricingId,
        pricingType,
        index.demand_index,
        0, // unitsSold passed separately if needed
        index.avg_hold_days,
        index.avg_time_multiplier,
        index.holder_retention_rate,
        timeAdjustedPriceCents,
      );

    return indexId;
  }

  // ===========================================================================
  // QUERIES
  // ===========================================================================

  /**
   * Get hold tracking by tracking ID
   */
  getHoldTracking(trackingId: string): TokenHoldTracking | undefined {
    return this.db
      .prepare(
        `
      SELECT * FROM token_hold_tracking
      WHERE tracking_id = ?
    `,
      )
      .get(trackingId) as TokenHoldTracking | undefined;
  }

  /**
   * Get hold tracking by token ID
   */
  getHoldTrackingByToken(tokenId: string): TokenHoldTracking | undefined {
    return this.db
      .prepare(
        `
      SELECT * FROM token_hold_tracking
      WHERE token_id = ?
    `,
      )
      .get(tokenId) as TokenHoldTracking | undefined;
  }

  /**
   * Get all unlocked utilities for a token
   */
  getUnlockedUtilities(trackingId: string): TimeUtilityUnlock[] {
    return this.db
      .prepare(
        `
      SELECT tuu.*
      FROM token_utility_state tus
      JOIN time_utility_unlocks tuu ON tus.unlock_id = tuu.unlock_id
      WHERE tus.tracking_id = ?
        AND tus.is_active = TRUE
      ORDER BY tuu.unlock_category, tuu.unlock_name
    `,
      )
      .all(trackingId) as TimeUtilityUnlock[];
  }

  /**
   * Get token hold summary
   */
  getTokenHoldSummary(tokenId: string): any {
    return this.db
      .prepare(
        `
      SELECT * FROM v_token_hold_summary
      WHERE token_id = ?
    `,
      )
      .get(tokenId);
  }

  /**
   * Get token utility inventory
   */
  getTokenUtilityInventory(tokenId: string): any {
    return this.db
      .prepare(
        `
      SELECT * FROM v_token_utility_inventory
      WHERE token_id = ?
    `,
      )
      .get(tokenId);
  }

  /**
   * Get time state distribution
   */
  getTimeStateDistribution(): any[] {
    return this.db
      .prepare(
        `
      SELECT * FROM v_time_state_distribution
      ORDER BY edition_code, display_order
    `,
      )
      .all();
  }

  /**
   * Get all time states
   */
  getAllTimeStates(): TimeState[] {
    return this.db
      .prepare(
        `
      SELECT * FROM time_states
      ORDER BY display_order
    `,
      )
      .all() as TimeState[];
  }

  /**
   * Close database connection
   */
  close(): void {
    this.db.close();
  }
}
