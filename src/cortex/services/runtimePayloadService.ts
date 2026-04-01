/**
 * RuntimePayloadService — root shell state assembler.
 *
 * Aggregates all PTT subsystem states into a single RuntimePayload object
 * that the frontend shell polls on a 3-second interval.
 *
 * For subsystems not yet wired (backends, nodes), returns sensible stubs
 * so the frontend renders without errors from day one.
 */

import { randomUUID } from 'node:crypto';
import { RegimeService, DEFAULT_LAMBDA_EV, type RegimeClass } from './regimeService.js';
import { CheckpointService } from './checkpointService.js';

// ─── Types (re-exported for route handlers) ────────────────────────────────────

export type { RegimeClass };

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
  modeId: string;
  createdAt: string;
}

export interface ModeState {
  modeId: string;
  modeName: string;
  primaryObjective: string;
  dominantChannels: string[];
  trigger: string;
  hysteresisActive: boolean;
  regime: RegimeClass;
}

export interface RoutingState {
  W_Q: number; W_EM: number; W_D_op: number; W_QD: number; W_ED: number;
  f_Q: number; f_EM: number; f_D: number; f_QD: number; f_ED: number;
  routeOrdering: string[];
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
  type: 'classical_local' | 'classical_remote' | 'model_inference' | 'simulation' | 'quantum_future';
  health: 'healthy' | 'degraded' | 'offline';
  connected: boolean;
  queueDepth: number;
  latencyMs?: number;
  availability: boolean;
}

export interface CheckpointSummary {
  id: string;
  sessionId: string;
  timestamp: string;
  modeId: string;
  reason: string;
  hash: string;
  immutability: 'lightweight' | 'medium' | 'high' | 'threshold_grade' | 'canonical_immutable';
}

export interface EventRecord {
  id: string;
  timestamp: string;
  severity: 'info' | 'warning' | 'critical';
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

// ─── Mode metadata lookup ──────────────────────────────────────────────────────

const MODE_META: Record<string, { name: string; objective: string; channels: string[]; trigger: string }> = {
  MODE_1_D_LED_BIO: {
    name: 'D-led biological / substrate mode',
    objective: 'State preservation, coherence holding, substrate indexing.',
    channels: ['D', 'Q', 'EM'],
    trigger: 'f_D ≥ 0.8, λ ≲ 47 meV',
  },
  MODE_2_LOW_ENERGY_TRANSITION: {
    name: 'Low-energy transition mode',
    objective: 'Controlled transfer from substrate-led persistence to active Q/EM execution.',
    channels: ['D', 'Q', 'QD'],
    trigger: '0.2 < f_D < 0.8, 47 meV ≲ λ ≲ 0.50 eV',
  },
  MODE_3_CENTRAL_QEM_BAND: {
    name: 'Central Q/EM-led operating band',
    objective: 'Main execution regime.',
    channels: ['Q', 'EM', 'QD'],
    trigger: 'f_D ≤ 0.2, 0.50 eV ≲ λ ≲ 3×10¹⁰ GeV',
  },
  MODE_4_UV_D_REENTRY_TRANSITION: {
    name: 'UV D-reentry transition',
    objective: 'Reintroduce D without destabilising Q/EM execution.',
    channels: ['D', 'Q', 'EM', 'QD', 'ED'],
    trigger: '0.2 < f_D < 0.8, 3×10¹⁰ GeV ≲ λ ≲ 7×10¹¹ GeV',
  },
  MODE_5_DEEP_UV_D_HEAVY: {
    name: 'Deep UV D-heavy mode',
    objective: 'Deep substrate-dominant execution and pre-threshold preparation.',
    channels: ['D', 'Q', 'EM'],
    trigger: 'f_D ≥ 0.8, λ ≳ 7×10¹¹ GeV',
  },
  MODE_6_PLANCK_HANDOFF: {
    name: 'Planck threshold / handoff mode',
    objective: 'Suspend ordinary compute and execute threshold protocol.',
    channels: ['Q', 'EM', 'D'],
    trigger: 'α_Q = α_EM = α_D = 1/3 and det g → 0',
  },
};

// ─── Stub node catalogue ───────────────────────────────────────────────────────

function buildNodes(regime: RegimeClass): NodeState[] {
  const isD = regime === 'D';
  const isQ = regime === 'Q' || regime === 'X';
  const isThreshold = regime === 'T' || regime === 'T_core';

  return [
    // Platform
    { id: 'node-api', label: 'API Gateway', category: 'platform', active: true, emphasis: 0.6, linkedObjectIds: [] },
    { id: 'node-db', label: 'SQLite (WAL)', category: 'platform', active: true, emphasis: isD ? 0.9 : 0.4, status: 'healthy', linkedObjectIds: [] },
    { id: 'node-auth', label: 'Auth / CBAC', category: 'platform', active: true, emphasis: 0.5, linkedObjectIds: [] },
    // Runtime
    { id: 'node-regime', label: `Regime: ${regime}`, category: 'runtime', active: true, emphasis: 0.8, linkedObjectIds: ['node-routing'] },
    { id: 'node-routing', label: 'Channel Router', category: 'runtime', active: true, emphasis: isQ ? 0.9 : isD ? 0.3 : 0.6, linkedObjectIds: [] },
    { id: 'node-checkpoint', label: 'Checkpoint Store', category: 'runtime', active: true, emphasis: isThreshold ? 1.0 : 0.4, linkedObjectIds: [] },
    // Diagnostic
    { id: 'node-diag-mu', label: 'μ (stability)', category: 'diagnostic', active: true, emphasis: 0.5, linkedObjectIds: [] },
    { id: 'node-diag-readiness', label: 'R_Θ readiness', category: 'diagnostic', active: true, emphasis: isThreshold ? 0.9 : 0.2, linkedObjectIds: [] },
  ];
}

// ─── RuntimePayloadService ────────────────────────────────────────────────────

export class RuntimePayloadService {
  private readonly db: any;
  private readonly regimeService: RegimeService;
  private readonly checkpointService: CheckpointService;

