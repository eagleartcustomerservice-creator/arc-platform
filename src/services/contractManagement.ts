/**
 * Contract Management Service
 *
 * Templates, documents, and internal approval gates for licensing deals.
 *
 * - Templates:  CRUD for DOCX template registry
 * - Documents:  Generate from template or upload, manage status lifecycle
 * - Approvals:  Internal gates before sending for signature
 */

import type { Database } from 'better-sqlite3';
import { randomUUID } from 'crypto';
import type {
  ContractTemplateRow,
  ContractDocumentRow,
  ContractApprovalRow,
  ContractApprovalQueueRow,
  ContractEventRow,
  ContractSignatureRow,
  ContractMetricsSummary,
  DocStatus,
  ApprovalStatus,
  CreateTemplateInput,
  GenerateDocumentInput,
  UploadDocumentInput,
  RequestApprovalInput,
  DecideApprovalInput,
} from '../types/licensingDealRoom.js';

const DOC_STATUS_TRANSITIONS: Record<DocStatus, Set<DocStatus>> = {
  DRAFT: new Set(['IN_REVIEW', 'APPROVED', 'VOID']),
  IN_REVIEW: new Set(['DRAFT', 'APPROVED', 'VOID']),
  APPROVED: new Set(['IN_REVIEW', 'SENT_FOR_SIGNATURE', 'VOID']),
  SENT_FOR_SIGNATURE: new Set(['VOID']),
  SIGNED: new Set(),
  VOID: new Set(),
};

export class ContractManagementService {
  private db: Database;
  private logger: any;

  constructor(db: Database, logger?: any) {
    this.db = db;
    this.logger = logger ?? console;
  }

  // ═══════════════════════════════════════════════════════════════
  // Templates
  // ═══════════════════════════════════════════════════════════════

  createTemplate(input: CreateTemplateInput, actor: string): ContractTemplateRow {
    const templateId = randomUUID();
    const version = input.version ?? 1;

    const created = this.db.transaction(() => {
      this.db.prepare(`
        INSERT INTO contract_templates (
          template_id, name, version, doc_format, storage_uri, sha256,
          variables_schema_json, is_active, created_by, created_at
        ) VALUES (?, ?, ?, 'DOCX', ?, ?, ?, 1, ?, datetime('now'))
      `).run(
        templateId,
        input.name,
        version,
        input.storage_uri,
        input.sha256,
        input.variables_schema_json,
        actor,
      );

      // Single-active policy: latest insert becomes active for this template name.
      this.db.prepare(`
        UPDATE contract_templates
        SET is_active = 0
        WHERE name = ?
          AND template_id <> ?
          AND is_active = 1
      `).run(input.name, templateId);

      const row = this.db.prepare(
        `SELECT * FROM contract_templates WHERE template_id = ?`,
      ).get(templateId) as ContractTemplateRow | undefined;
      if (!row) throw new Error(`Template create failed: ${templateId}`);
      return row;
    })();

    this.logger.info?.({ templateId, name: input.name, version }, 'Contract template created');
    return created;
  }

  listTemplates(filters?: {
    active_only?: boolean;
    limit?: number;
    offset?: number;
  }): { templates: ContractTemplateRow[]; total: number } {
    const activeOnly = filters?.active_only ?? true;
    let sql = `SELECT * FROM contract_templates WHERE 1=1`;
    let countSql = `SELECT COUNT(*) as cnt FROM contract_templates WHERE 1=1`;
    const params: any[] = [];
    const countParams: any[] = [];

    if (activeOnly) {
      sql += ` AND is_active = 1`;
      countSql += ` AND is_active = 1`;
    }

    const total = (this.db.prepare(countSql).get(...countParams) as any)?.cnt ?? 0;

    sql += ` ORDER BY name ASC, version DESC`;
    const limit = filters?.limit ?? 50;
    const offset = filters?.offset ?? 0;
    sql += ` LIMIT ? OFFSET ?`;
    params.push(limit, offset);

    const templates = this.db.prepare(sql).all(...params) as ContractTemplateRow[];
    return { templates, total };
  }

  getTemplate(templateId: string): ContractTemplateRow | null {
    const row = this.db.prepare(
      `SELECT * FROM contract_templates WHERE template_id = ?`,
    ).get(templateId) as ContractTemplateRow | undefined;
    return row ?? null;
  }

