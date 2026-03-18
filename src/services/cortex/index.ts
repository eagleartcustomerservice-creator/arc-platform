/**
 * Cortex Tool Service — consolidated module export + builder.
 *
 * Assembles the full governance-aware tool invocation pipeline:
 *   PolicyEngine → ObligationEnforcer → ToolInvoker → AuditWriter →
 *   EvidenceLinker → DeliveryGuard → WorkflowRunner →
 *   ProofPacketReporter → ChainAnchorer
 *
 * Two construction modes:
 *   1. `new CortexToolService(deps)` — class-based with sensible defaults
 *   2. `buildCortex(cfg, db)` — functional factory for server.ts decoration
 *
 * Decorated onto Fastify as `app.cortexToolService`.
 */

import { join } from 'node:path';
import type { Database } from 'better-sqlite3';
import { InMemoryToolRegistry, buildV1ToolSpecs, type ToolRegistry } from './toolRegistry.js';
import { CortexPolicyEngineV1, type PolicyEngine } from './policyEngine.js';
import { CortexAuditWriter } from './auditWriter.js';
import { ObligationEnforcer, DbObligationEvidenceProvider, type ObligationEvidenceProvider } from './obligations.js';
import { CortexToolInvoker, DomainToolRouter } from './toolInvoker.js';
import { WorkflowRunner } from './workflowRunner.js';
import { FileSystemWorkflowStore, type WorkflowStore } from './workflowLoader.js';
import { buildDomainToolRouter, type ArcCoreServices } from './adapters/index.js';
import { DeliveryGuard, type GuardConfig, type GuardContextHints } from './deliveryGuard.js';
import { CortexEvidenceLinker } from './evidenceLinker.js';
import { ProofPacketReporter } from './proofPacketReporter.js';
import { CortexChainAnchorer, type ExternalAnchorClient } from './chainAnchorer.js';
import { ToolPayloadValidator } from './validator.js';
import { buildSchemaLoader } from './schemaLoader.js';
import { CapabilityGraph } from './capabilityGraph.js';
import { CortexPlanner } from './planner.js';
import { CircuitBreakerRegistry } from './circuitBreaker.js';
import { ConcurrencyLimiter } from './concurrencyLimiter.js';
import { RetryEngine } from './retryEngine.js';
import { QueueManager } from './queueManager.js';
import { FailureRecoveryManager } from './failureRecovery.js';
import { ExecutionQueue } from './executionQueue.js';
import { WorkflowTimeoutManager } from './workflowTimeout.js';
import { WorkerEngine } from './workerEngine.js';
import { CommandRouter } from './commandRouter.js';
import { SystemMonitor } from './systemMonitor.js';
import { VerificationEngine } from './verificationEngine.js';
import { MemoryService } from './memoryService.js';
import { AgentCoordinator, type CoordinatorConfig } from './agents/index.js';
import type { ToolSpec } from './types.js';

/** Default DeliveryGuard configuration: strict mode with both naming conventions */
const DEFAULT_GUARD_CONFIG: GuardConfig = {
  mode: 'strict',
  tools: {
    watermarkApply: ['arccore.derivative.watermark.apply', 'arc.derivative.watermark.apply.v1'],
    downsampleApply: ['arccore.derivative.downsample.apply', 'arc.derivative.downsample.apply.v1'],
    deliveryPackage: ['arccore.license.delivery.package', 'arc.license.delivery.package.v1'],
  },
};

/** Default context hints for plan rewriting */
const DEFAULT_GUARD_HINTS: GuardContextHints = {
  derivativeOutputIdPath: 'djob_run.primary_output_id',
  bundleIdPath: 'djob_run.bundle_id',
  watermarkProfileId: 'wm_standard_visible',
  maxPx: 4096,
  deliveryProfileId: 'deliv_external_standard',
};

// ── Cortex subsystem shape ──

export interface CortexSubsystem {
  readonly registry: ToolRegistry;
  readonly policy: PolicyEngine;
  readonly audit: CortexAuditWriter;
  readonly invoker: CortexToolInvoker;
  readonly workflowRunner: WorkflowRunner;
  readonly workflows: WorkflowStore;
  readonly deliveryGuard: DeliveryGuard;
  readonly evidence: CortexEvidenceLinker;
  readonly reporter: ProofPacketReporter;
  readonly chainAnchorer: CortexChainAnchorer;
  readonly graph: CapabilityGraph;
  readonly planner: CortexPlanner;
  readonly circuitBreaker: CircuitBreakerRegistry;
  readonly concurrency: ConcurrencyLimiter;
  readonly retry: RetryEngine;
  readonly queue: QueueManager;
  readonly recovery: FailureRecoveryManager;
  readonly executionQueue: ExecutionQueue;
  readonly timeouts: WorkflowTimeoutManager;
  readonly worker: WorkerEngine;
  readonly commandRouter: CommandRouter;
  readonly systemMonitor: SystemMonitor;
  readonly verification: VerificationEngine;
  readonly memory: MemoryService;
  readonly agentCoordinator: AgentCoordinator;
}

