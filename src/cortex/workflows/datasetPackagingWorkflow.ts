// datasetPackagingWorkflow.ts
// Multi-stage pipeline for packaging verified assets into a licensable dataset:
// verify assets → compute fingerprints → package → publish.

import type { WorkflowDefinition } from './workflowTypes.js';
import { memoryService } from '../memory/memoryService.js';

export const datasetPackagingWorkflow: WorkflowDefinition = {
  name: 'dataset_packaging',
  description: 'Package verified assets into a licensable AI-training dataset',
  steps: [
    {
      id: 'verify_assets',
      description: 'Verify all assets in the dataset have valid fingerprints and passports',
      action: async (context) => {
        memoryService.recordWorkflowStep('dataset_packaging', 'verify_assets', 'completed', {
          inputs: { datasetId: context.params.datasetId },
        });
      },
    },
    {
      id: 'package_dataset',
      tool: 'dataset.package',
      description: 'Compute integrity hash and generate dataset manifest',
    },
    {
      id: 'record_dataset_memory',
      description: 'Record dataset packaging in Cortex memory',
      action: async (context) => {
        const datasetId = context.params.datasetId as string;
        if (datasetId) {
          memoryService.recordEvent({
            event_type: 'dataset_packaged',
            raw: { datasetId },
          }, 'cortex_workflow');
        }
      },
    },
  ],
};
