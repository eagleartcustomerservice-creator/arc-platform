import type { Database } from 'better-sqlite3';
import type { FastifyBaseLogger, FastifyPluginAsync } from 'fastify';
import { CortexRepo } from './storage/cortexRepo.js';
import { ModeService } from './services/ModeService.js';
import { ActionRouter } from './services/ActionRouter.js';
import { PolicyEngine } from './services/PolicyEngine.js';
import { ReceiptService } from './services/ReceiptService.js';
import { CortexOrchestrator } from './services/CortexOrchestrator.js';
import { ShortcutsRunner } from './adapters/shortcuts/ShortcutsRunner.js';
import { GmailClient } from './adapters/gmail/GmailClient.js';
import { GmailAdapter } from './adapters/gmail/GmailAdapter.js';
import { GmailTokenService } from './adapters/gmail/GmailTokenService.js';
import { MailAdapter } from './adapters/appleMail/MailAdapter.js';
import { LLMService } from './adapters/llm/LLMService.js';
import { WakeWordDaemon } from './adapters/wakeword/WakeWordDaemon.js';
import { STTService } from './adapters/stt/STTService.js';
import { DraftComposer } from './services/DraftComposer.js';
import { EfosActionAdapter } from './services/efos/EfosActionAdapter.js';
import { RegimeService } from './services/regimeService.js';
import { CheckpointService } from './services/checkpointService.js';
import { JccService } from './services/jcc/index.js';
import { GovernanceService } from './governance/index.js';
import { CortexToolService } from '../services/cortex/index.js';

// Layer 5 — Decision Intelligence
import { IntentRouter } from './brain/intentRouter.js';
import { TaskPlanner } from './brain/taskPlanner.js';
import { ReasoningEngine } from './brain/reasoningEngine.js';
import { ExecutionController } from './brain/executionController.js';
import { EvidenceGuardian } from './brain/evidenceGuardian.js';
import { MonitoringAgent } from './brain/monitoringAgent.js';
import cortexToolRoutes from '../services/cortex/cortexToolRoutes.js';
import cortexRoutes from './routes/cortex.routes.js';
import cortexEmailRoutes from './routes/cortex.email.routes.js';
import cortexGmailOauthRoutes from './routes/cortex.gmail.oauth.routes.js';
import cortexWakeRoutes from './routes/cortex.wake.routes.js';
import cortexEfosRoutes from './routes/cortex.efos.routes.js';
import cortexPoqRoutes from './routes/cortex.poq.routes.js';
import cortexJccRoutes from './routes/cortex.jcc.routes.js';
import cortexGovernanceRoutes from './routes/cortex.governance.routes.js';
import cortexCoreRoutes from './routes/cortex.core.routes.js';
import cortexChatRoutes from './routes/cortex.chat.routes.js';
import cortexTaskRoutes from './routes/cortex.tasks.routes.js';
import cortexEventsRoutes from './routes/cortex.events.routes.js';
import cortexGoalRoutes from './routes/cortex.goals.routes.js';
import cortexRuntimeRoutes from './routes/cortex.runtime.routes.js';

// Phase II — Operational Intelligence
import { IdentityGraph } from './core/IdentityGraph.js';
import { CortexMemoryEngine } from './core/MemoryEngine.js';
import { AuthenticityEngine } from './core/AuthenticityEngine.js';
import { MarketIntelligence } from './core/MarketIntelligence.js';
import { PerceptionOrchestrator } from './core/PerceptionOrchestrator.js';
import { CommunicationLayer } from './core/CommunicationLayer.js';
import { IntakeOrchestrator } from './core/IntakeOrchestrator.js';
import { VisionAnalysisService } from '../services/visionAnalysis.js';
import { QualityScoringService } from '../services/qualityScoring.js';
import { EmbeddingGenerationService } from '../services/embeddingGeneration.js';
import { buildDataTrustLayer } from '../trust/index.js';

// Runtime Engine
import { CortexEngine, AutonomousTaskEngine } from './runtime/index.js';

// Strategic Planning
import { StrategicPlanner } from './planning/StrategicPlanner.js';

// Adaptive Learning
import { AdaptiveLearningEngine } from './learning/AdaptiveLearningEngine.js';