  setTemplateActive(templateId: string, isActive: boolean, actor: string): ContractTemplateRow {
    const existing = this.db.prepare(
      `SELECT * FROM contract_templates WHERE template_id = ?`,
    ).get(templateId) as ContractTemplateRow | undefined;
    if (!existing) throw new Error(`Template not found: ${templateId}`);

    if (existing.is_active === (isActive ? 1 : 0)) {
      return existing;
    }

    const updated = this.db.transaction(() => {
      if (isActive) {
        // Single-active policy: activating one version deactivates siblings by name.
        this.db.prepare(`
          UPDATE contract_templates
          SET is_active = 0
          WHERE name = ?
            AND template_id <> ?
            AND is_active = 1
        `).run(existing.name, templateId);
      }

      this.db.prepare(`
        UPDATE contract_templates
        SET is_active = ?
        WHERE template_id = ?
      `).run(isActive ? 1 : 0, templateId);

      const row = this.db.prepare(
        `SELECT * FROM contract_templates WHERE template_id = ?`,
      ).get(templateId) as ContractTemplateRow | undefined;
      if (!row) throw new Error(`Template update failed: ${templateId}`);
      return row;
    })();

    this.logger.info?.(
      { templateId, name: existing.name, is_active: updated.is_active, actor },
      updated.is_active ? 'Contract template activated' : 'Contract template deactivated',
    );
    return updated;
  }

  // ═══════════════════════════════════════════════════════════════
  // Documents
  // ═══════════════════════════════════════════════════════════════

  generateFromTemplate(
    dealId: string,
    input: GenerateDocumentInput,
    actor: string,
  ): ContractDocumentRow {
    // Verify deal exists
    const deal = this.db.prepare(
      `SELECT deal_id FROM license_deals WHERE deal_id = ?`,
    ).get(dealId);
    if (!deal) throw new Error(`Deal not found: ${dealId}`);

    // Verify template exists and is active
    const template = this.db.prepare(
      `SELECT * FROM contract_templates WHERE template_id = ? AND is_active = 1`,
    ).get(input.template_id) as ContractTemplateRow | undefined;
    if (!template) throw new Error(`Template not found or inactive: ${input.template_id}`);

    const docId = randomUUID();
    const format = input.output_format ?? template.doc_format;
    const storageUri = `contracts/${dealId}/${docId}.${format.toLowerCase()}`;
    const sha256 = `generated-${randomUUID().slice(0, 16)}`;

    this.db.prepare(`
      INSERT INTO contract_documents (
        doc_id, deal_id, template_id, status, doc_format, storage_uri, sha256, created_by, created_at
      ) VALUES (?, ?, ?, 'DRAFT', ?, ?, ?, ?, datetime('now'))
    `).run(docId, dealId, input.template_id, format, storageUri, sha256, actor);

    this.insertEvent(dealId, 'DOCUMENT_GENERATED', actor, {
      doc_id: docId,
      template_id: input.template_id,
      format,
    });

    this.logger.info?.({ docId, dealId, templateId: input.template_id }, 'Contract document generated');
    return this.db.prepare(
      `SELECT * FROM contract_documents WHERE doc_id = ?`,
    ).get(docId) as ContractDocumentRow;
  }

  uploadDocument(
    dealId: string,
    input: UploadDocumentInput,
    actor: string,
  ): ContractDocumentRow {
    const deal = this.db.prepare(
      `SELECT deal_id FROM license_deals WHERE deal_id = ?`,
    ).get(dealId);
    if (!deal) throw new Error(`Deal not found: ${dealId}`);

    const docId = randomUUID();

    this.db.prepare(`
      INSERT INTO contract_documents (
        doc_id, deal_id, template_id, status, doc_format, storage_uri, sha256, created_by, created_at
      ) VALUES (?, ?, NULL, 'DRAFT', ?, ?, ?, ?, datetime('now'))
    `).run(docId, dealId, input.doc_format, input.storage_uri, input.sha256, actor);

    this.insertEvent(dealId, 'DOCUMENT_UPLOADED', actor, { doc_id: docId, format: input.doc_format });

    this.logger.info?.({ docId, dealId }, 'Contract document uploaded');
    return this.db.prepare(
      `SELECT * FROM contract_documents WHERE doc_id = ?`,
    ).get(docId) as ContractDocumentRow;
  }

