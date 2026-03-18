// reasoningEngine.ts
// Contextual decision-making engine using memory, policy, and risk assessment.
// Drives tool execution decisions, retry logic, escalation, and anomaly response.

import type { Database } from 'better-sqlite3';
import type { CortexMemoryEngine } from '../core/MemoryEngine.js';
import type { PolicyDecisionPoint } from '../governance/PolicyDecisionPoint.js';
import type { RoutedIntent } from './intentRouter.js';

// ── Types ──

export interface ReasoningContext {
  intent?: RoutedIntent;
  workflow_id?: string;
  step_id?: string;
  current_state: Record<string, any>;
  history?: any[];
  policy_context?: any;
}

export interface ReasoningResult {
  decision: string;
  confidence: number;
  reasoning: string[];
  risk_level: 'low' | 'medium' | 'high';
  requires_human: boolean;
  trace: Record<string, any>;
}

export interface RetryDecision {
  should_retry: boolean;
  delay_ms: number;
  reason: string;
  fallback_action?: string;
}

export interface EscalationDecision {
  should_escalate: boolean;
  target_level: number;
  action: 'retry' | 'skip_step' | 'pause' | 'escalate_human' | 'abort' | 'fallback';
  reason: string;
}

export interface RiskAssessment {
  overall_risk: 0 | 1 | 2;
  factors: { factor: string; score: number; weight: number }[];
  mitigations: string[];
}

export interface SuggestedAction {
  action: string;
  severity: 'info' | 'warning' | 'critical';
  reasoning: string;
  auto_execute: boolean;
}

export interface RiskEnrichment {
  /** Number of recent events in short-term memory */
  recent_event_count?: number;
  /** Event types from recent memory for velocity analysis */
  recent_event_types?: string[];
  /** Goal system state snapshot for pressure analysis */
  goal_context?: {
    total: number;
    active_count: number;
    overdue_count: number;
    stalled_count: number;
    has_critical: boolean;
    has_overdue: boolean;
  } | null;
  /** Graph-derived risk context for entity neighborhood analysis */
  graph_context?: {
    neighbor_count: number;
    flagged_neighbors: number;
    relationship_types: string[];
    fraud_memories: number;
    verification_memories: number;
  } | null;
}

// ── Decision factor weights ──

const WEIGHTS = {
  policy_effect: 0.30,
  tool_risk: 0.25,
  failure_rate: 0.20,
  anomaly_proximity: 0.15,
  evidence_completeness: 0.10,
};

// ── Retry backoff config ──

const RETRY_BASE_DELAY_MS = 1000;
const RETRY_MAX_DELAY_MS = 30000;

// ── Transient error patterns ──

const TRANSIENT_ERRORS = [
  /timeout/i,
  /ECONNRESET/i,
  /ECONNREFUSED/i,
  /ETIMEDOUT/i,
  /rate.?limit/i,
  /503/,
  /429/,
  /busy/i,
  /temporary/i,
  /deadlock/i,
];

export class ReasoningEngine {
  private readonly db: Database | null;
  private readonly memoryEngine: CortexMemoryEngine | null;
  private readonly pdp: PolicyDecisionPoint | null;

  constructor(
    db?: Database | null,
    memoryEngine?: CortexMemoryEngine | null,
    pdp?: PolicyDecisionPoint | null,
  ) {
    this.db = db ?? null;
    this.memoryEngine = memoryEngine ?? null;
    this.pdp = pdp ?? null;
  }

