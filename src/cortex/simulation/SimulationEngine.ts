// SimulationEngine.ts
// Dry-run execution engine for "what-if" analysis. Runs events through the
// full CortexEngine pipeline (intent classification → risk assessment →
// agent dispatch → goal creation) WITHOUT side effects: no DB writes,
// no real workflow execution, no event bus emission.
//
// Use cases:
//  1. Test how Cortex would respond to a hypothetical event
//  2. Validate intent classification before deploying new patterns
//  3. Preview risk assessment for a batch of events
//  4. Evaluate goal decomposition for a new workflow

import type { IntentRouter, RoutedIntent } from '../brain/intentRouter.js';
import type { ReasoningEngine, RiskAssessment } from '../brain/reasoningEngine.js';
import type { TaskPlanner, TaskPlan } from '../brain/taskPlanner.js';
import type { EventPayload } from '../domain/intent.js';

// ── Types ──

export interface SimulationEvent {
  type: string;
  source?: string;
  payload?: Record<string, unknown>;
  timestamp?: string;
}

export interface SimulationResult {
  event: SimulationEvent;
  intent: RoutedIntent;
  risk: RiskAssessment;
  plan: TaskPlan | null;
  agent_dispatch: {
    agent: string | null;
    would_execute: boolean;
  };
  goal: {
    title: string;
    category: string;
    priority: string;
    sub_goals: number;
  } | null;
  warnings: string[];
  duration_ms: number;
}

export interface BatchSimulationResult {
  results: SimulationResult[];
  summary: {
    total: number;
    by_category: Record<string, number>;
    by_risk: Record<string, number>;
    by_agent: Record<string, number>;
    avg_confidence: number;
    avg_duration_ms: number;
    warnings_count: number;
  };
}

// ── Agent mapping (same as CortexEngine) ──

const AGENT_MAP: Record<string, string> = {
  security_event: 'fraud',
  asset_verification: 'verification',
  licensing_operation: 'licensing',
};

// ── SimulationEngine ──

export class SimulationEngine {
  private readonly intentRouter: IntentRouter;
  private readonly reasoningEngine: ReasoningEngine;
  private readonly taskPlanner: TaskPlanner;

  constructor(
    intentRouter: IntentRouter,
    reasoningEngine: ReasoningEngine,
    taskPlanner: TaskPlanner,
  ) {
    this.intentRouter = intentRouter;
    this.reasoningEngine = reasoningEngine;
    this.taskPlanner = taskPlanner;
  }

  /**
   * Simulate how Cortex would handle a single event. No side effects.
   */
  simulate(event: SimulationEvent): SimulationResult {
    const start = performance.now();
    const warnings: string[] = [];

    // 1. Build EventPayload
    const payload: EventPayload = {
      source: (event.source ?? 'system') as EventPayload['source'],
      type: event.type,
      data: event.payload ?? {},
      timestamp: event.timestamp ?? new Date().toISOString(),
    };

    // 2. Classify intent
    const intent = this.intentRouter.route(payload);
    if (intent.confidence < 0.5) {
      warnings.push(`Low confidence classification: ${intent.confidence.toFixed(2)}`);
    }

    // 3. Assess risk
    const risk = this.reasoningEngine.assessRisk(intent);
    if (risk.overall_risk >= 2) {
      warnings.push(`High risk event: tier ${risk.overall_risk}`);
    }

    // 4. Determine agent dispatch
    const agentName = AGENT_MAP[intent.category] ?? null;

    // 5. Generate plan (what tasks would be created)
    let plan: TaskPlan | null = null;
    try {
      plan = this.taskPlanner.plan(intent);
      const validation = this.taskPlanner.validatePlan(plan);
      if (!validation.valid) {
        warnings.push(...validation.errors.map(e => `Plan error: ${e}`));
      }
      for (const w of validation.warnings) {
        warnings.push(`Plan warning: ${w}`);
      }
    } catch {
      warnings.push('Plan generation failed');
    }

    // 6. Preview goal
    let goal: SimulationResult['goal'] = null;
    if (plan) {
      goal = {
        title: `${intent.category}/${intent.sub_category}`,
        category: intent.category,
        priority: this.inferPriority(intent),
        sub_goals: plan.tasks.length,
      };
    }

    const duration = performance.now() - start;

    return {
      event,
      intent,
      risk,
      plan,
      agent_dispatch: {
        agent: agentName,
        would_execute: agentName !== null,
      },
      goal,
      warnings,
      duration_ms: Math.round(duration * 100) / 100,
    };
  }

  /**
   * Simulate a batch of events and produce aggregate analysis.
   */
  simulateBatch(events: SimulationEvent[]): BatchSimulationResult {
    const results = events.map(e => this.simulate(e));

    const byCategory: Record<string, number> = {};
    const byRisk: Record<string, number> = {};
    const byAgent: Record<string, number> = {};
    let totalConfidence = 0;
    let totalDuration = 0;
    let warningsCount = 0;

    for (const r of results) {
      byCategory[r.intent.category] = (byCategory[r.intent.category] ?? 0) + 1;
      const riskLabel = r.risk.overall_risk === 0 ? 'low' : r.risk.overall_risk === 1 ? 'medium' : 'high';
      byRisk[riskLabel] = (byRisk[riskLabel] ?? 0) + 1;
      const agent = r.agent_dispatch.agent ?? 'none';
      byAgent[agent] = (byAgent[agent] ?? 0) + 1;
      totalConfidence += r.intent.confidence;
      totalDuration += r.duration_ms;
      warningsCount += r.warnings.length;
    }

    return {
      results,
      summary: {
        total: results.length,
        by_category: byCategory,
        by_risk: byRisk,
        by_agent: byAgent,
        avg_confidence: results.length > 0
          ? Math.round((totalConfidence / results.length) * 1000) / 1000
          : 0,
        avg_duration_ms: results.length > 0
          ? Math.round((totalDuration / results.length) * 100) / 100
          : 0,
        warnings_count: warningsCount,
      },
    };
  }

  /**
   * Replay a set of historical event types to profile classification coverage.
   */
  profileCoverage(eventTypes: string[]): {
    coverage: Record<string, { category: string; confidence: number; agent: string | null }>;
    unclassified: string[];
    low_confidence: string[];
  } {
    const coverage: Record<string, { category: string; confidence: number; agent: string | null }> = {};
    const unclassified: string[] = [];
    const lowConfidence: string[] = [];

    for (const eventType of eventTypes) {
      const result = this.simulate({ type: eventType });
      coverage[eventType] = {
        category: result.intent.category,
        confidence: result.intent.confidence,
        agent: result.agent_dispatch.agent,
      };
      if (result.intent.category === 'user_request' && result.intent.confidence < 0.3) {
        unclassified.push(eventType);
      } else if (result.intent.confidence < 0.5) {
        lowConfidence.push(eventType);
      }
    }

    return { coverage, unclassified, low_confidence: lowConfidence };
  }

  private inferPriority(intent: RoutedIntent): string {
    if (intent.category === 'security_event') return 'critical';
    if (intent.confidence > 0.9) return 'high';
    if (intent.confidence > 0.6) return 'medium';
    return 'low';
  }
}
