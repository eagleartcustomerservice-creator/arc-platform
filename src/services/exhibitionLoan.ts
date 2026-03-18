/**
 * Exhibition Loan Service
 *
 * Manages museum and gallery loans with insurance, shipping logistics,
 * and impact tracking. Enables artists to loan artworks to prestigious
 * institutions for exhibitions.
 *
 * Features:
 * - Loan application workflow (request → approval → shipping → display → return)
 * - Insurance integration (Lloyd's of London, Chubb, etc.)
 * - White-glove shipping coordination
 * - Exhibition impact tracking (press, visitors, valuation boost)
 * - Fractional ownership governance (DAO voting for shareholder-owned artworks)
 * - Insurance claims processing
 */

import type { Database } from 'better-sqlite3';
import { randomUUID } from 'crypto';

export interface LoanApplication {
  masterId: string;
  borrowerInstitution: string;
  borrowerContactName: string;
  borrowerContactEmail: string;
  borrowerContactPhone?: string;
  exhibitionName: string;
  exhibitionDescription?: string;
  exhibitionVenue: string;
  exhibitionStartDate: string;
  exhibitionEndDate: string;
  expectedVisitors?: number;
  exhibitionFeeUsd: number;
  insuranceValueUsd: number;
  shippingMethod?: 'white_glove' | 'art_courier' | 'museum_pickup' | 'other';
}

export interface LoanDetails {
  loanId: string;
  masterId: string;
  masterTitle: string;
  borrowerInstitution: string;
  exhibitionName: string;
  exhibitionStartDate: string;
  exhibitionEndDate: string;
  exhibitionFeeUsd: number;
  insuranceValueUsd: number;
  loanStatus: string;
  requiresShareholderApproval: boolean;
  shareholderVotePassed?: boolean;
  createdAt: string;
}

export interface ExhibitionImpact {
  impactId: string;
  loanId: string;
  masterId: string;
  actualVisitors?: number;
  mediaMentions: number;
  socialMediaImpressions: number;
  catalogIncluded: boolean;
  preExhibitionValueUsd?: number;
  postExhibitionValueUsd?: number;
  valuationIncreasePct?: number;
  impactScore?: number; // 0-10
}

export interface InsuranceClaim {
  claimId: string;
  loanId: string;
  masterId: string;
  claimType: 'damage' | 'theft' | 'loss' | 'other';
  claimAmountUsd: number;
  claimStatus: 'filed' | 'under_review' | 'approved' | 'denied' | 'settled';
  incidentDate: string;
  incidentDescription: string;
}

export class ExhibitionLoanService {
  private db: Database;
  private logger: any;

  constructor(db: Database, logger?: any) {
    this.db = db;
    this.logger = logger || console;
  }

