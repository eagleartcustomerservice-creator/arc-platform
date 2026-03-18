/**
 * Licensing Deal Room — Type Definitions
 *
 * CRM-lite pipeline: accounts → deals → structured terms → contracts
 * Reuses enterprise_clients (migration 044) as the account entity.
 */

// ═══════════════════════════════════════════════════════════════
// Enums / Unions
// ═══════════════════════════════════════════════════════════════

export type DealStage =
  | 'LEAD'
  | 'QUALIFIED'
  | 'NEGOTIATION'
  | 'LEGAL'
  | 'SIGNING'
  | 'ACTIVE'
  | 'RENEWAL'
  | 'CLOSED_WON'
  | 'CLOSED_LOST';

export const DEAL_STAGES: DealStage[] = [
  'LEAD', 'QUALIFIED', 'NEGOTIATION', 'LEGAL', 'SIGNING',
  'ACTIVE', 'RENEWAL', 'CLOSED_WON', 'CLOSED_LOST',
];

/** Valid forward stage transitions (plus CLOSED_LOST from any stage) */
export const STAGE_TRANSITIONS: Record<DealStage, DealStage[]> = {
  LEAD: ['QUALIFIED', 'CLOSED_LOST'],
  QUALIFIED: ['NEGOTIATION', 'CLOSED_LOST'],
  NEGOTIATION: ['LEGAL', 'CLOSED_LOST'],
  LEGAL: ['SIGNING', 'CLOSED_LOST'],
  SIGNING: ['ACTIVE', 'CLOSED_LOST'],
  ACTIVE: ['RENEWAL', 'CLOSED_WON', 'CLOSED_LOST'],
  RENEWAL: ['ACTIVE', 'CLOSED_WON', 'CLOSED_LOST'],
  CLOSED_WON: [],
  CLOSED_LOST: [],
};

export type LicenseScope = 'PRINT' | 'DISPLAY' | 'COMMERCIAL' | 'EDITORIAL' | 'DIGITAL';

export const LICENSE_SCOPES: LicenseScope[] = [
  'PRINT', 'DISPLAY', 'COMMERCIAL', 'EDITORIAL', 'DIGITAL',
];

export type FeeModel = 'FLAT' | 'SUBSCRIPTION' | 'REVENUE_SHARE' | 'PER_LOCATION';

export const FEE_MODELS: FeeModel[] = ['FLAT', 'SUBSCRIPTION', 'REVENUE_SHARE', 'PER_LOCATION'];

export type DealAssetRole = 'PRIMARY' | 'OPTIONAL';

export type DocStatus = 'DRAFT' | 'IN_REVIEW' | 'APPROVED' | 'SENT_FOR_SIGNATURE' | 'SIGNED' | 'VOID';

export type ApprovalStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

export type SignatureProvider = 'DOCUSIGN' | 'ADOBESIGN' | 'HELLOSIGN' | 'OTHER';

export type SignatureStatus =
  | 'CREATED'
  | 'SENT'
  | 'VIEWED'
  | 'SIGNED'
  | 'DECLINED'
  | 'EXPIRED'
  | 'VOID'
  | 'SIGNED_REDUCED';

// ═══════════════════════════════════════════════════════════════
// Row Interfaces
// ═══════════════════════════════════════════════════════════════

export interface LicenseContactRow {
  contact_id: string;
  client_id: string;
  name: string;
  email: string | null;
  phone: string | null;
  role: string | null;
  is_primary: number; // 0 | 1
  created_at: string;
}

