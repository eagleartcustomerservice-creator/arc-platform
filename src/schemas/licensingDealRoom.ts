/**
 * Licensing Deal Room — Fastify JSON Schemas
 */

export const createDealBody = {
  $id: 'createDealBody',
  type: 'object',
  required: ['client_id', 'title', 'owner_user_id'],
  additionalProperties: false,
  properties: {
    client_id: { type: 'string', minLength: 1 },
    title: { type: 'string', minLength: 1 },
    owner_user_id: { type: 'string', minLength: 1 },
    stage: {
      type: 'string',
      enum: ['LEAD', 'QUALIFIED', 'NEGOTIATION', 'LEGAL', 'SIGNING',
             'ACTIVE', 'RENEWAL', 'CLOSED_WON', 'CLOSED_LOST'],
    },
    estimated_value_cents: { type: 'integer', minimum: 0 },
    currency: { type: 'string', minLength: 1 },
    close_target_date: { type: 'string' },
    probability: { type: 'integer', minimum: 0, maximum: 100 },
    notes: { type: 'string' },
  },
} as const;

export const updateDealBody = {
  $id: 'updateDealBody',
  type: 'object',
  additionalProperties: false,
  properties: {
    stage: {
      type: 'string',
      enum: ['LEAD', 'QUALIFIED', 'NEGOTIATION', 'LEGAL', 'SIGNING',
             'ACTIVE', 'RENEWAL', 'CLOSED_WON', 'CLOSED_LOST'],
    },
    title: { type: 'string', minLength: 1 },
    estimated_value_cents: { type: 'integer', minimum: 0 },
    currency: { type: 'string', minLength: 1 },
    close_target_date: { type: 'string' },
    probability: { type: 'integer', minimum: 0, maximum: 100 },
    notes: { type: 'string' },
  },
} as const;

export const attachDealAssetsBody = {
  $id: 'attachDealAssetsBody',
  type: 'object',
  required: ['assets'],
  additionalProperties: false,
  properties: {
    assets: {
      type: 'array',
      minItems: 1,
      items: {
        type: 'object',
        required: ['asset_id'],
        additionalProperties: false,
        properties: {
          asset_id: { type: 'string', minLength: 1 },
          role: { type: 'string', enum: ['PRIMARY', 'OPTIONAL'] },
        },
      },
    },
  },
} as const;

export const setTermsBody = {
  $id: 'setTermsBody',
  type: 'object',
  required: ['scope', 'fee_model'],
  additionalProperties: false,
  properties: {
    scope: { type: 'string', enum: ['PRINT', 'DISPLAY', 'COMMERCIAL', 'EDITORIAL', 'DIGITAL'] },
    fee_model: { type: 'string', enum: ['FLAT', 'SUBSCRIPTION', 'REVENUE_SHARE', 'PER_LOCATION'] },
    territory: { type: 'string' },
    start_at: { type: 'string' },
    end_at: { type: 'string' },
    fee_cents: { type: 'integer', minimum: 0 },
    revshare_bps: { type: 'integer', minimum: 0, maximum: 10000 },
    per_location_cents: { type: 'integer', minimum: 0 },
    edition_cap: { type: 'integer', minimum: 1 },
    usage_limits_json: { type: 'string' },
    renewal_terms_json: { type: 'string' },
    special_terms_json: { type: 'string' },
  },
} as const;

// ── Phase 3 — Contract Management Schemas ─────────────────────

export const createTemplateBody = {
  $id: 'createTemplateBody',
  type: 'object',
  required: ['name', 'storage_uri', 'sha256', 'variables_schema_json'],
  additionalProperties: false,
  properties: {
    name: { type: 'string', minLength: 1 },
    storage_uri: { type: 'string', minLength: 1 },
    sha256: { type: 'string', minLength: 1 },
    variables_schema_json: { type: 'string', minLength: 1 },
    version: { type: 'integer', minimum: 1 },
  },
} as const;

export const generateDocumentBody = {
  $id: 'generateDocumentBody',
  type: 'object',
  required: ['template_id'],
  additionalProperties: false,
  properties: {
    template_id: { type: 'string', minLength: 1 },
    output_format: { type: 'string', enum: ['DOCX', 'PDF'] },
  },
} as const;

