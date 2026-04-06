export const eaglePublishPresetBundleBody = {
  $id: 'eaglePublishPresetBundleBody',
  type: 'object',
  required: [
    'preset_id',
    'lane',
    'printer_class',
    'version',
    'allowed_media_skus',
    'onyx_profile_map',
    'color_lock',
  ],
  properties: {
    preset_id: { type: 'string', minLength: 1, maxLength: 200 },
    lane: { type: 'string', enum: ['AQ', 'SOL'] },
    printer_class: { type: 'string', enum: ['AQ44', 'AQ64', 'SOL64'] },
    version: { type: 'integer', minimum: 1 },
    bundle_hash: { type: 'string', minLength: 16, maxLength: 128 },
    signature: { type: 'string', minLength: 16, maxLength: 4096 },
    allowed_media_skus: {
      type: 'array',
      minItems: 1,
      items: { type: 'string', minLength: 1, maxLength: 200 },
    },
    onyx_profile_map: {
      type: 'object',
      additionalProperties: { type: 'string' },
    },
    color_lock: {
      type: 'object',
      required: ['policy', 'working_space', 'rendering_intent', 'black_point_compensation'],
      properties: {
        policy: { type: 'string', minLength: 1, maxLength: 100 },
        working_space: { type: 'string', minLength: 1, maxLength: 200 },
        rendering_intent: { type: 'string', minLength: 1, maxLength: 100 },
        black_point_compensation: { type: 'boolean' },
      },
      additionalProperties: false,
    },
  },
  additionalProperties: false,
};

export const eagleUpsertMediaCatalogBody = {
  $id: 'eagleUpsertMediaCatalogBody',
  type: 'object',
  required: ['items'],
  properties: {
    items: {
      type: 'array',
      minItems: 1,
      maxItems: 500,
      items: {
        type: 'object',
        required: ['canonical_media_sku', 'display_name', 'lane', 'allowed_printer_classes'],
        properties: {
          canonical_media_sku: { type: 'string', minLength: 1, maxLength: 200 },
          display_name: { type: 'string', minLength: 1, maxLength: 200 },
          lane: { type: 'string', enum: ['AQ', 'SOL'] },
          allowed_printer_classes: {
            type: 'array',
            minItems: 1,
            items: { type: 'string', enum: ['AQ44', 'AQ64', 'SOL64'] },
          },
          attributes: { type: 'object' },
          is_active: { type: 'boolean' },
        },
        additionalProperties: false,
      },
    },
  },
  additionalProperties: false,
};

export const eagleUpsertMediaAliasesBody = {
  $id: 'eagleUpsertMediaAliasesBody',
  type: 'object',
  required: ['items'],
  properties: {
    items: {
      type: 'array',
      minItems: 1,
      maxItems: 2000,
      items: {
        type: 'object',
        required: ['canonical_media_sku', 'device_media_id'],
        properties: {
          canonical_media_sku: { type: 'string', minLength: 1, maxLength: 200 },
          device_media_id: { type: 'string', minLength: 1, maxLength: 200 },
          source: { type: 'string', minLength: 1, maxLength: 120 },
        },
        additionalProperties: false,
      },
    },
  },
  additionalProperties: false,
};

export const eagleResolveMediaBody = {
  $id: 'eagleResolveMediaBody',
  type: 'object',
  required: ['device_media_id'],
  properties: {
    device_media_id: { type: 'string', minLength: 1, maxLength: 200 },
    source: { type: 'string', minLength: 1, maxLength: 120 },
  },
  additionalProperties: false,
};

export const eagleValidateJobPackageBody = {
  $id: 'eagleValidateJobPackageBody',
  type: 'object',
  required: ['manifest'],
  properties: {
    manifest: { type: 'object' },
  },
  additionalProperties: false,
};

export const eagleSealJobPackageBody = {
  $id: 'eagleSealJobPackageBody',
  type: 'object',
  required: ['manifest'],
  properties: {
    manifest: { type: 'object' },
  },
  additionalProperties: false,
};

