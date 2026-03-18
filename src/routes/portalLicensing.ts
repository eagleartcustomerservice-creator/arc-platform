/**
 * Portal Licensing Routes — Authenticated API for ARC Rights & Licensing Hub
 *
 * This is the "enterprise control plane" backing the authenticated licensing experience.
 * All routes require authentication. Organization-scoped where applicable.
 *
 * Route groups:
 *   /portal/licensing/orgs          — Organization management
 *   /portal/licensing/catalog       — Rights catalog (browsing + search)
 *   /portal/licensing/licenses      — License grants (CRUD)
 *   /portal/licensing/deals         — Deal pipeline (CRUD + stage transitions)
 *   /portal/licensing/contracts     — Contract management (CRUD + signing)
 *   /portal/licensing/invoices      — Invoice tracking
 *   /portal/licensing/usage-reports — Usage reporting
 *   /portal/licensing/compliance    — Compliance events + dashboard
 *   /portal/licensing/teams         — Team + member management
 *   /portal/licensing/dashboard     — Aggregate stats
 *   /portal/licensing/artifacts     — Proof layer lookups
 */

import { FastifyPluginAsync } from 'fastify';
import { sendOk, sendError, toHttpError } from '../utils/response.js';
import { PortalLicensingService } from '../services/portalLicensing.js';

