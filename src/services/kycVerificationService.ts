/**
 * KYC Verification Service
 *
 * Handles identity verification, sanctions screening, and compliance checks
 * via external providers (Persona, Stripe Identity, etc.)
 */

import type Database from 'better-sqlite3';
import { randomUUID } from 'node:crypto';

export interface KycVerification {
  verification_id: string;
  person_id: string;
  provider: 'persona' | 'stripe_identity' | 'jumio' | 'onfido' | 'manual';
  verification_type: 'identity' | 'address' | 'document' | 'selfie' | 'full_kyc';
  verification_level: 'basic' | 'standard' | 'enhanced';
  status: 'pending' | 'in_progress' | 'requires_retry' | 'approved' | 'rejected' | 'expired' | 'cancelled';
  risk_score?: number;
  risk_level?: 'low' | 'medium' | 'high' | 'critical';
}

export interface TransactionLimit {
  max_single_purchase_usd: number;
  max_daily_purchase_usd: number;
  max_monthly_purchase_usd: number;
  can_trade_marketplace: boolean;
  can_purchase_fractional: boolean;
  can_withdraw_funds: boolean;
}

export class KycVerificationService {
  constructor(
    private db: Database.Database,
    private logger: { info: (msg: string) => void; error: (msg: string) => void; warn: (msg: string) => void }
  ) {}

  /**
   * Initiate a new KYC verification for a person
   */
  async initiateVerification(params: {
    person_id: string;
    verification_type?: 'identity' | 'address' | 'document' | 'selfie' | 'full_kyc';
    verification_level?: 'basic' | 'standard' | 'enhanced';
    provider?: 'persona' | 'stripe_identity' | 'manual';
    ip_address?: string;
    user_agent?: string;
  }): Promise<KycVerification> {
    const verification_id = randomUUID();
    const verification_type = params.verification_type || 'full_kyc';
    const verification_level = params.verification_level || 'standard';
    const provider = params.provider || this.getDefaultProvider();

    // Check if person already has a recent approved verification
    const existing: any = this.db
      .prepare(
        `SELECT verification_id, status, expires_at
         FROM kyc_verifications
         WHERE person_id = ? AND status = 'approved'
         ORDER BY created_at DESC
         LIMIT 1`
      )
      .get(params.person_id);

    if (existing && existing.expires_at && new Date(existing.expires_at) > new Date()) {
      this.logger.info(`Person ${params.person_id} already has valid KYC verification`);
      throw new Error('Person already has valid KYC verification');
    }

    // Create verification record
    this.db
      .prepare(
        `INSERT INTO kyc_verifications (
          verification_id, person_id, provider, verification_type, verification_level,
          status, ip_address, user_agent, initiated_at
        ) VALUES (?, ?, ?, ?, ?, 'pending', ?, ?, datetime('now'))`
      )
      .run(
        verification_id,
        params.person_id,
        provider,
        verification_type,
        verification_level,
        params.ip_address,
        params.user_agent
      );

    // Log audit event
    this.logAuditEvent({
      verification_id,
      person_id: params.person_id,
      event_type: 'verification_initiated',
      event_category: 'lifecycle',
      new_status: 'pending',
      triggered_by: params.person_id,
    });

    this.logger.info(`Initiated KYC verification ${verification_id} for person ${params.person_id}`);

    return this.getVerification(verification_id)!;
  }

  /**
   * Get a verification by ID
   */
  getVerification(verification_id: string): KycVerification | null {
    const verification: any = this.db
      .prepare('SELECT * FROM kyc_verifications WHERE verification_id = ?')
      .get(verification_id);

    return verification || null;
  }

  /**
   * Get latest verification for a person
   */
  getLatestVerification(person_id: string): KycVerification | null {
    const verification: any = this.db
      .prepare(
        `SELECT * FROM kyc_verifications
         WHERE person_id = ?
         ORDER BY created_at DESC
         LIMIT 1`
      )
      .get(person_id);

    return verification || null;
  }