export const eagleListJobPackagesQuery = {
  $id: 'eagleListJobPackagesQuery',
  type: 'object',
  properties: {
    job_id: { type: 'string', minLength: 1, maxLength: 120 },
    status: {
      type: 'string',
      enum: ['SEALED', 'VALIDATED', 'DISPATCHED', 'PRINTING', 'QC', 'CLOSED', 'FAILED', 'CANCELED'],
    },
    site_id: { type: 'string', minLength: 1, maxLength: 120 },
    lane: { type: 'string', enum: ['AQ', 'SOL'] },
    printer_class: { type: 'string', enum: ['AQ44', 'AQ64', 'SOL64'] },
    target_printer_id: { type: 'string', minLength: 1, maxLength: 120 },
    media_sku: { type: 'string', minLength: 1, maxLength: 200 },
    preset_id: { type: 'string', minLength: 1, maxLength: 200 },
    account_id: { type: 'string', minLength: 1, maxLength: 200 },
    project_id: { type: 'string', minLength: 1, maxLength: 200 },
    limit: { type: 'integer', minimum: 1, maximum: 500 },
    offset: { type: 'integer', minimum: 0 },
  },
  additionalProperties: false,
};

export const eagleListQcRecordsQuery = {
  $id: 'eagleListQcRecordsQuery',
  type: 'object',
  properties: {
    job_id: { type: 'string', minLength: 1, maxLength: 120 },
    job_version: { type: 'integer', minimum: 1 },
    operator_id: { type: 'string', minLength: 1, maxLength: 120 },
    printer_id: { type: 'string', minLength: 1, maxLength: 120 },
    media_sku: { type: 'string', minLength: 1, maxLength: 200 },
    qc_result: { type: 'string', enum: ['PASS', 'FAIL'] },
    limit: { type: 'integer', minimum: 1, maximum: 500 },
    offset: { type: 'integer', minimum: 0 },
  },
  additionalProperties: false,
};

export const eagleCreateQcRecordBody = {
  $id: 'eagleCreateQcRecordBody',
  type: 'object',
  required: ['job_id', 'qc_result'],
  properties: {
    job_id: { type: 'string', minLength: 1, maxLength: 120 },
    job_version: { type: 'integer', minimum: 1, default: 1 },
    printer_id: { type: 'string', minLength: 1, maxLength: 120 },
    media_sku: { type: 'string', minLength: 1, maxLength: 200 },
    qc_result: { type: 'string', enum: ['PASS', 'FAIL'] },
    reason_codes: {
      type: 'array',
      items: { type: 'string', minLength: 1, maxLength: 120 },
      maxItems: 100,
    },
    notes: { type: 'string', maxLength: 5000 },
    idempotency_key: { type: 'string', minLength: 1, maxLength: 300 },
  },
  additionalProperties: false,
};

export const eagleListExceptionRequestsQuery = {
  $id: 'eagleListExceptionRequestsQuery',
  type: 'object',
  properties: {
    job_id: { type: 'string', minLength: 1, maxLength: 120 },
    job_version: { type: 'integer', minimum: 1 },
    reason_code: { type: 'string', minLength: 1, maxLength: 120 },
    status: { type: 'string', enum: ['pending', 'approved', 'denied', 'applied'] },
    limit: { type: 'integer', minimum: 1, maximum: 500 },
    offset: { type: 'integer', minimum: 0 },
  },
  additionalProperties: false,
};

export const eagleCreateExceptionRequestBody = {
  $id: 'eagleCreateExceptionRequestBody',
  type: 'object',
  required: ['job_id', 'reason_code'],
  properties: {
    job_id: { type: 'string', minLength: 1, maxLength: 120 },
    job_version: { type: 'integer', minimum: 1, default: 1 },
    reason_code: { type: 'string', minLength: 1, maxLength: 120 },
    details: { type: 'object' },
  },
  additionalProperties: false,
};

export const eagleResolveExceptionRequestBody = {
  $id: 'eagleResolveExceptionRequestBody',
  type: 'object',
  required: ['resolution'],
  properties: {
    resolution: { type: 'string', enum: ['approved', 'denied', 'applied'] },
    notes: { type: 'string', maxLength: 5000 },
    apply_reprint: { type: 'boolean', default: false },
  },
  additionalProperties: false,
};

export const eagleListSitesQuery = {
  $id: 'eagleListSitesQuery',
  type: 'object',
  properties: {
    status: { type: 'string', enum: ['active', 'inactive'] },
  },
  additionalProperties: false,
};