// ── Functional builder: buildCortex() ──

export interface CortexBootstrapConfig {
  /** Tool specs. Defaults to buildV1ToolSpecs() */
  tools?: ToolSpec[];
  /** Absolute path to workflows YAML directory */
  workflowsDirAbs?: string;
  /** CMS config */
  cms?: { baseUrl: string; apiKey?: string };
  /** ArcCore services wrapper (falls back to stubs) */
  arcCoreServices?: ArcCoreServices;
  /** Obligation evidence provider (falls back to DB-backed) */
  evidenceProvider?: ObligationEvidenceProvider;
  /** External anchor client for chain anchoring */
  externalAnchorClient?: ExternalAnchorClient;
  /** DeliveryGuard config override */
  guardConfig?: GuardConfig;
  /** DeliveryGuard context hints override */
  guardHints?: GuardContextHints;
  /** Absolute path to schemas root (for Ajv validation). Null to disable. */
  schemasRootAbs?: string | null;
  /** Circuit breaker config override */
  circuitBreaker?: Partial<import('./circuitBreaker.js').BreakerConfig>;
  /** Concurrency limiter config override */
  concurrency?: Partial<import('./concurrencyLimiter.js').ConcurrencyConfig>;
  /** Retry engine default policy override */
  retry?: Partial<import('./retryEngine.js').RetryPolicy>;
  /** Queue manager config override */
  queue?: Partial<import('./queueManager.js').QueueConfig>;
  /** Workflow timeout overrides */
  timeouts?: {
    policies?: Record<string, import('./workflowTimeout.js').TimeoutPolicy>;
    defaultTimeoutMs?: number;
  };
  /** Worker engine config override */
  worker?: Partial<import('./workerEngine.js').WorkerConfig>;
  /** Agent coordinator config */
  agentCoordinator?: CoordinatorConfig;
}

/**
 * Build the complete Cortex subsystem from config + database.
 * One-call factory for server.ts decoration.
 */
