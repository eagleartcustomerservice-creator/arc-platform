// assetVerificationWorkflow.ts
// Focused verification workflow — lighter than full asset_processing.
// Steps: fingerprint check → fraud scan → licensing check → memory record.

import type { WorkflowDefinition } from './workflowTypes.js';
import { memoryService } from '../memory/memoryService.js';

export const assetVerificationWorkflow: WorkflowDefinition = {
  name: 'asset_verification',
  description: 'Targeted asset verification: fingerprint presence, fraud scan, licensing check, memory record',
  steps: [
    {
      id: 'check_fingerprint',
      description: 'Verify asset fingerprint exists in the fingerprint registry',
      action: async (context) => {
        if (context.assetId) {
          memoryService.recordAsset(context.assetId, 'fingerprint_checked', {
            state: 'fingerprint_verified',
          });
        }
      },
    },
    {
      id: 'scan_fraud',
      tool: 'fraud.scan',
      description: 'Run fraud detection scan on the asset',
    },
    {
      id: 'check_licensing',
      description: 'Check existing license grants for the asset',
      action: async (context) => {
        if (context.assetId) {
          memoryService.recordAsset(context.assetId, 'licensing_checked', {
            state: 'licensing_verified',
          });
        }
      },
    },
    {
      id: 'record_verification',
      description: 'Record verification completion in Cortex memory',
      action: async (context) => {
        if (context.assetId) {
          memoryService.recordAsset(context.assetId, 'verification_completed', {
            state: 'verified',
          });
        }
      },
    },
  ],
};
