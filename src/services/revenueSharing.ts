/**
 * Revenue Sharing Service
 *
 * Purpose: Calculate and record revenue splits across all categories
 * Implements masterwork-based revenue sharing model
 *
 * Governing Principle:
 * Revenue follows asset control and operational burden.
 * Whoever owns, maintains, distributes, enforces, and scales the asset earns the larger share.
 *
 * Revenue Categories:
 * 1. Physical Print Sales (Marketplace: 40/60, Artist-Driven: 70/30)
 * 2. Digital License Fees (Standard: 50/50, Commercial: 40/60)
 * 3. Tokenized Assets (Primary: 40/60, Secondary: 60/40)
 * 4. Derivative/AI Revenue (35/65)
 */

import Database from 'better-sqlite3';
import { randomUUID } from 'crypto';

// =============================================================================
// TYPES
// =============================================================================

export type RevenueCategoryCode =
  | 'marketplace_print'
  | 'artist_print'
  | 'standard_license'
  | 'commercial_license'
  | 'token_primary'
  | 'token_secondary'
  | 'derivative';

export type SourceType = 'print_sale' | 'license_fee' | 'token_mint' | 'token_royalty' | 'derivative';

interface RevenueCategory {
  category_id: string;
  category_code: RevenueCategoryCode;
  category_name: string;
  default_artist_pct: number;
  default_platform_pct: number;
  requires_cost_recovery: boolean;
}

interface ArtistRevenueAgreement {
  agreement_id: string;
  artist_id: string;
  marketplace_print_artist_pct: number | null;
  marketplace_print_platform_pct: number | null;
  artist_driven_print_artist_pct: number | null;
  artist_driven_print_platform_pct: number | null;
  standard_licensing_artist_pct: number | null;
  standard_licensing_platform_pct: number | null;
  commercial_licensing_artist_pct: number | null;
  commercial_licensing_platform_pct: number | null;
  token_primary_artist_pct: number | null;
  token_primary_platform_pct: number | null;
  token_secondary_artist_pct: number | null;
  token_secondary_platform_pct: number | null;
  derivative_artist_pct: number | null;
  derivative_platform_pct: number | null;
  derivative_opt_in: boolean;
  is_active: boolean;
}

interface CostRecoveryTracking {
  tracking_id: string;
  master_id: string;
  total_costs_cents: number;
  recovered_cents: number;
  remaining_cents: number;
  recovery_completed: boolean;
}

interface RevenueTransaction {
  transaction_id: string;
  master_id: string;
  artist_id: string;
  category_code: RevenueCategoryCode;
  source_type: SourceType;
  source_id: string | null;
  gross_revenue_cents: number;
  cost_recovery_cents: number;
  net_revenue_cents: number;
  artist_pct: number;
  platform_pct: number;
  artist_payout_cents: number;
  platform_fee_cents: number;
  artist_paid: boolean;
}

export interface RecordRevenueRequest {
  master_id: string;
  artist_id: string;
  category_code: RevenueCategoryCode;
  source_type: SourceType;
  source_id?: string;
  gross_revenue_cents: number;
  blockchain_network?: string;
  transaction_hash?: string;
}

export interface RevenueSplit {
  gross_revenue_cents: number;
  cost_recovery_cents: number;
  net_revenue_cents: number;
  artist_pct: number;
  platform_pct: number;
  artist_payout_cents: number;
  platform_fee_cents: number;
}

// =============================================================================
// REVENUE SHARING SERVICE
// =============================================================================

export default class RevenueSharingService {
  private db: Database.Database;

  constructor(dbPath: string) {
    this.db = new Database(dbPath);
    this.db.pragma('foreign_keys = ON');
  }

  // ===========================================================================
  // REVENUE SPLIT CALCULATION
  // ===========================================================================