  updateDocStatus(
    docId: string,
    status: DocStatus,
    actor: string,
    options?: { reason?: string; eventType?: string },
  ): ContractDocumentRow {
    const existing = this.db.prepare(
      `SELECT * FROM contract_documents WHERE doc_id = ?`,
    ).get(docId) as ContractDocumentRow | undefined;
    if (!existing) throw new Error(`Document not found: ${docId}`);

    if (existing.status === status) {
      return existing;
    }

    const allowed = DOC_STATUS_TRANSITIONS[existing.status];
    if (!allowed || !allowed.has(status)) {
      throw new Error(`Invalid document status transition: ${existing.status} -> ${status}`);
    }

    this.db.prepare(
      `UPDATE contract_documents SET status = ? WHERE doc_id = ?`,
    ).run(status, docId);

    this.insertEvent(existing.deal_id, options?.eventType ?? 'DOC_STATUS_CHANGED', actor, {
      doc_id: docId,
      from: existing.status,
      to: status,
      reason: options?.reason ?? null,
    });

    return this.db.prepare(
      `SELECT * FROM contract_documents WHERE doc_id = ?`,
    ).get(docId) as ContractDocumentRow;
  }

  voidDocument(docId: string, actor: string, reason?: string): ContractDocumentRow {
    const existing = this.db.prepare(
      `SELECT * FROM contract_documents WHERE doc_id = ?`,
    ).get(docId) as ContractDocumentRow | undefined;
    if (!existing) throw new Error(`Document not found: ${docId}`);
    if (existing.status === 'SIGNED') {
      throw new Error(`Invalid document status for void: ${existing.status}`);
    }
    if (existing.status === 'VOID') {
      return existing;
    }

    return this.updateDocStatus(docId, 'VOID', actor, {
      reason,
      eventType: 'DOC_VOIDED',
    });
  }

  listDocuments(dealId: string): ContractDocumentRow[] {
    return this.db.prepare(
      `SELECT * FROM contract_documents WHERE deal_id = ? ORDER BY created_at DESC`,
    ).all(dealId) as ContractDocumentRow[];
  }

  getDocument(docId: string): ContractDocumentRow | null {
    const row = this.db.prepare(
      `SELECT * FROM contract_documents WHERE doc_id = ?`,
    ).get(docId) as ContractDocumentRow | undefined;
    return row ?? null;
  }

  getDocumentTimeline(
    docId: string,
    filters?: {
      event_type?: string;
      limit?: number;
      offset?: number;
    },
  ): {
    document: ContractDocumentRow;
    approvals: ContractApprovalRow[];
    signatures: ContractSignatureRow[];
    events: ContractEventRow[];
    total_events: number;
  } {
    const document = this.getDocument(docId);
    if (!document) throw new Error(`Document not found: ${docId}`);

    const approvals = this.db.prepare(`
      SELECT * FROM contract_approvals
      WHERE doc_id = ?
      ORDER BY
        CASE status
          WHEN 'PENDING' THEN 0
          WHEN 'APPROVED' THEN 1
          ELSE 2
        END,
        created_at DESC,
        approval_id DESC
    `).all(docId) as ContractApprovalRow[];

    const signatures = this.db.prepare(`
      SELECT * FROM contract_signatures
      WHERE doc_id = ?
      ORDER BY created_at DESC, envelope_id DESC
    `).all(docId) as ContractSignatureRow[];

    // contract_events are deal-scoped; filter by payload_json.doc_id to get doc timeline.
    const dealEvents = this.db.prepare(`
      SELECT * FROM contract_events
      WHERE deal_id = ?
      ORDER BY created_at DESC, event_id DESC
    `).all(document.deal_id) as ContractEventRow[];

    const matchesDoc = (event: ContractEventRow): boolean => {
      const payload = event.payload_json;
      if (!payload) return false;

      try {
        const parsed = JSON.parse(payload) as { doc_id?: unknown } | null;
        return typeof parsed?.doc_id === 'string' && parsed.doc_id === docId;
      } catch {
        return false;
      }
    };

    const filteredByDoc = dealEvents.filter(matchesDoc);
    const filteredByType = filters?.event_type
      ? filteredByDoc.filter((event) => event.event_type === filters.event_type)
      : filteredByDoc;

    const total_events = filteredByType.length;
    const limit = Math.min(Math.max(filters?.limit ?? 50, 1), 500);
    const offset = Math.max(filters?.offset ?? 0, 0);
    const events = filteredByType.slice(offset, offset + limit);

    return {
      document,
      approvals,
      signatures,
      events,
      total_events,
    };
  }

