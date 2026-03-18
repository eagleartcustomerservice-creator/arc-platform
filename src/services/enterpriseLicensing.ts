/**
 * Enterprise & Museum Licensing Service
 *
 * Manages institutional licensing agreements for EFA-certified digital twins.
 * Handles license creation, client management, subscriptions, and usage tracking.
 * Integrates with revenue sharing for automated fee distribution.
 */

import Database from 'better-sqlite3';
import { randomUUID } from 'crypto';

// ============================================================
// TYPE DEFINITIONS
// ============================================================

export type LicenseTypeCode =
  | 'personal'
  | 'print_edition'
  | 'digital_display'
  | 'commercial_local'
  | 'commercial_regional'
  | 'commercial_national'
  | 'commercial_global'
  | 'editorial'
  | 'tokenization'
  | 'derivative';

export type ClientType =
  | 'museum'
  | 'hotel'
  | 'corporation'
  | 'retail'
  | 'educational'
  | 'healthcare'
  | 'government'
  | 'individual';

export type LicenseStatus = 'draft' | 'active' | 'expired' | 'terminated' | 'suspended';

export type SubscriptionStatus = 'active' | 'cancelled' | 'expired' | 'suspended';

export interface LicenseType {
  type_id: string;
  type_code: LicenseTypeCode;
  type_name: string;
  description: string;
  is_commercial: boolean;
  is_exclusive_available: boolean;
  default_duration_days: number | null;
  base_price_cents: number;
  exclusivity_premium_pct: number;
  requires_attribution: boolean;
  allows_modification: boolean;
  allows_redistribution: boolean;
  blockchain_enforced: boolean;
}

export interface EnterpriseClient {
  client_id: string;
  organization_name: string;
  organization_type: ClientType;
  contact_name: string;
  contact_email: string;
  contact_phone: string | null;
  billing_address: string | null;
  tax_id: string | null;
  is_verified: boolean;
  verification_date: string | null;
  master_agreement_url: string | null;
  created_at: string;
}

export interface LicenseAgreement {
  agreement_id: string;
  master_id: string;
  client_id: string;
  license_type_id: string;
  agreement_name: string;
  is_exclusive: boolean;
  territory: string;
  duration_days: number | null;
  effective_date: string;
  expiration_date: string | null;
  license_fee_cents: number;
  status: LicenseStatus;
  contract_url: string | null;
  created_at: string;
  updated_at: string;
}

export interface SubscriptionPlan {
  plan_id: string;
  plan_code: string;
  plan_name: string;
  description: string;
  billing_period: 'monthly' | 'quarterly' | 'annual';
  billing_amount_cents: number;
  content_library_size: number;
  rotation_frequency_days: number;
  max_concurrent_displays: number;
  includes_commercial_use: boolean;
}

export interface ClientSubscription {
  subscription_id: string;
  client_id: string;
  plan_id: string;
  status: SubscriptionStatus;
  start_date: string;
  current_period_start: string;
  current_period_end: string;
  billing_amount_cents: number;
  next_billing_date: string | null;
  last_billing_date: string | null;
  canceled_at: string | null;
  ended_at: string | null;
  created_at: string;
  updated_at: string;
}

// ============================================================
// REQUEST/RESPONSE TYPES
// ============================================================

export interface CreateClientRequest {
  client_type_id: string;
  organization_name: string;
  organization_type: ClientType;
  contact_name: string;
  contact_email: string;
  contact_phone?: string;
  billing_address?: string;
  tax_id?: string;
}

export interface CreateLicenseRequest {
  master_id: string;
  client_id: string;
  license_type_code: LicenseTypeCode;
  is_exclusive?: boolean;
  territory?: string;
  duration_days?: number;
  usage_limit?: number;
  custom_terms?: string;
}

export interface LicenseFeeCalculation {
  base_price_cents: number;
  client_type_multiplier: number;
  exclusivity_premium_cents: number;
  duration_adjustment_cents: number;
  territory_multiplier: number;
  total_fee_cents: number;
  breakdown: {
    base: number;
    client_adjustment: number;
    exclusivity: number;
    duration: number;
    territory: number;
  };
}

export interface CreateSubscriptionRequest {
  client_id: string;
  plan_code: string;
  start_date?: string;
}

export interface UsageTrackingRequest {
  agreement_id: string;
  usage_type: string;
  usage_metadata?: Record<string, any>;
}