export const eagleUpsertSiteTopologyBody = {
  $id: 'eagleUpsertSiteTopologyBody',
  type: 'object',
  required: ['site', 'printers', 'dispatch_queues'],
  properties: {
    site: {
      type: 'object',
      required: ['site_id', 'site_name'],
      properties: {
        site_id: { type: 'string', minLength: 1, maxLength: 120 },
        site_name: { type: 'string', minLength: 1, maxLength: 200 },
        timezone: { type: 'string', minLength: 1, maxLength: 120 },
        status: { type: 'string', enum: ['active', 'inactive'] },
        media_policy: {
          type: 'object',
          properties: {
            mode: { type: 'string', enum: ['automatic_only', 'mixed'] },
            allow_operator_override: { type: 'boolean' },
            unknown_media_policy: { type: 'string', enum: ['hard_block', 'warn'] },
          },
          additionalProperties: false,
        },
      },
      additionalProperties: false,
    },
    printers: {
      type: 'array',
      minItems: 1,
      maxItems: 500,
      items: {
        type: 'object',
        required: ['printer_id', 'lane', 'printer_class'],
        properties: {
          printer_id: { type: 'string', minLength: 1, maxLength: 120 },
          site_id: { type: 'string', minLength: 1, maxLength: 120 },
          lane: { type: 'string', enum: ['AQ', 'SOL'] },
          printer_class: { type: 'string', enum: ['AQ24', 'AQ44', 'AQ60', 'AQ64', 'SOL64'] },
          manufacturer: { type: 'string', enum: ['epson', 'canon'] },
          adapter: { type: 'string', minLength: 1, maxLength: 120 },
          host: { type: 'string', minLength: 1, maxLength: 255 },
          calibration_max_age_hours: { type: 'integer', minimum: 1, maximum: 168 },
          media_source: { type: 'string', enum: ['device_sensed', 'operator_confirmed'] },
          enabled: { type: 'boolean' },
        },
        additionalProperties: false,
      },
    },
    dispatch_queues: {
      type: 'array',
      minItems: 0,
      maxItems: 1000,
      items: {
        type: 'object',
        required: ['dispatch_queue_id', 'printer_id', 'lane', 'printer_class'],
        properties: {
          dispatch_queue_id: { type: 'string', minLength: 1, maxLength: 120 },
          site_id: { type: 'string', minLength: 1, maxLength: 120 },
          printer_id: { type: 'string', minLength: 1, maxLength: 120 },
          lane: { type: 'string', enum: ['AQ', 'SOL'] },
          printer_class: { type: 'string', enum: ['AQ24', 'AQ44', 'AQ60', 'AQ64', 'SOL64'] },
          queue_path: { type: 'string', minLength: 1, maxLength: 500 },
          state: { type: 'string', enum: ['active', 'paused', 'quarantined'] },
        },
        additionalProperties: false,
      },
    },
    rip_queues: {
      type: 'array',
      minItems: 1,
      maxItems: 1000,
      items: {
        type: 'object',
        required: ['rip_queue_id', 'lane', 'printer_class', 'hotfolder_root', 'allowed_media_prefix'],
        properties: {
          rip_queue_id: { type: 'string', minLength: 1, maxLength: 120 },
          site_id: { type: 'string', minLength: 1, maxLength: 120 },
          lane: { type: 'string', enum: ['AQ', 'SOL'] },
          printer_class: { type: 'string', enum: ['AQ44', 'AQ64', 'SOL64'] },
          hotfolder_root: { type: 'string', minLength: 1, maxLength: 5000 },
          allowed_media_prefix: { type: 'string', minLength: 1, maxLength: 120 },
          state: { type: 'string', enum: ['active', 'paused', 'retired'] },
        },
        additionalProperties: false,
      },
    },
  },
  additionalProperties: false,
};

const eaglePipelineStageEnum = [
  'JOB_100_PACKAGE_PULL',
  'JOB_110_VALIDATE_AND_LOCK',
  'JOB_120_RENDER_DERIVATIVE',
  'JOB_130_RIP_SPOOL',
  'JOB_140_PRINT_DISPATCH',
  'JOB_150_TELEMETRY_CORRELATE',
  'JOB_160_QC_GATE',
  'JOB_170_SHIP_CLOSEOUT',
] as const;