  /**
   * Calculate revenue split for a transaction
   * Applies cost recovery waterfall if applicable
   */
  calculateRevenueSplit(
    master_id: string,
    artist_id: string,
    category_code: RevenueCategoryCode,
    gross_revenue_cents: number,
  ): RevenueSplit {
    // Get category defaults
    const category = this.db
      .prepare(
        `
      SELECT * FROM revenue_categories
      WHERE category_code = ?
    `,
      )
      .get(category_code) as RevenueCategory | undefined;

    if (!category) {
      throw new Error(`Revenue category not found: ${category_code}`);
    }

    // Get artist agreement (if exists)
    const agreement = this.db
      .prepare(
        `
      SELECT * FROM artist_revenue_agreements
      WHERE artist_id = ? AND is_active = TRUE
    `,
      )
      .get(artist_id) as ArtistRevenueAgreement | undefined;

    // Get masterwork-specific override (if exists)
    const masterworkConfig = this.db
      .prepare(
        `
      SELECT * FROM masterwork_revenue_config
      WHERE master_id = ?
    `,
      )
      .get(master_id) as any | undefined;

    // Determine applicable split percentages
    let artistPct: number;
    let platformPct: number;

    // Priority: Masterwork override > Artist agreement > Category defaults
    if (masterworkConfig && masterworkConfig.override_artist_pct) {
      artistPct = masterworkConfig.override_artist_pct;
      platformPct = masterworkConfig.override_platform_pct;
    } else if (agreement) {
      // Map category to agreement field
      const fieldMap: Record<RevenueCategoryCode, string> = {
        marketplace_print: 'marketplace_print_artist_pct',
        artist_print: 'artist_driven_print_artist_pct',
        standard_license: 'standard_licensing_artist_pct',
        commercial_license: 'commercial_licensing_artist_pct',
        token_primary: 'token_primary_artist_pct',
        token_secondary: 'token_secondary_artist_pct',
        derivative: 'derivative_artist_pct',
      };

      const fieldName = fieldMap[category_code];
      const customPct = (agreement as any)[fieldName];

      if (customPct !== null) {
        artistPct = customPct;
        platformPct = 100 - customPct;
      } else {
        artistPct = category.default_artist_pct;
        platformPct = category.default_platform_pct;
      }
    } else {
      artistPct = category.default_artist_pct;
      platformPct = category.default_platform_pct;
    }

    // Handle cost recovery waterfall
    let costRecoveryCents = 0;
    let netRevenueCents = gross_revenue_cents;

    if (category.requires_cost_recovery) {
      const costTracking = this.db
        .prepare(
          `
        SELECT * FROM cost_recovery_tracking
        WHERE master_id = ?
      `,
        )
        .get(master_id) as CostRecoveryTracking | undefined;

      if (costTracking && !costTracking.recovery_completed) {
        // Calculate cost recovery from this transaction
        costRecoveryCents = Math.min(gross_revenue_cents, costTracking.remaining_cents);
        netRevenueCents = gross_revenue_cents - costRecoveryCents;

        // Update cost recovery tracking
        const newRecovered = costTracking.recovered_cents + costRecoveryCents;
        this.db
          .prepare(
            `
          UPDATE cost_recovery_tracking
          SET recovered_cents = ?
          WHERE tracking_id = ?
        `,
          )
          .run(newRecovered, costTracking.tracking_id);
      }
    }

    // Calculate split payouts
    const artistPayoutCents = Math.round((netRevenueCents * artistPct) / 100);
    const platformFeeCents = netRevenueCents - artistPayoutCents;

    return {
      gross_revenue_cents: gross_revenue_cents,
      cost_recovery_cents: costRecoveryCents,
      net_revenue_cents: netRevenueCents,
      artist_pct: artistPct,
      platform_pct: platformPct,
      artist_payout_cents: artistPayoutCents,
      platform_fee_cents: platformFeeCents,
    };
  }

  // ===========================================================================
  // REVENUE RECORDING
  // ===========================================================================

  /**
   * Record a revenue transaction with automatic split calculation
   */
  recordRevenue(request: RecordRevenueRequest): string {
    // Calculate split
    const split = this.calculateRevenueSplit(
      request.master_id,
      request.artist_id,
      request.category_code,
      request.gross_revenue_cents,
    );

    // Create transaction record
    const transactionId = `rt_${randomUUID()}`;

    this.db
      .prepare(
        `
      INSERT INTO revenue_transactions (
        transaction_id,
        master_id,
        artist_id,
        category_code,
        source_type,
        source_id,
        gross_revenue_cents,
        cost_recovery_cents,
        net_revenue_cents,
        artist_pct,
        platform_pct,
        artist_payout_cents,
        platform_fee_cents,
        blockchain_network,
        transaction_hash
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `,
      )
      .run(
        transactionId,
        request.master_id,
        request.artist_id,
        request.category_code,
        request.source_type,
        request.source_id || null,
        split.gross_revenue_cents,
        split.cost_recovery_cents,
        split.net_revenue_cents,
        split.artist_pct,
        split.platform_pct,
        split.artist_payout_cents,
        split.platform_fee_cents,
        request.blockchain_network || null,
        request.transaction_hash || null,
      );

    return transactionId;
  }

  /**
   * Mark artist payout as paid
   */
  markArtistPaid(transactionId: string, paymentMethod: string, paymentReference: string): void {
    this.db
      .prepare(
        `
      UPDATE revenue_transactions
      SET
        artist_paid = TRUE,
        artist_paid_at = datetime('now'),
        artist_payment_method = ?,
        artist_payment_reference = ?
      WHERE transaction_id = ?
    `,
      )
      .run(paymentMethod, paymentReference, transactionId);
  }

  // ===========================================================================
  // COST RECOVERY
  // ===========================================================================

  /**
   * Initialize cost recovery tracking for a masterwork
   */
  initCostRecovery(data: {
    master_id: string;
    capture_cost_cents: number;
    mastering_cost_cents: number;
    minting_cost_cents: number;
    marketing_cost_cents: number;
    other_costs_cents: number;
  }): string {
    const trackingId = `crt_${randomUUID()}`;

    this.db
      .prepare(
        `
      INSERT INTO cost_recovery_tracking (
        tracking_id,
        master_id,
        capture_cost_cents,
        mastering_cost_cents,
        minting_cost_cents,
        marketing_cost_cents,
        other_costs_cents
      ) VALUES (?, ?, ?, ?, ?, ?, ?)
    `,
      )
      .run(
        trackingId,
        data.master_id,
        data.capture_cost_cents,
        data.mastering_cost_cents,
        data.minting_cost_cents,
        data.marketing_cost_cents,
        data.other_costs_cents,
      );

    return trackingId;
  }

