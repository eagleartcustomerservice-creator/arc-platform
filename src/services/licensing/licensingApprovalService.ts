import { randomUUID } from 'crypto';

export class LicensingApprovalService {
  private db: any;
  private logger: any;
  constructor(db: any, logger?: any) { this.db = db; this.logger = logger || console; }

  createWorkflow(orgId: string, name: string, triggerType: string, triggerConfig?: Record<string, unknown>): any {
    const id = randomUUID();
    const now = new Date().toISOString();
    this.db.prepare(`
      INSERT INTO licensing_approval_workflows (workflow_id, org_id, name, trigger_type, trigger_config, is_active, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, 1, ?, ?)
    `).run(id, orgId ?? null, name, triggerType, JSON.stringify(triggerConfig ?? {}), now, now);
    return this.db.prepare('SELECT * FROM licensing_approval_workflows WHERE workflow_id = ?').get(id);
  }

  addStep(workflowId: string, stepOrder: number, approverRole: string, approverId?: string, required: boolean = true): any {
    const id = randomUUID();
    const now = new Date().toISOString();
    this.db.prepare(`
      INSERT INTO licensing_approval_steps (step_id, workflow_id, step_order, approver_role, approver_id, is_required, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(id, workflowId, stepOrder, approverRole, approverId ?? null, required ? 1 : 0, now);
    return this.db.prepare('SELECT * FROM licensing_approval_steps WHERE step_id = ?').get(id);
  }

  submitForApproval(contractId: string, workflowId: string, submittedBy: string): any[] {
    const steps = this.db.prepare(
      'SELECT * FROM licensing_approval_steps WHERE workflow_id = ? ORDER BY step_order',
    ).all(workflowId) as any[];

    const decisions: any[] = [];
    for (const step of steps) {
      const id = randomUUID();
      const now = new Date().toISOString();
      this.db.prepare(`
        INSERT INTO licensing_approval_decisions (decision_id, workflow_id, step_id, entity_type, entity_id, decision, decided_by, decided_at)
        VALUES (?, ?, ?, 'contract', ?, 'deferred', ?, ?)
      `).run(id, workflowId, step.step_id, contractId, submittedBy, now);
      decisions.push({ decision_id: id, step_id: step.step_id, contract_id: contractId, status: 'deferred' });
    }

    this.logger.info?.({ contract_id: contractId, workflow_id: workflowId, steps: steps.length }, 'Submitted for approval');
    return decisions;
  }

  recordDecision(decisionId: string, decision: string, decidedBy: string, notes?: string): any {
    const now = new Date().toISOString();
    this.db.prepare(
      'UPDATE licensing_approval_decisions SET decision = ?, decided_by = ?, reason = ?, decided_at = ? WHERE decision_id = ?',
    ).run(decision, decidedBy, notes ?? null, now, decisionId);
    return this.db.prepare('SELECT * FROM licensing_approval_decisions WHERE decision_id = ?').get(decisionId);
  }

  getApprovalStatus(contractId: string): { allApproved: boolean; decisions: any[] } {
    const decisions = this.db.prepare(
      "SELECT * FROM licensing_approval_decisions WHERE entity_type = 'contract' AND entity_id = ? ORDER BY decision_id",
    ).all(contractId) as any[];

    const allApproved = decisions.length > 0 && decisions.every((d: any) => d.decision === 'approved');
    return { allApproved, decisions };
  }

  getPendingApprovals(approverId: string): any[] {
    return this.db.prepare(`
      SELECT d.*, s.approver_role, s.step_order, c.title as contract_title
      FROM licensing_approval_decisions d
      JOIN licensing_approval_steps s ON d.step_id = s.step_id
      JOIN licensing_contracts c ON d.entity_id = c.contract_id
      WHERE s.approver_id = ? AND d.decision = 'deferred' AND d.entity_type = 'contract'
      ORDER BY s.step_order
    `).all(approverId);
  }
}