  getDealContractSnapshot(
    dealId: string,
    filters?: {
      event_type?: string;
      events_limit?: number;
      events_offset?: number;
      approvals_limit?: number;
      approvals_offset?: number;
    },
  ): {
    documents: ContractDocumentRow[];
    approvals: ContractApprovalRow[];
    approvals_total: number;
    signatures: ContractSignatureRow[];
    events: ContractEventRow[];
    events_total: number;
    metrics: ContractMetricsSummary;
  } {
    const deal = this.db.prepare(
      `SELECT deal_id FROM license_deals WHERE deal_id = ?`,
    ).get(dealId);
    if (!deal) throw new Error(`Deal not found: ${dealId}`);

    const documents = this.listDocuments(dealId);
    const approvalResult = this.listApprovalsForDeal(dealId, {
      limit: filters?.approvals_limit,
      offset: filters?.approvals_offset,
    });

    const signatures = this.db.prepare(`
      SELECT * FROM contract_signatures
      WHERE deal_id = ?
      ORDER BY created_at DESC, envelope_id DESC
    `).all(dealId) as ContractSignatureRow[];

    let whereSql = `WHERE deal_id = ?`;
    const whereParams: any[] = [dealId];
    if (filters?.event_type) {
      whereSql += ` AND event_type = ?`;
      whereParams.push(filters.event_type);
    }

    const events_total = (this.db.prepare(`
      SELECT COUNT(*) as cnt
      FROM contract_events
      ${whereSql}
    `).get(...whereParams) as { cnt?: number } | undefined)?.cnt ?? 0;

    const eventsLimit = Math.min(Math.max(filters?.events_limit ?? 100, 1), 500);
    const eventsOffset = Math.max(filters?.events_offset ?? 0, 0);
    const events = this.db.prepare(`
      SELECT * FROM contract_events
      ${whereSql}
      ORDER BY created_at DESC, event_id DESC
      LIMIT ? OFFSET ?
    `).all(...whereParams, eventsLimit, eventsOffset) as ContractEventRow[];

    return {
      documents,
      approvals: approvalResult.approvals,
      approvals_total: approvalResult.total,
      signatures,
      events,
      events_total,
      metrics: this.getMetrics({ deal_id: dealId }),
    };
  }

  // ═══════════════════════════════════════════════════════════════
  // Approvals
  // ═══════════════════════════════════════════════════════════════

  requestApproval(
    dealId: string,
    input: RequestApprovalInput,
    actor: string,
  ): ContractApprovalRow {
    const deal = this.db.prepare(
      `SELECT deal_id FROM license_deals WHERE deal_id = ?`,
    ).get(dealId);
    if (!deal) throw new Error(`Deal not found: ${dealId}`);

    const doc = this.db.prepare(
      `SELECT doc_id, status FROM contract_documents WHERE doc_id = ? AND deal_id = ?`,
    ).get(input.doc_id, dealId) as Pick<ContractDocumentRow, 'doc_id' | 'status'> | undefined;
    if (!doc) throw new Error(`Document not found for deal: ${input.doc_id}`);
    if (doc.status === 'VOID' || doc.status === 'SIGNED') {
      throw new Error(`Invalid document status for approval request: ${doc.status}`);
    }

    const result = this.db.transaction(() => {
      // Idempotent behavior: return existing pending gate for the same approver/doc.
      const existingPending = this.db.prepare(`
        SELECT * FROM contract_approvals
        WHERE deal_id = ? AND doc_id = ? AND approver_user_id = ? AND status = 'PENDING'
        LIMIT 1
      `).get(dealId, input.doc_id, input.approver_user_id) as ContractApprovalRow | undefined;
      if (existingPending) {
        return { approval: existingPending, inserted: false };
      }

      const approvalId = randomUUID();
      const insert = this.db.prepare(`
        INSERT OR IGNORE INTO contract_approvals (
          approval_id, deal_id, doc_id, approver_user_id, status, created_at
        ) VALUES (?, ?, ?, ?, 'PENDING', datetime('now'))
      `).run(approvalId, dealId, input.doc_id, input.approver_user_id);

      // If ignored, another request won the race. Return the surviving pending row.
      if (insert.changes !== 1) {
        const raced = this.db.prepare(`
          SELECT * FROM contract_approvals
          WHERE deal_id = ? AND doc_id = ? AND approver_user_id = ? AND status = 'PENDING'
          LIMIT 1
        `).get(dealId, input.doc_id, input.approver_user_id) as ContractApprovalRow | undefined;
        if (!raced) {
          throw new Error(`Approval request conflict for doc ${input.doc_id}`);
        }
        return { approval: raced, inserted: false };
      }

      this.insertEvent(dealId, 'APPROVAL_REQUESTED', actor, {
        approval_id: approvalId,
        doc_id: input.doc_id,
        approver: input.approver_user_id,
      });

      const created = this.db.prepare(
        `SELECT * FROM contract_approvals WHERE approval_id = ?`,
      ).get(approvalId) as ContractApprovalRow | undefined;
      if (!created) {
        throw new Error(`Approval create failed: ${approvalId}`);
      }

      return { approval: created, inserted: true };
    })();

    if (result.inserted) {
      this.logger.info?.({ approvalId: result.approval.approval_id, dealId, docId: input.doc_id }, 'Approval requested');
    }
    return result.approval;
  }

