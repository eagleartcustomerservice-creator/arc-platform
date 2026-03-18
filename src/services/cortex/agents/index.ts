/**
 * Cortex Multi-Agent System — barrel exports.
 */

// EventBus
export { EventBus } from './eventBus.js';
export type { AgentEventType, AgentEvent, EventHandler, EventBusStats } from './eventBus.js';

// BaseAgent
export { BaseAgent } from './baseAgent.js';
export type { AgentStatus, AgentType, AgentHealthReport } from './baseAgent.js';

// Agents
export { PlannerAgent } from './plannerAgent.js';
export type { PlanRequest, PlanResponse } from './plannerAgent.js';

export { ExecutionAgent } from './executionAgent.js';
export type { ExecutionRequest, ExecutionResponse } from './executionAgent.js';

export { GovernanceAgent } from './governanceAgent.js';
export type { GovernanceValidation, GovernanceProof } from './governanceAgent.js';

export { MarketIntelligenceAgent } from './marketIntelligenceAgent.js';
export type { MarketSignalInput, MarketAnalysis } from './marketIntelligenceAgent.js';

export { SecurityAgent } from './securityAgent.js';
export type { ThreatLevel, SecurityAnomaly, SecurityScanResult, ThreatAssessment } from './securityAgent.js';

// Coordinator
export { AgentCoordinator } from './agentCoordinator.js';
export type { CoordinatorConfig, CoordinatedResult, CoordinatorHealth } from './agentCoordinator.js';
