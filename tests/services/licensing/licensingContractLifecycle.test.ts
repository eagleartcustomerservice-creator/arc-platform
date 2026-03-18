import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../../dist-app/db/migrate.js';

const silent = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };
let db: any;

before(() => {
  process.env.NODE_ENV = 'test';
  db = migrate();
  db.pragma('foreign_keys = OFF');
});

after(() => { db?.close(); });

// ── Contract Service ──────────────────────────────────────
describe('LicensingContractService', async () => {
  const { LicensingOrganizationService } = await import('../../../dist-app/src/services/licensing/licensingOrganizationService.js');
  const { LicensingDealPipelineService } = await import('../../../dist-app/src/services/licensing/licensingDealPipelineService.js');
  const { LicensingContractService } = await import('../../../dist-app/src/services/licensing/licensingContractService.js');

  let orgSvc: any;
  let dealSvc: any;
  let contractSvc: any;
  let orgId: string;
  let dealId: string;

  before(() => {
    orgSvc = new LicensingOrganizationService(db, silent);
    dealSvc = new LicensingDealPipelineService(db, silent);
    contractSvc = new LicensingContractService(db, silent);

    const org = orgSvc.create('Contract Test Org', 'brand');
    orgId = org.org_id;
    const deal = dealSvc.create(orgId, 'Contract Test Deal', { description: 'test deal' });
    dealId = deal.deal_id;
  });

  it('createContract creates draft with hash', () => {
    const contract = contractSvc.createContract(dealId, orgId, 'Master License Agreement', {
      documentUrl: 'https://docs.example.com/mla.pdf',
      effectiveDate: '2026-04-01',
      expirationDate: '2027-04-01',
      governingLaw: 'US-CA',
      createdBy: 'user-1',
    });
    assert.ok(contract.contract_id);
    assert.equal(contract.deal_id, dealId);
    assert.equal(contract.org_id, orgId);
    assert.equal(contract.title, 'Master License Agreement');
    assert.equal(contract.status, 'draft');
    assert.equal(contract.version, 1);
    assert.ok(contract.contract_hash, 'should have a SHA-256 hash');
    assert.equal(contract.governing_law, 'US-CA');
  });

  it('getContract includes event timeline', () => {
    const created = contractSvc.createContract(dealId, orgId, 'Timeline Contract');
    const fetched = contractSvc.getContract(created.contract_id);
    assert.ok(fetched);
    assert.ok(Array.isArray(fetched.events), 'should include events array');
    assert.ok(fetched.events.length >= 1, 'should have at least the created event');
    assert.equal(fetched.events[0].event_type, 'created');
  });

  it('updateStatus changes status and creates audit event', () => {
    const created = contractSvc.createContract(dealId, orgId, 'Status Contract');
    const updated = contractSvc.updateStatus(created.contract_id, 'review', 'actor-1', 'Jane Doe');
    assert.equal(updated.status, 'review');

    const fetched = contractSvc.getContract(created.contract_id);
    const eventTypes = fetched.events.map((e: any) => e.event_type);
    assert.ok(eventTypes.includes('submitted_for_review'), 'should have submitted_for_review event');
  });

  it('listByDeal returns contracts for deal', () => {
    const c1 = contractSvc.createContract(dealId, orgId, 'Deal Contract A');
    const c2 = contractSvc.createContract(dealId, orgId, 'Deal Contract B');
    const list = contractSvc.listByDeal(dealId);
    assert.ok(list.length >= 2, 'should have at least 2 contracts for this deal');
    const ids = list.map((c: any) => c.contract_id);
    assert.ok(ids.includes(c1.contract_id));
    assert.ok(ids.includes(c2.contract_id));
  });

  it('verifyHash returns valid for existing contract', () => {
    const created = contractSvc.createContract(dealId, orgId, 'Hash Verify Contract');
    const result = contractSvc.verifyHash(created.contract_id);
    assert.equal(result.valid, true);
    assert.ok(result.storedHash);
    assert.equal(result.storedHash, created.contract_hash);
  });
});