// ============================================================
// ENTERPRISE LICENSING SERVICE
// ============================================================

export class EnterpriseLicensingService {
  constructor(private db: Database.Database) {}

  // ============================================================
  // LICENSE TYPE MANAGEMENT
  // ============================================================

  getLicenseTypes(): LicenseType[] {
    const stmt = this.db.prepare(`
      SELECT * FROM license_types
      ORDER BY base_price_cents ASC
    `);
    return stmt.all() as LicenseType[];
  }

  getLicenseType(typeCode: LicenseTypeCode): LicenseType | null {
    const stmt = this.db.prepare(`
      SELECT * FROM license_types
      WHERE type_code = ?
    `);
    return stmt.get(typeCode) as LicenseType | null;
  }

  // ============================================================
  // CLIENT MANAGEMENT
  // ============================================================

  createClient(request: CreateClientRequest): string {
    const clientId = `cli_${randomUUID()}`;
    const now = new Date().toISOString();

    const stmt = this.db.prepare(`
      INSERT INTO enterprise_clients (
        client_id, client_type_id, organization_name, organization_type,
        primary_contact_name, primary_contact_email, primary_contact_phone,
        billing_address, tax_id, is_verified,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)
    `);

    stmt.run(
      clientId,
      request.client_type_id,
      request.organization_name,
      request.organization_type,
      request.contact_name,
      request.contact_email,
      request.contact_phone || null,
      request.billing_address || null,
      request.tax_id || null,
      now,
      now,
    );

    return clientId;
  }

  getClient(clientId: string): EnterpriseClient | null {
    const stmt = this.db.prepare(`
      SELECT * FROM enterprise_clients
      WHERE client_id = ?
    `);
    return stmt.get(clientId) as EnterpriseClient | null;
  }

  verifyClient(clientId: string, masterAgreementUrl?: string): void {
    const now = new Date().toISOString();

    const stmt = this.db.prepare(`
      UPDATE enterprise_clients
      SET is_verified = 1,
          verification_date = ?,
          master_agreement_url = ?
      WHERE client_id = ?
    `);

    stmt.run(now, masterAgreementUrl || null, clientId);
  }

  listClients(filters?: { organization_type?: ClientType; is_verified?: boolean }): EnterpriseClient[] {
    let query = `SELECT * FROM enterprise_clients WHERE 1=1`;
    const params: any[] = [];

    if (filters?.organization_type) {
      query += ` AND organization_type = ?`;
      params.push(filters.organization_type);
    }

    if (filters?.is_verified !== undefined) {
      query += ` AND is_verified = ?`;
      params.push(filters.is_verified ? 1 : 0);
    }

    query += ` ORDER BY organization_name ASC`;

    const stmt = this.db.prepare(query);
    return stmt.all(...params) as EnterpriseClient[];
  }

  // ============================================================
  // LICENSE FEE CALCULATION
  // ============================================================

  calculateLicenseFee(
    licenseTypeCode: LicenseTypeCode,
    clientType: ClientType,
    options: {
      is_exclusive?: boolean;
      duration_days?: number;
      territory?: string;
    } = {},
  ): LicenseFeeCalculation {
    const licenseType = this.getLicenseType(licenseTypeCode);
    if (!licenseType) {
      throw new Error(`License type not found: ${licenseTypeCode}`);
    }

    const basePriceCents = licenseType.base_price_cents;

    // Client type multipliers (institutional clients pay more)
    const clientTypeMultipliers: Record<ClientType, number> = {
      individual: 1.0,
      educational: 1.2,
      museum: 1.5,
      retail: 1.8,
      hotel: 2.0,
      corporation: 2.5,
      healthcare: 2.0,
      government: 1.3,
    };

    const clientMultiplier = clientTypeMultipliers[clientType] || 1.0;
    const clientAdjustedCents = Math.round(basePriceCents * clientMultiplier);

    // Exclusivity premium
    let exclusivityPremiumCents = 0;
    if (options.is_exclusive && licenseType.is_exclusive_available) {
      exclusivityPremiumCents = Math.round(clientAdjustedCents * (licenseType.exclusivity_premium_pct / 100));
    }

    // Duration adjustment (longer = higher fee)
    let durationAdjustmentCents = 0;
    if (options.duration_days) {
      const defaultDuration = licenseType.default_duration_days || 365;
      const durationRatio = options.duration_days / defaultDuration;
      if (durationRatio > 1) {
        // Premium for longer duration
        durationAdjustmentCents = Math.round(clientAdjustedCents * (durationRatio - 1) * 0.5);
      }
    }

    // Territory multipliers
    const territoryMultipliers: Record<string, number> = {
      local: 1.0,
      regional: 1.5,
      national: 2.0,
      worldwide: 3.0,
    };

    const territory = options.territory || 'worldwide';
    const territoryMultiplier = territoryMultipliers[territory] || 1.0;

    // Calculate total
    const subtotal = clientAdjustedCents + exclusivityPremiumCents + durationAdjustmentCents;
    const totalFeeCents = Math.round(subtotal * territoryMultiplier);

    return {
      base_price_cents: basePriceCents,
      client_type_multiplier: clientMultiplier,
      exclusivity_premium_cents: exclusivityPremiumCents,
      duration_adjustment_cents: durationAdjustmentCents,
      territory_multiplier: territoryMultiplier,
      total_fee_cents: totalFeeCents,
      breakdown: {
        base: basePriceCents,
        client_adjustment: clientAdjustedCents - basePriceCents,
        exclusivity: exclusivityPremiumCents,
        duration: durationAdjustmentCents,
        territory: Math.round(subtotal * (territoryMultiplier - 1)),
      },
    };
  }

