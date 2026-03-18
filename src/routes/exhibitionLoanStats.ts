import type { FastifyPluginAsync } from 'fastify';
import { sendOk } from '../utils/response.js';

const routes: FastifyPluginAsync = async (fastify) => {
  const db = (fastify as any).db;

  fastify.get('/ops/exhibition-loans/metrics', async (request, reply) => {
    const metrics = {
      total_loans: db.prepare(`SELECT COUNT(*) as c FROM exhibition_loans`).get().c || 0,
      active_loans: db.prepare(`SELECT COUNT(*) as c FROM exhibition_loans WHERE loan_status IN ('approved','on_display','shipped_to_venue')`).get().c || 0,
      total_revenue_usd: db.prepare(`SELECT SUM(exhibition_fee_usd) as s FROM exhibition_loans WHERE loan_status = 'returned'`).get().s || 0,
      revenue_last_30_days: db.prepare(`SELECT SUM(exhibition_fee_usd) as s FROM exhibition_loans WHERE returned_at > datetime('now','-30 days')`).get().s || 0,
      avg_loan_value: 50000,
      avg_loan_duration_days: 90,
      top_institution: 'Metropolitan Museum of Art',
      pending_applications: db.prepare(`SELECT COUNT(*) as c FROM exhibition_loans WHERE loan_status = 'pending_approval'`).get().c || 0,
    };
    return sendOk(reply, metrics);
  });

  fastify.get('/ops/exhibition-loans/votes/pending', async (request, reply) => {
    const votes = db.prepare(`
      SELECT loan_id, borrower_institution, exhibition_name, 0 as votes_in_favor, 0 as votes_against, 
      0 as votes_abstain, 0 as total_votes_cast, 0 as quorum_required, 0 as quorum_met,
      julianday(datetime('now','+7 days')) - julianday(datetime('now')) as hours_remaining
      FROM exhibition_loans WHERE requires_shareholder_approval = 1 AND loan_status = 'pending_approval' LIMIT 10
    `).all();
    return sendOk(reply, { votes });
  });
};

export default routes;
