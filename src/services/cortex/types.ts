/**
 * Cortex Tool Service — Enterprise Types
 *
 * Process chain: Intent → Policy Decision → Plan → Tool Calls → Verification → Audit/Evidence → Delivery
 */

export type PrincipalType = 'user' | 'agent' | 'service';
export type Destination = 'internal' | 'external_partner' | 'public_web';
export type Purpose = 'marketing' | 'editorial' | 'ecommerce' | 'training' | 'internal_ops';
export type Effect = 'deny' | 'allow' | 'allow_with_obligations';

export type AssetClassification = 'master' | 'derivative' | 'preview' | 'watermark_only';
export type Provenance = 'chroma_certified' | 'user_uploaded';

export interface PolicySubject {
  principal_type: PrincipalType;
  principal_id: string;
  roles: string[];
  org_id?: string;
}

export interface PolicyObject {
  object_type: 'asset' | 'derivative' | 'license' | 'listing' | 'order' | 'dataset';
  object_id: string;
  classification?: AssetClassification;
  provenance?: Provenance;
}

export interface PolicyAction {
  verb: string;
}

export interface PolicyContext {
  purpose: Purpose;
  destination: Destination;
  channel: 'portal' | 'api' | 'automation';
  geo?: string;
  time_utc: string;
  license_id?: string;
  risk_level?: 'low' | 'medium' | 'high';
}

export interface PolicyTuple {
  subject: PolicySubject;
  object: PolicyObject;
  action: PolicyAction;
  context: PolicyContext;
}

export type ObligationType =
  | 'watermark'
  | 'downsample'
  | 'expiry'
  | 'audit'
  | 'approval'
  | 'backup_attestation'
  | 'evidence';

export interface Obligation {
  type: ObligationType;
  params: Record<string, unknown>;
}

export interface PolicyDecision {
  policy_version: string;
  effect: Effect;
  policy_id?: string;
  reason_codes: string[];
  obligations: Obligation[];
}

export interface CortexRequest {
  trace_id: string;
  request_id: string;
  intent_text?: string;
  tuple: PolicyTuple;
}

export interface ToolAuth {
  required_roles: string[];
  break_glass: boolean;
}

export interface IdempotencySpec {
  key_fields: string[];
  window_seconds: number;
}

export interface ToolSideEffects {
  writes: string[];
  emits_events: string[];
}

export interface ToolSpec {
  tool_id: string;
  domain: string;
  verb: string;
  description: string;
  auth: ToolAuth;
  input_schema_ref: string;
  idempotency: IdempotencySpec;
  side_effects: ToolSideEffects;
  output_contract: { returns: string[] };
  verifications?: string[];
}

export interface ToolInvocationEnvelope<TPayload = unknown> {
  tool_id: string;
  request_id: string;
  idempotency_key: string;
  principal: PolicySubject;
  payload: TPayload;
}

export interface ToolInvocationResult<TOut = unknown> {
  invocation_id: string;
  status: 'success' | 'error' | 'timeout';
  latency_ms?: number;
  output?: TOut;
  error_code?: string;
  error_message?: string;
  output_hash_sha256?: string;
}

export interface WorkflowStep {
  id: string;
  tool_id: string;
  payload: Record<string, unknown>;
  save_as?: string;
}

export interface WorkflowSpec {
  workflow_id: string;
  version: string;
  description: string;
  steps: WorkflowStep[];
}