  // ============================================================
  // LICENSE AGREEMENT MANAGEMENT
  // ============================================================

  createLicense(request: CreateLicenseRequest): string {
    const agreementId = `lic_${randomUUID()}`;
    const now = new Date().toISOString();

    // Get client for fee calculation
    const client = this.getClient(request.client_id);
    if (!client) {
      throw new Error(`Client not found: ${request.client_id}`);
    }

    // Get license type
    const licenseType = this.getLicenseType(request.license_type_code);
    if (!licenseType) {
      throw new Error(`License type not found: ${request.license_type_code}`);
    }

    // Validate exclusive availability
    if (request.is_exclusive && !licenseType.is_exclusive_available) {
      throw new Error(`Exclusive licensing not available for ${request.license_type_code}`);
    }

    // Check for existing exclusive license
    if (request.is_exclusive) {
      const existingExclusive = this.db
        .prepare(
          `
        SELECT agreement_id FROM license_agreements
        WHERE master_id = ?
          AND license_type_id = ?
          AND is_exclusive = 1
          AND status = 'active'
      `,
        )
        .get(request.master_id, licenseType.type_id);

      if (existingExclusive) {
        throw new Error(`Exclusive license already exists for this masterwork and type`);
      }
    }

    // Calculate license fee
    const feeCalculation = this.calculateLicenseFee(request.license_type_code, client.organization_type, {
      is_exclusive: request.is_exclusive,
      duration_days: request.duration_days,
      territory: request.territory,
    });

    // Determine duration
    const durationDays = request.duration_days || licenseType.default_duration_days || null;

    // Calculate end date if duration specified
    let endDate: string | null = null;
    if (durationDays) {
      const end = new Date();
      end.setDate(end.getDate() + durationDays);
      endDate = end.toISOString();
    }

    // Insert license agreement
    const agreementName = `${licenseType.type_name || licenseType.type_code} - ${request.master_id}`;
    const stmt = this.db.prepare(`
      INSERT INTO license_agreements (
        agreement_id, master_id, client_id, license_type_id,
        agreement_name, is_exclusive, territory, duration_days,
        effective_date, expiration_date, license_fee_cents,
        status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'draft', ?, ?)
    `);

    stmt.run(
      agreementId,
      request.master_id,
      request.client_id,
      licenseType.type_id,
      agreementName,
      request.is_exclusive ? 1 : 0,
      request.territory || 'worldwide',
      durationDays,
      now,
      endDate,
      feeCalculation.total_fee_cents,
      now,
      now,
    );

    return agreementId;
  }

  getLicense(agreementId: string): LicenseAgreement | null {
    const stmt = this.db.prepare(`
      SELECT * FROM license_agreements
      WHERE agreement_id = ?
    `);
    return stmt.get(agreementId) as LicenseAgreement | null;
  }