// Multi-Agent Orchestration
import { MultiAgentOrchestrator } from './orchestration/MultiAgentOrchestrator.js';
import { FraudAgent } from './agents/fraudAgent.js';
import { VerificationAgent } from './agents/verificationAgent.js';
import { LicensingAgent } from './agents/licensingAgent.js';
import { ConversationAgent } from './agents/conversationAgent.js';
import { CommandRegistry, registerBuiltinCommands } from './commands/CommandRegistry.js';
import { CommandAgent } from './agents/commandAgent.js';
import { LLMClient } from './adapters/llm/LLMClient.js';
import { DecisionLogger } from './infrastructure/decisionLogger.js';

// Workflow Engine
import { WorkflowEngine } from './workflows/workflowEngine.js';
import { registerWorkflows } from './workflows/registerWorkflows.js';

// Goal Management
import { GoalManager } from './goals/GoalManager.js';
import { GoalScheduler } from './goals/GoalScheduler.js';
import { GoalEvaluator } from './goals/GoalEvaluator.js';
import { GoalTaskGenerator } from './goals/GoalTaskGenerator.js';
import { seedGoal } from './goals/AssetIntegrityGoal.js';
import { seedFraudClusterGoal } from './goals/FraudClusterGoal.js';
import { seedDatasetPackagingGoal } from './goals/DatasetPackagingGoal.js';

// Knowledge Engine
import { KnowledgeEngine } from './knowledge/knowledgeEngine.js';
import { SemanticMemory } from './memory/semanticMemory.js';
import { GraphMemoryBridge } from './knowledge/GraphMemoryBridge.js';
import { MemoryService } from './memory/memoryService.js';

// Telemetry
import { CortexTelemetry } from './infrastructure/telemetry.js';

// Simulation
import { SimulationEngine } from './simulation/index.js';

// SSE Event Bus
import { CortexEventBus } from './runtime/CortexEventBus.js';

// Digest Scheduler
import { DigestScheduler } from './jobs/digestScheduler.js';

// Strategy — Goal Evolution Engine
import { StrategyOrchestrator } from './strategy/StrategyOrchestrator.js';

// Intelligence Layer — domain-specific reasoning
import { CmsAutomationBridge } from './intelligence/CmsAutomationBridge.js';
import { LicensingAdvisor } from './intelligence/LicensingAdvisor.js';
import { RevenueAnalytics } from './intelligence/RevenueAnalytics.js';
import { ProactiveInsightEngine } from './intelligence/ProactiveInsightEngine.js';

// Kernel — capability-based module boundary
import { CortexKernel } from './kernel/CortexKernel.js';
import { registerAgentExecutors } from './kernel/agentAdapters.js';
import { registerModuleCapabilities } from './kernel/moduleRegistrar.js';

declare module 'fastify' {
  interface FastifyInstance {
    cortex: CortexOrchestrator;
    cortexRepo: CortexRepo;
    cortexModeService: ModeService;
    cortexActionRouter: ActionRouter;
    cortexPolicyEngine: PolicyEngine;
    cortexReceiptService: ReceiptService;
    cortexShortcutsRunner: ShortcutsRunner;
    cortexGmailTokenService: GmailTokenService | null;
    cortexGmailClient: GmailClient;
    cortexOrchestrator: CortexOrchestrator;
    cortexGmailAdapter: GmailAdapter;
    cortexDraftComposer: DraftComposer;
    cortexSTTService: STTService;
    cortexWakeWordDaemon: WakeWordDaemon;
    cortexNarrator: JccService;
    cortexGovernance: GovernanceService;
    cortexToolService: CortexToolService;
    // Phase II — Operational Intelligence
    cortexIdentityGraph: IdentityGraph;
    cortexMemoryEngine: CortexMemoryEngine;
    cortexAuthenticityEngine: AuthenticityEngine;
    cortexMarketIntelligence: MarketIntelligence;
    cortexPerceptionOrchestrator: PerceptionOrchestrator;
    cortexCommunicationLayer: CommunicationLayer;
    cortexIntakeOrchestrator: IntakeOrchestrator;
    // Layer 5 — Decision Intelligence
    cortexIntentRouter: IntentRouter;
    cortexTaskPlanner: TaskPlanner;
    cortexReasoningEngine: ReasoningEngine;
    cortexExecutionController: ExecutionController;
    cortexEvidenceGuardian: EvidenceGuardian;
    cortexMonitoringAgent: MonitoringAgent;
    cortexEngine: CortexEngine;
    cortexWorkflowEngine: WorkflowEngine;
    cortexGoalManager: GoalManager;
    cortexGoalScheduler: GoalScheduler;
    cortexGoalEvaluator: GoalEvaluator;
    cortexKnowledgeEngine: KnowledgeEngine;
    cortexTelemetry: CortexTelemetry;
    cortexSimulation: SimulationEngine;
    cortexKernel: CortexKernel;
    cortexGoalTaskGenerator: GoalTaskGenerator;
    cortexStrategicPlanner: StrategicPlanner;
    cortexLearningEngine: AdaptiveLearningEngine;
    cortexEventBus: CortexEventBus;
    cortexStrategyOrchestrator: StrategyOrchestrator;
    cortexCmsAutomation: CmsAutomationBridge;
    cortexLicensingAdvisor: LicensingAdvisor;
    cortexRevenueAnalytics: RevenueAnalytics;
  }
}