  decideApproval(
    approvalId: string,
    input: DecideApprovalInput,
    actor: string,
  ): ContractApprovalRow {
    const existing = this.db.prepare(
      `SELECT * FROM contract_approvals WHERE approval_id = ?`,
    ).get(approvalId) as ContractApprovalRow | undefined;
    if (!existing) throw new Error(`Approval not found: ${approvalId}`);

    if (existing.status !== 'PENDING') {
      throw new Error(`Approval already decided: ${existing.status}`);
    }

    this.db.prepare(`
      UPDATE contract_approvals SET status = ?, comment = ?, decided_at = datetime('now')
      WHERE approval_id = ?
    `).run(input.status, input.comment ?? null, approvalId);

    // Automatic gate: once all approvals are APPROVED, promote doc to APPROVED.
    if (input.status === 'APPROVED' && this.areAllApproved(existing.doc_id)) {
      const doc = this.getDocument(existing.doc_id);
      if (doc && (doc.status === 'DRAFT' || doc.status === 'IN_REVIEW')) {
        this.updateDocStatus(existing.doc_id, 'APPROVED', 'approval-gate');
      }
    }

    this.insertEvent(existing.deal_id, 'APPROVAL_DECIDED', actor, {
      approval_id: approvalId,
      doc_id: existing.doc_id,
      decision: input.status,
      comment: input.comment,
    });

    this.logger.info?.({ approvalId, decision: input.status }, 'Approval decided');
    return this.db.prepare(
      `SELECT * FROM contract_approvals WHERE approval_id = ?`,
    ).get(approvalId) as ContractApprovalRow;
  }

  listApprovalsForDeal(
    dealId: string,
    filters?: {
      doc_id?: string;
      status?: ApprovalStatus;
      approver_user_id?: string;
      limit?: number;
      offset?: number;
    },
  ): { approvals: ContractApprovalRow[]; total: number } {
    const dealExists = this.db.prepare(
      `SELECT deal_id FROM license_deals WHERE deal_id = ?`,
    ).get(dealId);
    if (!dealExists) throw new Error(`Deal not found: ${dealId}`);

    let sql = `SELECT * FROM contract_approvals WHERE deal_id = ?`;
    let countSql = `SELECT COUNT(*) as cnt FROM contract_approvals WHERE deal_id = ?`;
    const params: any[] = [dealId];
    const countParams: any[] = [dealId];

    if (filters?.doc_id) {
      sql += ` AND doc_id = ?`;
      countSql += ` AND doc_id = ?`;
      params.push(filters.doc_id);
      countParams.push(filters.doc_id);
    }
    if (filters?.status) {
      sql += ` AND status = ?`;
      countSql += ` AND status = ?`;
      params.push(filters.status);
      countParams.push(filters.status);
    }
    if (filters?.approver_user_id) {
      sql += ` AND approver_user_id = ?`;
      countSql += ` AND approver_user_id = ?`;
      params.push(filters.approver_user_id);
      countParams.push(filters.approver_user_id);
    }

    const total = (this.db.prepare(countSql).get(...countParams) as any)?.cnt ?? 0;
    const limit = filters?.limit ?? 100;
    const offset = filters?.offset ?? 0;

    sql += `
      ORDER BY
        CASE status
          WHEN 'PENDING' THEN 0
          WHEN 'APPROVED' THEN 1
          ELSE 2
        END,
        created_at DESC
      LIMIT ? OFFSET ?
    `;
    params.push(limit, offset);

    const approvals = this.db.prepare(sql).all(...params) as ContractApprovalRow[];
    return { approvals, total };
  }