  activateLicense(agreementId: string, contractUrl?: string): void {
    const now = new Date().toISOString();

    // Check existence and current status before attempting update
    const existing: any = this.db
      .prepare(`SELECT status FROM license_agreements WHERE agreement_id = ?`)
      .get(agreementId);

    if (!existing) {
      throw new Error(`License not found: ${agreementId}`);
    }
    if (existing.status !== 'draft') {
      throw new Error(`License already activated or in state '${existing.status}': ${agreementId}`);
    }

    const stmt = this.db.prepare(`
      UPDATE license_agreements
      SET status = 'active',
          contract_url = ?,
          updated_at = ?
      WHERE agreement_id = ?
        AND status = 'draft'
    `);

    const result = stmt.run(contractUrl || null, now, agreementId);

    if (result.changes === 0) {
      throw new Error(`Conflict activating license: ${agreementId}`);
    }

    // Record revenue transaction
    const license = this.getLicense(agreementId);
    if (license) {
      this.recordLicenseRevenue(license);
    }
  }

  private recordLicenseRevenue(license: LicenseAgreement): void {
    // Get license type to determine category
    const licenseType = this.db
      .prepare(
        `
      SELECT type_code, is_commercial FROM license_types
      WHERE type_id = ?
    `,
      )
      .get(license.license_type_id) as { type_code: string; is_commercial: boolean };

    // Determine revenue category
    let categoryCode = 'standard_license';
    if (licenseType.is_commercial) {
      categoryCode = 'commercial_license';
    }
    if (licenseType.type_code === 'derivative') {
      categoryCode = 'derivative';
    }

    // Get master asset to find artist
    const masterAsset = this.db
      .prepare(
        `
      SELECT creator_person_id FROM master_assets
      WHERE master_id = ?
    `,
      )
      .get(license.master_id) as { creator_person_id: string } | undefined;

    if (!masterAsset) {
      throw new Error(`Master asset not found: ${license.master_id}`);
    }

    // Record revenue transaction with artist/platform split from revenue_categories
    const transactionId = `rev_${randomUUID()}`;

    this.db
      .prepare(
        `
      INSERT INTO revenue_transactions (
        transaction_id, master_id, artist_id, category_code,
        source_type, source_id,
        gross_revenue_cents, cost_recovery_cents, net_revenue_cents,
        artist_pct, platform_pct,
        artist_payout_cents, platform_fee_cents
      )
      SELECT
        ?,
        ?,
        ?,
        ?,
        'license_fee',
        ?,
        ?,
        0,
        ?,
        rc.default_artist_pct,
        rc.default_platform_pct,
        CAST(? * rc.default_artist_pct / 100 AS INTEGER),
        CAST(? * rc.default_platform_pct / 100 AS INTEGER)
      FROM revenue_categories rc
      WHERE rc.category_code = ?
    `,
      )
      .run(
        transactionId,
        license.master_id,
        masterAsset.creator_person_id,
        categoryCode,
        license.agreement_id,
        license.license_fee_cents,
        license.license_fee_cents,
        license.license_fee_cents,
        license.license_fee_cents,
        categoryCode,
      );
  }

  terminateLicense(agreementId: string, _reason?: string): void {
    const now = new Date().toISOString();

    const stmt = this.db.prepare(`
      UPDATE license_agreements
      SET status = 'terminated',
          expiration_date = ?,
          updated_at = ?
      WHERE agreement_id = ?
        AND status = 'active'
    `);

    const result = stmt.run(now, now, agreementId);

    if (result.changes === 0) {
      throw new Error(`License not found or not active: ${agreementId}`);
    }
  }

  listLicenses(filters?: {
    master_id?: string;
    client_id?: string;
    status?: LicenseStatus;
    license_type_code?: LicenseTypeCode;
  }): LicenseAgreement[] {
    let query = `
      SELECT la.* FROM license_agreements la
      LEFT JOIN license_types lt ON la.license_type_id = lt.type_id
      WHERE 1=1
    `;
    const params: any[] = [];

    if (filters?.master_id) {
      query += ` AND la.master_id = ?`;
      params.push(filters.master_id);
    }

    if (filters?.client_id) {
      query += ` AND la.client_id = ?`;
      params.push(filters.client_id);
    }

    if (filters?.status) {
      query += ` AND la.status = ?`;
      params.push(filters.status);
    }

    if (filters?.license_type_code) {
      query += ` AND lt.type_code = ?`;
      params.push(filters.license_type_code);
    }

    query += ` ORDER BY la.created_at DESC`;

    const stmt = this.db.prepare(query);
    return stmt.all(...params) as LicenseAgreement[];
  }

  // ============================================================
  // USAGE TRACKING
  // ============================================================