export const uploadDocumentBody = {
  $id: 'uploadDocumentBody',
  type: 'object',
  required: ['storage_uri', 'sha256', 'doc_format'],
  additionalProperties: false,
  properties: {
    storage_uri: { type: 'string', minLength: 1 },
    sha256: { type: 'string', minLength: 1 },
    doc_format: { type: 'string', enum: ['DOCX', 'PDF'] },
  },
} as const;

export const updateDocumentStatusBody = {
  $id: 'updateDocumentStatusBody',
  type: 'object',
  required: ['status'],
  additionalProperties: false,
  properties: {
    status: { type: 'string', enum: ['DRAFT', 'IN_REVIEW', 'APPROVED', 'VOID'] },
    reason: { type: 'string' },
  },
} as const;

export const voidDocumentBody = {
  $id: 'voidDocumentBody',
  type: 'object',
  additionalProperties: false,
  properties: {
    reason: { type: 'string' },
  },
} as const;

export const contractDocumentSignedUrlBody = {
  $id: 'contractDocumentSignedUrlBody',
  type: 'object',
  additionalProperties: false,
  properties: {
    expires_in_seconds: {
      anyOf: [
        { type: 'integer', minimum: 60, maximum: 86400 },
        { type: 'string', pattern: '^[0-9]{1,6}$' },
      ],
    },
    disposition: { type: 'string', enum: ['inline', 'attachment'] },
  },
} as const;

export const listDocumentTimelineQuery = {
  $id: 'listDocumentTimelineQuery',
  type: 'object',
  additionalProperties: false,
  properties: {
    event_type: { type: 'string', minLength: 1 },
    limit: {
      anyOf: [
        { type: 'integer', minimum: 1, maximum: 500 },
        { type: 'string', pattern: '^[0-9]{1,3}$' },
      ],
    },
    offset: {
      anyOf: [
        { type: 'integer', minimum: 0 },
        { type: 'string', pattern: '^[0-9]{1,9}$' },
      ],
    },
  },
} as const;

export const requestApprovalBody = {
  $id: 'requestApprovalBody',
  type: 'object',
  required: ['doc_id', 'approver_user_id'],
  additionalProperties: false,
  properties: {
    doc_id: { type: 'string', minLength: 1 },
    approver_user_id: { type: 'string', minLength: 1 },
  },
} as const;

export const decideApprovalBody = {
  $id: 'decideApprovalBody',
  type: 'object',
  required: ['status'],
  additionalProperties: false,
  properties: {
    status: { type: 'string', enum: ['APPROVED', 'REJECTED'] },
    comment: { type: 'string' },
  },
} as const;

export const listApprovalsQuery = {
  $id: 'listApprovalsQuery',
  type: 'object',
  additionalProperties: false,
  properties: {
    status: { type: 'string', enum: ['PENDING', 'APPROVED', 'REJECTED'] },
    deal_id: { type: 'string', minLength: 1 },
    doc_id: { type: 'string', minLength: 1 },
    approver_user_id: { type: 'string', minLength: 1 },
    limit: {
      anyOf: [
        { type: 'integer', minimum: 1, maximum: 500 },
        { type: 'string', pattern: '^[0-9]{1,3}$' },
      ],
    },
    offset: {
      anyOf: [
        { type: 'integer', minimum: 0 },
        { type: 'string', pattern: '^[0-9]{1,9}$' },
      ],
    },
  },
} as const;

export const listDealApprovalsQuery = {
  $id: 'listDealApprovalsQuery',
  type: 'object',
  additionalProperties: false,
  properties: {
    status: { type: 'string', enum: ['PENDING', 'APPROVED', 'REJECTED'] },
    doc_id: { type: 'string', minLength: 1 },
    approver_user_id: { type: 'string', minLength: 1 },
    limit: {
      anyOf: [
        { type: 'integer', minimum: 1, maximum: 500 },
        { type: 'string', pattern: '^[0-9]{1,3}$' },
      ],
    },
    offset: {
      anyOf: [
        { type: 'integer', minimum: 0 },
        { type: 'string', pattern: '^[0-9]{1,9}$' },
      ],
    },
  },
} as const;