  /**
   * Make a contextual decision based on intent, state, history, and policy.
   */
  public evaluate(context: ReasoningContext): ReasoningResult {
    const reasoning: string[] = [];
    const trace: Record<string, any> = {};
    let totalScore = 0;

    // Factor 1: Policy effect
    const policyScore = this.scorePolicyEffect(context);
    totalScore += policyScore * WEIGHTS.policy_effect;
    reasoning.push(`Policy effect score: ${policyScore.toFixed(2)}`);
    trace.policy_score = policyScore;

    // Factor 2: Tool risk tier
    const toolRisk = this.scoreToolRisk(context);
    totalScore += toolRisk * WEIGHTS.tool_risk;
    reasoning.push(`Tool risk score: ${toolRisk.toFixed(2)}`);
    trace.tool_risk = toolRisk;

    // Factor 3: Historical failure rate
    const failureRate = this.scoreFailureRate(context);
    totalScore += failureRate * WEIGHTS.failure_rate;
    reasoning.push(`Failure rate score: ${failureRate.toFixed(2)}`);
    trace.failure_rate = failureRate;

    // Factor 4: Anomaly proximity
    const anomalyScore = this.scoreAnomalyProximity(context);
    totalScore += anomalyScore * WEIGHTS.anomaly_proximity;
    reasoning.push(`Anomaly proximity: ${anomalyScore.toFixed(2)}`);
    trace.anomaly_proximity = anomalyScore;

    // Factor 5: Evidence completeness
    const evidenceScore = this.scoreEvidenceCompleteness(context);
    totalScore += evidenceScore * WEIGHTS.evidence_completeness;
    reasoning.push(`Evidence completeness: ${evidenceScore.toFixed(2)}`);
    trace.evidence_completeness = evidenceScore;

    // Determine risk level and decision
    const riskLevel: 'low' | 'medium' | 'high' =
      totalScore >= 0.7 ? 'high' : totalScore >= 0.4 ? 'medium' : 'low';

    const requiresHuman = totalScore >= 0.7 || policyScore >= 0.9;

    let decision: string;
    let confidence: number;

    if (totalScore >= 0.7) {
      decision = 'escalate';
      confidence = 0.9;
      reasoning.push('High aggregate risk — escalating to human');
    } else if (totalScore >= 0.4) {
      decision = 'proceed_with_caution';
      confidence = 0.7;
      reasoning.push('Medium risk — proceeding with additional monitoring');
    } else {
      decision = 'proceed';
      confidence = 0.85;
      reasoning.push('Low risk — proceeding normally');
    }

    trace.total_score = totalScore;

    return {
      decision,
      confidence,
      reasoning,
      risk_level: riskLevel,
      requires_human: requiresHuman,
      trace,
    };
  }

  /**
   * Decide whether to retry a failed operation.
   */
  public shouldRetry(error: string, attempt: number, context: any): RetryDecision {
    const isTransient = TRANSIENT_ERRORS.some((re) => re.test(error));
    const maxAttempts = context?.max_retries ?? 3;

    if (attempt >= maxAttempts) {
      return {
        should_retry: false,
        delay_ms: 0,
        reason: `Max retries (${maxAttempts}) reached`,
        fallback_action: 'escalate',
      };
    }

    if (!isTransient) {
      return {
        should_retry: false,
        delay_ms: 0,
        reason: `Non-transient error: ${error.slice(0, 100)}`,
        fallback_action: 'skip_or_escalate',
      };
    }

    // Exponential backoff with jitter
    const delay = Math.min(
      RETRY_BASE_DELAY_MS * Math.pow(2, attempt) + Math.floor(Math.random() * 500),
      RETRY_MAX_DELAY_MS,
    );

    return {
      should_retry: true,
      delay_ms: delay,
      reason: `Transient error detected, retry ${attempt + 1}/${maxAttempts}`,
    };
  }

  /**
   * Decide whether a supervised execution should escalate.
   */
  public shouldEscalate(supervisionId: string, failures: number): EscalationDecision {
    if (failures <= 1) {
      return {
        should_escalate: false,
        target_level: 0,
        action: 'retry',
        reason: `First failure — automatic retry`,
      };
    }

    if (failures <= 3) {
      return {
        should_escalate: true,
        target_level: 1,
        action: 'skip_step',
        reason: `${failures} failures — skipping step if allowed`,
      };
    }

    if (failures <= 5) {
      return {
        should_escalate: true,
        target_level: 2,
        action: 'pause',
        reason: `${failures} failures — pausing execution for review`,
      };
    }

    if (failures <= 8) {
      return {
        should_escalate: true,
        target_level: 3,
        action: 'escalate_human',
        reason: `${failures} failures — escalating to human operator`,
      };
    }

    return {
      should_escalate: true,
      target_level: 4,
      action: 'abort',
      reason: `${failures} failures — aborting execution`,
    };
  }