  trackUsage(request: UsageTrackingRequest): string {
    const eventId = `lue_${randomUUID()}`;
    const now = new Date().toISOString();

    // Get license
    const license = this.getLicense(request.agreement_id);
    if (!license) {
      throw new Error(`License not found: ${request.agreement_id}`);
    }

    // Record usage event
    const stmt = this.db.prepare(`
      INSERT INTO license_usage_events (
        event_id, agreement_id, event_type,
        event_date, usage_notes
      ) VALUES (?, ?, ?, ?, ?)
    `);

    stmt.run(
      eventId,
      request.agreement_id,
      request.usage_type,
      now,
      request.usage_metadata ? JSON.stringify(request.usage_metadata) : null,
    );

    // Update agreement timestamp
    this.db
      .prepare(
        `
      UPDATE license_agreements
      SET updated_at = ?
      WHERE agreement_id = ?
    `,
      )
      .run(now, request.agreement_id);

    return eventId;
  }

  getUsageStats(agreementId: string): {
    total_usage: number;
    last_usage: string | null;
  } {
    const license = this.getLicense(agreementId);
    if (!license) {
      throw new Error(`License not found: ${agreementId}`);
    }

    const stats = this.db
      .prepare(
        `
      SELECT COUNT(*) as total_usage,
             MAX(event_date) as last_usage
      FROM license_usage_events
      WHERE agreement_id = ?
    `,
      )
      .get(agreementId) as { total_usage: number; last_usage: string | null };

    return {
      total_usage: stats.total_usage,
      last_usage: stats.last_usage || null,
    };
  }

  // ============================================================
  // SUBSCRIPTION MANAGEMENT
  // ============================================================

  getSubscriptionPlans(): SubscriptionPlan[] {
    const stmt = this.db.prepare(`
      SELECT * FROM subscription_plans
      ORDER BY billing_amount_cents ASC
    `);
    return stmt.all() as SubscriptionPlan[];
  }

  createSubscription(request: CreateSubscriptionRequest): string {
    const subscriptionId = `sub_${randomUUID()}`;
    const now = new Date().toISOString();

    // Get plan
    const plan = this.db
      .prepare(
        `
      SELECT * FROM subscription_plans
      WHERE plan_code = ?
    `,
      )
      .get(request.plan_code) as SubscriptionPlan | undefined;

    if (!plan) {
      throw new Error(`Subscription plan not found: ${request.plan_code}`);
    }

    // Calculate next billing date
    const startDate = request.start_date ? new Date(request.start_date) : new Date();
    const nextBillingDate = new Date(startDate);

    switch (plan.billing_period) {
      case 'monthly':
        nextBillingDate.setMonth(nextBillingDate.getMonth() + 1);
        break;
      case 'quarterly':
        nextBillingDate.setMonth(nextBillingDate.getMonth() + 3);
        break;
      case 'annual':
        nextBillingDate.setFullYear(nextBillingDate.getFullYear() + 1);
        break;
    }

    // Insert subscription
    const stmt = this.db.prepare(`
      INSERT INTO client_subscriptions (
        subscription_id, client_id, plan_id,
        status, start_date, current_period_start, current_period_end,
        billing_amount_cents, next_billing_date,
        created_at, updated_at
      ) VALUES (?, ?, ?, 'active', ?, ?, ?, ?, ?, ?, ?)
    `);

    stmt.run(
      subscriptionId,
      request.client_id,
      plan.plan_id,
      startDate.toISOString(),
      startDate.toISOString(),
      nextBillingDate.toISOString(),
      plan.billing_amount_cents,
      nextBillingDate.toISOString(),
      now,
      now,
    );

    return subscriptionId;
  }