  // Stable workspace/session IDs for the default context
  private readonly defaultWorkspaceId = 'ws-default';
  private readonly defaultSessionId = 'sess-default';

  constructor(db: any) {
    this.db = db;
    this.regimeService = new RegimeService(db);
    this.checkpointService = new CheckpointService(db);
  }

  /**
   * Assemble the root RuntimePayload for the shell.
   *
   * @param sessionId    Optional session override
   * @param workspaceId  Optional workspace override
   * @param lambdaEV     Energy scale in eV (defaults to 13.6 eV)
   */
  getPayload(
    sessionId?: string,
    workspaceId?: string,
    lambdaEV: number = DEFAULT_LAMBDA_EV,
  ): RuntimePayload {
    const sessId = sessionId ?? this.defaultSessionId;
    const wsId = workspaceId ?? this.defaultWorkspaceId;

    // ── Regime + routing ──────────────────────────────────────────────────────
    const rs = this.regimeService.getRegimeState(sessId, lambdaEV);
    const modeId = this.regimeService.getModeId(rs.regime);
    const meta = MODE_META[modeId] ?? MODE_META['MODE_1_D_LED_BIO'];

    // ── Checkpoints ───────────────────────────────────────────────────────────
    let checkpoints: CheckpointSummary[] = [];
    try {
      checkpoints = this.checkpointService.listCheckpoints(sessId);
    } catch {
      // ptt_checkpoints may not exist in test environments
    }

    // ── Recent events from cortex_events (if available) ───────────────────────
    const events: EventRecord[] = this.safeQueryEvents(sessId, wsId);

    // ── Workspace ─────────────────────────────────────────────────────────────
    const workspace: WorkspaceSummary = {
      id: wsId,
      name: 'Default Workspace',
      status: 'active',
      ownerId: 'system',
      sessionIds: [sessId],
    };

    // ── Session ───────────────────────────────────────────────────────────────
    const session: SessionSummary = {
      id: sessId,
      workspaceId: wsId,
      currentScaleEV: lambdaEV,
      currentScaleGeV: lambdaEV / 1e9,
      activeBackendId: 'classical-local',
      activeTaskIds: [],
      modeId,
      createdAt: new Date().toISOString(),
    };

    // ── Mode state ────────────────────────────────────────────────────────────
    const modeState: ModeState = {
      modeId,
      modeName: meta.name,
      primaryObjective: meta.objective,
      dominantChannels: meta.channels,
      trigger: meta.trigger,
      hysteresisActive: rs.regime === 'C' || rs.regime === 'X',
      regime: rs.regime,
    };

    // ── Routing state ─────────────────────────────────────────────────────────
    const routingState: RoutingState = {
      W_Q: rs.f_Q,   // weights approximate fractions for stub
      W_EM: rs.f_EM,
      W_D_op: rs.f_D,
      W_QD: rs.f_QD,
      W_ED: rs.f_ED,
      f_Q: rs.f_Q,
      f_EM: rs.f_EM,
      f_D: rs.f_D,
      f_QD: rs.f_QD,
      f_ED: rs.f_ED,
      routeOrdering: rs.routeOrdering,
      dominanceGap: rs.dominanceGap,
    };

    // ── Threshold state ───────────────────────────────────────────────────────
    const thresholdState: ThresholdState = {
      planckTrigger: rs.planckTrigger,
      detGNearZero: rs.mu < 0.001,
      equalCouplingStatus: rs.planckTrigger,
      handoffReady: rs.handoffReady,
      readinessScore: rs.readinessScore,
    };

    // ── Backend state (stub — wired when backend adapters land) ───────────────
    const backendState: BackendState = {
      backendId: 'classical-local',
      type: 'classical_local',
      health: 'healthy',
      connected: true,
      queueDepth: 0,
      latencyMs: 0,
      availability: true,
    };

    // ── Constellation nodes ───────────────────────────────────────────────────
    const nodes = buildNodes(rs.regime);

    return {
      workspace,
      session,
      modeState,
      routingState,
      thresholdState,
      backendState,
      checkpoints,
      events,
      nodes,
    };
  }

  // ─── Private helpers ────────────────────────────────────────────────────────

  private safeQueryEvents(sessionId: string, workspaceId: string): EventRecord[] {
    try {
      const rows = this.db.prepare(`
        SELECT id, created_at AS timestamp, 'info' AS severity,
               'cortex' AS source, content AS message,
               session_id, workspace_id
        FROM cortex_events
        WHERE session_id = ? OR workspace_id = ?
        ORDER BY created_at DESC
        LIMIT 50
      `).all(sessionId, workspaceId);

      return (rows as any[]).map(r => ({
        id: r.id,
        timestamp: r.timestamp,
        severity: r.severity as 'info' | 'warning' | 'critical',
        source: r.source,
        message: r.message,
        sessionId: r.session_id ?? undefined,
        workspaceId: r.workspace_id ?? undefined,
      }));
    } catch {
      return [];
    }
  }
}
