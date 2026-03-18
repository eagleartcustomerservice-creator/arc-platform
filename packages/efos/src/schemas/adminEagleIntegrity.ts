export const listIntegrityFindingsQuerySchema = {
  type: 'object',
  properties: {
    site_id: { type: 'string', minLength: 1, maxLength: 120 },
    status: { type: 'string', enum: ['open', 'resolved', 'ignored'] },
    severity: { type: 'string', enum: ['warn', 'error', 'critical'] },
    finding_type: { type: 'string', minLength: 1, maxLength: 120 },
    printer_id: { type: 'string', minLength: 1, maxLength: 120 },
    limit: { type: 'integer', minimum: 1, maximum: 500, default: 50 },
    offset: { type: 'integer', minimum: 0, default: 0 },
  },
  additionalProperties: false,
};

export const resolveIntegrityFindingBodySchema = {
  type: 'object',
  required: ['resolution'],
  properties: {
    resolution: { type: 'string', enum: ['resolved', 'ignored'] },
    notes: { type: 'string', minLength: 1, maxLength: 5000 },
    release_quarantine: { type: 'boolean' },
    cooldown_minutes: { type: 'integer', minimum: 0, maximum: 10080 },
  },
  additionalProperties: false,
};

export const runPipelineConductorBodySchema = {
  type: 'object',
  properties: {
    worker_id: { type: 'string', minLength: 1, maxLength: 120 },
    dry_run: { type: 'boolean' },
    run_hotfolder: { type: 'boolean' },
    run_dispatch: { type: 'boolean' },
    run_telemetry: { type: 'boolean' },
    run_qc: { type: 'boolean' },
    run_ship: { type: 'boolean' },
    telemetry_dispatch_grace_minutes: { type: 'integer', minimum: 0, maximum: 720 },
  },
  additionalProperties: false,
};