  processSubscriptionBilling(subscriptionId: string): void {
    const subscription = this.db
      .prepare(
        `
      SELECT cs.*, sp.billing_amount_cents, sp.billing_period
      FROM client_subscriptions cs
      JOIN subscription_plans sp ON cs.plan_id = sp.plan_id
      WHERE cs.subscription_id = ?
    `,
      )
      .get(subscriptionId) as
      | (ClientSubscription & { billing_amount_cents: number; billing_period: string })
      | undefined;

    if (!subscription) {
      throw new Error(`Subscription not found: ${subscriptionId}`);
    }

    if (subscription.status !== 'active') {
      throw new Error(`Subscription not active: ${subscriptionId}`);
    }

    const now = new Date();
    const nextBilling = new Date(subscription.next_billing_date!);

    if (now < nextBilling) {
      throw new Error(`Billing not due yet for subscription: ${subscriptionId}`);
    }

    // Calculate next billing date
    const newNextBilling = new Date(nextBilling);
    switch (subscription.billing_period) {
      case 'monthly':
        newNextBilling.setMonth(newNextBilling.getMonth() + 1);
        break;
      case 'quarterly':
        newNextBilling.setMonth(newNextBilling.getMonth() + 3);
        break;
      case 'annual':
        newNextBilling.setFullYear(newNextBilling.getFullYear() + 1);
        break;
    }

    // Update subscription
    this.db
      .prepare(
        `
      UPDATE client_subscriptions
      SET current_period_start = ?,
          current_period_end = ?,
          next_billing_date = ?,
          last_billing_date = ?,
          updated_at = ?
      WHERE subscription_id = ?
    `,
      )
      .run(
        nextBilling.toISOString(),
        newNextBilling.toISOString(),
        newNextBilling.toISOString(),
        now.toISOString(),
        now.toISOString(),
        subscriptionId,
      );

    // Ledger service removed — billing recorded in subscription table only
  }

  cancelSubscription(subscriptionId: string): void {
    const now = new Date().toISOString();

    const stmt = this.db.prepare(`
      UPDATE client_subscriptions
      SET status = 'canceled',
          canceled_at = ?,
          ended_at = ?,
          updated_at = ?
      WHERE subscription_id = ?
        AND status = 'active'
    `);

    const result = stmt.run(now, now, now, subscriptionId);

    if (result.changes === 0) {
      throw new Error(`Subscription not found or not active: ${subscriptionId}`);
    }
  }

  // ============================================================
  // REPORTING & ANALYTICS
  // ============================================================

  getLicenseRevenueSummary(filters?: { start_date?: string; end_date?: string; client_id?: string }): {
    total_licenses: number;
    total_revenue_cents: number;
    by_license_type: Array<{
      license_type_code: string;
      count: number;
      revenue_cents: number;
    }>;
    by_client_type: Array<{
      organization_type: string;
      count: number;
      revenue_cents: number;
    }>;
  } {
    let whereClause = `WHERE la.status IN ('active', 'expired')`;
    const params: any[] = [];

    if (filters?.start_date) {
      whereClause += ` AND la.effective_date >= ?`;
      params.push(filters.start_date);
    }

    if (filters?.end_date) {
      whereClause += ` AND la.effective_date <= ?`;
      params.push(filters.end_date);
    }

    if (filters?.client_id) {
      whereClause += ` AND la.client_id = ?`;
      params.push(filters.client_id);
    }

    // Total summary
    const totalStmt = this.db.prepare(`
      SELECT
        COUNT(*) as total_licenses,
        COALESCE(SUM(license_fee_cents), 0) as total_revenue_cents
      FROM license_agreements la
      ${whereClause}
    `);
    const totalResult = totalStmt.get(...params) as {
      total_licenses: number;
      total_revenue_cents: number;
    };

    // By license type
    const byTypeStmt = this.db.prepare(`
      SELECT
        lt.type_code as license_type_code,
        COUNT(*) as count,
        COALESCE(SUM(la.license_fee_cents), 0) as revenue_cents
      FROM license_agreements la
      JOIN license_types lt ON la.license_type_id = lt.type_id
      ${whereClause}
      GROUP BY lt.type_code
      ORDER BY revenue_cents DESC
    `);
    const byType = byTypeStmt.all(...params) as Array<{
      license_type_code: string;
      count: number;
      revenue_cents: number;
    }>;

    // By client type
    const byClientStmt = this.db.prepare(`
      SELECT
        ec.organization_type,
        COUNT(*) as count,
        COALESCE(SUM(la.license_fee_cents), 0) as revenue_cents
      FROM license_agreements la
      JOIN enterprise_clients ec ON la.client_id = ec.client_id
      ${whereClause}
      GROUP BY ec.organization_type
      ORDER BY revenue_cents DESC
    `);
    const byClient = byClientStmt.all(...params) as Array<{
      organization_type: string;
      count: number;
      revenue_cents: number;
    }>;

    return {
      total_licenses: totalResult.total_licenses,
      total_revenue_cents: totalResult.total_revenue_cents,
      by_license_type: byType,
      by_client_type: byClient,
    };
  }
}
