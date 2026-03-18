/**
 * JSON Schema definitions for common API response types
 *
 * These are used in OpenAPI spec generation to provide typed
 * response schemas for enterprise API consumers.
 */

export const errorResponseSchema = {
  $id: 'ErrorResponse',
  type: 'object',
  required: ['ok', 'error'],
  properties: {
    ok: { type: 'boolean', const: false },
    error: { type: 'string', description: 'Error code (e.g., UNAUTHORIZED, NOT_FOUND)' },
    reason: { type: 'string', description: 'Human-readable error message' },
  },
};

export const fieldLabelEntrySchema = {
  $id: 'FieldLabelEntry',
  type: 'object',
  additionalProperties: false,
  required: ['label_key', 'label'],
  properties: {
    label_key: {
      type: 'string',
      description: 'Stable i18n key for the field label.',
      examples: ['efos.color.source_profile', 'efos.screening.params.matrix'],
    },
    label: {
      type: 'string',
      description: 'Current display label (locale-dependent).',
      examples: ['Source profile', 'Screening matrix'],
    },
  },
};

export const ajvNormalizedErrorSchema = {
  $id: 'AjvNormalizedError',
  type: 'object',
  additionalProperties: false,
  required: ['path', 'keyword', 'message'],
  properties: {
    path: { type: 'string', description: 'JSON Pointer to the failing field (e.g. /color/source_profile)' },
    keyword: { type: ['string', 'null'], description: 'Ajv keyword that triggered the error (e.g. required, enum, type)' },
    message: {
      type: 'string',
      description: 'Friendly, UI-ready message (label-prefixed).',
      examples: [
        'Source profile must be one of: adobe1998rgb, srgb, prophoto.',
        'Screening matrix is required.',
        'Print DPI must be \u2265 72.',
      ],
    },
    raw_message: {
      type: ['string', 'null'],
      description: 'Original Ajv message (useful for debugging/logging).',
    },
    params: {
      oneOf: [{ type: 'object' }, { type: 'null' }],
      description: 'Ajv keyword params (e.g. { allowedValues: [...] })',
    },
    schemaPath: {
      type: ['string', 'null'],
      description: 'JSON Pointer into the schema that triggered the error',
    },
    label_key: {
      type: ['string', 'null'],
      description: 'Stable i18n key for the field label (e.g. efos.color.source_profile).',
    },
    label: {
      type: ['string', 'null'],
      description: 'Current display label for the field (locale-dependent).',
    },
  },
};

export const validationErrorResponseSchema = {
  $id: 'ValidationErrorResponse',
  type: 'object',
  required: ['ok', 'error', 'reason'],
  properties: {
    ok: { type: 'boolean', const: false },
    error: {
      type: 'string',
      const: 'validation.schema_failed',
      description: 'Dot-notation error code for schema validation failures',
    },
    reason: { type: 'string', description: 'Human-readable validation summary (label-prefixed first error)' },
    details: {
      type: 'object',
      required: ['label_version', 'errors', 'field_errors', 'field_labels'],
      properties: {
        label_version: {
          type: 'string',
          description: 'Version identifier for server-supplied labels.',
          examples: ['efos.labels.v1'],
        },
        errors: {
          type: 'array',
          items: { $ref: 'AjvNormalizedError' },
          description: 'Full list of normalized validation errors with friendly + raw messages',
        },
        field_errors: {
          type: 'object',
          description: 'Deduplicated map of JSON Pointer path to array of unique friendly error messages',
          additionalProperties: {
            type: 'array',
            items: { type: 'string' },
          },
        },
        field_labels: {
          type: 'object',
          description: 'Map of field path to { label_key, label }. Only includes paths present in field_errors.',
          additionalProperties: { $ref: 'FieldLabelEntry' },
        },
      },
    },
  },
};

export const healthResponseSchema = {
  $id: 'HealthResponse',
  type: 'object',
  required: ['ok', 'status'],
  properties: {
    ok: { type: 'boolean' },
    status: { type: 'string', enum: ['healthy', 'degraded', 'unhealthy'] },
    uptime_seconds: { type: 'number' },
    version: { type: 'string' },
    database: { type: 'string', enum: ['connected', 'error'] },
    timestamp: { type: 'string', format: 'date-time' },
  },
};

