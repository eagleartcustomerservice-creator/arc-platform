/**
 * Cortex Governance Domain Types
 *
 * Implements the Policy Decision Point (PDP) / Policy Enforcement Point (PEP) pattern.
 * Every Cortex action flows through: Identity → Roles → Asset Rights → Intended Use →
 * Output Constraints → Decision (with obligations).
 */

// ── Capability Verbs ──
// Format: <domain>.<resource>.<operation>

export type GovernanceDomain =
  | 'asset'
  | 'derivative'
  | 'license'
  | 'mint'
  | 'fulfillment'
  | 'cms'
  | 'chroma'
  | 'ops'
  | 'compliance'
  | 'system'
  | 'identity'
  | 'analytics';

export type GovernanceVerb = typeof GOVERNANCE_VERBS[number];

export const GOVERNANCE_VERBS = [
  // ── Asset lifecycle ──
  'asset.ingest',
  'asset.certify',
  'asset.transform',
  'asset.export',
  'asset.archive',
  'asset.restore',
  'asset.view',
  'asset.metadata.read',
  'asset.metadata.write',
  'asset.provenance.read',

  // ── Derivative pipeline ──
  'derivative.create',
  'derivative.publish',
  'derivative.revoke',
  'derivative.list',

  // ── Licensing ──
  'license.issue',
  'license.revoke',
  'license.query',
  'license.validate',
  'license.bundle',

  // ── Minting + anchoring ──
  'mint.queue',
  'mint.anchor',
  'mint.certificate',
  'mint.verify',

  // ── Fulfillment ──
  'fulfillment.create',
  'fulfillment.dispatch',
  'fulfillment.cancel',
  'fulfillment.status',

  // ── CMS ──
  'cms.publish',
  'cms.draft',
  'cms.unpublish',
  'cms.approve',

  // ── Chroma (color science) ──
  'chroma.session.create',
  'chroma.session.render',
  'chroma.calibrate',
  'chroma.profile.bind',

  // ── Ops ──
  'ops.scope.change',
  'ops.incident.create',
  'ops.incident.resolve',
  'ops.migration.run',
  'ops.config.write',

  // ── Compliance / audit ──
  'compliance.rights.check',
  'compliance.watermark.apply',
  'compliance.output.scan',
  'compliance.hash.verify',

  // ── System ──
  'system.query.read',
  'system.query.write',
  'system.notify',
  'system.health',

  // ── Identity (v2) ──
  'identity.session.create',
  'identity.session.validate',
  'identity.user.read',
  'identity.user.update',
  'identity.role.assign',

  // ── Asset — granular splits (v2) ──
  'asset.ingest.create',
  'asset.ingest.attach_file',
  'asset.ingest.compute_hashes',
  'asset.metadata.extract',
  'asset.metadata.validate',
  'asset.record.create',
  'asset.record.read',
  'asset.record.update',
  'asset.certification.issue',

  // ── Derivative expansion (v2) ──
  'derivative.job.create',
  'derivative.job.run',
  'derivative.job.status',
  'derivative.bundle.publish',
  'derivative.bundle.hash',
  'derivative.preview.generate',
  'derivative.watermark.apply',
  'derivative.downsample.apply',

  // ── License expansion (v2) ──
  'license.request.create',
  'license.request.review',
  'license.contract.generate',
  'license.contract.sign_capture',
  'license.grant.issue',
  'license.grant.revoke',
  'license.entitlement.check',
  'license.delivery.package',

  // ── CMS + Listing (v2) ──
  'listing.create',
  'listing.update',
  'listing.publish',
  'cms.page.create',
  'cms.page.update',
  'cms.asset.attach',

  // ── Mint expansion (v2) ──
  'mint.request.create',
  'mint.preflight.rights_check',
  'mint.queue.enqueue',
  'mint.queue.status',
  'mint.anchor.provenance',
  'mint.certificate.issue',

  // ── Fulfillment expansion (v2) ──
  'order.create',
  'order.quote',
  'order.route',
  'print.preset.bundle.build',
  'print.preset.bundle.hash',
  'print.job.create',
  'print.job.dispatch',
  'print.job.status',

  // ── Ops expansion (v2) ──
  'ops.migrations.plan',
  'ops.migrations.run',
  'ops.health.check',
  'ops.config.read',
  'ops.config.update',
  'ops.webhook.manage',

  // ── Analytics (v2) ──
  'audit.event.write',
  'audit.evidence.attach',
  'audit.report.generate',
  'analytics.query.run',

  // ── Phase II — Operational Intelligence ──
  'identity.graph.read',
  'identity.graph.write',
  'system.memory.read',
  'system.memory.write',
  'analytics.authenticity.compute',
  'analytics.authenticity.read',
  'analytics.market.compute',
  'analytics.market.read',
  'analytics.perception.compute',
  'analytics.perception.read',
  'system.communication.compose',
  'asset.intake.run',
  'asset.intake.review',

  // ── Agent dispatch (kernel-routed) ──
  'analytics.fraud.assess',
  'analytics.verification.assess',
  'analytics.licensing.assess',
] as const;

// ── Policy Request Tuple ──
// (subject, object, action, context) → (decision + obligations)

export interface PolicySubject {
  kind: 'user' | 'agent' | 'service';
  id: string;
  roles: string[];
  capabilities: string[];
  org_id?: string;
}