  /**
   * Update verification status
   */
  updateVerificationStatus(params: {
    verification_id: string;
    status: 'in_progress' | 'requires_retry' | 'approved' | 'rejected' | 'expired' | 'cancelled';
    status_reason?: string;
    identity_verified?: boolean;
    address_verified?: boolean;
    document_verified?: boolean;
    selfie_verified?: boolean;
    risk_score?: number;
    risk_level?: 'low' | 'medium' | 'high' | 'critical';
    sanctions_check_status?: 'not_checked' | 'clear' | 'match_found' | 'manual_review';
    pep_check_status?: 'not_checked' | 'clear' | 'match_found';
    extracted_data?: Record<string, any>;
  }): void {
    const verification = this.getVerification(params.verification_id);
    if (!verification) {
      throw new Error('Verification not found');
    }

    const old_status = verification.status;
    const updates: string[] = [];
    const values: any[] = [];

    updates.push('status = ?', 'updated_at = datetime(\'now\')');
    values.push(params.status);

    if (params.status_reason) {
      updates.push('status_reason = ?');
      values.push(params.status_reason);
    }

    if (params.status === 'approved' || params.status === 'rejected') {
      updates.push('completed_at = datetime(\'now\')');

      // Set expiry for approved verifications (2 years from now)
      if (params.status === 'approved') {
        updates.push('expires_at = datetime(\'now\', \'+730 days\')');
      }
    }

    // Update verification flags
    if (params.identity_verified !== undefined) {
      updates.push('identity_verified = ?');
      values.push(params.identity_verified ? 1 : 0);
    }

    if (params.address_verified !== undefined) {
      updates.push('address_verified = ?');
      values.push(params.address_verified ? 1 : 0);
    }

    if (params.document_verified !== undefined) {
      updates.push('document_verified = ?');
      values.push(params.document_verified ? 1 : 0);
    }

    if (params.selfie_verified !== undefined) {
      updates.push('selfie_verified = ?');
      values.push(params.selfie_verified ? 1 : 0);
    }

    // Update risk assessment
    if (params.risk_score !== undefined) {
      updates.push('risk_score = ?');
      values.push(params.risk_score);
    }

    if (params.risk_level) {
      updates.push('risk_level = ?');
      values.push(params.risk_level);
    }

    // Update compliance checks
    if (params.sanctions_check_status) {
      updates.push('sanctions_check_status = ?');
      values.push(params.sanctions_check_status);
    }

    if (params.pep_check_status) {
      updates.push('pep_check_status = ?');
      values.push(params.pep_check_status);
    }

    // Update extracted data
    if (params.extracted_data) {
      if (params.extracted_data.full_name) {
        updates.push('extracted_full_name = ?');
        values.push(params.extracted_data.full_name);
      }
      if (params.extracted_data.date_of_birth) {
        updates.push('extracted_date_of_birth = ?');
        values.push(params.extracted_data.date_of_birth);
      }
      if (params.extracted_data.nationality) {
        updates.push('extracted_nationality = ?');
        values.push(params.extracted_data.nationality);
      }
      if (params.extracted_data.document_number) {
        updates.push('extracted_document_number = ?');
        values.push(params.extracted_data.document_number);
      }
      if (params.extracted_data.document_type) {
        updates.push('extracted_document_type = ?');
        values.push(params.extracted_data.document_type);
      }
      if (params.extracted_data.document_country) {
        updates.push('extracted_document_country = ?');
        values.push(params.extracted_data.document_country);
      }
      if (params.extracted_data.address_line1) {
        updates.push('extracted_address_line1 = ?');
        values.push(params.extracted_data.address_line1);
      }
      if (params.extracted_data.city) {
        updates.push('extracted_city = ?');
        values.push(params.extracted_data.city);
      }
      if (params.extracted_data.postal_code) {
        updates.push('extracted_postal_code = ?');
        values.push(params.extracted_data.postal_code);
      }
      if (params.extracted_data.country) {
        updates.push('extracted_country = ?');
        values.push(params.extracted_data.country);
      }
    }

    values.push(params.verification_id);

    this.db
      .prepare(`UPDATE kyc_verifications SET ${updates.join(', ')} WHERE verification_id = ?`)
      .run(...values);

    // Log audit event
    this.logAuditEvent({
      verification_id: params.verification_id,
      person_id: verification.person_id,
      event_type: params.status === 'approved' ? 'verification_approved' : params.status === 'rejected' ? 'verification_rejected' : 'verification_submitted',
      event_category: 'lifecycle',
      old_status,
      new_status: params.status,
      change_reason: params.status_reason,
      triggered_by: 'system',
    });

    this.logger.info(`Updated verification ${params.verification_id} status: ${old_status} → ${params.status}`);
  }

  /**
   * Get transaction limits for a person based on their KYC level
   */
  getTransactionLimits(person_id: string): TransactionLimit {
    const verification = this.getLatestVerification(person_id);

    // Determine verification level (default to 'none' if no verification)
    let level = 'none';
    if (verification && verification.status === 'approved') {
      const expires_at = (verification as any).expires_at;
      if (!expires_at || new Date(expires_at) > new Date()) {
        level = verification.verification_level;
      }
    }

    const limits: any = this.db
      .prepare('SELECT * FROM kyc_transaction_limits WHERE verification_level = ? AND active = 1')
      .get(level);

    if (!limits) {
      throw new Error(`No transaction limits found for level: ${level}`);
    }

    return {
      max_single_purchase_usd: limits.max_single_purchase_usd,
      max_daily_purchase_usd: limits.max_daily_purchase_usd,
      max_monthly_purchase_usd: limits.max_monthly_purchase_usd,
      can_trade_marketplace: limits.can_trade_marketplace === 1,
      can_purchase_fractional: limits.can_purchase_fractional === 1,
      can_withdraw_funds: limits.can_withdraw_funds === 1,
    };
  }

