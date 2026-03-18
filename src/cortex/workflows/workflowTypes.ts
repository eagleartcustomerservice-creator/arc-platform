// workflowTypes.ts
// Defines the shape of workflow definitions and their execution steps.

import type { ToolResult } from '../../core/types/arcTool.js';

export interface WorkflowStepContext {
  workflowName: string;
  assetId?: string;
  personId?: string;
  params: Record<string, unknown>;
  results: Record<string, ToolResult>;
}

export interface WorkflowStep {
  id: string;
  tool?: string;
  action?: (context: WorkflowStepContext) => Promise<void>;
  description?: string;
}

export interface WorkflowDefinition {
  name: string;
  description?: string;
  steps: WorkflowStep[];
}

export interface WorkflowRunResult {
  workflowName: string;
  success: boolean;
  stepsCompleted: number;
  stepsTotal: number;
  failedStep?: string;
  error?: string;
  results: Record<string, ToolResult>;
}
