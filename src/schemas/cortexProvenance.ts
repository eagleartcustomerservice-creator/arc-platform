export const cortexDiagnoseBodySchema = {
  $id: 'cortexDiagnoseBody',
  type: 'object',
  required: ['printer_id'],
  properties: {
    printer_id: { type: 'string', minLength: 1 },
    nozzle_health: { type: 'number', minimum: 0, maximum: 1 },
    profile_mismatch: { type: 'number', minimum: 0, maximum: 1 },
  },
  additionalProperties: false,
};

export const cortexRiskAssessmentBodySchema = {
  $id: 'cortexRiskAssessmentBody',
  type: 'object',
  required: ['printer_id'],
  properties: {
    printer_id: { type: 'string', minLength: 1 },
    nozzle_health: { type: 'number', minimum: 0, maximum: 1 },
    profile_mismatch: { type: 'number', minimum: 0, maximum: 1 },
  },
  additionalProperties: false,
};

export const cortexCaseFileBodySchema = {
  $id: 'cortexCaseFileBody',
  type: 'object',
  required: ['printer_id'],
  properties: {
    printer_id: { type: 'string', minLength: 1 },
    incident_id: { type: 'string' },
    nozzle_health: { type: 'number', minimum: 0, maximum: 1 },
    profile_mismatch: { type: 'number', minimum: 0, maximum: 1 },
  },
  additionalProperties: false,
};

export const cortexPoqGenerateBodySchema = {
  $id: 'cortexPoqGenerateBody',
  type: 'object',
  required: ['job_id'],
  properties: {
    job_id: { type: 'string', minLength: 1 },
  },
  additionalProperties: false,
};

export const cortexPoqCertificateParamsSchema = {
  $id: 'cortexPoqCertificateParams',
  type: 'object',
  required: ['certificate_id'],
  properties: {
    certificate_id: { type: 'string', minLength: 1 },
  },
  additionalProperties: false,
};