  /**
   * Assess the risk level of an intent.
   * Accepts optional enrichment context (recent events, goal state) to
   * incorporate memory into risk decisions — this is the Memory Leverage
   * integration point.
   */
  public assessRisk(intent: RoutedIntent, enrichment?: RiskEnrichment): RiskAssessment {
    const factors: { factor: string; score: number; weight: number }[] = [];
    const mitigations: string[] = [];

    // Factor 1: Category risk
    const categoryRisk: Record<string, number> = {
      security_event: 0.9,
      licensing_operation: 0.6,
      asset_verification: 0.3,
      market_analysis: 0.2,
      system_operation: 0.4,
      user_request: 0.1,
    };
    factors.push({
      factor: 'intent_category',
      score: categoryRisk[intent.category] ?? 0.5,
      weight: 0.25,
    });

    // Factor 2: Confidence inversion (low confidence = higher risk)
    factors.push({
      factor: 'classification_confidence',
      score: 1 - intent.confidence,
      weight: 0.2,
    });

    // Factor 3: Source risk
    const sourceRisk: Record<string, number> = {
      webhook: 0.7,
      api: 0.5,
      schedule: 0.2,
      system: 0.1,
      user: 0.3,
    };
    factors.push({
      factor: 'event_source',
      score: sourceRisk[intent.source] ?? 0.5,
      weight: 0.15,
    });

    // Factor 4: Entity completeness (missing entities = higher risk)
    const entityCount = Object.keys(intent.entities).length;
    factors.push({
      factor: 'entity_completeness',
      score: entityCount === 0 ? 0.8 : entityCount === 1 ? 0.4 : 0.1,
      weight: 0.1,
    });

    // Factor 5: Verb mapping (unmapped = higher risk)
    factors.push({
      factor: 'verb_mapping',
      score: intent.suggested_verb ? 0.1 : 0.6,
      weight: 0.1,
    });

    // Factor 6: Memory-derived event velocity (enrichment)
    //   High recent event count for same type suggests burst/anomaly
    if (enrichment) {
      const recentSameType = enrichment.recent_event_types?.filter(
        (t) => t === intent.category,
      ).length ?? 0;
      const velocityScore = recentSameType >= 3 ? 0.8 : recentSameType >= 2 ? 0.4 : 0.0;
      factors.push({
        factor: 'event_velocity',
        score: velocityScore,
        weight: 0.1,
      });
      if (velocityScore >= 0.4) {
        mitigations.push(`Elevated event velocity: ${recentSameType} similar events in recent memory`);
      }
    } else {
      factors.push({ factor: 'event_velocity', score: 0, weight: 0.1 });
    }

    // Factor 7: Goal pressure (enrichment)
    //   Overdue/stalled goals raise the stakes for related events
    if (enrichment?.goal_context) {
      const gc = enrichment.goal_context;
      let goalPressure = 0;
      if (gc.has_critical) goalPressure += 0.3;
      if (gc.has_overdue) goalPressure += 0.3;
      if (gc.stalled_count > 2) goalPressure += 0.2;
      factors.push({
        factor: 'goal_pressure',
        score: Math.min(goalPressure, 1.0),
        weight: 0.1,
      });
      if (goalPressure >= 0.3) {
        mitigations.push(
          `Active goal pressure: ${gc.overdue_count} overdue, ${gc.stalled_count} stalled`,
        );
      }
    } else {
      factors.push({ factor: 'goal_pressure', score: 0, weight: 0.1 });
    }

    // Factor 8: Graph neighborhood risk (enrichment)
    //   Flagged neighbors and fraud memories in identity graph
    if (enrichment?.graph_context) {
      const gc = enrichment.graph_context;
      let graphScore = 0;
      // Each flagged neighbor contributes +0.15, capped at 0.6
      graphScore += Math.min(gc.flagged_neighbors * 0.15, 0.6);
      // Fraud memories on the entity itself
      if (gc.fraud_memories > 0) graphScore += 0.3;
      factors.push({
        factor: 'graph_neighborhood_risk',
        score: Math.min(graphScore, 1.0),
        weight: 0.1,
      });
      if (graphScore >= 0.3) {
        mitigations.push(
          `Graph risk: ${gc.flagged_neighbors} flagged neighbors, ${gc.fraud_memories} fraud memories`,
        );
      }
    } else {
      factors.push({ factor: 'graph_neighborhood_risk', score: 0, weight: 0.1 });
    }

    // Compute weighted sum — normalize so weights always sum to 1.0
    const totalWeight = factors.reduce((s, f) => s + f.weight, 0);
    const weightedSum = factors.reduce((sum, f) => sum + f.score * (f.weight / totalWeight), 0);
    const overall: 0 | 1 | 2 = weightedSum >= 0.6 ? 2 : weightedSum >= 0.35 ? 1 : 0;

    // Suggest mitigations
    if (overall >= 1) mitigations.push('Enable audit trail for all operations');
    if (overall >= 2) mitigations.push('Require human approval before execution');
    if (intent.confidence < 0.5) mitigations.push('Request clarification from initiator');
    if (!intent.suggested_verb) mitigations.push('Manually map to governance verb');

    return { overall_risk: overall, factors, mitigations };
  }