const eaglePipelineArtifactItem = {
  type: 'object',
  required: ['artifact_type', 'artifact_uri'],
  properties: {
    artifact_type: {
      type: 'string',
      enum: ['manifest', 'derivative', 'spool', 'rip_log', 'telemetry_link', 'shipping_label', 'qc_evidence', 'other'],
    },
    artifact_uri: { type: 'string', minLength: 1, maxLength: 5000 },
    artifact_hash: { type: 'string', minLength: 1, maxLength: 200 },
    metadata: { type: 'object' },
  },
  additionalProperties: false,
};

export const eaglePipelineStageStartBody = {
  $id: 'eaglePipelineStageStartBody',
  type: 'object',
  required: ['job_id', 'stage_name', 'idempotency_key'],
  properties: {
    job_id: { type: 'string', minLength: 1, maxLength: 120 },
    job_version: { type: 'integer', minimum: 1, default: 1 },
    stage_name: { type: 'string', enum: [...eaglePipelineStageEnum] },
    idempotency_key: { type: 'string', minLength: 1, maxLength: 300 },
    worker_id: { type: 'string', minLength: 1, maxLength: 200 },
    input: { type: 'object' },
  },
  additionalProperties: false,
};

export const eaglePipelineStageCompleteBody = {
  $id: 'eaglePipelineStageCompleteBody',
  type: 'object',
  required: ['job_id', 'stage_name', 'idempotency_key'],
  properties: {
    job_id: { type: 'string', minLength: 1, maxLength: 120 },
    job_version: { type: 'integer', minimum: 1, default: 1 },
    stage_name: { type: 'string', enum: [...eaglePipelineStageEnum] },
    idempotency_key: { type: 'string', minLength: 1, maxLength: 300 },
    output: { type: 'object' },
    artifacts: {
      type: 'array',
      maxItems: 200,
      items: eaglePipelineArtifactItem,
    },
  },
  additionalProperties: false,
};

export const eaglePipelineStageFailBody = {
  $id: 'eaglePipelineStageFailBody',
  type: 'object',
  required: ['job_id', 'stage_name', 'idempotency_key', 'error_message'],
  properties: {
    job_id: { type: 'string', minLength: 1, maxLength: 120 },
    job_version: { type: 'integer', minimum: 1, default: 1 },
    stage_name: { type: 'string', enum: [...eaglePipelineStageEnum] },
    idempotency_key: { type: 'string', minLength: 1, maxLength: 300 },
    error_code: { type: 'string', minLength: 1, maxLength: 120 },
    error_message: { type: 'string', minLength: 1, maxLength: 5000 },
    output: { type: 'object' },
  },
  additionalProperties: false,
};

export const eagleWorkerRenderDerivativeBody = {
  $id: 'eagleWorkerRenderDerivativeBody',
  type: 'object',
  required: ['job_id', 'derivative_uri', 'derivative_hash'],
  properties: {
    job_id: { type: 'string', minLength: 1, maxLength: 120 },
    job_version: { type: 'integer', minimum: 1, default: 1 },
    derivative_uri: { type: 'string', minLength: 1, maxLength: 5000 },
    derivative_hash: { type: 'string', minLength: 1, maxLength: 200 },
    idempotency_key: { type: 'string', minLength: 1, maxLength: 300 },
    worker_id: { type: 'string', minLength: 1, maxLength: 200 },
    metadata: { type: 'object' },
    output: { type: 'object' },
  },
  additionalProperties: false,
};

export const eagleWorkerPackagePullBody = {
  $id: 'eagleWorkerPackagePullBody',
  type: 'object',
  required: ['job_id'],
  properties: {
    job_id: { type: 'string', minLength: 1, maxLength: 120 },
    job_version: { type: 'integer', minimum: 1, default: 1 },
    manifest_uri: { type: 'string', minLength: 1, maxLength: 5000 },
    manifest_hash: { type: 'string', minLength: 1, maxLength: 200 },
    manifest_signature: { type: 'string', minLength: 1, maxLength: 4096 },
    idempotency_key: { type: 'string', minLength: 1, maxLength: 300 },
    worker_id: { type: 'string', minLength: 1, maxLength: 200 },
    prefetch_artifacts: {
      type: 'array',
      maxItems: 200,
      items: eaglePipelineArtifactItem,
    },
  },
  additionalProperties: false,
};