  /**
   * Get cost recovery status for a masterwork
   */
  getCostRecoveryStatus(master_id: string): CostRecoveryTracking | null {
    return (
      (this.db
        .prepare(
          `
      SELECT * FROM cost_recovery_tracking
      WHERE master_id = ?
    `,
        )
        .get(master_id) as CostRecoveryTracking | undefined) || null
    );
  }

  // ===========================================================================
  // ARTIST AGREEMENTS
  // ===========================================================================

  /**
   * Create artist revenue agreement
   */
  createArtistAgreement(data: {
    artist_id: string;
    agreement_date: string;
    effective_date: string;
    expiration_date?: string;
    signed_by: string;
    contract_document_url?: string;
    marketplace_print_artist_pct?: number;
    artist_driven_print_artist_pct?: number;
    standard_licensing_artist_pct?: number;
    commercial_licensing_artist_pct?: number;
    token_primary_artist_pct?: number;
    token_secondary_artist_pct?: number;
    derivative_artist_pct?: number;
    derivative_opt_in?: boolean;
  }): string {
    const agreementId = `ara_${randomUUID()}`;

    // Calculate platform percentages
    const calculatePlatformPct = (artistPct: number | undefined) => (artistPct !== undefined ? 100 - artistPct : null);

    this.db
      .prepare(
        `
      INSERT INTO artist_revenue_agreements (
        agreement_id,
        artist_id,
        marketplace_print_artist_pct,
        marketplace_print_platform_pct,
        artist_driven_print_artist_pct,
        artist_driven_print_platform_pct,
        standard_licensing_artist_pct,
        standard_licensing_platform_pct,
        commercial_licensing_artist_pct,
        commercial_licensing_platform_pct,
        token_primary_artist_pct,
        token_primary_platform_pct,
        token_secondary_artist_pct,
        token_secondary_platform_pct,
        derivative_artist_pct,
        derivative_platform_pct,
        derivative_opt_in,
        agreement_date,
        effective_date,
        expiration_date,
        signed_by,
        contract_document_url
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `,
      )
      .run(
        agreementId,
        data.artist_id,
        data.marketplace_print_artist_pct || null,
        calculatePlatformPct(data.marketplace_print_artist_pct),
        data.artist_driven_print_artist_pct || null,
        calculatePlatformPct(data.artist_driven_print_artist_pct),
        data.standard_licensing_artist_pct || null,
        calculatePlatformPct(data.standard_licensing_artist_pct),
        data.commercial_licensing_artist_pct || null,
        calculatePlatformPct(data.commercial_licensing_artist_pct),
        data.token_primary_artist_pct || null,
        calculatePlatformPct(data.token_primary_artist_pct),
        data.token_secondary_artist_pct || null,
        calculatePlatformPct(data.token_secondary_artist_pct),
        data.derivative_artist_pct || null,
        calculatePlatformPct(data.derivative_artist_pct),
        data.derivative_opt_in ? 1 : 0,
        data.agreement_date,
        data.effective_date,
        data.expiration_date || null,
        data.signed_by,
        data.contract_document_url || null,
      );

    return agreementId;
  }

  // ===========================================================================
  // QUERIES
  // ===========================================================================

  /**
   * Get artist revenue summary
   */
  getArtistRevenueSummary(artist_id: string): any {
    return this.db
      .prepare(
        `
      SELECT * FROM v_artist_revenue_summary
      WHERE artist_id = ?
    `,
      )
      .get(artist_id);
  }

  /**
   * Get masterwork revenue summary
   */
  getMasterworkRevenueSummary(master_id: string): any {
    return this.db
      .prepare(
        `
      SELECT * FROM v_masterwork_revenue_summary
      WHERE master_id = ?
    `,
      )
      .get(master_id);
  }

  /**
   * Get revenue category performance
   */
  getRevenueCategoryPerformance(): any[] {
    return this.db
      .prepare(
        `
      SELECT * FROM v_revenue_category_performance
      ORDER BY total_gross_revenue_cents DESC
    `,
      )
      .all();
  }

  /**
   * Get unpaid artist transactions
   */
  getUnpaidArtistTransactions(artist_id: string): RevenueTransaction[] {
    return this.db
      .prepare(
        `
      SELECT * FROM revenue_transactions
      WHERE artist_id = ? AND artist_paid = FALSE
      ORDER BY recorded_at
    `,
      )
      .all(artist_id) as RevenueTransaction[];
  }

  /**
   * Get all revenue categories
   */
  getAllRevenueCategories(): RevenueCategory[] {
    return this.db
      .prepare(
        `
      SELECT * FROM revenue_categories
      ORDER BY category_code
    `,
      )
      .all() as RevenueCategory[];
  }

  /**
   * Close database connection
   */
  close(): void {
    this.db.close();
  }
}
