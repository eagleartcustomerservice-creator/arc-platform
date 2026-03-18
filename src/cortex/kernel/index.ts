// ── Kernel Core ──
export { CortexKernel } from './CortexKernel.js';
export type {
  KernelDeps,
  KernelLogger,
  KernelRequest,
  KernelResponse,
  DiscoverOptions,
  DiscoveredCapability,
  KernelHealth,
} from './CortexKernel.js';

// ── Capability Registry ──
export { CapabilityRegistry } from './CapabilityRegistry.js';
export type {
  CapabilityDefinition,
  CapabilityHandler,
  CapabilityInfo,
  CapabilityQuery,
  ExecutionContext,
} from './CapabilityRegistry.js';

// ── Execution Bus ──
export { ExecutionBus } from './ExecutionBus.js';
export type {
  BusRequest,
  BusResponse,
  Middleware,
} from './ExecutionBus.js';

// ── Policy Gate ──
export { createPolicyGate, createAuditMiddleware } from './PolicyGate.js';

// ── Tracing ──
export { createTrace, startSpan, finalizeTrace } from './tracing.js';
export type { TraceContext, TraceSpan, TraceSummary } from './tracing.js';

// ── Metrics ──
export { KernelMetricsCollector, createMetricsMiddleware } from './metricsMiddleware.js';
export type {
  CapabilityMetric,
  CapabilityMetricsSummary,
  ModuleMetricsSummary,
  KernelMetricsSnapshot,
} from './metricsMiddleware.js';

// ── Adapters ──
export { agentToExecutor, registerAgentExecutors } from './agentAdapters.js';

// ── Module Registrar ──
export { registerModuleCapabilities } from './moduleRegistrar.js';
export type { ModuleRegistrarDeps } from './moduleRegistrar.js';