// ── Approval Service ──────────────────────────────────────
describe('LicensingApprovalService', async () => {
  const { LicensingOrganizationService } = await import('../../../dist-app/src/services/licensing/licensingOrganizationService.js');
  const { LicensingDealPipelineService } = await import('../../../dist-app/src/services/licensing/licensingDealPipelineService.js');
  const { LicensingContractService } = await import('../../../dist-app/src/services/licensing/licensingContractService.js');
  const { LicensingApprovalService } = await import('../../../dist-app/src/services/licensing/licensingApprovalService.js');

  let orgSvc: any;
  let dealSvc: any;
  let contractSvc: any;
  let approvalSvc: any;
  let orgId: string;
  let dealId: string;
  let contractId: string;
  let workflowId: string;

  before(() => {
    orgSvc = new LicensingOrganizationService(db, silent);
    dealSvc = new LicensingDealPipelineService(db, silent);
    contractSvc = new LicensingContractService(db, silent);
    approvalSvc = new LicensingApprovalService(db, silent);

    const org = orgSvc.create('Approval Test Org', 'agency');
    orgId = org.org_id;
    const deal = dealSvc.create(orgId, 'Approval Test Deal', {});
    dealId = deal.deal_id;
    const contract = contractSvc.createContract(dealId, orgId, 'Approval Contract');
    contractId = contract.contract_id;
  });

  it('createWorkflow creates record', () => {
    const wf = approvalSvc.createWorkflow(orgId, 'High-Value Review', 'deal_value_threshold', { minCents: 100000 });
    assert.ok(wf.workflow_id);
    assert.equal(wf.org_id, orgId);
    assert.equal(wf.name, 'High-Value Review');
    assert.equal(wf.trigger_type, 'deal_value_threshold');
    assert.equal(wf.is_active, 1);
    workflowId = wf.workflow_id;
  });

  it('addStep creates approval step', () => {
    const step = approvalSvc.addStep(workflowId, 1, 'legal_approver', 'approver-1', true);
    assert.ok(step.step_id);
    assert.equal(step.workflow_id, workflowId);
    assert.equal(step.step_order, 1);
    assert.equal(step.approver_role, 'legal_approver');
    assert.equal(step.approver_id, 'approver-1');
    assert.equal(step.is_required, 1);
  });

  it('submitForApproval creates deferred decisions', () => {
    // Add a second step for broader coverage
    approvalSvc.addStep(workflowId, 2, 'admin', 'approver-2', true);

    const decisions = approvalSvc.submitForApproval(contractId, workflowId, 'submitter-1');
    assert.ok(Array.isArray(decisions));
    assert.equal(decisions.length, 2, 'should create one decision per step');
    for (const d of decisions) {
      assert.ok(d.decision_id);
      assert.equal(d.status, 'deferred');
      assert.equal(d.contract_id, contractId);
    }
  });

  it('recordDecision updates decision', () => {
    // Get decisions for our contract
    const status = approvalSvc.getApprovalStatus(contractId);
    const firstDecision = status.decisions[0];
    const updated = approvalSvc.recordDecision(firstDecision.decision_id, 'approved', 'approver-1', 'Looks good');
    assert.equal(updated.decision, 'approved');
    assert.equal(updated.decided_by, 'approver-1');
    assert.equal(updated.reason, 'Looks good');
  });

  it('getApprovalStatus reports allApproved correctly', () => {
    // Only one of two decisions is approved so far
    const partial = approvalSvc.getApprovalStatus(contractId);
    assert.equal(partial.allApproved, false, 'not all approved yet');

    // Approve the second decision
    const secondDecision = partial.decisions.find((d: any) => d.decision === 'deferred');
    assert.ok(secondDecision, 'should have a deferred decision');
    approvalSvc.recordDecision(secondDecision.decision_id, 'approved', 'approver-2');

    const full = approvalSvc.getApprovalStatus(contractId);
    assert.equal(full.allApproved, true, 'all decisions approved');
    assert.equal(full.decisions.length, 2);
    for (const d of full.decisions) {
      assert.equal(d.decision, 'approved');
    }
  });
});

// ── Signature Service ─────────────────────────────────────
describe('LicensingSignatureService', async () => {
  const { LicensingOrganizationService } = await import('../../../dist-app/src/services/licensing/licensingOrganizationService.js');
  const { LicensingDealPipelineService } = await import('../../../dist-app/src/services/licensing/licensingDealPipelineService.js');
  const { LicensingContractService } = await import('../../../dist-app/src/services/licensing/licensingContractService.js');
  const { LicensingSignatureService } = await import('../../../dist-app/src/services/licensing/licensingSignatureService.js');

  let orgSvc: any;
  let dealSvc: any;
  let contractSvc: any;
  let sigSvc: any;
  let orgId: string;
  let dealId: string;
  let contractId: string;

  before(() => {
    orgSvc = new LicensingOrganizationService(db, silent);
    dealSvc = new LicensingDealPipelineService(db, silent);
    contractSvc = new LicensingContractService(db, silent);
    sigSvc = new LicensingSignatureService(db, silent);

    const org = orgSvc.create('Signature Test Org', 'publisher');
    orgId = org.org_id;
    const deal = dealSvc.create(orgId, 'Signature Test Deal', {});
    dealId = deal.deal_id;
    const contract = contractSvc.createContract(dealId, orgId, 'Signature Contract');
    contractId = contract.contract_id;
  });

  it('requestSignature moves to pending_signature', () => {
    const result = sigSvc.requestSignature(contractId, 'Alice Smith', 'alice@example.com', 'docusign');
    assert.equal(result.status, 'pending_signature');
    assert.equal(result.signer_name, 'Alice Smith');
    assert.equal(result.signer_email, 'alice@example.com');
  });

  it('recordSignature (primary) sets signed_at', () => {
    const result = sigSvc.recordSignature(contractId, 'primary', 'Alice Smith');
    assert.equal(result.status, 'signed');
    assert.ok(result.signed_at, 'signed_at should be set');
  });

  it('recordSignature (counter) sets countersigned_at', () => {
    const result = sigSvc.recordSignature(contractId, 'counter', 'Bob Jones');
    assert.equal(result.status, 'countersigned');
    assert.ok(result.countersigned_at, 'countersigned_at should be set');
    assert.equal(result.countersigner_name, 'Bob Jones');
  });

  it('getSignatureStatus reports fullyExecuted after both', () => {
    const status = sigSvc.getSignatureStatus(contractId);
    assert.equal(status.fullyExecuted, true);
    assert.equal(status.primarySigned, true);
    assert.equal(status.counterSigned, true);
  });

  it('verifyContractHash returns hash', () => {
    const result = sigSvc.verifyContractHash(contractId);
    assert.equal(result.valid, true);
    assert.ok(result.hash, 'should return the contract hash');
  });
});