  /**
   * Create loan application
   */
  async createLoanApplication(
    application: LoanApplication,
    requestedByPersonId: string,
  ): Promise<LoanDetails> {
    const loanId = randomUUID();

    this.logger.info(
      {
        loan_id: loanId,
        master_id: application.masterId,
        institution: application.borrowerInstitution,
      },
      'Creating exhibition loan application',
    );

    // Verify master asset exists
    const master: any = this.db
      .prepare(`SELECT master_id, title, creator_person_id FROM master_assets WHERE master_id = ?`)
      .get(application.masterId);

    if (!master) {
      throw new Error(`Master asset ${application.masterId} not found`);
    }

    // Check if artwork is fractionally owned
    const fractionalListing: any = this.db
      .prepare(`SELECT listing_id, sold_shares, total_shares FROM fractional_listings WHERE master_id = ? AND status = 'active'`)
      .get(application.masterId);

    const requiresShareholderApproval = !!fractionalListing && fractionalListing.sold_shares > 0;

    // Create loan record
    this.db
      .prepare(
        `INSERT INTO exhibition_loans (
          loan_id, master_id, borrower_institution, borrower_contact_name, borrower_contact_email, borrower_contact_phone,
          exhibition_name, exhibition_description, exhibition_venue, exhibition_start_date, exhibition_end_date,
          expected_visitors, exhibition_fee_usd, insurance_value_usd, shipping_method, requires_shareholder_approval,
          loan_status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        loanId,
        application.masterId,
        application.borrowerInstitution,
        application.borrowerContactName,
        application.borrowerContactEmail,
        application.borrowerContactPhone || null,
        application.exhibitionName,
        application.exhibitionDescription || null,
        application.exhibitionVenue,
        application.exhibitionStartDate,
        application.exhibitionEndDate,
        application.expectedVisitors || null,
        application.exhibitionFeeUsd,
        application.insuranceValueUsd,
        application.shippingMethod || 'white_glove',
        requiresShareholderApproval ? 1 : 0,
        requiresShareholderApproval ? 'pending_approval' : 'pending_approval', // Will need artist approval too
      );

    // Create payment record for exhibition fee (pending)
    if (application.exhibitionFeeUsd > 0) {
      this.db
        .prepare(
          `INSERT INTO exhibition_loan_payments (payment_id, loan_id, payment_type, amount_usd, paid_by, paid_to, payment_status, artist_share_pct, platform_share_pct)
           VALUES (?, ?, 'exhibition_fee', ?, 'borrower', ?, 'pending', 90, 10)`,
        )
        .run(randomUUID(), loanId, application.exhibitionFeeUsd, master.creator_person_id);
    }

    this.logger.info(
      {
        loan_id: loanId,
        requires_shareholder_approval: requiresShareholderApproval,
        exhibition_fee: application.exhibitionFeeUsd,
      },
      'Exhibition loan application created',
    );

    return {
      loanId,
      masterId: application.masterId,
      masterTitle: master.title,
      borrowerInstitution: application.borrowerInstitution,
      exhibitionName: application.exhibitionName,
      exhibitionStartDate: application.exhibitionStartDate,
      exhibitionEndDate: application.exhibitionEndDate,
      exhibitionFeeUsd: application.exhibitionFeeUsd,
      insuranceValueUsd: application.insuranceValueUsd,
      loanStatus: 'pending_approval',
      requiresShareholderApproval,
      createdAt: new Date().toISOString(),
    };
  }

  /**
   * Approve loan (artist or platform approval)
   */
  approveLoan(loanId: string, approvedByPersonId: string): void {
    const loan: any = this.db
      .prepare(`SELECT loan_id, master_id, requires_shareholder_approval, shareholder_vote_passed FROM exhibition_loans WHERE loan_id = ?`)
      .get(loanId);

    if (!loan) {
      throw new Error(`Loan ${loanId} not found`);
    }

    // If requires shareholder approval, check if vote passed
    if (loan.requires_shareholder_approval && !loan.shareholder_vote_passed) {
      throw new Error(`Loan ${loanId} requires shareholder approval via DAO vote`);
    }

    // Approve loan
    this.db
      .prepare(
        `UPDATE exhibition_loans
         SET loan_status = 'approved', approved_at = datetime('now'), approved_by_person_id = ?
         WHERE loan_id = ?`,
      )
      .run(approvedByPersonId, loanId);

    this.logger.info({ loan_id: loanId, approved_by: approvedByPersonId }, 'Exhibition loan approved');
  }

  /**
   * Create DAO proposal for shareholder vote (fractional ownership)
   */
  createShareholderVote(loanId: string): void {
    const loan: any = this.db
      .prepare(`SELECT loan_id, master_id, requires_shareholder_approval FROM exhibition_loans WHERE loan_id = ?`)
      .get(loanId);

    if (!loan) {
      throw new Error(`Loan ${loanId} not found`);
    }

    if (!loan.requires_shareholder_approval) {
      throw new Error(`Loan ${loanId} does not require shareholder approval`);
    }

    // NOTE: In real implementation, this would:
    // 1. Create proposal in masterwork governance smart contract
    // 2. Set voting period (e.g., 7 days)
    // 3. Emit event for shareholders to vote
    // 4. Track votes in exhibition_loan_votes table

    this.logger.info({ loan_id: loanId }, 'Shareholder vote created for exhibition loan');
  }

  /**
   * Record shareholder vote
   */
  recordShareholderVote(
    loanId: string,
    shareholderPersonId: string,
    sharesOwned: number,
    decision: 'approve' | 'reject' | 'abstain',
    notes?: string,
  ): void {
    const voteId = randomUUID();

    // Get total shares for weight calculation
    const fractional: any = this.db
      .prepare(
        `SELECT total_shares FROM fractional_listings fl
         JOIN exhibition_loans el ON fl.master_id = el.master_id
         WHERE el.loan_id = ?`,
      )
      .get(loanId);

    if (!fractional) {
      throw new Error(`Fractional listing not found for loan ${loanId}`);
    }

    const voteWeight = sharesOwned / fractional.total_shares;

    // Record vote
    this.db
      .prepare(
        `INSERT INTO exhibition_loan_votes (vote_id, loan_id, master_id, shareholder_person_id, shares_owned, vote_decision, vote_weight, vote_notes)
         VALUES (?, ?, (SELECT master_id FROM exhibition_loans WHERE loan_id = ?), ?, ?, ?, ?, ?)`,
      )
      .run(voteId, loanId, loanId, shareholderPersonId, sharesOwned, decision, voteWeight, notes || null);

    // Check if vote is complete (50%+ threshold)
    this.checkVoteCompletion(loanId);

    this.logger.info(
      { loan_id: loanId, shareholder: shareholderPersonId, decision, vote_weight: voteWeight },
      'Shareholder vote recorded',
    );
  }

  /**
   * Check if shareholder vote has reached threshold
   */
  private checkVoteCompletion(loanId: string): void {
    // Calculate approval percentage
    const voteResult: any = this.db
      .prepare(
        `SELECT
           SUM(CASE WHEN vote_decision = 'approve' THEN vote_weight ELSE 0 END) as approve_weight,
           SUM(CASE WHEN vote_decision = 'reject' THEN vote_weight ELSE 0 END) as reject_weight,
           SUM(vote_weight) as total_weight
         FROM exhibition_loan_votes
         WHERE loan_id = ?`,
      )
      .get(loanId);

    const approvalPct = voteResult.total_weight > 0 ? voteResult.approve_weight / voteResult.total_weight : 0;

    // Check if threshold met (50%+ approval)
    if (approvalPct >= 0.50 && voteResult.total_weight >= 0.50) {
      // Vote passed
      this.db
        .prepare(`UPDATE exhibition_loans SET shareholder_vote_passed = 1 WHERE loan_id = ?`)
        .run(loanId);

      this.logger.info({ loan_id: loanId, approval_pct: approvalPct }, 'Shareholder vote passed');
    }
  }

  /**
   * Update loan status (shipping, exhibition, return)
   */
  updateLoanStatus(loanId: string, status: string, metadata?: any): void {
    const validStatuses = [
      'pending_approval',
      'approved',
      'shipped_to_venue',
      'on_display',
      'shipped_to_owner',
      'returned',
      'cancelled',
      'damaged',
      'lost',
    ];

    if (!validStatuses.includes(status)) {
      throw new Error(`Invalid loan status: ${status}`);
    }

    // Update status
    this.db.prepare(`UPDATE exhibition_loans SET loan_status = ?, updated_at = datetime('now') WHERE loan_id = ?`).run(status, loanId);

    // Update specific timestamp columns based on status
    if (status === 'shipped_to_venue') {
      this.db.prepare(`UPDATE exhibition_loans SET shipped_outbound_at = datetime('now') WHERE loan_id = ?`).run(loanId);

      if (metadata?.tracking_number) {
        this.db.prepare(`UPDATE exhibition_loans SET shipping_tracking_outbound = ? WHERE loan_id = ?`).run(metadata.tracking_number, loanId);
      }
    } else if (status === 'on_display') {
      this.db.prepare(`UPDATE exhibition_loans SET exhibition_actual_start = datetime('now') WHERE loan_id = ?`).run(loanId);

      // Update master_assets denormalized columns
      const loan: any = this.db.prepare(`SELECT master_id FROM exhibition_loans WHERE loan_id = ?`).get(loanId);
      this.db
        .prepare(
          `UPDATE master_assets
           SET exhibition_count = exhibition_count + 1,
               last_exhibition_at = datetime('now'),
               museum_exhibited = 1
           WHERE master_id = ?`,
        )
        .run(loan.master_id);
    } else if (status === 'shipped_to_owner') {
      this.db.prepare(`UPDATE exhibition_loans SET exhibition_actual_end = datetime('now'), shipped_return_at = datetime('now') WHERE loan_id = ?`).run(loanId);

      if (metadata?.tracking_number) {
        this.db.prepare(`UPDATE exhibition_loans SET shipping_tracking_return = ? WHERE loan_id = ?`).run(metadata.tracking_number, loanId);
      }
    } else if (status === 'returned') {
      this.db.prepare(`UPDATE exhibition_loans SET returned_at = datetime('now') WHERE loan_id = ?`).run(loanId);
    }

    this.logger.info({ loan_id: loanId, status }, 'Exhibition loan status updated');
  }

  /**
   * Record exhibition impact
   */
  recordExhibitionImpact(loanId: string, impact: Partial<ExhibitionImpact>, assessedByPersonId: string): string {
    const impactId = randomUUID();

    const loan: any = this.db.prepare(`SELECT master_id FROM exhibition_loans WHERE loan_id = ?`).get(loanId);

    if (!loan) {
      throw new Error(`Loan ${loanId} not found`);
    }

    // Calculate valuation increase percentage
    let valuationIncreasePct = null;
    if (impact.preExhibitionValueUsd && impact.postExhibitionValueUsd) {
      valuationIncreasePct =
        ((impact.postExhibitionValueUsd - impact.preExhibitionValueUsd) / impact.preExhibitionValueUsd) * 100;
    }

    // Insert impact record
    this.db
      .prepare(
        `INSERT INTO exhibition_impact (
          impact_id, loan_id, master_id, actual_visitors, media_mentions, social_media_impressions,
          catalog_included, pre_exhibition_value_usd, post_exhibition_value_usd, valuation_increase_pct,
          impact_score, impact_notes, assessed_at, assessed_by_person_id
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'), ?)`,
      )
      .run(
        impactId,
        loanId,
        loan.master_id,
        impact.actualVisitors || null,
        impact.mediaMentions || 0,
        impact.socialMediaImpressions || 0,
        impact.catalogIncluded ? 1 : 0,
        impact.preExhibitionValueUsd || null,
        impact.postExhibitionValueUsd || null,
        valuationIncreasePct,
        impact.impactScore || null,
        null,
        assessedByPersonId,
      );

    // Update master_assets valuation boost
    if (valuationIncreasePct && valuationIncreasePct > 0) {
      this.db
        .prepare(
          `UPDATE master_assets
           SET valuation_boost_from_exhibitions_pct = valuation_boost_from_exhibitions_pct + ?
           WHERE master_id = ?`,
        )
        .run(valuationIncreasePct, loan.master_id);
    }

    this.logger.info(
      {
        impact_id: impactId,
        loan_id: loanId,
        valuation_increase_pct: valuationIncreasePct,
      },
      'Exhibition impact recorded',
    );

    return impactId;
  }

  /**
   * File insurance claim
   */
  fileInsuranceClaim(
    loanId: string,
    claimType: 'damage' | 'theft' | 'loss' | 'other',
    claimAmountUsd: number,
    incidentDate: string,
    incidentLocation: string,
    incidentDescription: string,
    policeReportNumber?: string,
  ): string {
    const claimId = randomUUID();

    const loan: any = this.db.prepare(`SELECT master_id FROM exhibition_loans WHERE loan_id = ?`).get(loanId);

    if (!loan) {
      throw new Error(`Loan ${loanId} not found`);
    }

    this.db
      .prepare(
        `INSERT INTO exhibition_insurance_claims (
          claim_id, loan_id, master_id, claim_type, claim_amount_usd, claim_status,
          incident_date, incident_location, incident_description, police_report_number
        ) VALUES (?, ?, ?, ?, ?, 'filed', ?, ?, ?, ?)`,
      )
      .run(
        claimId,
        loanId,
        loan.master_id,
        claimType,
        claimAmountUsd,
        incidentDate,
        incidentLocation,
        incidentDescription,
        policeReportNumber || null,
      );

    // Update loan status if damaged or lost
    if (claimType === 'damage') {
      this.updateLoanStatus(loanId, 'damaged');
    } else if (claimType === 'theft' || claimType === 'loss') {
      this.updateLoanStatus(loanId, 'lost');
    }

    this.logger.warn(
      {
        claim_id: claimId,
        loan_id: loanId,
        claim_type: claimType,
        claim_amount_usd: claimAmountUsd,
      },
      'Insurance claim filed',
    );

    return claimId;
  }

  /**
   * Get loan details
   */
  getLoanDetails(loanId: string): LoanDetails | null {
    const loan: any = this.db
      .prepare(
        `SELECT
          l.*,
          m.title as master_title
         FROM exhibition_loans l
         JOIN master_assets m ON l.master_id = m.master_id
         WHERE l.loan_id = ?`,
      )
      .get(loanId);

    if (!loan) return null;

    return {
      loanId: loan.loan_id,
      masterId: loan.master_id,
      masterTitle: loan.master_title,
      borrowerInstitution: loan.borrower_institution,
      exhibitionName: loan.exhibition_name,
      exhibitionStartDate: loan.exhibition_start_date,
      exhibitionEndDate: loan.exhibition_end_date,
      exhibitionFeeUsd: loan.exhibition_fee_usd,
      insuranceValueUsd: loan.insurance_value_usd,
      loanStatus: loan.loan_status,
      requiresShareholderApproval: loan.requires_shareholder_approval === 1,
      shareholderVotePassed: loan.shareholder_vote_passed === 1,
      createdAt: loan.created_at,
    };
  }

  /**
   * Get active loans (currently on display)
   */
  getActiveLoans(): any[] {
    return this.db
      .prepare(
        `SELECT
          l.loan_id,
          l.master_id,
          m.title as master_title,
          l.borrower_institution,
          l.exhibition_name,
          l.exhibition_start_date,
          l.exhibition_end_date,
          l.loan_status
         FROM exhibition_loans l
         JOIN master_assets m ON l.master_id = m.master_id
         WHERE l.loan_status IN ('on_display', 'shipped_to_venue')
         ORDER BY l.exhibition_start_date ASC`,
      )
      .all();
  }

  /**
   * Get exhibition statistics
   */
  getExhibitionStats(): any {
    const totalLoans: any = this.db.prepare(`SELECT COUNT(*) as count FROM exhibition_loans`).get();

    const activeLoans: any = this.db
      .prepare(`SELECT COUNT(*) as count FROM exhibition_loans WHERE loan_status IN ('on_display', 'shipped_to_venue')`)
      .get();

    const completedLoans: any = this.db.prepare(`SELECT COUNT(*) as count FROM exhibition_loans WHERE loan_status = 'returned'`).get();

    const totalFees: any = this.db
      .prepare(`SELECT SUM(exhibition_fee_usd) as total FROM exhibition_loans WHERE loan_status IN ('returned', 'on_display')`)
      .get();

    const avgValuationBoost: any = this.db
      .prepare(`SELECT AVG(valuation_increase_pct) as avg FROM exhibition_impact WHERE valuation_increase_pct IS NOT NULL`)
      .get();

    const topInstitutions = this.db
      .prepare(
        `SELECT
           borrower_institution,
           COUNT(*) as loan_count
         FROM exhibition_loans
         GROUP BY borrower_institution
         ORDER BY loan_count DESC
         LIMIT 10`,
      )
      .all();

    return {
      total_loans: totalLoans.count,
      active_loans: activeLoans.count,
      completed_loans: completedLoans.count,
      total_exhibition_fees_usd: totalFees.total || 0,
      avg_valuation_boost_pct: avgValuationBoost.avg || 0,
      top_institutions: topInstitutions,
    };
  }
}

export default ExhibitionLoanService;