function buildCortexSubsystem(db: Database, logger: FastifyBaseLogger): {
  repo: CortexRepo;
  modeService: ModeService;
  actionRouter: ActionRouter;
  policyEngine: PolicyEngine;
  receiptService: ReceiptService;
  shortcutsRunner: ShortcutsRunner;
  gmailTokenService: GmailTokenService | null;
  gmailClient: GmailClient;
  gmailAdapter: GmailAdapter;
  draftComposer: DraftComposer;
  sttService: STTService;
  wakeWordDaemon: WakeWordDaemon;
  orchestrator: CortexOrchestrator;
  jccService: JccService;
  governanceService: GovernanceService;
  toolService: CortexToolService;
  identityGraph: IdentityGraph;
  memoryEngine: CortexMemoryEngine;
  authenticityEngine: AuthenticityEngine;
  marketIntelligence: MarketIntelligence;
  perceptionOrchestrator: PerceptionOrchestrator;
  communicationLayer: CommunicationLayer;
  intakeOrchestrator: IntakeOrchestrator;
  // Layer 5
  intentRouter: IntentRouter;
  taskPlanner: TaskPlanner;
  reasoningEngine: ReasoningEngine;
  executionController: ExecutionController;
  evidenceGuardian: EvidenceGuardian;
  monitoringAgent: MonitoringAgent;
  cortexEngine: CortexEngine;
  workflowEngine: WorkflowEngine;
  goalManager: GoalManager;
  goalScheduler: GoalScheduler;
  goalEvaluator: GoalEvaluator;
  knowledgeEngine: KnowledgeEngine;
  telemetry: CortexTelemetry;
  simulationEngine: SimulationEngine;
  kernel: CortexKernel;
  goalTaskGenerator: GoalTaskGenerator;
  strategicPlanner: StrategicPlanner;
  learningEngine: AdaptiveLearningEngine;
  cortexEventBus: CortexEventBus;
  digestScheduler: DigestScheduler;
  strategyOrchestrator: StrategyOrchestrator;
  proactiveInsightEngine: ProactiveInsightEngine;
  cmsAutomation: CmsAutomationBridge;
  licensingAdvisor: LicensingAdvisor;
  revenueAnalytics: RevenueAnalytics;
} {
  const repo = new CortexRepo(db, logger);
  const modeService = new ModeService(repo);
  const actionRouter = new ActionRouter();
  const policyEngine = new PolicyEngine();
  const receiptService = new ReceiptService(repo);

  const shortcutsRunner = new ShortcutsRunner(logger);
  const gmailOauthEnabled = process.env.GMAIL_OAUTH_ENABLED === 'true';
  const gmailTokenService = gmailOauthEnabled
    ? new GmailTokenService({
        clientId: process.env.GMAIL_OAUTH_CLIENT_ID || '',
        clientSecret: process.env.GMAIL_OAUTH_CLIENT_SECRET || '',
        tokenPath: process.env.GMAIL_OAUTH_TOKEN_PATH || '',
      })
    : null;
  const gmailClient = gmailOauthEnabled
    ? new GmailClient(
        { userId: 'me', enabled: true },
        gmailTokenService ?? undefined,
        logger,
      )
    : new GmailClient(
        { userId: 'me', enabled: false },
        undefined,
        logger,
      );
  const gmailAdapter = new GmailAdapter(gmailClient, logger);
  const mailAdapter = new MailAdapter(shortcutsRunner, logger);
  const draftComposer = new DraftComposer();
  const sttService = new STTService({ engine: 'whisper_local' });

  const llmService = new LLMService(logger);
  const configuredRecordSeconds = Number(process.env.CORTEX_WAKE_RECORD_SECONDS || 10);
  let orchestratorRef: CortexOrchestrator | null = null;
  const wakeWordDaemon = new WakeWordDaemon(
    {
      wakeWord: process.env.CORTEX_WAKE_WORD || 'Cortex',
      recordSeconds: Number.isFinite(configuredRecordSeconds)
        ? Math.max(1, Math.min(Math.floor(configuredRecordSeconds), 30))
        : 10,
      recordPath: process.env.CORTEX_WAKE_RECORD_PATH || '/tmp/cortex_cmd.wav',
      engine: (process.env.CORTEX_WAKE_ENGINE as 'manual' | 'openwakeword' | 'porcupine' | undefined) ?? 'manual',
    },
    sttService,
    async ({ transcript }) => {
      if (!orchestratorRef) return;
      await orchestratorRef.ingestWakeTranscript(transcript);
    },
    logger,
  );

  // Wake-word daemon is intentionally disabled by default until explicitly enabled.
  if (repo.getPreference<boolean>('wake_word_enabled', false)) {
    wakeWordDaemon.start();
  }

  const efosAdapter = new EfosActionAdapter(db, logger);
  const regimeService = new RegimeService(db);
  const checkpointService = new CheckpointService(db);

  const orchestrator = new CortexOrchestrator(
    repo,
    modeService,
    actionRouter,
    policyEngine,
    receiptService,
    gmailAdapter,
    mailAdapter,
    shortcutsRunner,
    llmService,
    wakeWordDaemon,
    draftComposer,
    logger,
    regimeService,
    checkpointService,
    efosAdapter,
  );
  orchestratorRef = orchestrator;

  const jccService = new JccService(repo);
  const governanceService = new GovernanceService(db);
  const toolService = new CortexToolService({ db, log: logger });

  // Phase II — Operational Intelligence
  const identityGraph = new IdentityGraph(db);
  const memoryEngine = new CortexMemoryEngine(db);
  const authenticityEngine = new AuthenticityEngine(db);
  const marketIntelligence = new MarketIntelligence(db);

  const openaiApiKey = process.env.OPENAI_API_KEY || '';
  const visionService = new VisionAnalysisService(db, openaiApiKey, logger);
  const embeddingService = new EmbeddingGenerationService(db, logger);
  const qualityScoring = new QualityScoringService(db, logger);
  const perceptionOrchestrator = new PerceptionOrchestrator(db, visionService, embeddingService, qualityScoring);

  // Semantic Memory — vector-based recall for natural language queries
  const semanticMemory = new SemanticMemory(db, logger, {
    apiKey: openaiApiKey || undefined,
    enabled: process.env.ENABLE_SEMANTIC_MEMORY === 'true',
  });
  memoryEngine.setSemanticMemory(semanticMemory);

  const communicationLayer = new CommunicationLayer(memoryEngine);

  const trustLayer = buildDataTrustLayer(db);
  const intakeOrchestrator = new IntakeOrchestrator(
    db, perceptionOrchestrator, authenticityEngine, identityGraph,
    memoryEngine, trustLayer.pipeline, governanceService,
  );

  // Layer 5 — Decision Intelligence
  const intentRouter = new IntentRouter(governanceService.registry);
  const taskPlanner = new TaskPlanner(governanceService.pdp, governanceService.registry);
  const reasoningEngine = new ReasoningEngine(db, memoryEngine, governanceService.pdp);
  const executionController = new ExecutionController(db, reasoningEngine, governanceService.audit, logger);
  const evidenceGuardian = new EvidenceGuardian(db, governanceService.audit, logger);
  const monitoringAgent = new MonitoringAgent(db, reasoningEngine, undefined, logger);

  // Runtime Engine — bridges EventBus → brain → agents
  const decisionLogger = new DecisionLogger(db);
  const fraudAgent = new FraudAgent(db, logger);
  const verificationAgent = new VerificationAgent(db, logger);
  const licensingAgent = new LicensingAgent(db, logger);
  // Workflow Engine — multi-stage pipeline execution
  registerWorkflows();
  const wfEngine = new WorkflowEngine({ logger });

  // Goal Management — persistent goal lifecycle + priority scheduling
  const goalManager = new GoalManager(db, taskPlanner, executionController, logger);
  const goalScheduler = new GoalScheduler(goalManager);
  const memoryServiceInstance = new MemoryService();

  // Goal Evaluator — periodic intelligence: stall detection, proactive workflows
  const goalEvaluator = new GoalEvaluator(goalManager, goalScheduler, {
    memoryService: memoryServiceInstance,
    memoryEngine,
    logger,
  });

  // Goal Task Generator — bridges active goals to concrete work tasks
  const goalTaskGenerator = new GoalTaskGenerator(db, goalManager, { logger });

  // Knowledge Engine — unified retrieval across graph, memory, and events
  const knowledgeEngine = new KnowledgeEngine(db, identityGraph, memoryEngine, memoryServiceInstance);

  // LLM Client — chat completion interface for cognitive responses
  const llmClient = new LLMClient(logger, {
    apiKey: openaiApiKey || undefined,
    enabled: process.env.ENABLE_CORTEX_LLM === 'true',
  }, db);

  // Command Registry — safe operation catalog
  const commandRegistry = new CommandRegistry();
  registerBuiltinCommands(commandRegistry);

  // Intelligence Layer — domain-specific reasoning modules (early init for ConversationAgent)
  const cmsAutomation = new CmsAutomationBridge(db);
  const licensingAdvisor = new LicensingAdvisor(db);
  const revenueAnalytics = new RevenueAnalytics(db);

  // User-facing agents — ConversationAgent and CommandAgent (depend on knowledgeEngine + intelligence)
  const conversationAgent = new ConversationAgent(db, logger, memoryEngine, knowledgeEngine, llmClient, {
    cmsAutomation,
    licensingAdvisor,
    revenueAnalytics,
  });
  const commandAgent = new CommandAgent(db, logger, commandRegistry);

  // Graph-Memory Bridge — converts agent observations into durable graph edges + long-term memories
  const graphMemoryBridge = new GraphMemoryBridge({ db, identityGraph, memoryEngine, logger });

  // Telemetry — pipeline-level performance instrumentation
  const telemetry = new CortexTelemetry(db);

  // Simulation — dry-run event processing for what-if analysis
  const simulationEngine = new SimulationEngine(intentRouter, reasoningEngine, taskPlanner);

  // Kernel — capability-based module boundary
  const kernel = new CortexKernel({
    db,
    governance: governanceService,
    memoryEngine,
    telemetry,
    knowledgeEngine,
    goalManager,
    logger,
  });
  registerAgentExecutors(kernel, {
    fraud: fraudAgent,
    verification: verificationAgent,
    licensing: licensingAgent,
  });

  // Register module capabilities on the kernel
  registerModuleCapabilities(kernel.capabilities, {
    memoryEngine,
    memoryService: memoryServiceInstance,
    knowledgeEngine,
    workflowEngine: wfEngine,
    goalManager,
    goalEvaluator,
    simulationEngine,
    communicationLayer,
    identityGraph,
    authenticityEngine,
    marketIntelligence,
    perceptionOrchestrator,
    intakeOrchestrator,
  });

  // SSE Event Bus — real-time event streaming to dashboard clients
  const cortexEventBus = new CortexEventBus();

  // Adaptive Learning Engine — moved before CortexEngine so it can be injected
  const learningEngine = new AdaptiveLearningEngine(db, logger);

  const cortexEngine = new CortexEngine({
    intentRouter,
    taskPlanner,
    reasoningEngine,
    executionController,
    memoryEngine,
    decisionLogger,
    agents: { fraud: fraudAgent, verification: verificationAgent, licensing: licensingAgent, conversation: conversationAgent, command: commandAgent },
    logger,
    workflowEngine: wfEngine,
    goalManager,
    goalScheduler,
    goalEvaluator,
    telemetry,
    kernel,
    goalTaskGenerator,
    graphMemoryBridge,
    cortexEventBus,
    learningEngine,
  });

  // Strategic Planner — multi-strategy evaluation + scoring before execution
  const strategicPlanner = new StrategicPlanner({
    taskPlanner,
    simulationEngine,
    memoryEngine,
    learningEngine,
    logger,
  });

  // Multi-Agent Orchestrator — parallel task dispatch across agent pool
  const multiAgentOrch = new MultiAgentOrchestrator({
    dispatchAgent: (intent, traceId) => cortexEngine.dispatchAgentPublic(intent, traceId),
    logger,
  });
  // Register agent types with their concurrency limits
  multiAgentOrch.registerAgent('fraud', ['security_event'], 3);
  multiAgentOrch.registerAgent('verification', ['asset_verification'], 3);
  multiAgentOrch.registerAgent('licensing', ['licensing_operation'], 2);
  multiAgentOrch.registerAgent('conversation', ['user_request', 'market_analysis'], 3);
  multiAgentOrch.registerAgent('command', ['system_operation'], 2);

  // Autonomous Task Engine — multi-step request decomposition + supervised execution
  // Constructed after CortexEngine due to circular dependency on dispatchAgentPublic
  const autonomousEngine = new AutonomousTaskEngine({
    taskPlanner,
    executionController,
    goalManager,
    dispatchAgent: (intent, traceId) => cortexEngine.dispatchAgentPublic(intent, traceId),
    logger,
    strategicPlanner,
    learningEngine,
    orchestrator: multiAgentOrch,
  });
  cortexEngine.setAutonomousEngine(autonomousEngine);

  // Digest Scheduler — daily intelligence summaries
  const digestScheduler = new DigestScheduler(db, { logger, eventBus: cortexEventBus });

  // Proactive Insight Engine — periodic background intelligence
  const proactiveInsightEngine = new ProactiveInsightEngine({
    db,
    eventBus: cortexEventBus,
    licensingAdvisor,
    revenueAnalytics,
    cmsAutomation,
    logger,
  });

  // Strategy Orchestrator — autonomous goal evolution engine
  const strategyOrchestrator = new StrategyOrchestrator(db, goalManager, {
    eventBus: cortexEventBus,
    logger,
  });

  return {
    repo,
    modeService,
    actionRouter,
    policyEngine,
    receiptService,
    shortcutsRunner,
    gmailTokenService,
    gmailClient,
    gmailAdapter,
    draftComposer,
    sttService,
    wakeWordDaemon,
    orchestrator,
    jccService,
    governanceService,
    toolService,
    identityGraph,
    memoryEngine,
    authenticityEngine,
    marketIntelligence,
    perceptionOrchestrator,
    communicationLayer,
    intakeOrchestrator,
    intentRouter,
    taskPlanner,
    reasoningEngine,
    executionController,
    evidenceGuardian,
    monitoringAgent,
    cortexEngine,
    workflowEngine: wfEngine,
    goalManager,
    goalScheduler,
    goalEvaluator,
    knowledgeEngine,
    telemetry,
    simulationEngine,
    kernel,
    goalTaskGenerator,
    strategicPlanner,
    learningEngine,
    cortexEventBus,
    digestScheduler,
    strategyOrchestrator,
    proactiveInsightEngine,
    cmsAutomation,
    licensingAdvisor,
    revenueAnalytics,
  };
}