export const listDealEventsQuery = {
  $id: 'listDealEventsQuery',
  type: 'object',
  additionalProperties: false,
  properties: {
    event_type: { type: 'string', minLength: 1 },
    limit: {
      anyOf: [
        { type: 'integer', minimum: 1, maximum: 500 },
        { type: 'string', pattern: '^[0-9]{1,3}$' },
      ],
    },
    offset: {
      anyOf: [
        { type: 'integer', minimum: 0 },
        { type: 'string', pattern: '^[0-9]{1,9}$' },
      ],
    },
  },
} as const;

export const contractMetricsQuery = {
  $id: 'contractMetricsQuery',
  type: 'object',
  additionalProperties: false,
  properties: {
    deal_id: { type: 'string', minLength: 1 },
  },
} as const;

export const contractDealSnapshotQuery = {
  $id: 'contractDealSnapshotQuery',
  type: 'object',
  additionalProperties: false,
  properties: {
    event_type: { type: 'string', minLength: 1 },
    events_limit: {
      anyOf: [
        { type: 'integer', minimum: 1, maximum: 500 },
        { type: 'string', pattern: '^[0-9]{1,3}$' },
      ],
    },
    events_offset: {
      anyOf: [
        { type: 'integer', minimum: 0 },
        { type: 'string', pattern: '^[0-9]{1,9}$' },
      ],
    },
    approvals_limit: {
      anyOf: [
        { type: 'integer', minimum: 1, maximum: 500 },
        { type: 'string', pattern: '^[0-9]{1,3}$' },
      ],
    },
    approvals_offset: {
      anyOf: [
        { type: 'integer', minimum: 0 },
        { type: 'string', pattern: '^[0-9]{1,9}$' },
      ],
    },
  },
} as const;

// ── Phase 4 — E-Sign Schemas ──────────────────────────────────

export const sendForSignatureBody = {
  $id: 'sendForSignatureBody',
  type: 'object',
  required: ['doc_id', 'provider', 'signers_json'],
  additionalProperties: false,
  properties: {
    doc_id: { type: 'string', minLength: 1 },
    provider: { type: 'string', enum: ['DOCUSIGN', 'ADOBESIGN', 'HELLOSIGN', 'OTHER'] },
    signers_json: { type: 'string', minLength: 1 },
  },
} as const;

export const signatureWebhookBody = {
  $id: 'signatureWebhookBody',
  type: 'object',
  required: ['envelope_id', 'status'],
  additionalProperties: true,
  properties: {
    envelope_id: { type: 'string', minLength: 1 },
    status: { type: 'string', enum: ['CREATED', 'SENT', 'VIEWED', 'SIGNED', 'DECLINED', 'EXPIRED', 'VOID'] },
    provider: { type: 'string', enum: ['DOCUSIGN', 'ADOBESIGN', 'HELLOSIGN', 'OTHER'] },
    provider_event_id: { type: 'string', minLength: 1 },
    event_id: { type: 'string', minLength: 1 },
    provider_payload_json: { type: 'string' },
    signed_at: { type: 'string' },
  },
} as const;

export const listSignatureWebhookEventsQuery = {
  $id: 'listSignatureWebhookEventsQuery',
  type: 'object',
  additionalProperties: false,
  properties: {
    limit: {
      anyOf: [
        { type: 'integer', minimum: 1, maximum: 500 },
        { type: 'string', pattern: '^[0-9]{1,3}$' },
      ],
    },
    offset: {
      anyOf: [
        { type: 'integer', minimum: 0 },
        { type: 'string', pattern: '^[0-9]{1,9}$' },
      ],
    },
  },
} as const;

export const createContactBody = {
  $id: 'createContactBody',
  type: 'object',
  required: ['client_id', 'name'],
  additionalProperties: false,
  properties: {
    client_id: { type: 'string', minLength: 1 },
    name: { type: 'string', minLength: 1 },
    email: { type: 'string' },
    phone: { type: 'string' },
    role: { type: 'string' },
    is_primary: { type: 'integer', minimum: 0, maximum: 1 },
  },
} as const;