export const eagleWorkerValidateLockBody = {
  $id: 'eagleWorkerValidateLockBody',
  type: 'object',
  required: ['job_id'],
  properties: {
    job_id: { type: 'string', minLength: 1, maxLength: 120 },
    job_version: { type: 'integer', minimum: 1, default: 1 },
    idempotency_key: { type: 'string', minLength: 1, maxLength: 300 },
    worker_id: { type: 'string', minLength: 1, maxLength: 200 },
    require_manifest_signature: { type: 'boolean' },
  },
  additionalProperties: false,
};

export const eagleWorkerRipSpoolBody = {
  $id: 'eagleWorkerRipSpoolBody',
  type: 'object',
  required: ['job_id', 'spool_uri', 'spool_hash'],
  properties: {
    job_id: { type: 'string', minLength: 1, maxLength: 120 },
    job_version: { type: 'integer', minimum: 1, default: 1 },
    spool_uri: { type: 'string', minLength: 1, maxLength: 5000 },
    spool_hash: { type: 'string', minLength: 1, maxLength: 200 },
    rip_log_uri: { type: 'string', minLength: 1, maxLength: 5000 },
    rip_log_hash: { type: 'string', minLength: 1, maxLength: 200 },
    idempotency_key: { type: 'string', minLength: 1, maxLength: 300 },
    worker_id: { type: 'string', minLength: 1, maxLength: 200 },
    metadata: { type: 'object' },
    output: { type: 'object' },
  },
  additionalProperties: false,
};

export const eagleWorkerPrintDispatchBody = {
  $id: 'eagleWorkerPrintDispatchBody',
  type: 'object',
  required: ['job_id', 'candidates'],
  properties: {
    job_id: { type: 'string', minLength: 1, maxLength: 120 },
    job_version: { type: 'integer', minimum: 1, default: 1 },
    require_device_sensed_media: { type: 'boolean' },
    reservation_ttl_seconds: { type: 'integer', minimum: 30, maximum: 3600 },
    worker_id: { type: 'string', minLength: 1, maxLength: 200 },
    dispatch_metadata: { type: 'object' },
    printer_snapshot: { type: 'object' },
    candidates: {
      type: 'array',
      minItems: 1,
      maxItems: 500,
      items: {
        type: 'object',
        required: ['printer_id', 'status'],
        properties: {
          printer_id: { type: 'string', minLength: 1, maxLength: 120 },
          status: { type: 'string', enum: ['READY', 'BUSY', 'ERROR', 'MAINTENANCE'] },
          queue_depth: { type: 'integer', minimum: 0, maximum: 10000 },
          warning_count_last_n_minutes: { type: 'integer', minimum: 0, maximum: 10000 },
          sensed_media_id: { type: 'string', minLength: 1, maxLength: 200 },
          calibration_age_hours: { type: 'number', minimum: 0, maximum: 10000 },
        },
        additionalProperties: false,
      },
    },
  },
  additionalProperties: false,
};

export const eagleWorkerTelemetryCorrelateBody = {
  $id: 'eagleWorkerTelemetryCorrelateBody',
  type: 'object',
  required: ['job_id'],
  properties: {
    job_id: { type: 'string', minLength: 1, maxLength: 120 },
    job_version: { type: 'integer', minimum: 1, default: 1 },
    reservation_id: { type: 'string', minLength: 1, maxLength: 120 },
    printer_id: { type: 'string', minLength: 1, maxLength: 120 },
    spool_hash: { type: 'string', minLength: 1, maxLength: 200 },
    idempotency_key: { type: 'string', minLength: 1, maxLength: 300 },
  },
  additionalProperties: false,
};

export const eagleWorkerQcGateBody = {
  $id: 'eagleWorkerQcGateBody',
  type: 'object',
  required: ['job_id', 'qc_result'],
  properties: {
    job_id: { type: 'string', minLength: 1, maxLength: 120 },
    job_version: { type: 'integer', minimum: 1, default: 1 },
    operator_id: { type: 'string', minLength: 1, maxLength: 120 },
    worker_id: { type: 'string', minLength: 1, maxLength: 200 },
    printer_id: { type: 'string', minLength: 1, maxLength: 120 },
    media_sku: { type: 'string', minLength: 1, maxLength: 200 },
    qc_result: { type: 'string', enum: ['PASS', 'FAIL'] },
    reason_codes: {
      type: 'array',
      items: { type: 'string', minLength: 1, maxLength: 120 },
      maxItems: 100,
    },
    notes: { type: 'string', maxLength: 5000 },
    idempotency_key: { type: 'string', minLength: 1, maxLength: 300 },
  },
  additionalProperties: false,
};

