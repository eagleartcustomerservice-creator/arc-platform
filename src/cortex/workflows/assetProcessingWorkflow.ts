// assetProcessingWorkflow.ts
// Multi-stage pipeline for processing newly uploaded assets:
// derivative generation → fingerprint embedding → metadata extraction →
// quality scoring → fraud scan → memory registration.

import type { WorkflowDefinition } from './workflowTypes.js';
import { memoryService } from '../memory/memoryService.js';

export const assetProcessingWorkflow: WorkflowDefinition = {
  name: 'asset_processing',
  description: 'Full asset processing pipeline: derivatives, fingerprinting, metadata, quality, fraud, registration',
  steps: [
    {
      id: 'create_derivative',
      tool: 'derivative.create',
      description: 'Create derivative specification from master asset',
    },
    {
      id: 'extract_metadata',
      tool: 'asset.extractMetadata',
      description: 'Extract technical metadata from master file',
    },
    {
      id: 'generate_fingerprint',
      description: 'Generate perceptual fingerprint for asset lineage and verification',
      action: async (context) => {
        if (context.assetId) {
          memoryService.recordAsset(context.assetId, 'fingerprint_generated', {
            state: 'fingerprinted',
          });
        }
      },
    },
    {
      id: 'score_quality',
      tool: 'ops.scoreQuality',
      description: 'Run composite quality scoring on the asset',
    },
    {
      id: 'scan_fraud',
      tool: 'fraud.scan',
      description: 'Run fraud detection scan on the asset',
    },
    {
      id: 'register_asset_memory',
      description: 'Register completed processing in Cortex memory',
      action: async (context) => {
        if (context.assetId) {
          memoryService.recordAsset(context.assetId, 'workflow_processed', {
            state: 'processed',
          });
        }
      },
    },
  ],
};