  /**
   * Check if a transaction is allowed based on KYC limits
   */
  async checkTransactionAllowed(params: {
    person_id: string;
    transaction_type: 'purchase' | 'sale' | 'withdrawal';
    amount_usd: number;
  }): Promise<{ allowed: boolean; reason?: string }> {
    const limits = this.getTransactionLimits(params.person_id);

    // Check feature access
    if (params.transaction_type === 'purchase' && !limits.can_purchase_fractional) {
      return { allowed: false, reason: 'KYC verification required to make purchases' };
    }

    if (params.transaction_type === 'withdrawal' && !limits.can_withdraw_funds) {
      return { allowed: false, reason: 'KYC verification required to withdraw funds' };
    }

    // Check single transaction limit
    const max_single = params.transaction_type === 'purchase' ? limits.max_single_purchase_usd : limits.max_daily_purchase_usd;
    if (params.amount_usd > max_single) {
      return {
        allowed: false,
        reason: `Transaction exceeds single transaction limit of $${max_single.toFixed(2)}`,
      };
    }

    // Check daily limit
    const today = new Date().toISOString().split('T')[0];
    const dailySpent: any = this.db
      .prepare(
        `SELECT COALESCE(SUM(total_value_usd), 0) as total
         FROM trade_executions
         WHERE (buyer_person_id = ? OR seller_person_id = ?)
         AND DATE(matched_at) = ?`
      )
      .get(params.person_id, params.person_id, today);

    const max_daily = params.transaction_type === 'purchase' ? limits.max_daily_purchase_usd : limits.max_daily_purchase_usd;
    if (dailySpent.total + params.amount_usd > max_daily) {
      return {
        allowed: false,
        reason: `Transaction would exceed daily limit of $${max_daily.toFixed(2)}`,
      };
    }

    return { allowed: true };
  }

  /**
   * Log KYC audit event
   */
  private logAuditEvent(params: {
    verification_id: string;
    person_id: string;
    event_type: string;
    event_category: 'lifecycle' | 'review' | 'compliance' | 'limit_enforcement';
    old_status?: string;
    new_status?: string;
    change_reason?: string;
    triggered_by?: string;
    metadata?: Record<string, any>;
  }): void {
    const audit_id = randomUUID();

    this.db
      .prepare(
        `INSERT INTO kyc_audit_log (
          audit_id, verification_id, person_id, event_type, event_category,
          old_status, new_status, change_reason, metadata, triggered_by
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        audit_id,
        params.verification_id,
        params.person_id,
        params.event_type,
        params.event_category,
        params.old_status,
        params.new_status,
        params.change_reason,
        params.metadata ? JSON.stringify(params.metadata) : null,
        params.triggered_by || 'system'
      );
  }

  /**
   * Get default KYC provider from config
   */
  private getDefaultProvider(): 'persona' | 'stripe_identity' | 'manual' {
    const config: any = this.db
      .prepare("SELECT config_value FROM platform_config WHERE config_key = 'kyc_provider'")
      .get();

    return (config?.config_value as any) || 'persona';
  }

  /**
   * Store webhook from KYC provider
   */
  storeWebhook(params: {
    provider: string;
    provider_event_type: string;
    provider_event_id?: string;
    raw_payload: Record<string, any>;
    signature?: string;
    signature_verified: boolean;
    verification_id?: string;
    ip_address?: string;
  }): string {
    const webhook_id = randomUUID();

    this.db
      .prepare(
        `INSERT INTO kyc_provider_webhooks (
          webhook_id, verification_id, provider, provider_event_type, provider_event_id,
          raw_payload, signature, signature_verified, processing_status, ip_address
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)`
      )
      .run(
        webhook_id,
        params.verification_id,
        params.provider,
        params.provider_event_type,
        params.provider_event_id,
        JSON.stringify(params.raw_payload),
        params.signature,
        params.signature_verified ? 1 : 0,
        params.ip_address
      );

    this.logger.info(`Stored webhook ${webhook_id} from ${params.provider} (${params.provider_event_type})`);

    return webhook_id;
  }

  /**
   * Mark webhook as processed
   */
  markWebhookProcessed(webhook_id: string, error?: string): void {
    this.db
      .prepare(
        `UPDATE kyc_provider_webhooks
         SET processing_status = ?, processing_error = ?, processed_at = datetime('now')
         WHERE webhook_id = ?`
      )
      .run(error ? 'failed' : 'processed', error, webhook_id);
  }
}