export const eagleWorkerShipCloseoutBody = {
  $id: 'eagleWorkerShipCloseoutBody',
  type: 'object',
  required: ['job_id'],
  properties: {
    job_id: { type: 'string', minLength: 1, maxLength: 120 },
    job_version: { type: 'integer', minimum: 1, default: 1 },
    worker_id: { type: 'string', minLength: 1, maxLength: 200 },
    closed_by: { type: 'string', minLength: 1, maxLength: 120 },
    tracking_number: { type: 'string', minLength: 1, maxLength: 300 },
    label_uri: { type: 'string', minLength: 1, maxLength: 5000 },
    carrier: { type: 'string', minLength: 1, maxLength: 120 },
    service_level: { type: 'string', minLength: 1, maxLength: 120 },
    dispatch_reservation_id: { type: 'string', minLength: 1, maxLength: 120 },
    idempotency_key: { type: 'string', minLength: 1, maxLength: 300 },
    cost_allocations: { type: 'object' },
    metadata: { type: 'object' },
  },
  additionalProperties: false,
};

export const eagleWorkerExceptionResolveBody = {
  $id: 'eagleWorkerExceptionResolveBody',
  type: 'object',
  required: ['exception_id', 'resolution'],
  properties: {
    exception_id: { type: 'string', minLength: 1, maxLength: 120 },
    resolution: { type: 'string', enum: ['approved', 'denied', 'applied'] },
    apply_reprint: { type: 'boolean', default: false },
    notes: { type: 'string', maxLength: 5000 },
    resolved_by: { type: 'string', minLength: 1, maxLength: 120 },
    worker_id: { type: 'string', minLength: 1, maxLength: 200 },
    idempotency_key: { type: 'string', minLength: 1, maxLength: 300 },
  },
  additionalProperties: false,
};

export const eagleWorkerExceptionCreateBody = {
  $id: 'eagleWorkerExceptionCreateBody',
  type: 'object',
  required: ['job_id', 'reason_code'],
  properties: {
    job_id: { type: 'string', minLength: 1, maxLength: 120 },
    job_version: { type: 'integer', minimum: 1, default: 1 },
    reason_code: { type: 'string', minLength: 1, maxLength: 120 },
    details: { type: 'object' },
    requested_by: { type: 'string', minLength: 1, maxLength: 120 },
    worker_id: { type: 'string', minLength: 1, maxLength: 200 },
    idempotency_key: { type: 'string', minLength: 1, maxLength: 300 },
  },
  additionalProperties: false,
};

export const eagleDispatchGateEvaluateBody = {
  $id: 'eagleDispatchGateEvaluateBody',
  type: 'object',
  required: ['job_id'],
  properties: {
    job_id: { type: 'string', minLength: 1, maxLength: 120 },
    job_version: { type: 'integer', minimum: 1, default: 1 },
    submit_printer_id: { type: 'string', minLength: 1, maxLength: 120 },
    sensed_media_id: { type: 'string', minLength: 1, maxLength: 200 },
    calibration_age_hours: { type: 'number', minimum: 0 },
    require_job_package: { type: 'boolean' },
    require_device_sensed_media: { type: 'boolean' },
  },
  additionalProperties: false,
};

export const eagleDispatchSelectTargetBody = {
  $id: 'eagleDispatchSelectTargetBody',
  type: 'object',
  required: ['job_id', 'candidates'],
  properties: {
    job_id: { type: 'string', minLength: 1, maxLength: 120 },
    job_version: { type: 'integer', minimum: 1, default: 1 },
    require_device_sensed_media: { type: 'boolean' },
    reservation_ttl_seconds: { type: 'integer', minimum: 30, maximum: 3600 },
    candidates: {
      type: 'array',
      minItems: 1,
      maxItems: 500,
      items: {
        type: 'object',
        required: ['printer_id', 'status'],
        properties: {
          printer_id: { type: 'string', minLength: 1, maxLength: 120 },
          status: { type: 'string', enum: ['READY', 'BUSY', 'ERROR', 'MAINTENANCE'] },
          queue_depth: { type: 'integer', minimum: 0, maximum: 10000 },
          warning_count_last_n_minutes: { type: 'integer', minimum: 0, maximum: 10000 },
          sensed_media_id: { type: 'string', minLength: 1, maxLength: 200 },
          calibration_age_hours: { type: 'number', minimum: 0, maximum: 10000 },
        },
        additionalProperties: false,
      },
    },
  },
  additionalProperties: false,
};