export const authTokenResponseSchema = {
  $id: 'AuthTokenResponse',
  type: 'object',
  required: ['ok', 'access_token', 'refresh_token', 'token_type', 'expires_in'],
  properties: {
    ok: { type: 'boolean', const: true },
    access_token: { type: 'string', description: 'JWT access token' },
    refresh_token: { type: 'string', description: 'Opaque refresh token' },
    token_type: { type: 'string', const: 'Bearer' },
    expires_in: { type: 'integer', description: 'Token TTL in seconds' },
    session_id: { type: 'string', format: 'uuid' },
    person: {
      type: 'object',
      properties: {
        person_id: { type: 'string' },
        full_name: { type: 'string' },
        identity_type: { type: 'string' },
        tier: { type: 'string' },
        wallet_address: { type: ['string', 'null'] },
      },
    },
    caps_granted: { type: 'array', items: { type: 'string' } },
    roles_granted: { type: 'array', items: { type: 'string' } },
  },
};

export const authMfaChallengeResponseSchema = {
  $id: 'AuthMfaChallengeResponse',
  type: 'object',
  required: ['ok', 'mfa_required', 'challenge_id'],
  properties: {
    ok: { type: 'boolean', const: true },
    mfa_required: { type: 'boolean', const: true },
    challenge_id: { type: 'string' },
    message: { type: 'string' },
  },
};

export const masterAssetResponseSchema = {
  $id: 'MasterAssetResponse',
  type: 'object',
  required: ['ok', 'data'],
  properties: {
    ok: { type: 'boolean', const: true },
    data: {
      type: 'object',
      properties: {
        master_id: { type: 'string' },
        title: { type: 'string' },
        creator_person_id: { type: 'string' },
        era_id: { type: 'string' },
        asset_kind: { type: 'string' },
        state: { type: 'string' },
        lifecycle_phase: { type: 'string' },
        resolution: { type: 'string' },
        created_at: { type: 'string', format: 'date-time' },
        updated_at: { type: 'string', format: 'date-time' },
      },
    },
  },
};

export const tokenResponseSchema = {
  $id: 'TokenResponse',
  type: 'object',
  required: ['ok', 'data'],
  properties: {
    ok: { type: 'boolean', const: true },
    data: {
      type: 'object',
      properties: {
        token_id: { type: 'string' },
        master_id: { type: 'string' },
        edition_type: { type: 'string', enum: ['open', 'limited', 'master'] },
        edition_number: { type: ['integer', 'null'] },
        edition_size: { type: ['integer', 'null'] },
        status: { type: 'string' },
        price_usd: { type: 'number' },
        owner_person_id: { type: ['string', 'null'] },
        created_at: { type: 'string', format: 'date-time' },
      },
    },
  },
};

export const listingResponseSchema = {
  $id: 'ListingResponse',
  type: 'object',
  required: ['ok', 'data'],
  properties: {
    ok: { type: 'boolean', const: true },
    data: {
      type: 'object',
      properties: {
        listing_id: { type: 'string' },
        token_id: { type: 'string' },
        price_usd: { type: 'number' },
        listing_type: { type: 'string' },
        status: { type: 'string' },
        seller_person_id: { type: 'string' },
        created_at: { type: 'string', format: 'date-time' },
        expires_at: { type: ['string', 'null'], format: 'date-time' },
      },
    },
  },
};

export const paginatedResponseSchema = {
  $id: 'PaginatedResponse',
  type: 'object',
  required: ['ok', 'data', 'total', 'limit', 'offset'],
  properties: {
    ok: { type: 'boolean', const: true },
    data: { type: 'array', items: { type: 'object' } },
    total: { type: 'integer', minimum: 0 },
    limit: { type: 'integer', minimum: 1 },
    offset: { type: 'integer', minimum: 0 },
  },
};

export const labQueueItemResponseSchema = {
  $id: 'LabQueueItemResponse',
  type: 'object',
  required: ['ok', 'data'],
  properties: {
    ok: { type: 'boolean', const: true },
    data: {
      type: 'object',
      properties: {
        queue_id: { type: 'string' },
        order_id: { type: 'string' },
        state: { type: 'string' },
        assigned_to: { type: ['string', 'null'] },
        priority: { type: 'integer' },
        attempts: { type: 'integer' },
        claimed_at: { type: ['string', 'null'], format: 'date-time' },
        printed_at: { type: ['string', 'null'], format: 'date-time' },
        shipped_at: { type: ['string', 'null'], format: 'date-time' },
        completed_at: { type: ['string', 'null'], format: 'date-time' },
      },
    },
  },
};

export const mutationResponseSchema = {
  $id: 'MutationResponse',
  type: 'object',
  required: ['ok', 'data'],
  properties: {
    ok: { type: 'boolean', const: true },
    data: {
      type: 'object',
      properties: {
        object_id: { type: 'string' },
        action: { type: 'string' },
        mutation_id: { type: 'string', format: 'uuid' },
      },
    },
  },
};
