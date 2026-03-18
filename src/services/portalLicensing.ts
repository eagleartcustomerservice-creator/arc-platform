/**
 * Portal Licensing Service — Enterprise Rights & Licensing Hub
 *
 * Orchestrates: organizations, rights catalog, licenses, deals, contracts,
 * usage reports, compliance events, approval workflows, and proof artifacts.
 *
 * This is the "enterprise control plane" backing the ARC Rights & Licensing Hub.
 */

import { createHash, randomUUID } from 'crypto';
import type { Database } from 'better-sqlite3';
import type { FastifyBaseLogger } from 'fastify';

// ── Types ────────────────────────────────────────────────────────────────────

export type RightType = 'print' | 'web' | 'broadcast' | 'exhibit' | 'merch' |
  'editorial' | 'commercial' | 'derivative' | 'archive' | 'educational' | 'nft' | 'sublicense';

export type OrgType = 'brand' | 'agency' | 'museum' | 'university' | 'publisher' |
  'production_studio' | 'corporate_art_program' | 'gallery' | 'other';

export type DealStage = 'inquiry' | 'qualified' | 'proposal' | 'negotiation' |
  'legal_review' | 'pending_approval' | 'approved' | 'signing' | 'active' |
  'renewal' | 'closed_won' | 'closed_lost';

export type LicenseStatus = 'draft' | 'pending_approval' | 'active' | 'suspended' |
  'expired' | 'terminated' | 'revoked';

export type ContractStatus = 'draft' | 'review' | 'pending_signature' | 'signed' |
  'countersigned' | 'active' | 'expired' | 'terminated' | 'voided';

export type ComplianceEventType = 'breach' | 'late_report' | 'term_expiration' |
  'cap_exceeded' | 'territory_violation' | 'audit_triggered' | 'audit_completed' |
  'warning' | 'resolved' | 'escalated';

export interface CreateOrgInput {
  name: string;
  org_type: OrgType;
  domain?: string;
  billing_email?: string;
  billing_address?: string;
  tax_id?: string;
  tier?: 'standard' | 'premium' | 'enterprise';
}

export interface CreateRightInput {
  asset_id: string;
  right_type: RightType;
  description?: string;
  territory?: string;
  exclusivity?: 'exclusive' | 'non-exclusive';
  pricing_model?: string;
  base_price_cents?: number;
  currency?: string;
}

export interface CreateLicenseInput {
  right_id: string;
  asset_id: string;
  org_id: string;
  deal_id?: string;
  territory?: string;
  channel: string;
  exclusivity?: 'exclusive' | 'non-exclusive';
  start_date: string;
  end_date?: string;
  auto_renew?: boolean;
  max_impressions?: number;
  max_units?: number;
  max_seats?: number;
  max_runs?: number;
  fee_cents: number;
  fee_model?: string;
  revenue_share_pct?: number;
  currency?: string;
  notes?: string;
}

export interface CreateDealInput {
  org_id: string;
  title: string;
  description?: string;
  priority?: string;
  total_value_cents?: number;
  currency?: string;
  source?: string;
  requester_id?: string;
  expected_close?: string;
}

export interface CreateContractInput {
  deal_id: string;
  org_id: string;
  title: string;
  document_url?: string;
  effective_date?: string;
  expiration_date?: string;
  governing_law?: string;
}

export interface CreateUsageReportInput {
  license_id: string;
  org_id: string;
  period_start: string;
  period_end: string;
  impressions?: number;
  units_used?: number;
  revenue_cents?: number;
  evidence_url?: string;
  notes?: string;
}

export interface LicensingRequestInput {
  contact_name: string;
  contact_email: string;
  contact_phone?: string;
  organization?: string;
  org_type?: string;
  website?: string;
  request_type: string;
  description?: string;
  asset_ids?: string[];
  rights_needed?: string[];
  territories?: string[];
  budget_range?: string;
  timeline?: string;
  source?: string;
  utm?: Record<string, string>;
}

// ── Valid stage transitions ──────────────────────────────────────────────

const DEAL_TRANSITIONS: Record<string, DealStage[]> = {
  inquiry: ['qualified', 'closed_lost'],
  qualified: ['proposal', 'closed_lost'],
  proposal: ['negotiation', 'closed_lost'],
  negotiation: ['legal_review', 'proposal', 'closed_lost'],
  legal_review: ['pending_approval', 'negotiation', 'closed_lost'],
  pending_approval: ['approved', 'negotiation', 'closed_lost'],
  approved: ['signing', 'closed_lost'],
  signing: ['active', 'closed_lost'],
  active: ['renewal', 'closed_won', 'closed_lost'],
  renewal: ['active', 'closed_won', 'closed_lost'],
  closed_won: [],
  closed_lost: [],
};

