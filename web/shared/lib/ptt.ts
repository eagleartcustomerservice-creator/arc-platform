// PTT Runtime Integration — shared types
// These types are consumed by cortex-dashboard, cortex shell, and the runtime-api backend.

// ─── Enums ────────────────────────────────────────────────────────────────────

export type RegimeClass = 'D' | 'Q' | 'X' | 'C' | 'A' | 'T' | 'T_core';

export type ChannelName = 'Q' | 'EM' | 'D' | 'QD' | 'ED';

export type ModeId =
  | 'MODE_1_D_LED_BIO'
  | 'MODE_2_LOW_ENERGY_TRANSITION'
  | 'MODE_3_CENTRAL_QEM_BAND'
  | 'MODE_4_UV_D_REENTRY_TRANSITION'
  | 'MODE_5_DEEP_UV_D_HEAVY'
  | 'MODE_6_PLANCK_HANDOFF';

export type ShellViewMode = 'workspace' | 'runtime' | 'diagnostic';

export type BackendType =
  | 'classical_local'
  | 'classical_remote'
  | 'model_inference'
  | 'simulation'
  | 'quantum_future';

export type EventSeverity = 'info' | 'warning' | 'critical';

// ─── Runtime State ────────────────────────────────────────────────────────────

export interface ModeState {
  modeId: ModeId;
  modeName: string;
  primaryObjective: string;
  dominantChannels: string[];
  trigger: string;
  hysteresisActive: boolean;
  regime: RegimeClass;
}

export interface RoutingState {
  W_Q: number;
  W_EM: number;
  W_D_op: number;
  W_QD: number;
  W_ED: number;
  f_Q: number;
  f_EM: number;
  f_D: number;
  f_QD: number;
  f_ED: number;
  routeOrdering: ChannelName[];
  dominanceGap: number;
}

export interface ThresholdState {
  planckTrigger: boolean;
  detGNearZero: boolean;
  equalCouplingStatus: boolean;
  handoffReady: boolean;
  readinessScore: number;
}

export interface BackendState {
  backendId: string;
  type: BackendType;
  health: 'healthy' | 'degraded' | 'offline';
  connected: boolean;
  queueDepth: number;
  latencyMs?: number;
  availability: boolean;
}

// ─── Workspace / Session / Task ───────────────────────────────────────────────

export interface WorkspaceSummary {
  id: string;
  name: string;
  status: 'active' | 'idle' | 'archived';
  ownerId: string;
  sessionIds: string[];
}

export interface SessionSummary {
  id: string;
  workspaceId: string;
  currentScaleEV?: number;
  currentScaleGeV?: number;
  activeBackendId?: string;
  activeTaskIds: string[];
  modeId: ModeId;
  createdAt: string;
}

export interface TaskSummary {
  id: string;
  sessionId: string;
  type: string;
  priority: number;
  assignedChannel?: ChannelName;
  assignedBackendId?: string;
  state: 'queued' | 'running' | 'blocked' | 'complete' | 'failed';
}

// ─── Checkpoint / Event / Node ────────────────────────────────────────────────

export interface CheckpointSummary {
  id: string;
  sessionId: string;
  timestamp: string;
  modeId: ModeId;
  reason: string;
  hash: string;
  immutability: 'lightweight' | 'medium' | 'high' | 'threshold_grade' | 'canonical_immutable';
}

export interface CheckpointDetail extends CheckpointSummary {
  lambdaEV: number;
  lambdaGeV: number;
  alphaQ: number;
  alphaEM: number;
  alphaDMetric: number;
  rhoD: number;
  routing: RoutingState;
  planckTrigger: boolean;
  detGNearZero: boolean;
}

export interface EventRecord {
  id: string;
  timestamp: string;
  severity: EventSeverity;
  source: string;
  message: string;
  sessionId?: string;
  workspaceId?: string;
}

export interface NodeState {
  id: string;
  label: string;
  category: 'platform' | 'runtime' | 'diagnostic';
  active: boolean;
  emphasis: number;
  status?: string;
  linkedObjectIds: string[];
}

// ─── Root Runtime Payload ─────────────────────────────────────────────────────

export interface RuntimePayload {
  workspace: WorkspaceSummary;
  session: SessionSummary;
  modeState: ModeState;
  routingState: RoutingState;
  thresholdState: ThresholdState;
  backendState: BackendState;
  checkpoints: CheckpointSummary[];
  events: EventRecord[];
  nodes: NodeState[];
}

// ─── API Contracts ────────────────────────────────────────────────────────────

export interface GetRuntimePayloadResponse { payload: RuntimePayload; }

export interface GetWorkspacesResponse { workspaces: WorkspaceSummary[]; }
export interface GetWorkspaceResponse { workspace: WorkspaceSummary; }
export interface CreateWorkspaceRequest { name: string; }
export interface CreateWorkspaceResponse { workspace: WorkspaceSummary; }

export interface GetSessionsResponse { sessions: SessionSummary[]; }
export interface GetSessionResponse { session: SessionSummary; }
export interface CreateSessionRequest { workspaceId: string; }
export interface CreateSessionResponse { session: SessionSummary; }
export interface ActivateSessionResponse { session: SessionSummary; }

export interface GetModeResponse { modeState: ModeState; }
export interface GetRoutingResponse { routingState: RoutingState; }
export interface GetThresholdResponse { thresholdState: ThresholdState; }

export interface GetCheckpointsResponse { checkpoints: CheckpointSummary[]; }
export interface GetCheckpointResponse { checkpoint: CheckpointDetail; }
export interface CreateCheckpointRequest { sessionId: string; reason: string; }
export interface CreateCheckpointResponse { checkpoint: CheckpointSummary; }
export interface RestoreCheckpointResponse { restored: boolean; session: SessionSummary; }

export interface RollbackRequest { sessionId: string; checkpointId?: string; }
export interface RollbackResponse {
  rolledBack: boolean;
  modeState: ModeState;
  checkpoint: CheckpointSummary;
}

export interface GetBackendsResponse { backends: BackendState[]; }
export interface ActivateBackendResponse { backend: BackendState; }
export interface GetBackendHealthResponse { backend: BackendState; }

export interface CommandRequest {
  command: string;
  sessionId?: string;
  workspaceId?: string;
}

export interface CommandResult {
  ok: boolean;
  message: string;
  action?: string;
  payloadRefreshRequired: boolean;
}
