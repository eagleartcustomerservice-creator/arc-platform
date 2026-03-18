/**
 * JSON Schema definitions for developer portal routes
 *
 * Covers: developer account creation, tier updates, API key creation,
 * key verification, webhook creation, subscriptions, ticket creation,
 * ticket status updates.
 *
 * Field names and enums aligned with DeveloperPortalService interfaces.
 */

// CreateDeveloperRequest: { user_id, company_name?, website?, developer_type, tier? }
export const createDeveloperSchema = {
  $id: 'createDeveloper',
  type: 'object',
  required: ['user_id', 'developer_type'],
  properties: {
    user_id: {
      type: 'string',
      minLength: 1,
      description: 'Person ID of the developer',
    },
    developer_type: {
      type: 'string',
      enum: ['individual', 'startup', 'enterprise'],
      description: 'Type of developer account',
    },
    company_name: {
      type: 'string',
      maxLength: 200,
      description: 'Company or organization name',
    },
    website: {
      type: 'string',
      description: 'Developer website URL',
    },
    tier: {
      type: 'string',
      enum: ['free', 'starter', 'professional', 'enterprise'],
      description: 'Initial tier (defaults to free)',
    },
  },
  additionalProperties: false,
};

// TierCode = "free" | "starter" | "professional" | "enterprise"
export const updateDeveloperTierSchema = {
  $id: 'updateDeveloperTier',
  type: 'object',
  required: ['tier'],
  properties: {
    tier: {
      type: 'string',
      enum: ['free', 'starter', 'professional', 'enterprise'],
      description: 'New developer tier',
    },
  },
  additionalProperties: false,
};

// CreateApiKeyRequest: { developer_id (from params), key_name, key_type, scopes?, expires_at? (number) }
export const createApiKeySchema = {
  $id: 'createApiKey',
  type: 'object',
  required: ['key_name'],
  properties: {
    key_name: {
      type: 'string',
      minLength: 1,
      maxLength: 100,
      description: 'Human-readable key name',
    },
    key_type: {
      type: 'string',
      enum: ['test', 'live'],
      default: 'test',
      description: 'Key environment type',
    },
    scopes: {
      type: 'array',
      items: { type: 'string' },
      description: 'Permission scopes for this key',
    },
    expires_at: {
      type: 'integer',
      minimum: 0,
      description: 'Optional key expiry (Unix timestamp seconds)',
    },
  },
  additionalProperties: false,
};

export const verifyApiKeySchema = {
  $id: 'verifyApiKey',
  type: 'object',
  required: ['api_key'],
  properties: {
    api_key: {
      type: 'string',
      minLength: 1,
      description: 'API key to verify',
    },
  },
  additionalProperties: false,
};

// CreateWebhookRequest: { developer_id (from params), url, description?, events, retry_policy?, max_retries? }
export const createWebhookSchema = {
  $id: 'createWebhook',
  type: 'object',
  required: ['url', 'events'],
  properties: {
    url: {
      type: 'string',
      minLength: 1,
      description: 'Webhook endpoint URL',
    },
    events: {
      type: 'array',
      items: { type: 'string' },
      minItems: 1,
      description: 'Event types to subscribe to',
    },
    description: {
      type: 'string',
      maxLength: 500,
      description: 'Optional webhook description',
    },
    retry_policy: {
      type: 'string',
      description: 'Retry policy (defaults to exponential)',
    },
    max_retries: {
      type: 'integer',
      minimum: 0,
      maximum: 10,
      description: 'Maximum retry attempts (defaults to 3)',
    },
  },
  additionalProperties: false,
};

// createSubscription(developerId, planCode: TierCode, billingInterval: "monthly" | "annual")
export const createDevSubscriptionSchema = {
  $id: 'createDevSubscription',
  type: 'object',
  required: ['plan_code'],
  properties: {
    plan_code: {
      type: 'string',
      minLength: 1,
      description: 'Subscription plan code',
    },
    billing_interval: {
      type: 'string',
      enum: ['monthly', 'annual'],
      default: 'monthly',
      description: 'Billing interval',
    },
  },
  additionalProperties: false,
};

// CreateTicketRequest: { developer_id (from params), subject, description, priority?: SupportPriority, category }
// SupportPriority = "low" | "normal" | "high" | "urgent"
export const createTicketSchema = {
  $id: 'createTicket',
  type: 'object',
  required: ['subject', 'description', 'category'],
  properties: {
    subject: {
      type: 'string',
      minLength: 1,
      maxLength: 200,
      description: 'Ticket subject',
    },
    description: {
      type: 'string',
      minLength: 1,
      maxLength: 10000,
      description: 'Ticket description',
    },
    priority: {
      type: 'string',
      enum: ['low', 'normal', 'high', 'urgent'],
      default: 'normal',
      description: 'Ticket priority',
    },
    category: {
      type: 'string',
      minLength: 1,
      description: 'Ticket category',
    },
  },
  additionalProperties: false,
};

// TicketStatus = "open" | "in_progress" | "waiting_response" | "resolved" | "closed"
export const updateTicketStatusSchema = {
  $id: 'updateTicketStatus',
  type: 'object',
  required: ['status'],
  properties: {
    status: {
      type: 'string',
      enum: ['open', 'in_progress', 'waiting_response', 'resolved', 'closed'],
      description: 'New ticket status',
    },
  },
  additionalProperties: false,
};