export function buildCortex(cfg: CortexBootstrapConfig, db: Database): CortexSubsystem {
  const registry = new InMemoryToolRegistry(cfg.tools ?? buildV1ToolSpecs());
  const policy = new CortexPolicyEngineV1();
  const audit = new CortexAuditWriter(db);
  const evidenceLinker = new CortexEvidenceLinker(db);
  const reporter = new ProofPacketReporter(db);
  const chainAnchorer = new CortexChainAnchorer(db, cfg.externalAnchorClient);

  const evidenceProvider = cfg.evidenceProvider ?? new DbObligationEvidenceProvider(db);
  const obligations = new ObligationEnforcer(evidenceProvider);

  const arcCoreServices = cfg.arcCoreServices ?? buildStubArcCoreServices();
  const toolRouter = buildDomainToolRouter(arcCoreServices, {
    baseUrl: cfg.cms?.baseUrl ?? process.env.CMS_URL ?? 'http://localhost:3002',
    apiKey: cfg.cms?.apiKey ?? process.env.CMS_API_KEY,
  });

  const invoker = new CortexToolInvoker(
    registry, toolRouter, audit, obligations, db, evidenceLinker,
  );

  // Wire Ajv validator if schemas root is provided
  if (cfg.schemasRootAbs !== null) {
    const schemasRoot = cfg.schemasRootAbs ?? join(
      new URL('.', import.meta.url).pathname,
    );
    try {
      const schemaLoader = buildSchemaLoader(schemasRoot);
      // Lightweight Ajv-compatible compile: JSON Schema draft-07 subset
      // Uses a minimal in-process validator. Replace with real Ajv when available.
      const ajv = buildMinimalAjv();
      const validator = new ToolPayloadValidator(ajv, schemaLoader);
      invoker.setValidator(validator);
    } catch {
      // Schema wiring is best-effort — schemas may not exist yet
    }
  }

  // DeliveryGuard (post-obligation enforcement / plan rewriter)
  const guardCfg = cfg.guardConfig ?? DEFAULT_GUARD_CONFIG;
  const guardHints = cfg.guardHints ?? DEFAULT_GUARD_HINTS;
  const deliveryGuard = new DeliveryGuard(guardCfg);

  // Workflow loader + runner (with DeliveryGuard rewriter)
  const workflowsDir = cfg.workflowsDirAbs ?? join(
    new URL('.', import.meta.url).pathname,
    'workflows',
  );
  const workflows = new FileSystemWorkflowStore(workflowsDir);
  const workflowRunner = new WorkflowRunner(invoker, (spec, req, decision) => {
    return deliveryGuard.rewriteWorkflow(spec, req.tuple, decision, guardHints);
  });

  // Capability graph + planner
  const graph = new CapabilityGraph(registry);
  const planner = new CortexPlanner(registry, graph, policy);

  // Phase 5: Operational Awareness — primitives
  const circuitBreaker = new CircuitBreakerRegistry(cfg.circuitBreaker);
  const concurrency = new ConcurrencyLimiter(cfg.concurrency);
  const retry = new RetryEngine(cfg.retry);
  const queue = new QueueManager(db, cfg.queue);
  const recovery = new FailureRecoveryManager(db);

  // Verification Engine — Layer 4 post-execution integrity validation
  const verification = new VerificationEngine(registry, db);

  // Phase 5: Runtime Control Layer
  const executionQueue = new ExecutionQueue(db);
  const timeouts = new WorkflowTimeoutManager(cfg.timeouts);
  const worker = new WorkerEngine({
    db,
    executionQueue,
    circuitBreaker,
    concurrency,
    timeouts,
    recovery,
    workflowRunner,
    workflows,
    audit,
    policy,
    evidence: evidenceLinker,
    reporter,
    chainAnchorer,
    verification,
  }, cfg.worker);

  // Command Router — single entry point for all Cortex operations
  const commandRouter = new CommandRouter({
    db,
    planner,
    policy,
    workflowRunner,
    workflows,
    audit,
    evidence: evidenceLinker,
    reporter,
    chainAnchorer,
    executionQueue,
  });

  // Memory Service — domain-specific intelligence (operational, asset, governance, market)
  const memory = new MemoryService(db);

  // System Monitor — operational intelligence
  const systemMonitor = new SystemMonitor({
    db,
    circuitBreaker,
    concurrency,
    executionQueue,
    worker,
    chainAnchorer,
  });

  // Build partial subsystem for AgentCoordinator (it only needs service references)
  const partialSubsystem = {
    registry, policy, audit, invoker, workflowRunner, workflows, deliveryGuard,
    evidence: evidenceLinker, reporter, chainAnchorer, graph, planner,
    circuitBreaker, concurrency, retry, queue, recovery, executionQueue,
    timeouts, worker, commandRouter, systemMonitor, verification, memory,
  };

  // Agent Coordinator — multi-agent orchestration layer
  // Cast needed: agentCoordinator not yet on partial subsystem (circular dependency)
  const agentCoordinator = new AgentCoordinator(
    partialSubsystem as unknown as CortexSubsystem,
    db,
    cfg.agentCoordinator,
  );

  return {
    ...partialSubsystem,
    agentCoordinator,
  };
}

// ── Class-based builder: CortexToolService ──

export interface CortexToolServiceDeps {
  db: Database;
  log: { info: (...args: unknown[]) => void };
  arcCoreServices?: ArcCoreServices;
  cmsBaseUrl?: string;
  cmsApiKey?: string;
  workflowsDir?: string;
  guardConfig?: GuardConfig;
  guardHints?: GuardContextHints;
  externalAnchor?: ExternalAnchorClient;
  schemasRootAbs?: string | null;
}

export class CortexToolService implements CortexSubsystem {
  readonly registry: ToolRegistry;
  readonly policy: PolicyEngine;
  readonly audit: CortexAuditWriter;
  readonly invoker: CortexToolInvoker;
  readonly workflowRunner: WorkflowRunner;
  readonly workflows: WorkflowStore;
  readonly deliveryGuard: DeliveryGuard;
  readonly evidence: CortexEvidenceLinker;
  readonly reporter: ProofPacketReporter;
  readonly chainAnchorer: CortexChainAnchorer;
  readonly graph: CapabilityGraph;
  readonly planner: CortexPlanner;
  readonly circuitBreaker: CircuitBreakerRegistry;
  readonly concurrency: ConcurrencyLimiter;
  readonly retry: RetryEngine;
  readonly queue: QueueManager;
  readonly recovery: FailureRecoveryManager;
  readonly executionQueue: ExecutionQueue;
  readonly timeouts: WorkflowTimeoutManager;
  readonly worker: WorkerEngine;
  readonly commandRouter: CommandRouter;
  readonly systemMonitor: SystemMonitor;
  readonly verification: VerificationEngine;
  readonly memory: MemoryService;
  readonly agentCoordinator: AgentCoordinator;