export function buildCortexOrchestrator(db: Database, logger: FastifyBaseLogger): CortexOrchestrator {
  return buildCortexSubsystem(db, logger).orchestrator;
}

// brain exports (Layer 5 — Decision Intelligence)
export * from './brain/intentRouter.js';
export * from './brain/taskPlanner.js';
export * from './brain/reasoningEngine.js';
export * from './brain/executionController.js';
export * from './brain/evidenceGuardian.js';
export * from './brain/monitoringAgent.js';

// memory/knowledge exports
export * from './memory/memoryEngine.js';
export * from './memory/memoryTypes.js';
export * from './memory/memoryStore.js';
export * from './memory/memoryService.js';
export * from './knowledge/knowledgeEngine.js';
export * from './memory/semanticMemory.js';
export * from './knowledge/GraphMemoryBridge.js';

// tools - re-exported for convenience
export * from './tools/cmsScanner.js';
export * from './tools/fingerprintGenerator.js';
export * from './tools/certificateGenerator.js';
export * from './tools/ledgerAnchor.js';
export * from './tools/licenseManager.js';

// runtime
export * from './runtime/index.js';
export * from './runtime/CortexEventBus.js';

// workflows
export * from './workflows/workflowTypes.js';
export * from './workflows/workflowRegistry.js';
export * from './workflows/workflowEngine.js';
export * from './workflows/registerWorkflows.js';

