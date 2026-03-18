/**
 * JSON Schema definitions for enterprise licensing routes
 *
 * Covers: client creation, license creation/activation/termination,
 * fee calculation, usage tracking, subscriptions.
 */

// CreateClientRequest: { client_type_id, organization_name, organization_type, contact_name, contact_email, ... }
// ClientType = "museum" | "hotel" | "corporation" | "retail" | "educational" | "healthcare" | "government" | "individual"
export const createEnterpriseClientSchema = {
  $id: 'createEnterpriseClient',
  type: 'object',
  required: ['organization_name', 'organization_type', 'contact_name', 'contact_email'],
  properties: {
    client_type_id: {
      type: 'string',
      description: 'Client type identifier (optional, derived from organization_type if absent)',
    },
    organization_name: {
      type: 'string',
      minLength: 1,
      maxLength: 300,
      description: 'Organization name',
    },
    organization_type: {
      type: 'string',
      enum: ['museum', 'hotel', 'corporation', 'retail', 'educational', 'healthcare', 'government', 'individual'],
      description: 'Type of organization',
    },
    contact_name: {
      type: 'string',
      minLength: 1,
      maxLength: 200,
      description: 'Primary contact name',
    },
    contact_email: {
      type: 'string',
      format: 'email',
      description: 'Contact email',
    },
    contact_phone: {
      type: 'string',
      maxLength: 30,
      description: 'Contact phone number',
    },
    billing_address: {
      type: 'string',
      maxLength: 1000,
      description: 'Billing address',
    },
    tax_id: {
      type: 'string',
      maxLength: 50,
      description: 'Tax identification number',
    },
  },
  additionalProperties: false,
};

export const verifyClientSchema = {
  $id: 'verifyClient',
  type: 'object',
  properties: {
    master_agreement_url: {
      type: 'string',
      format: 'uri',
      description: 'URL to the signed master agreement',
    },
  },
  additionalProperties: false,
};

export const calculateLicenseFeeSchema = {
  $id: 'calculateLicenseFee',
  type: 'object',
  required: ['license_type_code', 'client_type'],
  properties: {
    license_type_code: {
      type: 'string',
      minLength: 1,
      description: 'License type code',
    },
    client_type: {
      type: 'string',
      enum: ['museum', 'hotel', 'corporation', 'retail', 'educational', 'healthcare', 'government', 'individual'],
      description: 'Client organization type for pricing',
    },
    is_exclusive: {
      type: 'boolean',
      default: false,
      description: 'Whether license is exclusive',
    },
    duration_days: {
      type: 'integer',
      minimum: 1,
      maximum: 3650,
      description: 'License duration in days',
    },
    territory: {
      type: 'string',
      maxLength: 100,
      description: 'Licensed territory (e.g., "worldwide", "North America")',
    },
  },
  additionalProperties: false,
};

export const createLicenseSchema = {
  $id: 'createLicense',
  type: 'object',
  required: ['master_id', 'client_id', 'license_type_code'],
  properties: {
    master_id: {
      type: 'string',
      minLength: 1,
      description: 'Master asset to license',
    },
    client_id: {
      type: 'string',
      minLength: 1,
      description: 'Enterprise client ID',
    },
    license_type_code: {
      type: 'string',
      minLength: 1,
      description: 'License type code',
    },
    is_exclusive: {
      type: 'boolean',
      default: false,
      description: 'Whether license is exclusive',
    },
    territory: {
      type: 'string',
      maxLength: 100,
      description: 'Licensed territory',
    },
    duration_days: {
      type: 'integer',
      minimum: 1,
      maximum: 3650,
      description: 'License duration in days',
    },
    usage_limit: {
      type: 'integer',
      minimum: 1,
      description: 'Maximum usage count',
    },
    custom_terms: {
      type: 'string',
      maxLength: 10000,
      description: 'Custom license terms',
    },
  },
  additionalProperties: false,
};

export const activateLicenseSchema = {
  $id: 'activateLicense',
  type: 'object',
  properties: {
    contract_url: {
      type: 'string',
      format: 'uri',
      description: 'URL to the executed contract',
    },
  },
  additionalProperties: false,
};

export const terminateLicenseSchema = {
  $id: 'terminateLicense',
  type: 'object',
  properties: {
    reason: {
      type: 'string',
      maxLength: 2000,
      description: 'Termination reason',
    },
  },
  additionalProperties: false,
};

export const trackUsageSchema = {
  $id: 'trackUsage',
  type: 'object',
  required: ['agreement_id', 'usage_type'],
  properties: {
    agreement_id: {
      type: 'string',
      minLength: 1,
      description: 'License agreement ID',
    },
    usage_type: {
      type: 'string',
      minLength: 1,
      description: 'Type of usage event',
    },
    usage_metadata: {
      type: 'object',
      description: 'Additional usage metadata',
    },
  },
  additionalProperties: false,
};

export const createEnterpriseSubscriptionSchema = {
  $id: 'createEnterpriseSubscription',
  type: 'object',
  required: ['client_id', 'plan_code'],
  properties: {
    client_id: {
      type: 'string',
      minLength: 1,
      description: 'Enterprise client ID',
    },
    plan_code: {
      type: 'string',
      minLength: 1,
      description: 'Subscription plan code',
    },
    start_date: {
      type: 'string',
      format: 'date-time',
      description: 'Subscription start date',
    },
  },
  additionalProperties: false,
};