  constructor(deps: CortexToolServiceDeps) {
    const subsystem = buildCortex({
      cms: {
        baseUrl: deps.cmsBaseUrl ?? process.env.CMS_URL ?? 'http://localhost:3002',
        apiKey: deps.cmsApiKey ?? process.env.CMS_API_KEY,
      },
      arcCoreServices: deps.arcCoreServices,
      workflowsDirAbs: deps.workflowsDir,
      guardConfig: deps.guardConfig,
      guardHints: deps.guardHints,
      externalAnchorClient: deps.externalAnchor,
      schemasRootAbs: deps.schemasRootAbs,
    }, deps.db);

    this.registry = subsystem.registry;
    this.policy = subsystem.policy;
    this.audit = subsystem.audit;
    this.invoker = subsystem.invoker;
    this.workflowRunner = subsystem.workflowRunner;
    this.workflows = subsystem.workflows;
    this.deliveryGuard = subsystem.deliveryGuard;
    this.evidence = subsystem.evidence;
    this.reporter = subsystem.reporter;
    this.chainAnchorer = subsystem.chainAnchorer;
    this.graph = subsystem.graph;
    this.planner = subsystem.planner;
    this.circuitBreaker = subsystem.circuitBreaker;
    this.concurrency = subsystem.concurrency;
    this.retry = subsystem.retry;
    this.queue = subsystem.queue;
    this.recovery = subsystem.recovery;
    this.executionQueue = subsystem.executionQueue;
    this.timeouts = subsystem.timeouts;
    this.worker = subsystem.worker;
    this.commandRouter = subsystem.commandRouter;
    this.systemMonitor = subsystem.systemMonitor;
    this.verification = subsystem.verification;
    this.memory = subsystem.memory;
    this.agentCoordinator = subsystem.agentCoordinator;
  }
}

// ── Minimal Ajv-compatible validator ──

/**
 * Lightweight JSON Schema validator matching the AjvLike interface.
 * Supports: type, required, properties, additionalProperties, minLength.
 * Replace with real Ajv when added as a dependency.
 */
function buildMinimalAjv() {
  return {
    errors: null as unknown,
    compile(schema: unknown): (data: unknown) => boolean {
      const s = schema as Record<string, unknown>;
      const type = s.type as string | undefined;
      const required = (s.required ?? []) as string[];
      const properties = (s.properties ?? {}) as Record<string, Record<string, unknown>>;
      const additionalProperties = s.additionalProperties as boolean | undefined;
      const propNames = new Set(Object.keys(properties));

      return (data: unknown): boolean => {
        if (type === 'object' && (typeof data !== 'object' || data === null || Array.isArray(data))) {
          return false;
        }
        const obj = data as Record<string, unknown>;

        // Required fields
        for (const r of required) {
          if (!(r in obj) || obj[r] === undefined || obj[r] === null) return false;
        }

        // Additional properties
        if (additionalProperties === false) {
          for (const k of Object.keys(obj)) {
            if (!propNames.has(k)) return false;
          }
        }

        // Property-level validation (minLength for strings)
        for (const [k, propSchema] of Object.entries(properties)) {
          if (!(k in obj)) continue;
          const val = obj[k];
          if (propSchema.type === 'string' && typeof val === 'string') {
            const min = propSchema.minLength as number | undefined;
            if (min !== undefined && val.length < min) return false;
          }
        }

        return true;
      };
    },
  };
}

// ── Stub ArcCoreServices ──

/**
 * Stub ArcCoreServices for bootstrap / testing.
 * Returns minimal valid responses for all service methods.
 */