  /**
   * Suggest an automated response action for a detected anomaly.
   */
  public suggestAction(anomaly: {
    anomaly_type: string;
    severity: string;
    actual_value?: number;
    threshold_value?: number;
  }): SuggestedAction {
    const severity = anomaly.severity as 'info' | 'warning' | 'critical';

    switch (anomaly.anomaly_type) {
      case 'failure_spike':
        return {
          action: severity === 'critical' ? 'pause_workflows' : 'increase_monitoring',
          severity,
          reasoning: `Failure spike detected — ${severity === 'critical' ? 'pausing active workflows' : 'increasing monitoring frequency'}`,
          auto_execute: severity !== 'critical',
        };

      case 'latency_spike':
        return {
          action: 'log_and_alert',
          severity,
          reasoning: 'Latency degradation detected — logging and alerting operations team',
          auto_execute: true,
        };

      case 'policy_violation_surge':
        return {
          action: severity === 'critical' ? 'lock_down' : 'alert_security',
          severity,
          reasoning: `Policy violation surge — ${severity === 'critical' ? 'initiating lockdown' : 'alerting security team'}`,
          auto_execute: severity !== 'critical',
        };

      case 'evidence_gap':
        return {
          action: 'flag_for_review',
          severity,
          reasoning: 'Missing evidence detected — flagging affected traces for review',
          auto_execute: true,
        };

      case 'chain_break':
        return {
          action: 'halt_and_investigate',
          severity: 'critical',
          reasoning: 'Audit chain integrity violation — halting and requiring investigation',
          auto_execute: false,
        };

      case 'circuit_breaker_cascade':
        return {
          action: 'pause_workflows',
          severity: 'critical',
          reasoning: 'Multiple circuit breakers open — pausing all workflow execution',
          auto_execute: false,
        };

      default:
        return {
          action: 'log_and_monitor',
          severity,
          reasoning: `Anomaly of type ${anomaly.anomaly_type} — logging for review`,
          auto_execute: true,
        };
    }
  }

  // ── Scoring helpers ──

  private scorePolicyEffect(context: ReasoningContext): number {
    if (!context.policy_context) return 0.0;
    const effect = context.policy_context.effect ?? context.policy_context.outcome;
    if (effect === 'deny') return 1.0;
    if (effect === 'allow_with_obligations') return 0.5;
    return 0.0;
  }

  private scoreToolRisk(context: ReasoningContext): number {
    const riskTier = context.current_state?.tool_risk_tier ?? context.current_state?.risk_tier;
    if (riskTier === 2) return 1.0;
    if (riskTier === 1) return 0.5;
    return 0.0;
  }

  private scoreFailureRate(context: ReasoningContext): number {
    if (!this.db) return 0.0;

    try {
      const row = this.db.prepare(`
        SELECT
          COUNT(CASE WHEN status = 'error' THEN 1 END) AS failures,
          COUNT(*) AS total
        FROM cortex_tool_invocations
        WHERE created_at > datetime('now', '-1 hour')
      `).get() as { failures: number; total: number } | undefined;

      if (!row || row.total === 0) return 0.0;
      return row.failures / row.total;
    } catch {
      return 0.0;
    }
  }

  private scoreAnomalyProximity(context: ReasoningContext): number {
    if (!this.db) return 0.0;

    try {
      const row = this.db.prepare(`
        SELECT COUNT(*) AS cnt FROM cortex_anomalies
        WHERE resolved_at IS NULL
          AND created_at > datetime('now', '-30 minutes')
          AND severity IN ('warning', 'critical')
      `).get() as { cnt: number } | undefined;

      if (!row || row.cnt === 0) return 0.0;
      return Math.min(row.cnt / 5, 1.0);
    } catch {
      return 0.0;
    }
  }

  private scoreEvidenceCompleteness(context: ReasoningContext): number {
    // Inverted: higher = more risk (less complete)
    const state = context.current_state;
    if (!state) return 0.5;

    const hasEvidence = state.evidence_hash || state.evidence_refs;
    const hasAudit = state.audit_ref || state.audit_event_id;

    if (hasEvidence && hasAudit) return 0.0;
    if (hasEvidence || hasAudit) return 0.3;
    return 0.7;
  }
}