  listApprovals(docId: string): ContractApprovalRow[] {
    return this.db.prepare(
      `SELECT * FROM contract_approvals WHERE doc_id = ? ORDER BY created_at ASC`,
    ).all(docId) as ContractApprovalRow[];
  }

  listApprovalQueue(filters?: {
    status?: ApprovalStatus;
    deal_id?: string;
    doc_id?: string;
    approver_user_id?: string;
    limit?: number;
    offset?: number;
  }): { approvals: ContractApprovalQueueRow[]; total: number } {
    const where: string[] = ['1=1'];
    const params: any[] = [];
    const countParams: any[] = [];

    if (filters?.status) {
      where.push('a.status = ?');
      params.push(filters.status);
      countParams.push(filters.status);
    }
    if (filters?.deal_id) {
      where.push('a.deal_id = ?');
      params.push(filters.deal_id);
      countParams.push(filters.deal_id);
    }
    if (filters?.doc_id) {
      where.push('a.doc_id = ?');
      params.push(filters.doc_id);
      countParams.push(filters.doc_id);
    }
    if (filters?.approver_user_id) {
      where.push('a.approver_user_id = ?');
      params.push(filters.approver_user_id);
      countParams.push(filters.approver_user_id);
    }

    const whereSql = where.join(' AND ');
    const total = (this.db.prepare(`
      SELECT COUNT(*) as cnt
      FROM contract_approvals a
      WHERE ${whereSql}
    `).get(...countParams) as any)?.cnt ?? 0;

    const limit = filters?.limit ?? 100;
    const offset = filters?.offset ?? 0;

    const approvals = this.db.prepare(`
      SELECT
        a.*,
        d.title AS deal_title,
        d.stage AS deal_stage,
        d.owner_user_id AS owner_user_id,
        d.client_id AS client_id,
        ec.organization_name AS organization_name,
        cd.status AS doc_status,
        cd.doc_format AS doc_format,
        cd.template_id AS template_id,
        ct.name AS template_name
      FROM contract_approvals a
      JOIN license_deals d ON d.deal_id = a.deal_id
      JOIN contract_documents cd ON cd.doc_id = a.doc_id
      LEFT JOIN enterprise_clients ec ON ec.client_id = d.client_id
      LEFT JOIN contract_templates ct ON ct.template_id = cd.template_id
      WHERE ${whereSql}
      ORDER BY
        CASE a.status
          WHEN 'PENDING' THEN 0
          WHEN 'APPROVED' THEN 1
          ELSE 2
        END,
        a.created_at DESC
      LIMIT ? OFFSET ?
    `).all(...params, limit, offset) as ContractApprovalQueueRow[];

    return { approvals, total };
  }

