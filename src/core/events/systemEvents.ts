export const SystemEvents = {
  // Asset pipeline
  ASSET_UPLOADED: 'asset_uploaded',
  ASSET_CERTIFIED: 'asset_certified',
  ASSET_METADATA_EXTRACTED: 'asset_metadata_extracted',

  // Derivatives
  DERIVATIVE_CREATED: 'derivative_created',
  DERIVATIVE_RENDERED: 'derivative_rendered',

  // Licensing
  LICENSE_REQUESTED: 'license_requested',
  LICENSE_APPROVED: 'license_approved',
  LICENSE_REVOKED: 'license_revoked',

  // Marketplace
  LISTING_CREATED: 'listing_created',
  ORDER_PLACED: 'order_placed',
  ORDER_FULFILLED: 'order_fulfilled',

  // Print
  PRINT_JOB_CREATED: 'print_job_created',
  PRINT_JOB_COMPLETED: 'print_job_completed',

  // Verification
  VERIFICATION_COMPLETED: 'verification_completed',

  // Fraud
  FRAUD_SCAN_COMPLETED: 'fraud_scan_completed',
  FRAUD_FLAG_RAISED: 'fraud_flag_raised',

  // Datasets
  DATASET_REQUESTED: 'dataset_requested',
  DATASET_CREATED: 'dataset_created',
  DATASET_PACKAGED: 'dataset_packaged',
  DATASET_PUBLISHED: 'dataset_published',

  // Goals — proactive intelligence
  GOAL_TASK_READY: 'goal_task_ready',
  GOAL_STALLED: 'goal_stalled',
  GOAL_COMPLETED: 'goal_completed',
} as const;

export type SystemEventType = (typeof SystemEvents)[keyof typeof SystemEvents];
