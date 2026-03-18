// Strategy module — Goal Evolution Engine barrel exports

export { SignalCollector } from './SignalCollector.js';
export type { EnvironmentSnapshot, SignalCollectorConfig, FraudSignals, AssetSignals, GoalSignals, LearningSignals, LicensingSignals, DatasetSignals } from './SignalCollector.js';

export { OpportunityDetector, detectFraudSurge, detectVerificationBacklog, detectStaleScanBacklog, detectLicensingExpiry, detectDatasetBacklog, detectLearningDegradation, detectCategoryImbalance } from './OpportunityDetector.js';
export type { StrategicOpportunity, OpportunityType, OpportunityThresholds } from './OpportunityDetector.js';

export { GoalEvolutionEngine, buildFraudSurgeGoal, buildVerificationBacklogGoal, buildStaleScanGoal, buildLicensingExpiryGoal, buildDatasetBacklogGoal, buildLearningDegradationGoal, buildCategoryImbalanceGoal } from './GoalEvolutionEngine.js';
export type { EvolutionResult } from './GoalEvolutionEngine.js';

export { GoalPrioritizer, scoreUrgency, scoreImpact, scoreFeasibility, scoreAlignment } from './GoalPrioritizer.js';
export type { PrioritizedGoal, PrioritizerWeights } from './GoalPrioritizer.js';

export { MissionPlanner } from './MissionPlanner.js';
export type { MissionPlanResult } from './MissionPlanner.js';

export { StrategyOrchestrator } from './StrategyOrchestrator.js';
export type { OrchestratorRunResult, StrategyOrchestratorConfig } from './StrategyOrchestrator.js';
