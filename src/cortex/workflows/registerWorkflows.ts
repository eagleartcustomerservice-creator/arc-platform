// registerWorkflows.ts
// Registers all built-in workflow definitions at boot time.

import { workflowRegistry } from './workflowRegistry.js';
import { assetProcessingWorkflow } from './assetProcessingWorkflow.js';
import { datasetPackagingWorkflow } from './datasetPackagingWorkflow.js';
import { assetVerificationWorkflow } from './assetVerificationWorkflow.js';

export function registerWorkflows(): void {
  workflowRegistry.register(assetProcessingWorkflow);
  workflowRegistry.register(datasetPackagingWorkflow);
  workflowRegistry.register(assetVerificationWorkflow);
}