// goals
export * from './goals/index.js';

// agents
export * from './agents/index.js';
export * from './agents/verificationAgent.js';
export * from './agents/licensingAgent.js';
export * from './agents/fraudAgent.js';
export * from './agents/conversationAgent.js';
export * from './agents/commandAgent.js';
export * from './adapters/llm/LLMClient.js';
export * from './commands/CommandRegistry.js';
export * from './runtime/SessionManager.js';
export * from './runtime/AutonomousTaskEngine.js';
export * from './planning/StrategicPlanner.js';
export * from './learning/AdaptiveLearningEngine.js';
export * from './orchestration/MultiAgentOrchestrator.js';

// infrastructure
export * from './infrastructure/eventBus.js';
export * from './infrastructure/decisionLogger.js';
export * from './infrastructure/telemetry.js';

// strategy
export * from './strategy/index.js';

// simulation
export * from './simulation/index.js';

// intelligence
export * from './intelligence/index.js';

// kernel
export * from './kernel/index.js';

// Phase II — Operational Intelligence core
export * from './core/IdentityGraph.js';
export * from './core/MemoryEngine.js';
export * from './core/AuthenticityEngine.js';
export * from './core/MarketIntelligence.js';
export * from './core/PerceptionOrchestrator.js';
export * from './core/CommunicationLayer.js';
export * from './core/IntakeOrchestrator.js';

