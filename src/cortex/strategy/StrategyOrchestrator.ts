// StrategyOrchestrator.ts
// Top-level orchestrator: collect → detect → evolve → prioritize → plan.
// Follows DigestScheduler pattern: start() → interval, stop(), run().

import type { Database } from 'better-sqlite3';
import { SignalCollector, type EnvironmentSnapshot, type SignalCollectorConfig } from './SignalCollector.js';
import { OpportunityDetector, type StrategicOpportunity, type OpportunityThresholds } from './OpportunityDetector.js';
import { GoalEvolutionEngine, type EvolutionResult } from './GoalEvolutionEngine.js';
import { GoalPrioritizer, type PrioritizedGoal } from './GoalPrioritizer.js';
import { MissionPlanner, type MissionPlanResult } from './MissionPlanner.js';
import type { GoalManager } from '../goals/GoalManager.js';
import type { CortexEventBus } from '../runtime/CortexEventBus.js';

export interface OrchestratorRunResult {
  snapshot: EnvironmentSnapshot;
  opportunities: StrategicOpportunity[];
  evolution: EvolutionResult;
  prioritized: PrioritizedGoal[];
  missions: MissionPlanResult[];
  duration_ms: number;
}

interface StrategyOrchestratorLogger {
  info: (obj: Record<string, unknown>, msg: string) => void;
  warn: (obj: Record<string, unknown>, msg: string) => void;
  error: (obj: Record<string, unknown>, msg: string) => void;
}

export interface StrategyOrchestratorConfig {
  intervalMs: number;
  missionLimit: number;
  signalConfig?: Partial<SignalCollectorConfig>;
  thresholds?: Partial<OpportunityThresholds>;
}

const DEFAULT_ORCHESTRATOR_CONFIG: StrategyOrchestratorConfig = {
  intervalMs: 6 * 60 * 60 * 1000, // 6 hours
  missionLimit: 3,
};

export class StrategyOrchestrator {
  private readonly collector: SignalCollector;
  private readonly detector: OpportunityDetector;
  private readonly evolution: GoalEvolutionEngine;
  private readonly prioritizer: GoalPrioritizer;
  private readonly planner: MissionPlanner;
  private readonly goalManager: GoalManager;
  private readonly eventBus: CortexEventBus | null;
  private readonly logger: StrategyOrchestratorLogger;
  private readonly config: StrategyOrchestratorConfig;

  private timer: ReturnType<typeof setInterval> | null = null;
  private _lastResult: OrchestratorRunResult | null = null;

  constructor(
    db: Database,
    goalManager: GoalManager,
    opts?: {
      eventBus?: CortexEventBus | null;
      logger?: StrategyOrchestratorLogger;
      config?: Partial<StrategyOrchestratorConfig>;
    },
  ) {
    this.config = { ...DEFAULT_ORCHESTRATOR_CONFIG, ...opts?.config };
    this.collector = new SignalCollector(db, this.config.signalConfig);
    this.detector = new OpportunityDetector(this.config.thresholds);
    this.evolution = new GoalEvolutionEngine(goalManager);
    this.prioritizer = new GoalPrioritizer();
    this.planner = new MissionPlanner(goalManager);
    this.goalManager = goalManager;
    this.eventBus = opts?.eventBus ?? null;
    this.logger = opts?.logger ?? { info() {}, warn() {}, error() {} };
  }

  start(): void {
    if (this.timer) return;
    this.timer = setInterval(() => {
      this.run().catch((err) => {
        this.logger.error({ error: (err as Error).message }, 'Strategy orchestration failed');
      });
    }, this.config.intervalMs);
    this.logger.info({ intervalMs: this.config.intervalMs }, 'StrategyOrchestrator started');
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  async run(): Promise<OrchestratorRunResult> {
    const startTime = Date.now();

    // 1. Collect environment signals
    const snapshot = this.collector.collect();

    // 2. Detect opportunities
    const opportunities = this.detector.detect(snapshot);

    // 3. Evolve into goal proposals
    const evolution = this.evolution.evolve(opportunities);

    // 4. Prioritize all pending goals (not just newly created)
    const pendingGoals = this.goalManager.getByStatus('pending');
    const activeGoals = this.goalManager.getActive();
    const prioritized = this.prioritizer.prioritize(
      pendingGoals,
      activeGoals,
      snapshot.goals.category_distribution,
    );

    // 5. Decompose top goals into mission sub-goals
    const missions = this.planner.plan(prioritized, this.config.missionLimit);

    const result: OrchestratorRunResult = {
      snapshot,
      opportunities,
      evolution,
      prioritized,
      missions,
      duration_ms: Date.now() - startTime,
    };

    this._lastResult = result;

    this.logger.info({
      opportunities_detected: opportunities.length,
      goals_created: evolution.created.length,
      goals_prioritized: prioritized.length,
      missions_planned: missions.length,
      duration_ms: result.duration_ms,
    }, 'Strategy orchestration completed');

    // Broadcast event
    if (this.eventBus) {
      try {
        this.eventBus.publish('strategy:evolved', {
          opportunities: opportunities.length,
          goals_created: evolution.created.length,
          missions: missions.length,
        });
      } catch { /* non-critical */ }
    }

    return result;
  }

  get lastResult(): OrchestratorRunResult | null {
    return this._lastResult;
  }

  get isRunning(): boolean {
    return this.timer !== null;
  }
}
