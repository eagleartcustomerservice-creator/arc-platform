/**
 * Exhibition Loan Routes
 *
 * API endpoints for museum and gallery loan management.
 * Includes loan applications, approval workflow, tracking, and impact reporting.
 */

import type { FastifyInstance } from 'fastify';
import { ExhibitionLoanService } from '../services/exhibitionLoan.js';
import { getMutationContext } from '../services/mutationGate.js';
import { sendOk, sendError } from '../utils/response.js';

export default async function exhibitionLoanRoutes(fastify: FastifyInstance) {
  const db = (fastify as any).db;

  // ──────────────────────────────────────────────────────────────────────────
  // POST /ops/exhibition-loans - Create loan application
  // ──────────────────────────────────────────────────────────────────────────

  fastify.post('/ops/exhibition-loans', async (request, reply) => {
    const ctx = getMutationContext(request, reply);
    const application = request.body as any;

    if (!application.master_id || !application.borrower_institution || !application.exhibition_name) {
      return sendError(reply, 400, 'INVALID_REQUEST', 'master_id, borrower_institution, and exhibition_name are required');
    }

    try {
      const loanService = new ExhibitionLoanService(db, ctx.logger);
      const loan = await loanService.createLoanApplication(application, ctx.actor.actor_person_id);

      ctx.logger.info({ loan_id: loan.loanId, master_id: application.master_id }, 'Exhibition loan application created');

      return sendOk(reply, loan, 201);
    } catch (error: any) {
      return sendError(reply, 500, 'LOAN_CREATION_FAILED', error.message);
    }
  });

  // ──────────────────────────────────────────────────────────────────────────
  // GET /ops/exhibition-loans - List loans
  // ──────────────────────────────────────────────────────────────────────────

  fastify.get('/ops/exhibition-loans', async (request, reply) => {
    const { status, institution, limit = 50 } = request.query as any;

    let query = `
      SELECT
        l.loan_id,
        l.master_id,
        m.title as master_title,
        l.borrower_institution,
        l.exhibition_name,
        l.exhibition_start_date,
        l.exhibition_end_date,
        l.exhibition_fee_usd,
        l.insurance_value_usd,
        l.loan_status,
        l.requires_shareholder_approval,
        l.created_at
      FROM exhibition_loans l
      JOIN master_assets m ON l.master_id = m.master_id
      WHERE 1=1
    `;

    const params: any[] = [];

    if (status) {
      query += ` AND l.loan_status = ?`;
      params.push(status);
    }

    if (institution) {
      query += ` AND l.borrower_institution LIKE ?`;
      params.push(`%${institution}%`);
    }

    query += ` ORDER BY l.created_at DESC LIMIT ?`;
    params.push(limit);

    const loans = db.prepare(query).all(...params);

    return sendOk(reply, { loans, total: loans.length });
  });

  // ──────────────────────────────────────────────────────────────────────────
  // GET /ops/exhibition-loans/:loan_id - Get loan details
  // ──────────────────────────────────────────────────────────────────────────

  fastify.get('/ops/exhibition-loans/:loan_id', async (request, reply) => {
    const { loan_id } = request.params as { loan_id: string };

    const loanService = new ExhibitionLoanService(db, fastify.log);
    const loan = loanService.getLoanDetails(loan_id);

    if (!loan) {
      return sendError(reply, 404, 'NOT_FOUND', `Loan ${loan_id} not found`);
    }

    // Get full loan record with all details
    const fullLoan = db.prepare(`SELECT * FROM exhibition_loans WHERE loan_id = ?`).get(loan_id);

    return sendOk(reply, fullLoan);
  });

  // ──────────────────────────────────────────────────────────────────────────
  // POST /ops/exhibition-loans/:loan_id/approve - Approve loan
  // ──────────────────────────────────────────────────────────────────────────

  fastify.post('/ops/exhibition-loans/:loan_id/approve', async (request, reply) => {
    const ctx = getMutationContext(request, reply);
    const { loan_id } = request.params as { loan_id: string };

    try {
      const loanService = new ExhibitionLoanService(db, ctx.logger);
      loanService.approveLoan(loan_id, ctx.actor.actor_person_id);

      return sendOk(reply, {
        loan_id,
        approved_by: ctx.actor.actor_person_id,
        approved_at: new Date().toISOString(),
      });
    } catch (error: any) {
      return sendError(reply, 400, 'APPROVAL_FAILED', error.message);
    }
  });

  // ──────────────────────────────────────────────────────────────────────────
  // POST /ops/exhibition-loans/:loan_id/status - Update loan status
  // ──────────────────────────────────────────────────────────────────────────

  fastify.post('/ops/exhibition-loans/:loan_id/status', async (request, reply) => {
    const ctx = getMutationContext(request, reply);
    const { loan_id } = request.params as { loan_id: string };
    const { status, metadata } = request.body as { status: string; metadata?: any };

    if (!status) {
      return sendError(reply, 400, 'INVALID_REQUEST', 'status is required');
    }

    try {
      const loanService = new ExhibitionLoanService(db, ctx.logger);
      loanService.updateLoanStatus(loan_id, status, metadata);

      return sendOk(reply, { loan_id, status, updated_at: new Date().toISOString() });
    } catch (error: any) {
      return sendError(reply, 400, 'STATUS_UPDATE_FAILED', error.message);
    }
  });

  // ──────────────────────────────────────────────────────────────────────────
  // POST /ops/exhibition-loans/:loan_id/impact - Record exhibition impact
  // ──────────────────────────────────────────────────────────────────────────

  fastify.post('/ops/exhibition-loans/:loan_id/impact', async (request, reply) => {
    const ctx = getMutationContext(request, reply);
    const { loan_id } = request.params as { loan_id: string };
    const impact = request.body as any;

    try {
      const loanService = new ExhibitionLoanService(db, ctx.logger);
      const impactId = loanService.recordExhibitionImpact(loan_id, impact, ctx.actor.actor_person_id);

      return sendOk(reply, { impact_id: impactId, loan_id }, 201);
    } catch (error: any) {
      return sendError(reply, 400, 'IMPACT_RECORDING_FAILED', error.message);
    }
  });

  // ──────────────────────────────────────────────────────────────────────────
  // POST /ops/exhibition-loans/:loan_id/claim - File insurance claim
  // ──────────────────────────────────────────────────────────────────────────

  fastify.post('/ops/exhibition-loans/:loan_id/claim', async (request, reply) => {
    const ctx = getMutationContext(request, reply);
    const { loan_id } = request.params as { loan_id: string };
    const {
      claim_type,
      claim_amount_usd,
      incident_date,
      incident_location,
      incident_description,
      police_report_number,
    } = request.body as any;

    if (!claim_type || !claim_amount_usd || !incident_date || !incident_location || !incident_description) {
      return sendError(reply, 400, 'INVALID_REQUEST', 'Missing required claim fields');
    }

    try {
      const loanService = new ExhibitionLoanService(db, ctx.logger);
      const claimId = loanService.fileInsuranceClaim(
        loan_id,
        claim_type,
        claim_amount_usd,
        incident_date,
        incident_location,
        incident_description,
        police_report_number,
      );

      return sendOk(reply, { claim_id: claimId, loan_id, claim_status: 'filed' }, 201);
    } catch (error: any) {
      return sendError(reply, 400, 'CLAIM_FILING_FAILED', error.message);
    }
  });

  // ──────────────────────────────────────────────────────────────────────────
  // POST /ops/exhibition-loans/:loan_id/vote - Cast shareholder vote
  // ──────────────────────────────────────────────────────────────────────────

  fastify.post('/ops/exhibition-loans/:loan_id/vote', async (request, reply) => {
    const ctx = getMutationContext(request, reply);
    const { loan_id } = request.params as { loan_id: string };
    const { decision, notes } = request.body as { decision: 'approve' | 'reject' | 'abstain'; notes?: string };

    if (!decision) {
      return sendError(reply, 400, 'INVALID_REQUEST', 'decision is required');
    }

    try {
      // Get shareholder's shares owned
      const shareholder: any = db.prepare(`
        SELECT shares_owned
        FROM fractional_shareholders fs
        JOIN exhibition_loans el ON fs.master_id = el.master_id
        WHERE el.loan_id = ? AND fs.person_id = ?
      `).get(loan_id, ctx.actor.actor_person_id);

      if (!shareholder) {
        return sendError(reply, 403, 'NOT_SHAREHOLDER', 'You do not own shares in this artwork');
      }

      const loanService = new ExhibitionLoanService(db, ctx.logger);
      loanService.recordShareholderVote(
        loan_id,
        ctx.actor.actor_person_id,
        shareholder.shares_owned,
        decision,
        notes,
      );

      return sendOk(reply, {
        loan_id,
        voted_by: ctx.actor.actor_person_id,
        decision,
        shares_owned: shareholder.shares_owned,
      });
    } catch (error: any) {
      return sendError(reply, 400, 'VOTE_FAILED', error.message);
    }
  });

  // ──────────────────────────────────────────────────────────────────────────
  // GET /ops/exhibition-loans/active - Get active loans
  // ──────────────────────────────────────────────────────────────────────────

  fastify.get('/ops/exhibition-loans/active', async (request, reply) => {
    const loanService = new ExhibitionLoanService(db, fastify.log);
    const activeLoans = loanService.getActiveLoans();

    return sendOk(reply, { loans: activeLoans, total: activeLoans.length });
  });

  // ──────────────────────────────────────────────────────────────────────────
  // GET /ops/exhibition-loans/stats - Get exhibition statistics
  // ──────────────────────────────────────────────────────────────────────────

  fastify.get('/ops/exhibition-loans/stats', async (request, reply) => {
    const loanService = new ExhibitionLoanService(db, fastify.log);
    const stats = loanService.getExhibitionStats();

    return sendOk(reply, stats);
  });

  // ──────────────────────────────────────────────────────────────────────────
  // GET /ops/institutions - List institutions
  // ──────────────────────────────────────────────────────────────────────────

  fastify.get('/ops/institutions', async (request, reply) => {
    const { verified, type, limit = 50 } = request.query as any;

    let query = `SELECT * FROM institutions WHERE 1=1`;
    const params: any[] = [];

    if (verified !== undefined) {
      query += ` AND verified = ?`;
      params.push(verified ? 1 : 0);
    }

    if (type) {
      query += ` AND institution_type = ?`;
      params.push(type);
    }

    query += ` ORDER BY trust_score DESC, total_loans_count DESC LIMIT ?`;
    params.push(limit);

    const institutions = db.prepare(query).all(...params);

    return sendOk(reply, { institutions, total: institutions.length });
  });

  // ──────────────────────────────────────────────────────────────────────────
  // POST /ops/institutions - Create/register institution
  // ──────────────────────────────────────────────────────────────────────────

  fastify.post('/ops/institutions', async (request, reply) => {
    const ctx = getMutationContext(request, reply);
    const institution = request.body as any;

    if (!institution.institution_name || !institution.institution_type || !institution.country) {
      return sendError(reply, 400, 'INVALID_REQUEST', 'institution_name, institution_type, and country are required');
    }

    const institutionId = `inst-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;

    try {
      db.prepare(`
        INSERT INTO institutions (
          institution_id, institution_name, institution_type, primary_contact_name,
          primary_contact_email, primary_contact_phone, mailing_address, city, state,
          country, postal_code, website_url, accreditation, annual_visitors, founded_year
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        institutionId,
        institution.institution_name,
        institution.institution_type,
        institution.primary_contact_name || null,
        institution.primary_contact_email || null,
        institution.primary_contact_phone || null,
        institution.mailing_address || null,
        institution.city || null,
        institution.state || null,
        institution.country,
        institution.postal_code || null,
        institution.website_url || null,
        institution.accreditation || null,
        institution.annual_visitors || null,
        institution.founded_year || null,
      );

      return sendOk(reply, { institution_id: institutionId }, 201);
    } catch (error: any) {
      return sendError(reply, 400, 'INSTITUTION_CREATION_FAILED', error.message);
    }
  });
}