const portalLicensingRoutes: FastifyPluginAsync = async (fastify) => {
  const db = (fastify as any).db;
  const svc = new PortalLicensingService(db, fastify.log);

  // Helper to extract actor from request
  const actor = (req: any) => req.user?.person_id ?? req.user?.id ?? 'system';

  // ── Organizations ──────────────────────────────────────────────────────────

  fastify.post('/portal/licensing/orgs', async (request, reply) => {
    try {
      const org = svc.createOrg(request.body as any);
      return sendOk(reply, { org }, 201);
    } catch (err) { throw toHttpError(err); }
  });

  fastify.get('/portal/licensing/orgs', async (request, reply) => {
    try {
      const q = request.query as any;
      const orgs = svc.listOrgs({ org_type: q.org_type, status: q.status, limit: q.limit, offset: q.offset });
      return sendOk(reply, { orgs });
    } catch (err) { throw toHttpError(err); }
  });

  fastify.get('/portal/licensing/orgs/:org_id', async (request, reply) => {
    try {
      const { org_id } = request.params as { org_id: string };
      const org = svc.getOrg(org_id);
      return sendOk(reply, { org });
    } catch (err) { throw toHttpError(err); }
  });

  // ── Rights Catalog ─────────────────────────────────────────────────────────

  fastify.get('/portal/licensing/catalog', async (request, reply) => {
    try {
      const q = request.query as any;
      const catalog = svc.getCatalog({
        search: q.search, right_type: q.right_type, territory: q.territory,
        artist: q.artist, available_only: true, limit: q.limit, offset: q.offset,
      });
      return sendOk(reply, { catalog });
    } catch (err) { throw toHttpError(err); }
  });

  fastify.post('/portal/licensing/rights', async (request, reply) => {
    try {
      const right = svc.createRight(request.body as any);
      return sendOk(reply, { right }, 201);
    } catch (err) { throw toHttpError(err); }
  });

  fastify.get('/portal/licensing/rights', async (request, reply) => {
    try {
      const q = request.query as any;
      const rights = svc.listRights({ asset_id: q.asset_id, right_type: q.right_type, available: q.available !== 'false' });
      return sendOk(reply, { rights });
    } catch (err) { throw toHttpError(err); }
  });

  // ── Licenses ───────────────────────────────────────────────────────────────

  fastify.post('/portal/licensing/licenses', async (request, reply) => {
    try {
      const license = svc.createLicense(request.body as any, actor(request));
      return sendOk(reply, { license }, 201);
    } catch (err) { throw toHttpError(err); }
  });

  fastify.get('/portal/licensing/licenses', async (request, reply) => {
    try {
      const q = request.query as any;
      const licenses = svc.listLicenses({ org_id: q.org_id, asset_id: q.asset_id, status: q.status, deal_id: q.deal_id });
      return sendOk(reply, { licenses });
    } catch (err) { throw toHttpError(err); }
  });

  fastify.get('/portal/licensing/licenses/:license_id', async (request, reply) => {
    try {
      const { license_id } = request.params as { license_id: string };
      const license = svc.getLicense(license_id);
      return sendOk(reply, { license });
    } catch (err) { throw toHttpError(err); }
  });

  fastify.patch('/portal/licensing/licenses/:license_id/status', async (request, reply) => {
    try {
      const { license_id } = request.params as { license_id: string };
      const { status } = request.body as { status: string };
      const license = svc.updateLicenseStatus(license_id, status as any, actor(request));
      return sendOk(reply, { license });
    } catch (err) { throw toHttpError(err); }
  });

  // ── Deals ──────────────────────────────────────────────────────────────────

  fastify.post('/portal/licensing/deals', async (request, reply) => {
    try {
      const deal = svc.createDeal(request.body as any, actor(request));
      return sendOk(reply, { deal }, 201);
    } catch (err) { throw toHttpError(err); }
  });

  fastify.get('/portal/licensing/deals', async (request, reply) => {
    try {
      const q = request.query as any;
      const deals = svc.listDeals({ org_id: q.org_id, stage: q.stage, priority: q.priority, assignee_id: q.assignee_id });
      return sendOk(reply, { deals });
    } catch (err) { throw toHttpError(err); }
  });

  fastify.get('/portal/licensing/deals/:deal_id', async (request, reply) => {
    try {
      const { deal_id } = request.params as { deal_id: string };
      const deal = svc.getDeal(deal_id);
      return sendOk(reply, { deal });
    } catch (err) { throw toHttpError(err); }
  });

  fastify.patch('/portal/licensing/deals/:deal_id/stage', async (request, reply) => {
    try {
      const { deal_id } = request.params as { deal_id: string };
      const { stage, reason } = request.body as { stage: string; reason?: string };
      const deal = svc.advanceDealStage(deal_id, stage as any, actor(request), reason);
      return sendOk(reply, { deal });
    } catch (err) { throw toHttpError(err); }
  });

  fastify.post('/portal/licensing/deals/:deal_id/messages', async (request, reply) => {
    try {
      const { deal_id } = request.params as { deal_id: string };
      const { body: msgBody } = request.body as { body: string };
      const message = svc.addDealMessage(deal_id, actor(request), 'User', msgBody);
      return sendOk(reply, { message }, 201);
    } catch (err) { throw toHttpError(err); }
  });

  fastify.post('/portal/licensing/deals/:deal_id/assets', async (request, reply) => {
    try {
      const { deal_id } = request.params as { deal_id: string };
      const { asset_id, right_ids, notes } = request.body as any;
      svc.addDealAsset(deal_id, asset_id, right_ids, notes);
      return sendOk(reply, { ok: true }, 201);
    } catch (err) { throw toHttpError(err); }
  });

  // ── Contracts ──────────────────────────────────────────────────────────────

  fastify.post('/portal/licensing/contracts', async (request, reply) => {
    try {
      const contract = svc.createContract(request.body as any, actor(request));
      return sendOk(reply, { contract }, 201);
    } catch (err) { throw toHttpError(err); }
  });

  fastify.get('/portal/licensing/contracts', async (request, reply) => {
    try {
      const q = request.query as any;
      const contracts = svc.listContracts({ deal_id: q.deal_id, org_id: q.org_id, status: q.status });
      return sendOk(reply, { contracts });
    } catch (err) { throw toHttpError(err); }
  });

  fastify.get('/portal/licensing/contracts/:contract_id', async (request, reply) => {
    try {
      const { contract_id } = request.params as { contract_id: string };
      const contract = svc.getContract(contract_id);
      return sendOk(reply, { contract });
    } catch (err) { throw toHttpError(err); }
  });

  fastify.patch('/portal/licensing/contracts/:contract_id/status', async (request, reply) => {
    try {
      const { contract_id } = request.params as { contract_id: string };
      const { status } = request.body as { status: string };
      const contract = svc.updateContractStatus(contract_id, status as any, actor(request));
      return sendOk(reply, { contract });
    } catch (err) { throw toHttpError(err); }
  });

  fastify.post('/portal/licensing/contracts/:contract_id/sign', async (request, reply) => {
    try {
      const { contract_id } = request.params as { contract_id: string };
      const { signer_name, signer_email } = request.body as { signer_name: string; signer_email: string };
      const contract = svc.signContract(contract_id, signer_name, signer_email);
      return sendOk(reply, { contract });
    } catch (err) { throw toHttpError(err); }
  });

  // ── Invoices ───────────────────────────────────────────────────────────────

  fastify.post('/portal/licensing/invoices', async (request, reply) => {
    try {
      const invoice = svc.createInvoice(request.body as any);
      return sendOk(reply, { invoice }, 201);
    } catch (err) { throw toHttpError(err); }
  });

  fastify.get('/portal/licensing/invoices', async (request, reply) => {
    try {
      const q = request.query as any;
      const invoices = svc.listInvoices({ org_id: q.org_id, status: q.status });
      return sendOk(reply, { invoices });
    } catch (err) { throw toHttpError(err); }
  });

  fastify.get('/portal/licensing/invoices/:invoice_id', async (request, reply) => {
    try {
      const { invoice_id } = request.params as { invoice_id: string };
      const invoice = svc.getInvoice(invoice_id);
      return sendOk(reply, { invoice });
    } catch (err) { throw toHttpError(err); }
  });

  // ── Usage Reports ──────────────────────────────────────────────────────────

  fastify.post('/portal/licensing/usage-reports', async (request, reply) => {
    try {
      const report = svc.createUsageReport(request.body as any, actor(request));
      return sendOk(reply, { report }, 201);
    } catch (err) { throw toHttpError(err); }
  });

  fastify.get('/portal/licensing/usage-reports', async (request, reply) => {
    try {
      const q = request.query as any;
      const reports = svc.listUsageReports({ license_id: q.license_id, org_id: q.org_id, status: q.status });
      return sendOk(reply, { reports });
    } catch (err) { throw toHttpError(err); }
  });

  fastify.patch('/portal/licensing/usage-reports/:report_id/submit', async (request, reply) => {
    try {
      const { report_id } = request.params as { report_id: string };
      const report = svc.submitUsageReport(report_id, actor(request));
      return sendOk(reply, { report });
    } catch (err) { throw toHttpError(err); }
  });

  // ── Compliance ─────────────────────────────────────────────────────────────

  fastify.post('/portal/licensing/compliance/events', async (request, reply) => {
    try {
      const event = svc.createComplianceEvent(request.body as any, actor(request));
      return sendOk(reply, { event }, 201);
    } catch (err) { throw toHttpError(err); }
  });

  fastify.get('/portal/licensing/compliance/events', async (request, reply) => {
    try {
      const q = request.query as any;
      const events = svc.listComplianceEvents({ org_id: q.org_id, license_id: q.license_id, event_type: q.event_type, severity: q.severity });
      return sendOk(reply, { events });
    } catch (err) { throw toHttpError(err); }
  });

  fastify.get('/portal/licensing/compliance/dashboard/:org_id', async (request, reply) => {
    try {
      const { org_id } = request.params as { org_id: string };
      const dashboard = svc.getComplianceDashboard(org_id);
      return sendOk(reply, { dashboard });
    } catch (err) { throw toHttpError(err); }
  });

  // ── Teams ──────────────────────────────────────────────────────────────────

  fastify.post('/portal/licensing/teams', async (request, reply) => {
    try {
      const { org_id, name, description } = request.body as any;
      const team = svc.createTeam(org_id, name, description);
      return sendOk(reply, { team }, 201);
    } catch (err) { throw toHttpError(err); }
  });

  fastify.get('/portal/licensing/teams/:org_id', async (request, reply) => {
    try {
      const { org_id } = request.params as { org_id: string };
      const teams = svc.listTeams(org_id);
      return sendOk(reply, { teams });
    } catch (err) { throw toHttpError(err); }
  });

  fastify.post('/portal/licensing/teams/:team_id/members', async (request, reply) => {
    try {
      const { team_id } = request.params as { team_id: string };
      const body = request.body as any;
      const member = svc.addTeamMember({ team_id, ...body });
      return sendOk(reply, { member }, 201);
    } catch (err) { throw toHttpError(err); }
  });

  fastify.get('/portal/licensing/teams/:team_id/members', async (request, reply) => {
    try {
      const { team_id } = request.params as { team_id: string };
      const members = svc.listTeamMembers(team_id);
      return sendOk(reply, { members });
    } catch (err) { throw toHttpError(err); }
  });

  // ── Dashboard ──────────────────────────────────────────────────────────────

  fastify.get('/portal/licensing/dashboard', async (request, reply) => {
    try {
      const q = request.query as any;
      const stats = svc.getDashboardStats(q.org_id);
      return sendOk(reply, { stats });
    } catch (err) { throw toHttpError(err); }
  });

  // ── Proof Artifacts ────────────────────────────────────────────────────────

  fastify.get('/portal/licensing/artifacts/:entity_type/:entity_id', async (request, reply) => {
    try {
      const { entity_type, entity_id } = request.params as { entity_type: string; entity_id: string };
      const artifacts = svc.getArtifacts(entity_type, entity_id);
      return sendOk(reply, { artifacts });
    } catch (err) { throw toHttpError(err); }
  });

  // ── Requests (admin view) ──────────────────────────────────────────────────

  fastify.get('/portal/licensing/requests', async (request, reply) => {
    try {
      const q = request.query as any;
      const requests = svc.listRequests({ status: q.status, request_type: q.request_type });
      return sendOk(reply, { requests });
    } catch (err) { throw toHttpError(err); }
  });

  fastify.get('/portal/licensing/requests/:request_id', async (request, reply) => {
    try {
      const { request_id } = request.params as { request_id: string };
      const req = svc.getRequest(request_id);
      return sendOk(reply, { request: req });
    } catch (err) { throw toHttpError(err); }
  });
};

export default portalLicensingRoutes;
