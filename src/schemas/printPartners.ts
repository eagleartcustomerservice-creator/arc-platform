/**
 * JSON Schema definitions for print partner routes
 *
 * Covers: partner creation, partner update, capacity log entry.
 */

export const createPrintPartnerSchema = {
  $id: 'createPrintPartner',
  type: 'object',
  required: ['partner_code', 'partner_name', 'partner_type', 'country', 'contact_email'],
  properties: {
    partner_id: {
      type: 'string',
      description: 'Optional custom partner ID',
    },
    partner_code: {
      type: 'string',
      minLength: 1,
      maxLength: 50,
      description: 'Unique partner code',
    },
    partner_name: {
      type: 'string',
      minLength: 1,
      maxLength: 200,
      description: 'Partner display name',
    },
    partner_type: {
      type: 'string',
      enum: ['master_lab', 'certified_partner', 'trial_partner'],
      description: 'Partner classification',
    },
    country: {
      type: 'string',
      minLength: 1,
      maxLength: 3,
      description: 'Country code (ISO 3166-1)',
    },
    city: {
      type: 'string',
      maxLength: 100,
      description: 'City name',
    },
    timezone: {
      type: 'string',
      maxLength: 50,
      default: 'UTC',
      description: 'IANA timezone',
    },
    contact_email: {
      type: 'string',
      format: 'email',
      description: 'Contact email address',
    },
    contact_phone: {
      type: 'string',
      maxLength: 30,
      description: 'Contact phone',
    },
    primary_contact_person: {
      type: 'string',
      maxLength: 200,
      description: 'Primary contact person name',
    },
    capabilities_json: {
      type: 'object',
      description: 'Partner capabilities (paper types, sizes, etc.)',
    },
    capabilities: {
      type: 'object',
      description: 'Alias for capabilities_json',
    },
    max_daily_capacity: {
      type: 'integer',
      minimum: 1,
      default: 50,
      description: 'Maximum daily print capacity',
    },
    current_capacity: {
      type: 'integer',
      minimum: 0,
      description: 'Current available capacity',
    },
    supports_rush_orders: {
      type: 'boolean',
      default: false,
      description: 'Whether partner supports rush orders',
    },
    supports_custom_sizes: {
      type: 'boolean',
      default: false,
      description: 'Whether partner supports custom sizes',
    },
  },
  additionalProperties: false,
};

export const updatePrintPartnerSchema = {
  $id: 'updatePrintPartner',
  type: 'object',
  properties: {
    partner_name: {
      type: 'string',
      minLength: 1,
      maxLength: 200,
      description: 'Partner display name',
    },
    certification_status: {
      type: 'string',
      enum: ['pending', 'trial', 'certified', 'suspended', 'revoked'],
      description: 'Partner certification status',
    },
    capabilities_json: {
      type: 'object',
      description: 'Partner capabilities',
    },
    capabilities: {
      type: 'object',
      description: 'Alias for capabilities_json',
    },
    max_daily_capacity: {
      type: 'integer',
      minimum: 1,
      description: 'Maximum daily print capacity',
    },
    current_capacity: {
      type: 'integer',
      minimum: 0,
      description: 'Current available capacity',
    },
    is_active: {
      type: 'boolean',
      description: 'Whether partner is active',
    },
    is_accepting_orders: {
      type: 'boolean',
      description: 'Whether partner is accepting orders',
    },
    maintenance_mode: {
      type: 'boolean',
      description: 'Whether partner is in maintenance mode',
    },
    country: {
      type: 'string',
      maxLength: 3,
    },
    city: {
      type: 'string',
      maxLength: 100,
    },
    timezone: {
      type: 'string',
      maxLength: 50,
    },
    api_endpoint: {
      type: 'string',
      format: 'uri',
    },
    webhook_url: {
      type: 'string',
      format: 'uri',
    },
    contact_email: {
      type: 'string',
      format: 'email',
    },
    contact_phone: {
      type: 'string',
      maxLength: 30,
    },
    primary_contact_person: {
      type: 'string',
      maxLength: 200,
    },
  },
  additionalProperties: false,
};

export const partnerCapacityLogSchema = {
  $id: 'partnerCapacityLog',
  type: 'object',
  required: ['max_capacity', 'current_capacity', 'orders_in_queue', 'orders_in_production'],
  properties: {
    log_id: {
      type: 'string',
      description: 'Optional custom log ID',
    },
    max_capacity: {
      type: 'integer',
      minimum: 0,
      description: 'Maximum capacity',
    },
    current_capacity: {
      type: 'integer',
      minimum: 0,
      description: 'Current available capacity',
    },
    orders_in_queue: {
      type: 'integer',
      minimum: 0,
      description: 'Orders waiting in queue',
    },
    orders_in_production: {
      type: 'integer',
      minimum: 0,
      description: 'Orders currently in production',
    },
  },
  additionalProperties: false,
};