function buildStubArcCoreServices(): ArcCoreServices {
  const id = (prefix: string) => `${prefix}_stub_${Date.now().toString(36)}`;
  return {
    assetIngestService: {
      createIngest: () => ({ ingest_id: id('ing') }),
      attachFile: (i) => ({ ingest_id: String(i.ingest_id ?? ''), file_id: id('fil') }),
      computeHashes: () => ({ sha256: '0'.repeat(64), sha512: '0'.repeat(128) }),
    },
    assetMetadataService: {
      extract: () => ({ metadata_raw_id: id('mraw') }),
      validate: () => ({ arc_meta_norm_id: id('mnorm') }),
    },
    assetService: {
      createRecord: () => ({ asset_id: id('ast'), version_id: id('ver') }),
      readRecord: () => ({ asset: null, versions: [] }),
    },
    certificationService: {
      issue: () => ({ certificate_id: id('cert') }),
    },
    derivativeService: {
      createJob: () => ({ job_id: id('djob') }),
      runJob: () => ({ job_id: id('djob'), status: 'completed', bundle_id: id('bnd'), manifest_hash: '0'.repeat(64) }),
      hashBundle: () => ({ bundle_id: id('bnd'), bundle_sha256: '0'.repeat(64) }),
      watermarkApply: () => ({ output_id: id('out'), new_output_hash: '0'.repeat(64) }),
      downsampleApply: () => ({ output_id: id('out'), new_output_hash: '0'.repeat(64) }),
    },
    listingService: {
      create: () => ({ listing_id: id('lst') }),
      publish: () => ({ listing_id: id('lst'), status: 'published' }),
    },
    licenseService: {
      createRequest: () => ({ license_request_id: id('lreq') }),
      generateContract: () => ({ contract_id: id('ctr'), contract_object_key: `contracts/${id('ctr')}.pdf` }),
      issueGrant: () => ({ license_grant_id: id('lgr') }),
      entitlementCheck: () => ({ entitled: true, obligations: [] }),
      packageDelivery: () => ({ delivery_id: id('dlv'), delivery_object_key: `deliveries/${id('dlv')}.zip`, delivery_manifest_hash: '0'.repeat(64) }),
    },
    mintService: {
      createRequest: () => ({ mint_request_id: id('mreq') }),
      preflight: () => ({ mint_request_id: id('mreq'), eligible: true, reason_codes: ['OK'] }),
      enqueue: () => ({ queue_id: id('mq'), status: 'queued' }),
      anchor: () => ({ anchor_id: id('anc'), anchor_ref: `eth:0x${'0'.repeat(40)}` }),
      issueCertificate: () => ({ certificate_id: id('mcert') }),
    },
    orderService: {
      create: () => ({ order_id: id('ord') }),
    },
    printService: {
      buildPresetBundle: () => ({ print_preset_bundle_id: id('ppb'), bundle_object_key: `bundles/${id('ppb')}.zip` }),
      hashPresetBundle: () => ({ print_preset_bundle_id: id('ppb'), bundle_sha256: '0'.repeat(64) }),
      createJob: () => ({ print_job_id: id('pj') }),
      dispatchJob: () => ({ print_job_id: id('pj'), status: 'dispatched' }),
    },
    opsService: {
      healthCheck: () => ({ status: 'ok', probes: [] }),
      migrationsPlan: () => ({ pending_migrations: [] }),
      migrationsRun: () => ({ applied_migrations: [] }),
    },
  };
}

// ── Re-exports ──