const cortexPlugin: FastifyPluginAsync = async (fastify) => {
  if (!(fastify as any).cortexOrchestrator) {
    const subsystem = buildCortexSubsystem((fastify as any).db, fastify.log);
    fastify.decorate('cortexRepo', subsystem.repo);
    fastify.decorate('cortexModeService', subsystem.modeService);
    fastify.decorate('cortexActionRouter', subsystem.actionRouter);
    fastify.decorate('cortexPolicyEngine', subsystem.policyEngine);
    fastify.decorate('cortexReceiptService', subsystem.receiptService);
    fastify.decorate('cortexShortcutsRunner', subsystem.shortcutsRunner);
    fastify.decorate('cortexGmailTokenService', subsystem.gmailTokenService);
    fastify.decorate('cortexGmailClient', subsystem.gmailClient);
    fastify.decorate('cortexGmailAdapter', subsystem.gmailAdapter);
    fastify.decorate('cortexDraftComposer', subsystem.draftComposer);
    fastify.decorate('cortexSTTService', subsystem.sttService);
    fastify.decorate('cortexWakeWordDaemon', subsystem.wakeWordDaemon);
    fastify.decorate('cortex', subsystem.orchestrator);
    fastify.decorate('cortexOrchestrator', subsystem.orchestrator);
    fastify.decorate('cortexNarrator', subsystem.jccService);
    fastify.decorate('cortexGovernance', subsystem.governanceService);
    fastify.decorate('cortexToolService', subsystem.toolService);
    // Phase II — Operational Intelligence
    fastify.decorate('cortexIdentityGraph', subsystem.identityGraph);
    fastify.decorate('cortexMemoryEngine', subsystem.memoryEngine);
    fastify.decorate('cortexAuthenticityEngine', subsystem.authenticityEngine);
    fastify.decorate('cortexMarketIntelligence', subsystem.marketIntelligence);
    fastify.decorate('cortexPerceptionOrchestrator', subsystem.perceptionOrchestrator);
    fastify.decorate('cortexCommunicationLayer', subsystem.communicationLayer);
    fastify.decorate('cortexIntakeOrchestrator', subsystem.intakeOrchestrator);
    // Layer 5 — Decision Intelligence
    fastify.decorate('cortexIntentRouter', subsystem.intentRouter);
    fastify.decorate('cortexTaskPlanner', subsystem.taskPlanner);
    fastify.decorate('cortexReasoningEngine', subsystem.reasoningEngine);
    fastify.decorate('cortexExecutionController', subsystem.executionController);
    fastify.decorate('cortexEvidenceGuardian', subsystem.evidenceGuardian);
    fastify.decorate('cortexMonitoringAgent', subsystem.monitoringAgent);
    fastify.decorate('cortexEngine', subsystem.cortexEngine);
    fastify.decorate('cortexWorkflowEngine', subsystem.workflowEngine);
    fastify.decorate('cortexGoalManager', subsystem.goalManager);
    fastify.decorate('cortexGoalScheduler', subsystem.goalScheduler);
    fastify.decorate('cortexGoalEvaluator', subsystem.goalEvaluator);
    fastify.decorate('cortexKnowledgeEngine', subsystem.knowledgeEngine);
    fastify.decorate('cortexTelemetry', subsystem.telemetry);
    fastify.decorate('cortexSimulation', subsystem.simulationEngine);
    fastify.decorate('cortexKernel', subsystem.kernel);
    fastify.decorate('cortexGoalTaskGenerator', subsystem.goalTaskGenerator);
    fastify.decorate('cortexStrategicPlanner', subsystem.strategicPlanner);
    fastify.decorate('cortexLearningEngine', subsystem.learningEngine);
    fastify.decorate('cortexEventBus', subsystem.cortexEventBus);
    fastify.decorate('cortexStrategyOrchestrator', subsystem.strategyOrchestrator);
    fastify.decorate('cortexCmsAutomation', subsystem.cmsAutomation);
    fastify.decorate('cortexLicensingAdvisor', subsystem.licensingAdvisor);
    fastify.decorate('cortexRevenueAnalytics', subsystem.revenueAnalytics);

    // Seed the continuous asset integrity goal if none exists
    try {
      const existing = subsystem.goalManager
        .getByStatus('in_progress', 'pending', 'scheduled')
        .find((g) => {
          try {
            const ctx = JSON.parse(g.context_json || '{}');
            return ctx.type === 'verify_new_assets';
          } catch { return false; }
        });
      if (!existing) {
        const goal = seedGoal(subsystem.goalManager);
        subsystem.goalManager.start(goal.goal_id);
        fastify.log.info(
          { goal_id: goal.goal_id },
          'Seeded continuous asset integrity verification goal',
        );
      }
      // Seed fraud cluster detection goal
      const existingFraud = subsystem.goalManager
        .getByStatus('in_progress', 'pending', 'scheduled')
        .find((g) => {
          try { return JSON.parse(g.context_json || '{}').type === 'detect_fraud_clusters'; } catch { return false; }
        });
      if (!existingFraud) {
        const fraudGoal = seedFraudClusterGoal(subsystem.goalManager);
        subsystem.goalManager.start(fraudGoal.goal_id);
        fastify.log.info({ goal_id: fraudGoal.goal_id }, 'Seeded fraud cluster detection goal');
      }

      // Seed dataset packaging goal
      const existingDataset = subsystem.goalManager
        .getByStatus('in_progress', 'pending', 'scheduled')
        .find((g) => {
          try { return JSON.parse(g.context_json || '{}').type === 'package_datasets'; } catch { return false; }
        });
      if (!existingDataset) {
        const dsGoal = seedDatasetPackagingGoal(subsystem.goalManager);
        subsystem.goalManager.start(dsGoal.goal_id);
        fastify.log.info({ goal_id: dsGoal.goal_id }, 'Seeded dataset packaging goal');
      }
    } catch (err: unknown) {
      fastify.log.warn(
        { error: (err as Error).message },
        'Failed to seed goals — non-critical',
      );
    }

    // Start CortexEngine — connect to core EventBus if available
    if ((fastify as any).eventBus) {
      const eventBus = (fastify as any).eventBus;
      subsystem.cortexEngine.start(eventBus);
      fastify.addHook('onClose', () => subsystem.cortexEngine.stop());
    }

    // Start digest scheduler (daily 6 AM)
    subsystem.digestScheduler.start();
    fastify.addHook('onClose', () => subsystem.digestScheduler.stop());

    // Start strategy orchestrator (every 6 hours)
    subsystem.strategyOrchestrator.start();
    fastify.addHook('onClose', () => subsystem.strategyOrchestrator.stop());

    // Start proactive insight engine (every 30 minutes)
    subsystem.proactiveInsightEngine.start();
    fastify.addHook('onClose', () => subsystem.proactiveInsightEngine.stop());
  }

  await fastify.register(cortexRoutes);
  await fastify.register(cortexEmailRoutes);
  await fastify.register(cortexGmailOauthRoutes);
  await fastify.register(cortexWakeRoutes);
  await fastify.register(cortexEfosRoutes);
  await fastify.register(cortexPoqRoutes);
  await fastify.register(cortexJccRoutes);
  await fastify.register(cortexGovernanceRoutes);
  await fastify.register(cortexToolRoutes);
  await fastify.register(cortexCoreRoutes);
  await fastify.register(cortexChatRoutes);
  await fastify.register(cortexTaskRoutes);
  await fastify.register(cortexEventsRoutes);
  await fastify.register(cortexGoalRoutes);
  await fastify.register(cortexRuntimeRoutes);
};

export default cortexPlugin;