export interface PolicyObject {
  kind: 'asset' | 'collection' | 'dataset' | 'scope' | 'system' | 'order' | 'listing' | 'derivative' | 'license';
  id: string;
  owner_id?: string;
  classification?: 'chroma_certified' | 'user_uploaded' | 'ai_generated' | 'unknown';
  license_ids?: string[];
  provenance?: 'chroma_certified' | 'user_uploaded';
}

export interface PolicyContext {
  channel: string;
  destination?: string;
  license_id?: string;
  purpose?: string;
  geo?: string;
  timestamp: string;
  session_id?: string;
  ip?: string;
  risk_level?: 'low' | 'medium' | 'high';
}

export interface PolicyRequest {
  subject: PolicySubject;
  object: PolicyObject;
  action: GovernanceVerb;
  context: PolicyContext;
}

// ── Policy Decision + Obligations ──

export type ObligationType =
  | 'watermark'
  | 'log'
  | 'hash_output'
  | 'downsample'
  | 'expiry'
  | 'rights_proof'
  | 'audit_trail'
  | 'on_prem_only'
  | 'approval'
  | 'evidence'
  | 'backup_attestation';

export interface Obligation {
  type: ObligationType;
  params: Record<string, unknown>;
  enforced_by: string;
}

export type PolicyOutcome = 'allow' | 'deny' | 'allow_with_obligations';

export interface PolicyDecisionV2 {
  outcome: PolicyOutcome;
  reason: string;
  obligations: Obligation[];
  risk_tier: 0 | 1 | 2;
  requires_human_approval: boolean;
  audit_ref?: string;
  policy_id?: string;
  reason_codes?: string[];
  evidence_required?: string[];
}

// ── Tool Registry Types ──

export interface ToolDefinition {
  tool_id: string;
  verb: GovernanceVerb;
  provider: string;
  description: string;
  risk_tier: 0 | 1 | 2;
  reversible: boolean;
  idempotent: boolean;
  input_schema: Record<string, unknown>;
  output_schema: Record<string, unknown>;
  required_capabilities: string[];
  default_obligations: ObligationType[];
  domain?: GovernanceDomain;
  auth?: { required_roles: string[]; break_glass?: boolean };
  idempotency?: { key_fields: string[]; window_seconds: number };
  side_effects?: { writes: string[]; emits_events: string[] };
  output_contract?: { returns: string[] };
  verifications?: string[];
}

export interface ToolExecutionEnvelope {
  tool_id: string;
  request_id: string;
  idempotency_key: string;
  subject: PolicySubject;
  input: Record<string, unknown>;
  policy_decision: PolicyDecisionV2;
  obligations: Obligation[];
  started_at: string;
}

export interface ToolExecutionReceipt {
  tool_id: string;
  request_id: string;
  ok: boolean;
  output: Record<string, unknown>;
  obligations_fulfilled: ObligationType[];
  evidence_hash: string;
  duration_ms: number;
  completed_at: string;
  error?: string;
}

// ── Audit Event Types ──

export type AuditEventKind =
  | 'policy_decision'
  | 'tool_execution'
  | 'obligation_fulfilled'
  | 'obligation_violated'
  | 'evidence_attached'
  | 'incident_raised'
  | 'human_override'
  | 'workflow_step';

export interface AuditEvent {
  event_id: string;
  kind: AuditEventKind;
  timestamp: string;
  subject_id: string;
  object_id: string;
  action: string;
  outcome: string;
  detail_json: string;
  evidence_sha256: string;
  prev_event_hash: string;
}

// ── Policy Rules Engine Types (v2) ──

export interface PolicyRule {
  rule_id: string;
  priority: number;
  description: string;
  match: (request: PolicyRequest, tool: ToolDefinition) => boolean;
  evaluate: (request: PolicyRequest, tool: ToolDefinition) => PolicyDecisionV2 | null;
}

// ── Workflow Types (v2) ──

export interface WorkflowDefinition {
  id: string;
  name: string;
  version: number;
  description: string;
  steps: WorkflowStepDef[];
  gates: WorkflowGateDef[];
}

export interface WorkflowStepDef {
  step_id: string;
  tool_id: string;
  verb: GovernanceVerb;
  description: string;
  input_map: Record<string, string>;
  gates_before: string[];
  on_success: 'next' | 'complete';
  on_failure: 'abort' | 'skip';
}

export interface WorkflowGateDef {
  gate_id: string;
  kind: 'policy_check' | 'approval' | 'evidence_required';
  description: string;
  config: Record<string, unknown>;
}

export type WorkflowExecutionStatus =
  | 'pending'
  | 'running'
  | 'awaiting_gate'
  | 'completed'
  | 'failed'
  | 'aborted';

export interface WorkflowStepResult {
  step_id: string;
  status: 'success' | 'failed' | 'skipped' | 'pending';
  output: Record<string, unknown>;
  duration_ms: number;
  audit_ref?: string;
}

export interface WorkflowExecution {
  execution_id: string;
  workflow_id: string;
  status: WorkflowExecutionStatus;
  current_step_index: number;
  context: Record<string, unknown>;
  step_results: WorkflowStepResult[];
  started_at: string;
  completed_at?: string;
}