  getMetrics(filters?: { deal_id?: string }): ContractMetricsSummary {
    const dealId = filters?.deal_id?.trim();
    if (dealId) {
      const deal = this.db.prepare(`SELECT deal_id FROM license_deals WHERE deal_id = ?`).get(dealId);
      if (!deal) throw new Error(`Deal not found: ${dealId}`);
    }

    const docWhere = dealId ? `WHERE deal_id = ?` : '';
    const docParams: any[] = dealId ? [dealId] : [];
    const approvalWhere = dealId ? `WHERE deal_id = ?` : '';
    const approvalParams: any[] = dealId ? [dealId] : [];
    const sigWhere = dealId ? `WHERE deal_id = ?` : '';
    const sigParams: any[] = dealId ? [dealId] : [];
    const eventWhere = dealId ? `WHERE deal_id = ? AND created_at >= datetime('now', '-24 hours')` : `WHERE created_at >= datetime('now', '-24 hours')`;
    const eventParams: any[] = dealId ? [dealId] : [];

    const templatesTotal = (this.db.prepare(`SELECT COUNT(*) as cnt FROM contract_templates`).get() as any)?.cnt ?? 0;
    const templatesActive = (this.db.prepare(`SELECT COUNT(*) as cnt FROM contract_templates WHERE is_active = 1`).get() as any)?.cnt ?? 0;

    const docTotal = (this.db.prepare(
      `SELECT COUNT(*) as cnt FROM contract_documents ${docWhere}`,
    ).get(...docParams) as any)?.cnt ?? 0;
    const docStatusRows = this.db.prepare(
      `SELECT status, COUNT(*) as cnt FROM contract_documents ${docWhere} GROUP BY status`,
    ).all(...docParams) as Array<{ status: DocStatus; cnt: number }>;
    const documentsByStatus: Record<DocStatus, number> = {
      DRAFT: 0,
      IN_REVIEW: 0,
      APPROVED: 0,
      SENT_FOR_SIGNATURE: 0,
      SIGNED: 0,
      VOID: 0,
    };
    for (const row of docStatusRows) {
      if (Object.prototype.hasOwnProperty.call(documentsByStatus, row.status)) {
        documentsByStatus[row.status] = row.cnt;
      }
    }

    const approvalTotals = this.db.prepare(
      `SELECT
         COUNT(*) as total,
         SUM(CASE WHEN status = 'PENDING' THEN 1 ELSE 0 END) as pending,
         SUM(CASE WHEN status = 'APPROVED' THEN 1 ELSE 0 END) as approved,
         SUM(CASE WHEN status = 'REJECTED' THEN 1 ELSE 0 END) as rejected
       FROM contract_approvals
       ${approvalWhere}`,
    ).get(...approvalParams) as {
      total?: number;
      pending?: number;
      approved?: number;
      rejected?: number;
    } | undefined;

    const signatureTotals = this.db.prepare(
      `SELECT
         COUNT(*) as total,
         SUM(CASE WHEN status = 'SIGNED' THEN 1 ELSE 0 END) as signed,
         SUM(CASE WHEN status = 'SIGNED_REDUCED' THEN 1 ELSE 0 END) as signed_reduced,
         SUM(CASE WHEN status = 'SENT' THEN 1 ELSE 0 END) as sent,
         SUM(CASE WHEN status = 'VIEWED' THEN 1 ELSE 0 END) as viewed
       FROM contract_signatures
       ${sigWhere}`,
    ).get(...sigParams) as {
      total?: number;
      signed?: number;
      signed_reduced?: number;
      sent?: number;
      viewed?: number;
    } | undefined;

    const recentEvents = (this.db.prepare(
      `SELECT COUNT(*) as cnt
       FROM contract_events
       ${eventWhere}`,
    ).get(...eventParams) as { cnt?: number } | undefined)?.cnt ?? 0;

    return {
      scope: {
        deal_id: dealId ?? null,
      },
      templates: {
        total: templatesTotal,
        active: templatesActive,
      },
      documents: {
        total: docTotal,
        by_status: documentsByStatus,
      },
      approvals: {
        total: approvalTotals?.total ?? 0,
        pending: approvalTotals?.pending ?? 0,
        approved: approvalTotals?.approved ?? 0,
        rejected: approvalTotals?.rejected ?? 0,
      },
      signatures: {
        total: signatureTotals?.total ?? 0,
        signed: signatureTotals?.signed ?? 0,
        signed_reduced: signatureTotals?.signed_reduced ?? 0,
        sent: signatureTotals?.sent ?? 0,
        viewed: signatureTotals?.viewed ?? 0,
      },
      events: {
        last_24h: recentEvents,
      },
    };
  }

  areAllApproved(docId: string): boolean {
    const all = this.db.prepare(
      `SELECT status FROM contract_approvals WHERE doc_id = ?`,
    ).all(docId) as Array<{ status: string }>;
    if (all.length === 0) return false;
    return all.every((a) => a.status === 'APPROVED');
  }

  // ═══════════════════════════════════════════════════════════════
  // Events (private)
  // ═══════════════════════════════════════════════════════════════

  private insertEvent(
    dealId: string,
    eventType: string,
    actor: string,
    payload?: Record<string, unknown>,
  ): void {
    this.db.prepare(`
      INSERT INTO contract_events (event_id, deal_id, event_type, payload_json, actor_user_id, created_at)
      VALUES (?, ?, ?, ?, ?, datetime('now'))
    `).run(
      randomUUID(),
      dealId,
      eventType,
      payload ? JSON.stringify(payload) : null,
      actor,
    );
  }
}
