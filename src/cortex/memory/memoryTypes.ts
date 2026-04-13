// memoryTypes.ts
// Standardized memory record types for the Cortex cognitive layer.
// Three memory classes: event history, asset lineage, workflow state.

export interface CortexMemoryRecord<T = unknown> {
  id: string;
  type: string;
  payload: T;
  timestamp: number;
  source?: string;
}

export const MemoryTypes = {
  EVENT: 'event_memory',
  ASSET: 'asset_memory',
  WORKFLOW: 'workflow_memory',
} as const;

export type MemoryType = (typeof MemoryTypes)[keyof typeof MemoryTypes];

export interface EventMemoryPayload {
  event_type: string;
  intent_category?: string;
  intent_sub?: string;
  confidence?: number;
  risk_level?: number;
  agent_result?: string | null;
  agent_data?: Record<string, unknown> | null;
  raw?: unknown;
}

export interface AssetMemoryPayload {
  assetId: string;
  action?: string;
  state?: string;
  fingerprint?: string;
  derivativeOf?: string;
}

export interface WorkflowMemoryPayload {
  workflowId: string;
  step: string;
  status: 'pending' | 'running' | 'completed' | 'failed';
  inputs?: Record<string, unknown>;
  outputs?: Record<string, unknown>;
}
