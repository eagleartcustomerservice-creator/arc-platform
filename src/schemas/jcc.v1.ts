export const jccBriefingV1Schema = {
  $id: 'jccBriefingV1',
  type: 'object',
  required: [
    'jcc_version',
    'audience_mode',
    'tone',
    'headline',
    'summary',
    'impact',
    'evidence',
    'recommended_actions',
    'options',
    'confidence',
    'technical_appendix',
  ],
  properties: {
    jcc_version: { type: 'string' },
    audience_mode: {
      type: 'string',
      enum: ['founder', 'ops', 'artist', 'investor', 'engineer'],
    },
    tone: {
      type: 'string',
      enum: ['calm', 'assertive', 'urgent', 'empathetic'],
    },
    headline: { type: 'string', maxLength: 120 },
    summary: { type: 'string' },
    impact: {
      type: 'object',
      required: ['severity', 'what_it_means', 'who_is_affected', 'time_sensitivity'],
      properties: {
        severity: {
          type: 'string',
          enum: ['info', 'low', 'medium', 'high', 'critical'],
        },
        what_it_means: { type: 'string' },
        who_is_affected: {
          type: 'array',
          items: { type: 'string' },
        },
        time_sensitivity: {
          type: 'string',
          enum: ['now', 'today', 'this_week', 'backlog'],
        },
      },
      additionalProperties: false,
    },
    evidence: {
      type: 'array',
      items: {
        type: 'object',
        required: ['signal', 'source'],
        properties: {
          signal: { type: 'string' },
          source: { type: 'string' },
          pointer: { type: 'string' },
        },
        additionalProperties: false,
      },
    },
    recommended_actions: {
      type: 'array',
      items: {
        type: 'object',
        required: ['action', 'owner', 'effort', 'risk', 'success_criteria'],
        properties: {
          action: { type: 'string' },
          owner: { type: 'string' },
          effort: { type: 'string' },
          risk: { type: 'string' },
          success_criteria: { type: 'string' },
        },
        additionalProperties: false,
      },
    },
    options: {
      type: 'array',
      items: {
        type: 'object',
        required: ['option', 'pros', 'cons', 'when_to_choose'],
        properties: {
          option: { type: 'string' },
          pros: { type: 'array', items: { type: 'string' } },
          cons: { type: 'array', items: { type: 'string' } },
          when_to_choose: { type: 'string' },
        },
        additionalProperties: false,
      },
    },
    confidence: {
      type: 'object',
      required: ['level', 'reason'],
      properties: {
        level: {
          type: 'string',
          enum: ['high', 'medium', 'low'],
        },
        reason: { type: 'string' },
      },
      additionalProperties: false,
    },
    technical_appendix: {
      type: 'object',
      required: ['included', 'items'],
      properties: {
        included: { type: 'boolean' },
        items: {
          type: 'array',
          items: {
            type: 'object',
            required: ['type', 'title', 'content'],
            properties: {
              type: { type: 'string' },
              title: { type: 'string' },
              content: { type: 'string' },
            },
            additionalProperties: false,
          },
        },
      },
      additionalProperties: false,
    },
  },
  additionalProperties: false,
};

export const jccBriefRequestSchema = {
  $id: 'jccBriefRequest',
  type: 'object',
  required: ['text'],
  properties: {
    text: { type: 'string', minLength: 1 },
    audience: {
      type: 'string',
      enum: ['founder', 'ops', 'artist', 'investor', 'engineer'],
    },
    tone: {
      type: 'string',
      enum: ['calm', 'assertive', 'urgent', 'empathetic'],
    },
    include_technical_appendix: { type: 'boolean' },
    source: {
      type: 'string',
      enum: ['api', 'voice', 'wakeword'],
    },
    dry_run: { type: 'boolean' },
  },
  additionalProperties: false,
};