export interface LicenseDealRow {
  deal_id: string;
  client_id: string;
  stage: DealStage;
  owner_user_id: string;
  title: string;
  estimated_value_cents: number;
  currency: string;
  close_target_date: string | null;
  probability: number;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface LicenseDealAssetRow {
  deal_id: string;
  asset_id: string;
  role: DealAssetRole;
  created_at: string;
}

export interface LicenseTermsRow {
  deal_id: string;
  scope: LicenseScope;
  territory: string | null;
  start_at: string | null;
  end_at: string | null;
  fee_model: FeeModel;
  fee_cents: number;
  revshare_bps: number | null;
  per_location_cents: number | null;
  edition_cap: number | null;
  usage_limits_json: string | null;
  renewal_terms_json: string | null;
  special_terms_json: string | null;
  created_at: string;
  updated_at: string;
}

export interface ContractEventRow {
  event_id: string;
  deal_id: string;
  event_type: string;
  payload_json: string | null;
  actor_user_id: string | null;
  created_at: string;
}

export interface ContractTemplateRow {
  template_id: string;
  name: string;
  version: number;
  doc_format: string;
  storage_uri: string;
  sha256: string;
  variables_schema_json: string;
  is_active: number; // 0 | 1
  created_by: string | null;
  created_at: string;
}

export interface ContractDocumentRow {
  doc_id: string;
  deal_id: string;
  template_id: string | null;
  status: DocStatus;
  doc_format: string;
  storage_uri: string;
  sha256: string;
  created_by: string | null;
  created_at: string;
}

export interface ContractApprovalRow {
  approval_id: string;
  deal_id: string;
  doc_id: string;
  approver_user_id: string;
  status: ApprovalStatus;
  comment: string | null;
  created_at: string;
  decided_at: string | null;
}

export interface ContractApprovalQueueRow extends ContractApprovalRow {
  deal_title: string;
  deal_stage: DealStage;
  owner_user_id: string;
  client_id: string;
  organization_name: string | null;
  doc_status: DocStatus;
  doc_format: string;
  template_id: string | null;
  template_name: string | null;
}

export interface ContractSignatureRow {
  envelope_id: string;
  deal_id: string;
  doc_id: string;
  provider: SignatureProvider;
  status: SignatureStatus;
  signers_json: string;
  provider_payload_json: string | null;
  signed_at: string | null;
  audit_uri: string | null;
  created_at: string;
}

export interface ContractSignatureWebhookReceiptRow {
  receipt_id: string;
  provider: string;
  provider_event_id: string;
  envelope_id: string | null;
  payload_sha256: string;
  signature: string | null;
  received_at: string;
}

export interface ContractMetricsSummary {
  scope: {
    deal_id: string | null;
  };
  templates: {
    total: number;
    active: number;
  };
  documents: {
    total: number;
    by_status: Record<DocStatus, number>;
  };
  approvals: {
    total: number;
    pending: number;
    approved: number;
    rejected: number;
  };
  signatures: {
    total: number;
    signed: number;
    signed_reduced: number;
    sent: number;
    viewed: number;
  };
  events: {
    last_24h: number;
  };
}

// ═══════════════════════════════════════════════════════════════
// Input Types
// ═══════════════════════════════════════════════════════════════

export interface CreateDealInput {
  client_id: string;
  title: string;
  owner_user_id: string;
  stage?: DealStage;
  estimated_value_cents?: number;
  currency?: string;
  close_target_date?: string;
  probability?: number;
  notes?: string;
}

export interface UpdateDealInput {
  stage?: DealStage;
  title?: string;
  estimated_value_cents?: number;
  currency?: string;
  close_target_date?: string;
  probability?: number;
  notes?: string;
}

export interface AttachDealAssetsInput {
  assets: Array<{ asset_id: string; role?: DealAssetRole }>;
}

export interface SetTermsInput {
  scope: LicenseScope;
  fee_model: FeeModel;
  territory?: string;
  start_at?: string;
  end_at?: string;
  fee_cents?: number;
  revshare_bps?: number;
  per_location_cents?: number;
  edition_cap?: number;
  usage_limits_json?: string;
  renewal_terms_json?: string;
  special_terms_json?: string;
}

export interface CreateContactInput {
  client_id: string;
  name: string;
  email?: string;
  phone?: string;
  role?: string;
  is_primary?: number;
}

export interface CreateTemplateInput {
  name: string;
  storage_uri: string;
  sha256: string;
  variables_schema_json: string;
  version?: number;
}

export interface GenerateDocumentInput {
  template_id: string;
  output_format?: 'DOCX' | 'PDF';
}

export interface UploadDocumentInput {
  storage_uri: string;
  sha256: string;
  doc_format: 'DOCX' | 'PDF';
}

export interface UpdateDocumentStatusInput {
  status: 'DRAFT' | 'IN_REVIEW' | 'APPROVED' | 'VOID';
  reason?: string;
}

export interface VoidDocumentInput {
  reason?: string;
}

export interface RequestApprovalInput {
  doc_id: string;
  approver_user_id: string;
}

export interface DecideApprovalInput {
  status: 'APPROVED' | 'REJECTED';
  comment?: string;
}

export interface SendForSignatureInput {
  doc_id: string;
  provider: SignatureProvider;
  signers_json: string;
}

export interface WebhookPayload {
  envelope_id: string;
  status: SignatureStatus;
  provider?: SignatureProvider | 'OTHER';
  provider_event_id?: string;
  event_id?: string;
  provider_payload_json?: string;
  signed_at?: string;
}

export interface ReducerResult {
  ok: boolean;
  idempotent?: boolean;
  reason?: string;
  grants_issued?: number;
}

// ═══════════════════════════════════════════════════════════════
// Composed DTO — Deal Room View
// ═══════════════════════════════════════════════════════════════

export interface DealRoomDTO {
  deal: LicenseDealRow;
  account: {
    client_id: string;
    organization_name: string;
    organization_type: string | null;
  } | null;
  contacts: LicenseContactRow[];
  assets: LicenseDealAssetRow[];
  terms: LicenseTermsRow | null;
  events: ContractEventRow[];
}