export type {
  PolicyTuple,
  PolicySubject,
  PolicyObject,
  PolicyAction,
  PolicyContext,
  PolicyDecision,
  CortexRequest,
  ToolSpec,
  ToolInvocationResult,
  WorkflowSpec,
  WorkflowStep,
  Effect,
  ObligationType,
  Obligation,
} from './types.js';
export type { ToolRegistry } from './toolRegistry.js';
export type { PolicyEngine } from './policyEngine.js';
export type { WorkflowStore } from './workflowLoader.js';
export type { ArcCoreServices } from './adapters/index.js';
export { CortexAuditWriter } from './auditWriter.js';
export { CortexToolInvoker, DomainToolRouter } from './toolInvoker.js';
export { WorkflowRunner } from './workflowRunner.js';
export { FileSystemWorkflowStore } from './workflowLoader.js';
export { CortexPolicyEngineV1 } from './policyEngine.js';
export { InMemoryToolRegistry, buildV1ToolSpecs } from './toolRegistry.js';
export { ToolPayloadValidator } from './validator.js';
export { buildDomainToolRouter } from './adapters/index.js';
export { DeliveryGuard } from './deliveryGuard.js';
export type { GuardConfig, GuardContextHints } from './deliveryGuard.js';
export type { WorkflowRewriter } from './workflowRunner.js';
export { CortexEvidenceLinker } from './evidenceLinker.js';
export type { EvidenceType, EvidenceRecord } from './evidenceLinker.js';
export { ProofPacketReporter } from './proofPacketReporter.js';
export type { ComplianceReport, MissingEvidenceItem } from './proofPacketReporter.js';
export { CortexChainAnchorer } from './chainAnchorer.js';
export type { ChainAppendResult, ExternalAnchorClient } from './chainAnchorer.js';
export { buildSchemaLoader } from './schemaLoader.js';
export type { ObligationEvidenceProvider } from './obligations.js';
export { TOOLS_V1 } from './tools_v1_bootstrap.js';
export { tokenizePath, getByPath, renderTemplate, renderTemplateString } from './template.js';
export type { PathToken } from './template.js';
export { WorkflowSanityChecker, extractTemplatePaths, REQUIRED_OUTPUT_PATHS_BY_TOOL } from './workflowSanity.js';
export type { SanityError, SanityReport } from './workflowSanity.js';
export { CapabilityGraph } from './capabilityGraph.js';
export type { Capability, ToolNode, GraphEdge } from './capabilityGraph.js';
export { CortexPlanner, extractCapabilities } from './planner.js';
export type { PlannerIntent, PlanResult } from './planner.js';
export { CircuitBreakerRegistry } from './circuitBreaker.js';
export type { BreakerState, BreakerConfig, BreakerSnapshot } from './circuitBreaker.js';
export { ConcurrencyLimiter } from './concurrencyLimiter.js';
export type { ConcurrencyConfig, ConcurrencySnapshot } from './concurrencyLimiter.js';
export { RetryEngine } from './retryEngine.js';
export type { RetryPolicy, RetryResult, RetryStats } from './retryEngine.js';
export { QueueManager } from './queueManager.js';
export type { QueueItem, QueueItemStatus, QueueStats, QueueConfig } from './queueManager.js';
export { FailureRecoveryManager } from './failureRecovery.js';
export type { WorkflowCheckpoint, CheckpointStatus, ResumableWorkflow, StepCheckpointResult } from './failureRecovery.js';
export { ExecutionQueue } from './executionQueue.js';
export type { ExecutionJob, ExecutionJobStatus, ExecutionQueueStats, PriorityTier, SubmitJobOptions } from './executionQueue.js';
export { WorkflowTimeoutManager } from './workflowTimeout.js';
export type { TimeoutPolicy, TimeoutGuard, TimeoutSnapshot } from './workflowTimeout.js';
export { WorkerEngine } from './workerEngine.js';
export type { WorkerConfig, WorkerStats, WorkerStatus } from './workerEngine.js';
export type { ToolHealthStatus } from './circuitBreaker.js';
export { CommandRouter } from './commandRouter.js';
export type { CortexCommand, CommandResult, CommandSource, CommandMode, CommandRouterDeps } from './commandRouter.js';
export { SystemMonitor } from './systemMonitor.js';
export type { SystemHealth, SystemDiagnostic, SystemAlert, AlertSeverity, ServiceHealthReport, SystemMonitorDeps } from './systemMonitor.js';
export { VerificationEngine } from './verificationEngine.js';
export type {
  VerificationStatus, VerificationResult, StepVerificationReport,
  WorkflowVerificationReport, VerificationStrategy, VerificationContext,
} from './verificationEngine.js';
// Cortex Planner subsystems (Mode 4: catalog-based planning)
export { IntentEngine } from './intentEngine.js';
export type { ArcIntent, IntentResult } from './intentEngine.js';
export { WORKFLOW_CATALOG, getWorkflowForIntent, listCatalogEntries, hasCatalogEntry } from './workflowCatalog.js';
export { PolicyGuard } from './policyGuard.js';
export type { PolicyGuardSubject, PolicyGuardContext, PolicyGuardResult } from './policyGuard.js';
// Cortex Memory System (domain-specific intelligence)
export { MemoryService } from './memoryService.js';
export type {
  OperationalMemoryRecord, AssetMemoryRecord, GovernanceMemoryRecord,
  MarketIntelligenceRecord, OperationalInsight, AssetLineage,
  GovernanceSummary, MarketSignal, MemoryContext,
} from './memoryService.js';
// Cortex Multi-Agent System
export { AgentCoordinator } from './agents/index.js';
export type { CoordinatorConfig, CoordinatedResult, CoordinatorHealth } from './agents/index.js';
export { EventBus } from './agents/index.js';
export type { AgentEventType, AgentEvent, EventBusStats } from './agents/index.js';
export { BaseAgent } from './agents/index.js';
export type { AgentStatus, AgentType, AgentHealthReport } from './agents/index.js';