export const eagleDispatchReleaseReservationBody = {
  $id: 'eagleDispatchReleaseReservationBody',
  type: 'object',
  properties: {
    reason: { type: 'string', minLength: 1, maxLength: 500 },
  },
  additionalProperties: false,
};

export const eagleDispatchConsumeReservationBody = {
  $id: 'eagleDispatchConsumeReservationBody',
  type: 'object',
  properties: {
    dispatch_metadata: { type: 'object' },
  },
  additionalProperties: false,
};

export const eagleAppendTelemetryEventsBody = {
  $id: 'eagleAppendTelemetryEventsBody',
  type: 'object',
  required: ['job_id', 'events'],
  properties: {
    job_id: { type: 'string', minLength: 1, maxLength: 120 },
    job_version: { type: 'integer', minimum: 1, default: 1 },
    printer_id: { type: 'string', minLength: 1, maxLength: 120 },
    events: {
      type: 'array',
      minItems: 1,
      maxItems: 2000,
      items: {
        type: 'object',
        required: ['type', 'ts'],
        properties: {
          type: { type: 'string', minLength: 1, maxLength: 120 },
          ts: { type: 'string', minLength: 1, maxLength: 120 },
          payload: { type: 'object' },
        },
        additionalProperties: false,
      },
    },
  },
  additionalProperties: false,
};

export const eagleCorrelateTelemetryBody = {
  $id: 'eagleCorrelateTelemetryBody',
  type: 'object',
  required: ['job_id'],
  properties: {
    job_id: { type: 'string', minLength: 1, maxLength: 120 },
    job_version: { type: 'integer', minimum: 1, default: 1 },
    reservation_id: { type: 'string', minLength: 1, maxLength: 120 },
    printer_id: { type: 'string', minLength: 1, maxLength: 120 },
    spool_hash: { type: 'string', minLength: 1, maxLength: 200 },
    idempotency_key: { type: 'string', minLength: 1, maxLength: 300 },
  },
  additionalProperties: false,
};

export const eagleShipCloseoutBody = {
  $id: 'eagleShipCloseoutBody',
  type: 'object',
  required: ['job_id'],
  properties: {
    job_id: { type: 'string', minLength: 1, maxLength: 120 },
    job_version: { type: 'integer', minimum: 1, default: 1 },
    tracking_number: { type: 'string', minLength: 1, maxLength: 300 },
    label_uri: { type: 'string', minLength: 1, maxLength: 5000 },
    carrier: { type: 'string', minLength: 1, maxLength: 120 },
    service_level: { type: 'string', minLength: 1, maxLength: 120 },
    dispatch_reservation_id: { type: 'string', minLength: 1, maxLength: 120 },
    idempotency_key: { type: 'string', minLength: 1, maxLength: 300 },
    cost_allocations: { type: 'object' },
    metadata: { type: 'object' },
  },
  additionalProperties: false,
};

export const eagleHotfolderIntakeBody = {
  $id: 'eagleHotfolderIntakeBody',
  type: 'object',
  required: ['rip_queue_id', 'media_sku', 'inbound_filename', 'manifest'],
  properties: {
    rip_queue_id: { type: 'string', minLength: 1, maxLength: 120 },
    media_sku: { type: 'string', minLength: 1, maxLength: 200 },
    inbound_filename: { type: 'string', minLength: 1, maxLength: 500 },
    inbound_path: { type: 'string', minLength: 1, maxLength: 5000 },
    require_manifest_signature: { type: 'boolean' },
    manifest: { type: 'object' },
    artifact_ref: { type: 'object' },
    checksum: {
      type: 'object',
      properties: {
        manifest_sha256: { type: 'string', minLength: 1, maxLength: 200 },
        artifact_ref_sha256: { type: 'string', minLength: 1, maxLength: 200 },
      },
      additionalProperties: false,
    },
  },
  additionalProperties: false,
};