// ── Service ──────────────────────────────────────────────────────────────────

export class PortalLicensingService {
  constructor(
    private readonly db: Database,
    private readonly log: FastifyBaseLogger,
  ) {}

  // ─── Organizations ─────────────────────────────────────────────────────────

  createOrg(input: CreateOrgInput): any {
    const org_id = `org_${randomUUID().slice(0, 12)}`;
    this.db.prepare(`
      INSERT INTO licensing_organizations (org_id, name, org_type, domain, billing_email, billing_address, tax_id, tier)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(org_id, input.name, input.org_type, input.domain ?? null,
      input.billing_email ?? null, input.billing_address ?? null,
      input.tax_id ?? null, input.tier ?? 'standard');
    this.log.info({ org_id, name: input.name }, 'licensing org created');
    return this.getOrg(org_id);
  }

  getOrg(org_id: string): any {
    const row = this.db.prepare('SELECT * FROM licensing_organizations WHERE org_id = ?').get(org_id);
    if (!row) throw new Error(`Organization ${org_id} not found`);
    return row;
  }

  listOrgs(filters: { org_type?: string; status?: string; limit?: number; offset?: number } = {}): any {
    let sql = 'SELECT * FROM licensing_organizations WHERE 1=1';
    const params: any[] = [];
    if (filters.org_type) { sql += ' AND org_type = ?'; params.push(filters.org_type); }
    if (filters.status) { sql += ' AND status = ?'; params.push(filters.status); }
    sql += ' ORDER BY created_at DESC LIMIT ? OFFSET ?';
    params.push(filters.limit ?? 50, filters.offset ?? 0);
    return this.db.prepare(sql).all(...params);
  }

  // ─── Rights Catalog ────────────────────────────────────────────────────────

  createRight(input: CreateRightInput): any {
    const right_id = `right_${randomUUID().slice(0, 12)}`;
    this.db.prepare(`
      INSERT INTO licensing_rights (right_id, asset_id, right_type, description, territory, exclusivity, pricing_model, base_price_cents, currency)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(right_id, input.asset_id, input.right_type, input.description ?? null,
      input.territory ?? 'worldwide', input.exclusivity ?? 'non-exclusive',
      input.pricing_model ?? 'flat', input.base_price_cents ?? 0,
      input.currency ?? 'USD');
    return this.getRight(right_id);
  }

  getRight(right_id: string): any {
    return this.db.prepare('SELECT * FROM licensing_rights WHERE right_id = ?').get(right_id);
  }

  listRights(filters: { asset_id?: string; right_type?: string; available?: boolean; limit?: number; offset?: number } = {}): any {
    let sql = 'SELECT * FROM licensing_rights WHERE 1=1';
    const params: any[] = [];
    if (filters.asset_id) { sql += ' AND asset_id = ?'; params.push(filters.asset_id); }
    if (filters.right_type) { sql += ' AND right_type = ?'; params.push(filters.right_type); }
    if (filters.available !== undefined) { sql += ' AND available = ?'; params.push(filters.available ? 1 : 0); }
    sql += ' ORDER BY created_at DESC LIMIT ? OFFSET ?';
    params.push(filters.limit ?? 50, filters.offset ?? 0);
    return this.db.prepare(sql).all(...params);
  }

  // ─── Catalog (public-facing asset + rights view) ───────────────────────────

  getCatalog(filters: {
    search?: string; right_type?: string; territory?: string;
    media_type?: string; artist?: string; available_only?: boolean;
    limit?: number; offset?: number;
  } = {}): any {
    let sql = `
      SELECT lr.*, ma.title AS asset_title, ma.creator_person_id AS artist_id,
             p.display_name AS artist_name, ma.lifecycle_phase AS asset_status
      FROM licensing_rights lr
      LEFT JOIN master_assets ma ON lr.asset_id = ma.master_id
      LEFT JOIN people p ON ma.creator_person_id = p.person_id
      WHERE lr.available = 1
    `;
    const params: any[] = [];
    if (filters.search) {
      sql += ' AND (ma.title LIKE ? OR p.display_name LIKE ? OR lr.description LIKE ?)';
      const term = `%${filters.search}%`;
      params.push(term, term, term);
    }
    if (filters.right_type) { sql += ' AND lr.right_type = ?'; params.push(filters.right_type); }
    if (filters.territory) { sql += ' AND lr.territory = ?'; params.push(filters.territory); }
    sql += ' ORDER BY lr.created_at DESC LIMIT ? OFFSET ?';
    params.push(filters.limit ?? 50, filters.offset ?? 0);
    const items = this.db.prepare(sql).all(...params);

    // Count
    let countSql = `SELECT COUNT(*) as total FROM licensing_rights lr
      LEFT JOIN master_assets ma ON lr.asset_id = ma.master_id
      LEFT JOIN people p ON ma.creator_person_id = p.person_id
      WHERE lr.available = 1`;
    const countParams: any[] = [];
    if (filters.search) {
      countSql += ' AND (ma.title LIKE ? OR p.display_name LIKE ? OR lr.description LIKE ?)';
      const term = `%${filters.search}%`;
      countParams.push(term, term, term);
    }
    if (filters.right_type) { countSql += ' AND lr.right_type = ?'; countParams.push(filters.right_type); }
    const { total } = this.db.prepare(countSql).get(...countParams) as any;

    return { items, total, limit: filters.limit ?? 50, offset: filters.offset ?? 0 };
  }

  // ─── Licenses ──────────────────────────────────────────────────────────────

  createLicense(input: CreateLicenseInput, actor?: string): any {
    const license_id = `lic_${randomUUID().slice(0, 12)}`;
    const canonical = JSON.stringify({
      license_id, right_id: input.right_id, asset_id: input.asset_id,
      org_id: input.org_id, territory: input.territory, channel: input.channel,
      exclusivity: input.exclusivity, start_date: input.start_date,
      end_date: input.end_date, fee_cents: input.fee_cents, fee_model: input.fee_model,
    });
    const license_hash = createHash('sha256').update(canonical).digest('hex');

    this.db.prepare(`
      INSERT INTO licensing_licenses (
        license_id, right_id, asset_id, org_id, deal_id, territory, channel, exclusivity,
        start_date, end_date, auto_renew, max_impressions, max_units, max_seats, max_runs,
        fee_cents, fee_model, revenue_share_pct, currency, license_hash, canonical_json, created_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      license_id, input.right_id, input.asset_id, input.org_id,
      input.deal_id ?? null, input.territory ?? 'worldwide', input.channel,
      input.exclusivity ?? 'non-exclusive', input.start_date, input.end_date ?? null,
      input.auto_renew ? 1 : 0, input.max_impressions ?? null, input.max_units ?? null,
      input.max_seats ?? null, input.max_runs ?? null, input.fee_cents,
      input.fee_model ?? 'flat', input.revenue_share_pct ?? null,
      input.currency ?? 'USD', license_hash, canonical, actor ?? null,
    );

    // Create proof artifact
    this.createArtifact('license', license_id, 'license_hash', license_hash, canonical, actor);

    this.log.info({ license_id, org_id: input.org_id, asset_id: input.asset_id }, 'license created');
    return this.getLicense(license_id);
  }

  getLicense(license_id: string): any {
    const row = this.db.prepare('SELECT * FROM licensing_licenses WHERE license_id = ?').get(license_id);
    if (!row) throw new Error(`License ${license_id} not found`);
    return row;
  }

  listLicenses(filters: {
    org_id?: string; asset_id?: string; status?: string; deal_id?: string;
    limit?: number; offset?: number;
  } = {}): any {
    let sql = 'SELECT * FROM licensing_licenses WHERE 1=1';
    const params: any[] = [];
    if (filters.org_id) { sql += ' AND org_id = ?'; params.push(filters.org_id); }
    if (filters.asset_id) { sql += ' AND asset_id = ?'; params.push(filters.asset_id); }
    if (filters.status) { sql += ' AND status = ?'; params.push(filters.status); }
    if (filters.deal_id) { sql += ' AND deal_id = ?'; params.push(filters.deal_id); }
    sql += ' ORDER BY created_at DESC LIMIT ? OFFSET ?';
    params.push(filters.limit ?? 50, filters.offset ?? 0);
    return this.db.prepare(sql).all(...params);
  }

  updateLicenseStatus(license_id: string, status: LicenseStatus, actor?: string): any {
    this.db.prepare('UPDATE licensing_licenses SET status = ?, updated_at = datetime(\'now\') WHERE license_id = ?')
      .run(status, license_id);
    if (status === 'active' && actor) {
      this.db.prepare('UPDATE licensing_licenses SET approved_by = ?, approved_at = datetime(\'now\') WHERE license_id = ?')
        .run(actor, license_id);
    }
    this.log.info({ license_id, status }, 'license status updated');
    return this.getLicense(license_id);
  }

  // ─── Deals ─────────────────────────────────────────────────────────────────

  createDeal(input: CreateDealInput, actor?: string): any {
    const deal_id = `deal_${randomUUID().slice(0, 12)}`;
    this.db.prepare(`
      INSERT INTO licensing_deals (deal_id, org_id, title, description, priority, total_value_cents, currency, source, requester_id, expected_close)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(deal_id, input.org_id, input.title, input.description ?? null,
      input.priority ?? 'medium', input.total_value_cents ?? 0,
      input.currency ?? 'USD', input.source ?? 'website',
      input.requester_id ?? actor ?? null, input.expected_close ?? null);
    this.log.info({ deal_id, org_id: input.org_id, title: input.title }, 'deal created');
    return this.getDeal(deal_id);
  }

  getDeal(deal_id: string): any {
    const deal = this.db.prepare('SELECT * FROM licensing_deals WHERE deal_id = ?').get(deal_id) as any;
    if (!deal) throw new Error(`Deal ${deal_id} not found`);
    // Enrich
    deal.org = this.db.prepare('SELECT * FROM licensing_organizations WHERE org_id = ?').get(deal.org_id);
    deal.assets = this.db.prepare('SELECT * FROM licensing_deal_assets WHERE deal_id = ?').all(deal_id);
    deal.messages = this.db.prepare('SELECT * FROM licensing_deal_messages WHERE deal_id = ? ORDER BY created_at DESC LIMIT 20').all(deal_id);
    deal.contracts = this.db.prepare('SELECT * FROM licensing_contracts WHERE deal_id = ? ORDER BY version DESC').all(deal_id);
    deal.licenses = this.db.prepare('SELECT * FROM licensing_licenses WHERE deal_id = ?').all(deal_id);
    deal.revisions = this.db.prepare('SELECT * FROM licensing_deal_revisions WHERE deal_id = ? ORDER BY revision_num DESC').all(deal_id);
    return deal;
  }

  listDeals(filters: {
    org_id?: string; stage?: string; priority?: string; assignee_id?: string;
    limit?: number; offset?: number;
  } = {}): any {
    let sql = `SELECT d.*, o.name AS org_name, o.org_type
      FROM licensing_deals d LEFT JOIN licensing_organizations o ON d.org_id = o.org_id WHERE 1=1`;
    const params: any[] = [];
    if (filters.org_id) { sql += ' AND d.org_id = ?'; params.push(filters.org_id); }
    if (filters.stage) { sql += ' AND d.stage = ?'; params.push(filters.stage); }
    if (filters.priority) { sql += ' AND d.priority = ?'; params.push(filters.priority); }
    if (filters.assignee_id) { sql += ' AND d.assignee_id = ?'; params.push(filters.assignee_id); }
    sql += ' ORDER BY d.updated_at DESC LIMIT ? OFFSET ?';
    params.push(filters.limit ?? 50, filters.offset ?? 0);
    return this.db.prepare(sql).all(...params);
  }

  advanceDealStage(deal_id: string, new_stage: DealStage, actor: string, reason?: string): any {
    const deal = this.db.prepare('SELECT stage FROM licensing_deals WHERE deal_id = ?').get(deal_id) as any;
    if (!deal) throw new Error(`Deal ${deal_id} not found`);
    const allowed = DEAL_TRANSITIONS[deal.stage] ?? [];
    if (!allowed.includes(new_stage)) {
      throw new Error(`Invalid transition: ${deal.stage} → ${new_stage}. Allowed: ${allowed.join(', ')}`);
    }
    this.db.prepare('UPDATE licensing_deals SET stage = ?, updated_at = datetime(\'now\') WHERE deal_id = ?')
      .run(new_stage, deal_id);
    // Record revision
    const revCount = (this.db.prepare('SELECT COUNT(*) as c FROM licensing_deal_revisions WHERE deal_id = ?').get(deal_id) as any).c;
    this.db.prepare(`
      INSERT INTO licensing_deal_revisions (revision_id, deal_id, revision_num, changes_json, reason, created_by)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(`rev_${randomUUID().slice(0, 8)}`, deal_id, revCount + 1,
      JSON.stringify({ stage_from: deal.stage, stage_to: new_stage }),
      reason ?? null, actor);
    this.log.info({ deal_id, from: deal.stage, to: new_stage }, 'deal stage advanced');
    return this.getDeal(deal_id);
  }

  addDealMessage(deal_id: string, sender_id: string, sender_name: string, body: string): any {
    const message_id = `msg_${randomUUID().slice(0, 8)}`;
    this.db.prepare(`
      INSERT INTO licensing_deal_messages (message_id, deal_id, sender_id, sender_name, body)
      VALUES (?, ?, ?, ?, ?)
    `).run(message_id, deal_id, sender_id, sender_name, body);
    return { message_id, deal_id, sender_id, sender_name, body, created_at: new Date().toISOString() };
  }

  addDealAsset(deal_id: string, asset_id: string, right_ids?: string[], notes?: string): void {
    this.db.prepare(`
      INSERT OR REPLACE INTO licensing_deal_assets (deal_id, asset_id, right_ids, notes)
      VALUES (?, ?, ?, ?)
    `).run(deal_id, asset_id, JSON.stringify(right_ids ?? []), notes ?? null);
  }

  // ─── Contracts ─────────────────────────────────────────────────────────────

  createContract(input: CreateContractInput, actor?: string): any {
    const contract_id = `ctr_${randomUUID().slice(0, 12)}`;
    this.db.prepare(`
      INSERT INTO licensing_contracts (contract_id, deal_id, org_id, title, document_url, effective_date, expiration_date, governing_law, created_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(contract_id, input.deal_id, input.org_id, input.title,
      input.document_url ?? null, input.effective_date ?? null,
      input.expiration_date ?? null, input.governing_law ?? 'US-NY', actor ?? null);

    // Record creation event
    this.addContractEvent(contract_id, 'created', actor, {});
    this.log.info({ contract_id, deal_id: input.deal_id }, 'contract created');
    return this.getContract(contract_id);
  }

  getContract(contract_id: string): any {
    const contract = this.db.prepare('SELECT * FROM licensing_contracts WHERE contract_id = ?').get(contract_id) as any;
    if (!contract) throw new Error(`Contract ${contract_id} not found`);
    contract.events = this.db.prepare('SELECT * FROM licensing_contract_events WHERE contract_id = ? ORDER BY created_at DESC').all(contract_id);
    return contract;
  }

  listContracts(filters: {
    deal_id?: string; org_id?: string; status?: string; limit?: number; offset?: number;
  } = {}): any {
    let sql = 'SELECT * FROM licensing_contracts WHERE 1=1';
    const params: any[] = [];
    if (filters.deal_id) { sql += ' AND deal_id = ?'; params.push(filters.deal_id); }
    if (filters.org_id) { sql += ' AND org_id = ?'; params.push(filters.org_id); }
    if (filters.status) { sql += ' AND status = ?'; params.push(filters.status); }
    sql += ' ORDER BY created_at DESC LIMIT ? OFFSET ?';
    params.push(filters.limit ?? 50, filters.offset ?? 0);
    return this.db.prepare(sql).all(...params);
  }

  updateContractStatus(contract_id: string, status: ContractStatus, actor?: string): any {
    this.db.prepare('UPDATE licensing_contracts SET status = ?, updated_at = datetime(\'now\') WHERE contract_id = ?')
      .run(status, contract_id);
    this.addContractEvent(contract_id, status as any, actor, {});
    return this.getContract(contract_id);
  }

  signContract(contract_id: string, signer_name: string, signer_email: string): any {
    const contract = this.getContract(contract_id);
    // Compute document hash
    const docHash = contract.document_url
      ? createHash('sha256').update(contract.document_url + contract.title + signer_name).digest('hex')
      : createHash('sha256').update(JSON.stringify(contract)).digest('hex');

    this.db.prepare(`
      UPDATE licensing_contracts SET signer_name = ?, signer_email = ?, signed_at = datetime('now'),
        document_hash = ?, status = 'signed', updated_at = datetime('now')
      WHERE contract_id = ?
    `).run(signer_name, signer_email, docHash, contract_id);

    // Create proof artifact
    this.createArtifact('contract', contract_id, 'document_hash', docHash, null, signer_name);
    this.addContractEvent(contract_id, 'signed', signer_name, { signer_email });
    return this.getContract(contract_id);
  }

  private addContractEvent(contract_id: string, event_type: string, actor?: string | null, details?: any): void {
    this.db.prepare(`
      INSERT INTO licensing_contract_events (event_id, contract_id, event_type, actor_id, details_json)
      VALUES (?, ?, ?, ?, ?)
    `).run(`evt_${randomUUID().slice(0, 8)}`, contract_id, event_type, actor ?? null, JSON.stringify(details ?? {}));
  }

  // ─── Usage Reports ─────────────────────────────────────────────────────────

  createUsageReport(input: CreateUsageReportInput, actor?: string): any {
    const report_id = `rpt_${randomUUID().slice(0, 12)}`;
    const reportData = JSON.stringify({
      license_id: input.license_id, period_start: input.period_start,
      period_end: input.period_end, impressions: input.impressions,
      units_used: input.units_used, revenue_cents: input.revenue_cents,
    });
    const report_hash = createHash('sha256').update(reportData).digest('hex');

    this.db.prepare(`
      INSERT INTO licensing_usage_reports (report_id, license_id, org_id, period_start, period_end,
        impressions, units_used, revenue_cents, evidence_url, report_hash, submitted_by, notes)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(report_id, input.license_id, input.org_id, input.period_start,
      input.period_end, input.impressions ?? 0, input.units_used ?? 0,
      input.revenue_cents ?? 0, input.evidence_url ?? null,
      report_hash, actor ?? null, input.notes ?? null);

    // Create proof artifact
    this.createArtifact('usage_report', report_id, 'usage_report_hash', report_hash, reportData, actor);
    return this.getUsageReport(report_id);
  }

  getUsageReport(report_id: string): any {
    return this.db.prepare('SELECT * FROM licensing_usage_reports WHERE report_id = ?').get(report_id);
  }

  listUsageReports(filters: {
    license_id?: string; org_id?: string; status?: string; limit?: number; offset?: number;
  } = {}): any {
    let sql = 'SELECT * FROM licensing_usage_reports WHERE 1=1';
    const params: any[] = [];
    if (filters.license_id) { sql += ' AND license_id = ?'; params.push(filters.license_id); }
    if (filters.org_id) { sql += ' AND org_id = ?'; params.push(filters.org_id); }
    if (filters.status) { sql += ' AND status = ?'; params.push(filters.status); }
    sql += ' ORDER BY created_at DESC LIMIT ? OFFSET ?';
    params.push(filters.limit ?? 50, filters.offset ?? 0);
    return this.db.prepare(sql).all(...params);
  }

  submitUsageReport(report_id: string, actor: string): any {
    this.db.prepare(`
      UPDATE licensing_usage_reports SET status = 'submitted', submitted_by = ?, submitted_at = datetime('now'), updated_at = datetime('now')
      WHERE report_id = ?
    `).run(actor, report_id);
    return this.getUsageReport(report_id);
  }

  // ─── Compliance Events ─────────────────────────────────────────────────────

  createComplianceEvent(input: {
    license_id?: string; contract_id?: string; org_id: string;
    event_type: ComplianceEventType; severity?: string; description: string;
    evidence?: Record<string, unknown>;
  }, actor?: string): any {
    const event_id = `cevt_${randomUUID().slice(0, 8)}`;
    this.db.prepare(`
      INSERT INTO licensing_compliance_events (event_id, license_id, contract_id, org_id, event_type, severity, description, evidence_json, created_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(event_id, input.license_id ?? null, input.contract_id ?? null,
      input.org_id, input.event_type, input.severity ?? 'medium',
      input.description, JSON.stringify(input.evidence ?? {}), actor ?? null);
    return this.getComplianceEvent(event_id);
  }

  getComplianceEvent(event_id: string): any {
    return this.db.prepare('SELECT * FROM licensing_compliance_events WHERE event_id = ?').get(event_id);
  }

  listComplianceEvents(filters: {
    org_id?: string; license_id?: string; event_type?: string; severity?: string;
    limit?: number; offset?: number;
  } = {}): any {
    let sql = 'SELECT * FROM licensing_compliance_events WHERE 1=1';
    const params: any[] = [];
    if (filters.org_id) { sql += ' AND org_id = ?'; params.push(filters.org_id); }
    if (filters.license_id) { sql += ' AND license_id = ?'; params.push(filters.license_id); }
    if (filters.event_type) { sql += ' AND event_type = ?'; params.push(filters.event_type); }
    if (filters.severity) { sql += ' AND severity = ?'; params.push(filters.severity); }
    sql += ' ORDER BY created_at DESC LIMIT ? OFFSET ?';
    params.push(filters.limit ?? 50, filters.offset ?? 0);
    return this.db.prepare(sql).all(...params);
  }

  getComplianceDashboard(org_id: string): any {
    const activeEvents = this.db.prepare(`
      SELECT event_type, severity, COUNT(*) as count
      FROM licensing_compliance_events WHERE org_id = ? AND resolved_at IS NULL
      GROUP BY event_type, severity
    `).all(org_id);

    const expiringLicenses = this.db.prepare(`
      SELECT * FROM licensing_licenses
      WHERE org_id = ? AND status = 'active'
        AND end_date IS NOT NULL AND end_date <= datetime('now', '+30 days')
      ORDER BY end_date ASC
    `).all(org_id);

    const overdueReports = this.db.prepare(`
      SELECT * FROM licensing_usage_reports
      WHERE org_id = ? AND status = 'overdue'
      ORDER BY due_date ASC
    `).all(org_id);

    const recentEvents = this.db.prepare(`
      SELECT * FROM licensing_compliance_events
      WHERE org_id = ? ORDER BY created_at DESC LIMIT 20
    `).all(org_id);

    return { activeEvents, expiringLicenses, overdueReports, recentEvents };
  }

  // ─── Licensing Requests (lead capture) ─────────────────────────────────────

  createRequest(input: LicensingRequestInput): any {
    const request_id = `req_${randomUUID().slice(0, 12)}`;
    this.db.prepare(`
      INSERT INTO portal_licensing_requests (request_id, contact_name, contact_email, contact_phone,
        organization, org_type, website, request_type, description,
        asset_ids_json, rights_needed, territories, budget_range, timeline, source, utm_json)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(request_id, input.contact_name, input.contact_email,
      input.contact_phone ?? null, input.organization ?? null,
      input.org_type ?? null, input.website ?? null, input.request_type,
      input.description ?? null, JSON.stringify(input.asset_ids ?? []),
      JSON.stringify(input.rights_needed ?? []), JSON.stringify(input.territories ?? []),
      input.budget_range ?? null, input.timeline ?? null,
      input.source ?? 'website', JSON.stringify(input.utm ?? {}));
    this.log.info({ request_id, email: input.contact_email, type: input.request_type }, 'licensing request created');
    return this.getRequest(request_id);
  }

  getRequest(request_id: string): any {
    return this.db.prepare('SELECT * FROM portal_licensing_requests WHERE request_id = ?').get(request_id);
  }

  listRequests(filters: { status?: string; request_type?: string; limit?: number; offset?: number } = {}): any {
    let sql = 'SELECT * FROM portal_licensing_requests WHERE 1=1';
    const params: any[] = [];
    if (filters.status) { sql += ' AND status = ?'; params.push(filters.status); }
    if (filters.request_type) { sql += ' AND request_type = ?'; params.push(filters.request_type); }
    sql += ' ORDER BY created_at DESC LIMIT ? OFFSET ?';
    params.push(filters.limit ?? 50, filters.offset ?? 0);
    return this.db.prepare(sql).all(...params);
  }

  // ─── Invoices ──────────────────────────────────────────────────────────────

  createInvoice(input: {
    deal_id?: string; license_id?: string; org_id: string;
    line_items: Array<{ description: string; quantity: number; unit_price_cents: number }>;
    tax_cents?: number; currency?: string; due_date?: string; notes?: string;
  }): any {
    const invoice_id = `inv_${randomUUID().slice(0, 12)}`;
    const count = (this.db.prepare('SELECT COUNT(*) as c FROM licensing_invoices').get() as any).c;
    const invoice_number = `ARC-LIC-${String(count + 1).padStart(5, '0')}`;
    const subtotal = input.line_items.reduce((s, i) => s + i.quantity * i.unit_price_cents, 0);
    const tax = input.tax_cents ?? 0;
    const total = subtotal + tax;

    this.db.prepare(`
      INSERT INTO licensing_invoices (invoice_id, invoice_number, deal_id, license_id, org_id,
        subtotal_cents, tax_cents, total_cents, currency, due_date, line_items_json, notes)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(invoice_id, invoice_number, input.deal_id ?? null, input.license_id ?? null,
      input.org_id, subtotal, tax, total, input.currency ?? 'USD',
      input.due_date ?? null, JSON.stringify(input.line_items), input.notes ?? null);
    return this.getInvoice(invoice_id);
  }

  getInvoice(invoice_id: string): any {
    return this.db.prepare('SELECT * FROM licensing_invoices WHERE invoice_id = ?').get(invoice_id);
  }

  listInvoices(filters: { org_id?: string; status?: string; limit?: number; offset?: number } = {}): any {
    let sql = 'SELECT * FROM licensing_invoices WHERE 1=1';
    const params: any[] = [];
    if (filters.org_id) { sql += ' AND org_id = ?'; params.push(filters.org_id); }
    if (filters.status) { sql += ' AND status = ?'; params.push(filters.status); }
    sql += ' ORDER BY created_at DESC LIMIT ? OFFSET ?';
    params.push(filters.limit ?? 50, filters.offset ?? 0);
    return this.db.prepare(sql).all(...params);
  }

  // ─── Approval Workflows ────────────────────────────────────────────────────

  listWorkflows(org_id: string): any {
    return this.db.prepare(`
      SELECT w.*, (SELECT COUNT(*) FROM licensing_approval_steps WHERE workflow_id = w.workflow_id) as step_count
      FROM licensing_approval_workflows w WHERE w.org_id = ? AND w.is_active = 1
    `).all(org_id);
  }

  // ─── Teams ─────────────────────────────────────────────────────────────────

  createTeam(org_id: string, name: string, description?: string): any {
    const team_id = `team_${randomUUID().slice(0, 8)}`;
    this.db.prepare('INSERT INTO licensing_teams (team_id, org_id, name, description) VALUES (?, ?, ?, ?)')
      .run(team_id, org_id, name, description ?? null);
    return { team_id, org_id, name, description };
  }

  listTeams(org_id: string): any {
    return this.db.prepare(`
      SELECT t.*, (SELECT COUNT(*) FROM licensing_team_members WHERE team_id = t.team_id) as member_count
      FROM licensing_teams t WHERE t.org_id = ?
    `).all(org_id);
  }

  addTeamMember(input: {
    team_id: string; org_id: string; email: string; display_name: string;
    role: string; person_id?: string;
  }): any {
    const member_id = `mem_${randomUUID().slice(0, 8)}`;
    this.db.prepare(`
      INSERT INTO licensing_team_members (member_id, team_id, org_id, person_id, email, display_name, role, invited_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'))
    `).run(member_id, input.team_id, input.org_id, input.person_id ?? null,
      input.email, input.display_name, input.role);
    return { member_id, ...input, status: 'invited' };
  }

  listTeamMembers(team_id: string): any {
    return this.db.prepare('SELECT * FROM licensing_team_members WHERE team_id = ?').all(team_id);
  }

  // ─── Proof Artifacts ───────────────────────────────────────────────────────

  private createArtifact(
    entity_type: string, entity_id: string, artifact_type: string,
    hash_value: string, canonical_data?: string | null, actor?: string | null,
  ): void {
    this.db.prepare(`
      INSERT INTO licensing_artifacts (artifact_id, entity_type, entity_id, artifact_type, hash_value, canonical_data, created_by)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(`art_${randomUUID().slice(0, 8)}`, entity_type, entity_id,
      artifact_type, hash_value, canonical_data ?? null, actor ?? null);
  }

  getArtifacts(entity_type: string, entity_id: string): any {
    return this.db.prepare('SELECT * FROM licensing_artifacts WHERE entity_type = ? AND entity_id = ?')
      .all(entity_type, entity_id);
  }

  // ─── Public Verification Refs ──────────────────────────────────────────────

  getPublicRef(public_ref: string): any {
    const ref = this.db.prepare('SELECT * FROM public_verification_refs WHERE public_ref = ?').get(public_ref) as any;
    if (!ref) return null;
    // Increment view count
    this.db.prepare('UPDATE public_verification_refs SET view_count = view_count + 1, last_viewed_at = datetime(\'now\') WHERE public_ref = ?')
      .run(public_ref);
    // Parse provenance
    if (ref.provenance_summary) ref.provenance_summary = JSON.parse(ref.provenance_summary);
    return ref;
  }

  verifyByHash(asset_hash: string): any {
    const ref = this.db.prepare('SELECT * FROM public_verification_refs WHERE asset_hash = ?').get(asset_hash) as any;
    if (!ref) return null;
    if (ref.provenance_summary) ref.provenance_summary = JSON.parse(ref.provenance_summary);
    return ref;
  }

  // ─── Dashboard Stats ──────────────────────────────────────────────────────

  getDashboardStats(org_id?: string): any {
    const where = org_id ? ' WHERE org_id = ?' : '';
    const params = org_id ? [org_id] : [];

    const activeDeals = (this.db.prepare(`SELECT COUNT(*) as c FROM licensing_deals${where} ${org_id ? '' : "WHERE 1=1"} AND stage NOT IN ('closed_won', 'closed_lost')`).get(...params) as any)?.c ?? 0;
    const activeLicenses = (this.db.prepare(`SELECT COUNT(*) as c FROM licensing_licenses${where} ${org_id ? '' : "WHERE 1=1"} AND status = 'active'`).get(...params) as any)?.c ?? 0;
    const pendingContracts = (this.db.prepare(`SELECT COUNT(*) as c FROM licensing_contracts${where} ${org_id ? '' : "WHERE 1=1"} AND status IN ('draft', 'review', 'pending_signature')`).get(...params) as any)?.c ?? 0;
    const totalRevenue = (this.db.prepare(`SELECT COALESCE(SUM(total_cents), 0) as total FROM licensing_invoices${where} ${org_id ? '' : "WHERE 1=1"} AND status = 'paid'`).get(...params) as any)?.total ?? 0;
    const openRequests = (this.db.prepare("SELECT COUNT(*) as c FROM portal_licensing_requests WHERE status IN ('new', 'contacted')").get() as any)?.c ?? 0;
    const complianceAlerts = (this.db.prepare(`SELECT COUNT(*) as c FROM licensing_compliance_events${where} ${org_id ? '' : "WHERE 1=1"} AND resolved_at IS NULL`).get(...params) as any)?.c ?? 0;

    return { activeDeals, activeLicenses, pendingContracts, totalRevenue, openRequests, complianceAlerts };
  }
}
