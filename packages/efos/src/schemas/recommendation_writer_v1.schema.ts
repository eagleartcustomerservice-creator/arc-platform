/**
 * RecommendationWriterV1 — Ajv JSON Schema
 *
 * Governs the wire format for any writer (AI model, rules engine, operator)
 * posting to POST /v1/efos/recommendations.
 *
 * Schema ID is a stable URI — do not change it once events are in prod.
 * Add a v2 instead.
 */

export const RecommendationWriterV1SchemaId =
  'https://efos/schemas/recommendation_writer_v1.json';

// Plain JSON schema object (Ajv-friendly). Keep key order stable.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const RecommendationWriterV1Schema: any = {
  $id: RecommendationWriterV1SchemaId,
  type: 'object',
  additionalProperties: false,
  required: [
    'schema_version',
    'kind',
    'severity',
    'confidence',
    'title',
    'summary',
    'action_type',
    'evidence_refs',
  ],
  properties: {
    schema_version: { type: 'integer', const: 1 },

    kind: {
      type: 'string',
      enum: [
        'incident_triage',
        'color_drift',
        'transport_tuning',
        'screening_tuning',
        'governance',
        'maintenance',
      ],
    },

    severity: { type: 'string', enum: ['info', 'warning', 'critical'] },

    confidence: { type: 'number', minimum: 0, maximum: 1 },

    title: { type: 'string', minLength: 3, maxLength: 200 },
    summary: { type: 'string', minLength: 10, maxLength: 5000 },

    action_type: {
      type: 'string',
      enum: ['observe_only', 'create_change_request', 'runbook_only'],
    },

    evidence_refs: {
      type: 'object',
      additionalProperties: false,
      required: [
        'incident_ids',
        'job_ids',
        'attestation_ids',
        'anchor_batch_ids',
        'ops_ledger',
      ],
      properties: {
        incident_ids: {
          type: 'array',
          items: { type: 'string', minLength: 4 },
          minItems: 0,
          maxItems: 200,
        },
        job_ids: {
          type: 'array',
          items: { type: 'string', minLength: 4 },
          minItems: 0,
          maxItems: 200,
        },
        attestation_ids: {
          type: 'array',
          items: { type: 'string', minLength: 4 },
          minItems: 0,
          maxItems: 200,
        },
        anchor_batch_ids: {
          type: 'array',
          items: { type: 'string', minLength: 4 },
          minItems: 0,
          maxItems: 200,
        },
        ops_ledger: {
          anyOf: [
            { type: 'null' },
            {
              type: 'object',
              additionalProperties: false,
              required: ['seq_from', 'seq_to'],
              properties: {
                seq_from: { type: 'integer', minimum: 0 },
                seq_to: { type: 'integer', minimum: 0 },
              },
            },
          ],
        },
      },
      // At least one reference must be non-empty
      allOf: [
        {
          anyOf: [
            {
              properties: { incident_ids: { minItems: 1 } },
              required: ['incident_ids'],
            },
            {
              properties: { job_ids: { minItems: 1 } },
              required: ['job_ids'],
            },
            {
              properties: { attestation_ids: { minItems: 1 } },
              required: ['attestation_ids'],
            },
            {
              properties: { anchor_batch_ids: { minItems: 1 } },
              required: ['anchor_batch_ids'],
            },
            {
              properties: { ops_ledger: { type: 'object' } },
              required: ['ops_ledger'],
            },
          ],
        },
      ],
    },

    signals: {
      type: 'array',
      minItems: 0,
      maxItems: 500,
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['signal', 'value', 'unit', 'at'],
        properties: {
          signal: { type: 'string', minLength: 2, maxLength: 100 },
          value: {},
          unit: { type: 'string', minLength: 1, maxLength: 30 },
          at: { type: 'string', format: 'date-time' },
        },
      },
    },

    hypotheses: {
      type: 'array',
      minItems: 0,
      maxItems: 50,
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['hypothesis', 'confidence'],
        properties: {
          hypothesis: { type: 'string', minLength: 4, maxLength: 500 },
          confidence: { type: 'number', minimum: 0, maximum: 1 },
        },
      },
    },

    next_actions: {
      type: 'array',
      minItems: 0,
      maxItems: 50,
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['type', 'label'],
        properties: {
          type: {
            type: 'string',
            enum: ['operator_runbook', 'deep_link', 'note'],
          },
          label: { type: 'string', minLength: 3, maxLength: 200 },
          href: {
            anyOf: [
              { type: 'string', minLength: 1, maxLength: 2000 },
              { type: 'null' },
            ],
          },
        },
      },
    },

    // Optional structured change proposal (becomes a Change Request)
    proposed_change: {
      anyOf: [{ type: 'null' }, { $ref: '#/$defs/ProposedChangeV1' }],
    },

    // Optional: source model / actor metadata
    source: { type: 'string', minLength: 1, maxLength: 100 },
    model_name: {
      anyOf: [{ type: 'string', minLength: 1, maxLength: 200 }, { type: 'null' }],
    },
    dedupe_key: {
      anyOf: [{ type: 'string', minLength: 1, maxLength: 500 }, { type: 'null' }],
    },
  },

  // Conditional requirements based on action_type
  allOf: [
    {
      // If action_type == "create_change_request", proposed_change MUST be present
      if: {
        properties: { action_type: { const: 'create_change_request' } },
        required: ['action_type'],
      },
      then: {
        required: ['proposed_change'],
        properties: {
          proposed_change: { $ref: '#/$defs/ProposedChangeV1' },
        },
      },
    },
    {
      // If action_type == "runbook_only", next_actions MUST be present and
      // non-empty — a runbook recommendation without runbook steps is invalid.
      // Spec §1.1: writers never output free-form instructions without
      // a structured next_actions.
      if: {
        properties: { action_type: { const: 'runbook_only' } },
        required: ['action_type'],
      },
      then: {
        required: ['next_actions'],
        properties: {
          next_actions: { minItems: 1 },
        },
      },
    },
  ],

  $defs: {
    JsonPointer: {
      // RFC 6901-ish: empty string (root) or starts with "/"
      type: 'string',
      pattern: '^(/([^~]|~0|~1)*)*$',
    },

    JsonPatchOp: {
      type: 'object',
      additionalProperties: false,
      required: ['op', 'path'],
      properties: {
        op: { type: 'string', enum: ['add', 'replace', 'remove'] },
        path: { $ref: '#/$defs/JsonPointer' },
        value: {},
      },
      allOf: [
        {
          if: {
            properties: { op: { enum: ['add', 'replace'] } },
            required: ['op'],
          },
          then: { required: ['value'] },
        },
        {
          if: {
            properties: { op: { const: 'remove' } },
            required: ['op'],
          },
          then: { not: { required: ['value'] } },
        },
      ],
    },

    GuardrailsV1: {
      type: 'object',
      additionalProperties: false,
      required: [
        'allowed_paths_prefixes',
        'deny_paths',
        'requires_operator_confirm',
      ],
      properties: {
        allowed_paths_prefixes: {
          type: 'array',
          minItems: 1,
          maxItems: 50,
          items: { type: 'string', minLength: 1, maxLength: 200 },
        },
        deny_paths: {
          type: 'array',
          minItems: 1,
          maxItems: 50,
          items: { type: 'string', minLength: 1, maxLength: 200 },
        },
        requires_operator_confirm: { type: 'boolean' },
      },
    },

    ConstraintsV1: {
      type: 'object',
      additionalProperties: false,
      required: ['risk_level', 'requires_approval_role', 'blast_radius'],
      properties: {
        risk_level: {
          type: 'string',
          enum: ['low', 'medium', 'high'],
        },
        requires_approval_role: {
          type: 'string',
          enum: ['operator', 'admin'],
        },
        blast_radius: {
          type: 'string',
          enum: ['job', 'printer_family', 'global'],
        },
      },
    },

    ProposedChangeV1: {
      type: 'object',
      additionalProperties: false,
      required: [
        'schema_version',
        'kind',
        'apply_strategy',
        'patch',
        'guardrails',
        'constraints',
      ],
      properties: {
        schema_version: { type: 'integer', const: 1 },
        kind: {
          type: 'string',
          enum: [
            'policy_bundle_update',
            'transport_profile_update',
            'screening_defaults_update',
            'maintenance_plan',
            'workflow_change',
          ],
        },
        apply_strategy: { type: 'string', enum: ['atomic', 'phased'] },
        patch: {
          type: 'array',
          minItems: 1,
          maxItems: 200,
          items: { $ref: '#/$defs/JsonPatchOp' },
        },
        guardrails: { $ref: '#/$defs/GuardrailsV1' },
        constraints: { $ref: '#/$defs/ConstraintsV1' },
      },
    },
  },
};
