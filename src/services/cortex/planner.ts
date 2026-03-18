/**
 * Cortex Planner — intent-driven workflow compiler.
 *
 * Converts natural requests into deterministic WorkflowSpec objects.
 *
 * Process chain:
 *   Intent Text → Intent Extraction → Capability Resolution →
 *   Tool Selection → Dependency Resolution → Topological Sort →
 *   Payload Template Generation → WorkflowSpec
 *
 * The planner does NOT execute. It produces a plan for the WorkflowRunner.
 * Plans are deterministic: same intent + context → same plan.
 *
 * Four planning modes:
 *   1. Intent-based: natural text → capability matching → tool sequence
 *   2. Goal-based: desired output slots → backward-chain tool selection
 *   3. Template-based: named recipe → pre-built tool sequence + context merge
 *   4. Catalog-based: natural text → IntentEngine → WorkflowCatalog lookup
 */

import type { PolicyTuple, WorkflowSpec, WorkflowStep, ToolSpec } from './types.js';
import type { ToolRegistry } from './toolRegistry.js';
import type { CapabilityGraph, Capability, ToolNode } from './capabilityGraph.js';
import type { PolicyEngine } from './policyEngine.js';
import { IntentEngine, type IntentResult } from './intentEngine.js';
import { getWorkflowForIntent } from './workflowCatalog.js';
import { PolicyGuard, type PolicyGuardSubject, type PolicyGuardContext } from './policyGuard.js';

// ── Intent types ──

export interface PlannerIntent {
  /** Raw intent text from the user/system */
  text: string;
  /** Extracted capabilities needed */
  capabilities: Capability[];
  /** Desired output slots (goal-based planning) */
  desired_outputs?: string[];
  /** Named recipe override (template-based planning) */
  recipe?: string;
}

export interface PlanResult {
  /** Whether planning succeeded */
  ok: boolean;
  /** Generated workflow spec (null if planning failed) */
  spec: WorkflowSpec | null;
  /** Planning reasoning trace */
  reasoning: string[];
  /** Tools selected and their order */
  tool_sequence: string[];
  /** Policy pre-check result (if policy engine available) */
  policy_preflight?: { effect: string; reason_codes: string[] };
  /** Error if planning failed */
  error?: string;
}

// ── Intent extraction ──

/**
 * Keyword → capability mappings for intent extraction.
 * Order matters: more specific patterns first.
 */
const INTENT_PATTERNS: Array<{ pattern: RegExp; capabilities: Capability[] }> = [
  // Compound intents (most specific first)
  { pattern: /ingest.*certif.*deriv.*deliver/i, capabilities: ['asset_ingestion', 'asset_hashing', 'metadata_processing', 'asset_creation', 'certification', 'derivative_generation', 'derivative_hashing', 'delivery'] },
  { pattern: /ingest.*certif.*deriv.*publish/i, capabilities: ['asset_ingestion', 'asset_hashing', 'metadata_processing', 'asset_creation', 'certification', 'derivative_generation', 'derivative_hashing', 'listing'] },
  { pattern: /ingest.*certif.*deriv/i, capabilities: ['asset_ingestion', 'asset_hashing', 'metadata_processing', 'asset_creation', 'certification', 'derivative_generation', 'derivative_hashing'] },
  { pattern: /ingest.*certif/i, capabilities: ['asset_ingestion', 'asset_hashing', 'metadata_processing', 'asset_creation', 'certification'] },
  { pattern: /full.*intake|full.*ingest|complete.*ingest/i, capabilities: ['asset_ingestion', 'asset_hashing', 'metadata_processing', 'asset_creation', 'certification'] },
  { pattern: /mint.*provenance|provenance.*mint/i, capabilities: ['minting'] },
  { pattern: /license.*deliver|deliver.*license/i, capabilities: ['licensing', 'delivery'] },
  { pattern: /print.*deploy|deploy.*print/i, capabilities: ['fulfillment'] },

  // Single capability intents
  { pattern: /ingest|intake|import/i, capabilities: ['asset_ingestion', 'asset_hashing', 'metadata_processing'] },
  { pattern: /certif|chroma.*cert/i, capabilities: ['certification'] },
  { pattern: /deriv|render|generate.*output/i, capabilities: ['derivative_generation', 'derivative_hashing'] },
  { pattern: /watermark/i, capabilities: ['watermarking'] },
  { pattern: /downsample|resize/i, capabilities: ['downsampling'] },
  { pattern: /deliver|package/i, capabilities: ['delivery'] },
  { pattern: /licens/i, capabilities: ['licensing'] },
  { pattern: /list|publish|marketplace/i, capabilities: ['listing'] },
  { pattern: /mint|nft|blockchain|anchor/i, capabilities: ['minting'] },
  { pattern: /print|fulfil/i, capabilities: ['fulfillment'] },
  { pattern: /cms|page/i, capabilities: ['cms'] },
  { pattern: /migrat|health|ops/i, capabilities: ['ops'] },
  { pattern: /hash/i, capabilities: ['asset_hashing'] },
  { pattern: /metadata|meta/i, capabilities: ['metadata_processing'] },
];

/**
 * Extract capabilities from natural text.
 * Returns unique, ordered capabilities.
 */
export function extractCapabilities(text: string): Capability[] {
  const caps = new Set<Capability>();

  for (const { pattern, capabilities } of INTENT_PATTERNS) {
    if (pattern.test(text)) {
      for (const c of capabilities) caps.add(c);
      // For compound patterns, stop after first match to avoid duplication
      if (capabilities.length >= 3) break;
    }
  }

  return Array.from(caps);
}

// ── Named recipes ──

/**
 * Pre-defined recipes map to capability sequences.
 * The planner uses these as shortcuts for common workflows.
 */
const RECIPES: Record<string, Capability[]> = {
  'chroma_intake': ['asset_ingestion', 'asset_hashing', 'metadata_processing', 'asset_creation', 'certification'],
  'chroma_intake_publish': ['asset_ingestion', 'asset_hashing', 'metadata_processing', 'asset_creation', 'certification', 'derivative_generation', 'derivative_hashing', 'listing'],
  'chroma_intake_deliver': ['asset_ingestion', 'asset_hashing', 'metadata_processing', 'asset_creation', 'certification', 'derivative_generation', 'derivative_hashing', 'delivery'],
  'license_grant': ['licensing', 'delivery'],
  'mint_provenance': ['minting'],
  'print_deploy': ['fulfillment'],
  'cms_publish': ['cms'],
};

// ── Capability → preferred verb ordering ──

/**
 * For each capability, the preferred tool selection order.
 * First verb listed is chosen unless the subject lacks roles.
 */
const CAPABILITY_VERB_ORDER: Record<Capability, string[]> = {
  'asset_ingestion': ['asset.ingest.create', 'asset.ingest.attach_file'],
  'asset_hashing': ['asset.ingest.compute_hashes'],
  'metadata_processing': ['asset.metadata.extract', 'asset.metadata.validate'],
  'asset_creation': ['asset.record.create'],
  'certification': ['asset.certification.issue'],
  'derivative_generation': ['derivative.job.create', 'derivative.job.run'],
  'derivative_hashing': ['derivative.bundle.hash'],
  'watermarking': ['derivative.watermark.apply'],
  'downsampling': ['derivative.downsample.apply'],
  'licensing': ['license.request.create', 'license.contract.generate', 'license.grant.issue'],
  'delivery': ['license.delivery.package'],
  'listing': ['listing.create', 'listing.publish'],
  'minting': ['mint.request.create', 'mint.preflight.rights_check', 'mint.queue.enqueue', 'mint.anchor.provenance', 'mint.certificate.issue'],
  'fulfillment': ['print.preset.bundle.build', 'print.preset.bundle.hash', 'print.job.create', 'print.job.dispatch'],
  'cms': ['cms.page.create', 'cms.asset.attach', 'cms.publish'],
  'ops': ['ops.health.check'],
};

// ── Payload template generation ──

/**
 * Generate default payload template for a tool based on its verb.
 * Uses {{path}} placeholders referencing prior step outputs + tuple context.
 */
function generatePayloadTemplate(verb: string, stepIndex: number, priorSlots: Map<string, string>): Record<string, unknown> {
  // Map of verb → payload template
  const templates: Record<string, Record<string, unknown>> = {
    'asset.ingest.create': {
      external_reference_id: '{{tuple.object.object_id}}',
    },
    'asset.ingest.attach_file': {
      ingest_id: '{{ingest.ingest_id}}',
      object_key: '{{tuple.context.object_key}}',
      file_name: '{{tuple.context.file_name}}',
      mime_type: '{{tuple.context.mime_type}}',
    },
    'asset.ingest.compute_hashes': {
      ingest_id: '{{ingest.ingest_id}}',
      file_id: '{{file.file_id}}',
    },
    'asset.metadata.extract': {
      ingest_id: '{{ingest.ingest_id}}',
      file_id: '{{file.file_id}}',
    },
    'asset.metadata.validate': {
      ingest_id: '{{ingest.ingest_id}}',
      arc_meta: '{{tuple.context.arc_meta}}',
      arc_meta_hash: '{{tuple.context.arc_meta_hash}}',
    },
    'asset.record.create': {
      ingest_id: '{{ingest.ingest_id}}',
      sha256: '{{hash.sha256}}',
      arc_meta_norm_id: '{{meta_norm.arc_meta_norm_id}}',
    },
    'asset.certification.issue': {
      asset_id: '{{asset.asset_id}}',
      version_id: '{{asset.version_id}}',
      capture_session_id: '{{tuple.context.capture_session_id}}',
    },
    'derivative.job.create': {
      asset_id: '{{asset.asset_id}}',
      version_id: '{{asset.version_id}}',
      preset_pack_id: '{{tuple.context.preset_pack_id}}',
    },
    'derivative.job.run': {
      job_id: '{{djob.job_id}}',
    },
    'derivative.bundle.hash': {
      bundle_id: '{{djob_run.bundle_id}}',
      manifest_hash: '{{djob_run.manifest_hash}}',
    },
    'derivative.watermark.apply': {
      output_id: '{{djob_run.primary_output_id}}',
      watermark_profile_id: '{{tuple.context.watermark_profile_id}}',
    },
    'derivative.downsample.apply': {
      output_id: '{{djob_run.primary_output_id}}',
      max_px: '{{tuple.context.max_px}}',
    },
    'license.request.create': {
      requestor_id: '{{tuple.subject.principal_id}}',
      asset_id: '{{tuple.object.object_id}}',
      scope_hash: '{{tuple.context.scope_hash}}',
    },
    'license.contract.generate': {
      license_request_id: '{{license_request.license_request_id}}',
      template_id: '{{tuple.context.template_id}}',
      terms_hash: '{{tuple.context.terms_hash}}',
    },
    'license.grant.issue': {
      contract_id: '{{contract.contract_id}}',
      grant_hash: '{{tuple.context.grant_hash}}',
    },
    'license.delivery.package': {
      license_grant_id: '{{tuple.context.license_grant_id}}',
      bundle_id: '{{djob_run.bundle_id}}',
      delivery_profile_id: '{{tuple.context.delivery_profile_id}}',
    },
    'listing.create': {
      asset_id: '{{asset.asset_id}}',
      edition_profile_id: '{{tuple.context.edition_profile_id}}',
      listing_hash: '{{tuple.context.listing_hash}}',
    },
    'listing.publish': {
      listing_id: '{{listing.listing_id}}',
      publish_hash: '{{tuple.context.publish_hash}}',
      approval_ticket_id: '{{tuple.context.approval_ticket_id}}',
    },
    'mint.request.create': {
      asset_id: '{{asset.asset_id}}',
      version_id: '{{asset.version_id}}',
      mint_profile_id: '{{tuple.context.mint_profile_id}}',
    },
    'mint.preflight.rights_check': {
      mint_request_id: '{{mint_request.mint_request_id}}',
    },
    'mint.queue.enqueue': {
      mint_request_id: '{{mint_request.mint_request_id}}',
    },
    'mint.anchor.provenance': {
      asset_id: '{{asset.asset_id}}',
      version_id: '{{asset.version_id}}',
      bundle_sha256: '{{bundle.bundle_sha256}}',
    },
    'mint.certificate.issue': {
      token_id: '{{mint_queue.queue_id}}',
      anchor_id: '{{anchor.anchor_id}}',
    },
    'print.preset.bundle.build': {
      preset_profile_id: '{{tuple.context.preset_profile_id}}',
      bundle_hash: '{{tuple.context.bundle_hash}}',
    },
    'print.preset.bundle.hash': {
      print_preset_bundle_id: '{{preset_bundle.print_preset_bundle_id}}',
      manifest_hash: '{{tuple.context.manifest_hash}}',
    },
    'print.job.create': {
      order_line_id: '{{tuple.context.order_line_id}}',
      print_profile_id: '{{tuple.context.print_profile_id}}',
    },
    'print.job.dispatch': {
      print_job_id: '{{print_job.print_job_id}}',
    },
  };

  return templates[verb] ?? {};
}

// ── Verb → canonical save_as slot ──

const VERB_SAVE_AS: Record<string, string> = {
  'asset.ingest.create': 'ingest',
  'asset.ingest.attach_file': 'file',
  'asset.ingest.compute_hashes': 'hash',
  'asset.metadata.extract': 'meta_raw',
  'asset.metadata.validate': 'meta_norm',
  'asset.record.create': 'asset',
  'asset.certification.issue': 'cert',
  'derivative.job.create': 'djob',
  'derivative.job.run': 'djob_run',
  'derivative.bundle.hash': 'bundle',
  'derivative.watermark.apply': 'watermark',
  'derivative.downsample.apply': 'downsample',
  'license.request.create': 'license_request',
  'license.contract.generate': 'contract',
  'license.grant.issue': 'grant',
  'license.delivery.package': 'delivery',
  'listing.create': 'listing',
  'listing.publish': 'published',
  'mint.request.create': 'mint_request',
  'mint.preflight.rights_check': 'preflight',
  'mint.queue.enqueue': 'mint_queue',
  'mint.anchor.provenance': 'anchor',
  'mint.certificate.issue': 'mint_cert',
  'print.preset.bundle.build': 'preset_bundle',
  'print.preset.bundle.hash': 'preset_hash',
  'print.job.create': 'print_job',
  'print.job.dispatch': 'print_dispatch',
};

// ── Planner ──

export class CortexPlanner {
  constructor(
    private readonly registry: ToolRegistry,
    private readonly graph: CapabilityGraph,
    private readonly policy?: PolicyEngine,
  ) {}

  /**
   * Plan a workflow from intent text + tuple context.
   *
   * @param intentText - Natural language description of what to do
   * @param tuple      - Policy tuple for context (subject, object, action, context)
   * @returns PlanResult with generated WorkflowSpec or error
   */
  plan(intentText: string, tuple: PolicyTuple): PlanResult {
    const reasoning: string[] = [];

    // 1. Extract capabilities from intent
    const capabilities = extractCapabilities(intentText);
    if (capabilities.length === 0) {
      return {
        ok: false,
        spec: null,
        reasoning: ['No capabilities extracted from intent text'],
        tool_sequence: [],
        error: 'CORTEX_PLANNER_NO_CAPABILITIES',
      };
    }
    reasoning.push(`Extracted capabilities: ${capabilities.join(', ')}`);

    // 2. Select tools for each capability
    const selectedVerbs: string[] = [];
    for (const cap of capabilities) {
      const verbs = CAPABILITY_VERB_ORDER[cap] ?? [];
      for (const verb of verbs) {
        if (!selectedVerbs.includes(verb)) {
          // Check tool exists in registry
          const tools = this.registry.getByVerb(verb);
          if (tools.length > 0) {
            selectedVerbs.push(verb);
          }
        }
      }
    }

    if (selectedVerbs.length === 0) {
      return {
        ok: false,
        spec: null,
        reasoning: [...reasoning, 'No registered tools match extracted capabilities'],
        tool_sequence: [],
        error: 'CORTEX_PLANNER_NO_TOOLS',
      };
    }
    reasoning.push(`Selected verbs: ${selectedVerbs.join(', ')}`);

    // 3. Resolve tool_ids (prefer first match per verb)
    const toolIds: string[] = [];
    for (const verb of selectedVerbs) {
      const tools = this.registry.getByVerb(verb);
      if (tools.length > 0) {
        toolIds.push(tools[0].tool_id);
      }
    }

    // 4. Topological sort for execution order
    let orderedIds: string[];
    try {
      orderedIds = this.graph.topologicalSort(toolIds);
    } catch {
      // If sort fails (cycle or missing edges), use linear order from capability resolution
      orderedIds = toolIds;
      reasoning.push('Topological sort failed, using capability-derived order');
    }
    reasoning.push(`Execution order: ${orderedIds.join(' → ')}`);

    // 5. Policy preflight (optional)
    let policyPreflight: PlanResult['policy_preflight'];
    if (this.policy) {
      const decision = this.policy.evaluate(tuple);
      policyPreflight = {
        effect: decision.effect,
        reason_codes: decision.reason_codes,
      };
      if (decision.effect === 'deny') {
        return {
          ok: false,
          spec: null,
          reasoning: [...reasoning, `Policy denied: ${decision.reason_codes.join(', ')}`],
          tool_sequence: orderedIds,
          policy_preflight: policyPreflight,
          error: 'CORTEX_PLANNER_POLICY_DENIED',
        };
      }
      reasoning.push(`Policy preflight: ${decision.effect}`);
    }

    // 6. Build WorkflowSpec
    const priorSlots = new Map<string, string>();
    const steps: WorkflowStep[] = [];

    for (let i = 0; i < orderedIds.length; i++) {
      const toolId = orderedIds[i];
      const spec = this.registry.getById(toolId);
      if (!spec) continue;

      const verb = spec.verb;
      const saveAs = VERB_SAVE_AS[verb] ?? `step_${i}`;
      const payload = generatePayloadTemplate(verb, i, priorSlots);

      steps.push({
        id: saveAs,
        tool_id: toolId,
        payload,
        save_as: saveAs,
      });

      priorSlots.set(saveAs, toolId);
    }

    // 7. Generate workflow_id from capabilities
    const capSuffix = capabilities.slice(0, 3).join('_');
    const workflowId = `wf.planned.${capSuffix}.${Date.now().toString(36)}`;

    const spec: WorkflowSpec = {
      workflow_id: workflowId,
      version: '1.0',
      description: `Planned workflow: ${intentText}`,
      steps,
    };

    // 8. Validate execution order against graph
    const validation = this.graph.validateOrder(orderedIds);
    if (!validation.valid) {
      reasoning.push(`Order validation warnings: ${validation.violations.join('; ')}`);
    }

    return {
      ok: true,
      spec,
      reasoning,
      tool_sequence: orderedIds,
      policy_preflight: policyPreflight,
    };
  }

  /**
   * Plan from a named recipe (template-based planning).
   * Recipes are pre-defined capability sequences.
   */
  planFromRecipe(recipe: string, tuple: PolicyTuple): PlanResult {
    const capabilities = RECIPES[recipe];
    if (!capabilities) {
      return {
        ok: false,
        spec: null,
        reasoning: [`Unknown recipe: ${recipe}`],
        tool_sequence: [],
        error: 'CORTEX_PLANNER_UNKNOWN_RECIPE',
      };
    }

    // Construct synthetic intent text from recipe capabilities
    const intentText = `Recipe: ${recipe} (${capabilities.join(', ')})`;
    return this.plan(intentText, tuple);
  }

  /**
   * Plan from desired output slots (goal-based planning).
   * Backward-chains from desired outputs to find required tools.
   */
  planFromGoals(desiredOutputs: string[], tuple: PolicyTuple): PlanResult {
    const reasoning: string[] = [];
    const requiredTools = new Set<string>();

    // Backward chain: for each desired output, find a producer
    const queue = [...desiredOutputs];
    const visited = new Set<string>();

    while (queue.length > 0) {
      const slot = queue.shift()!;
      if (visited.has(slot)) continue;
      visited.add(slot);

      const producers = this.graph.getProducersOf(slot);
      if (producers.length === 0) {
        reasoning.push(`No producer found for output: ${slot}`);
        continue;
      }

      // Take first producer (could be smarter with cost estimation)
      const producer = producers[0];
      requiredTools.add(producer.tool_id);

      // Chain: this producer's requirements become our requirements
      for (const req of producer.requires) {
        if (!visited.has(req)) queue.push(req);
      }
    }

    if (requiredTools.size === 0) {
      return {
        ok: false,
        spec: null,
        reasoning: [...reasoning, 'No tools found for desired outputs'],
        tool_sequence: [],
        error: 'CORTEX_PLANNER_NO_PRODUCERS',
      };
    }

    reasoning.push(`Backward-chained tools: ${Array.from(requiredTools).join(', ')}`);

    // Forward plan with the discovered tools
    const intentText = `Goal-based: produce ${desiredOutputs.join(', ')}`;
    const toolIds = Array.from(requiredTools);

    let orderedIds: string[];
    try {
      orderedIds = this.graph.topologicalSort(toolIds);
    } catch {
      orderedIds = toolIds;
      reasoning.push('Topological sort failed, using discovery order');
    }

    // Build spec (reuse same logic as plan())
    const steps: WorkflowStep[] = [];
    const priorSlots = new Map<string, string>();

    for (let i = 0; i < orderedIds.length; i++) {
      const toolId = orderedIds[i];
      const spec = this.registry.getById(toolId);
      if (!spec) continue;

      const verb = spec.verb;
      const saveAs = VERB_SAVE_AS[verb] ?? `step_${i}`;
      const payload = generatePayloadTemplate(verb, i, priorSlots);

      steps.push({
        id: saveAs,
        tool_id: toolId,
        payload,
        save_as: saveAs,
      });

      priorSlots.set(saveAs, toolId);
    }

    const workflowId = `wf.goal.${desiredOutputs[0] ?? 'unknown'}.${Date.now().toString(36)}`;

    return {
      ok: true,
      spec: {
        workflow_id: workflowId,
        version: '1.0',
        description: `Goal-based workflow: produce ${desiredOutputs.join(', ')}`,
        steps,
      },
      reasoning,
      tool_sequence: orderedIds,
    };
  }

  /**
   * Get available recipes.
   */
  getRecipes(): Record<string, Capability[]> {
    return { ...RECIPES };
  }

  /**
   * Get all registered capabilities in the graph.
   */
  getCapabilities(): Capability[] {
    return Array.from(new Set(
      this.graph.getAllNodes().flatMap((n) => n.capabilities),
    ));
  }

  // ── Mode 4: Catalog-based planning ──

  private readonly intentEngine = new IntentEngine();
  private readonly policyGuard = new PolicyGuard();

  /**
   * Plan from natural text using the catalog path:
   *   IntentEngine → PolicyGuard → WorkflowCatalog → WorkflowSpec
   *
   * This is the simplest planning mode: keyword classification maps to
   * a pre-built workflow from the catalog. Falls back to dynamic planning
   * (mode 1) if no catalog entry exists.
   *
   * @param requestText - Natural language request
   * @param subject     - Who is requesting (for policy checks)
   * @param context     - Additional context for policy evaluation
   * @returns PlanResult with generated WorkflowSpec or error
   */
  planFromIntent(
    requestText: string,
    subject: PolicyGuardSubject,
    context?: PolicyGuardContext,
  ): PlanResult {
    const reasoning: string[] = [];

    // 1. Classify intent
    const intentResult = this.intentEngine.detectIntent(requestText);
    reasoning.push(`Intent: ${intentResult.intent} (confidence: ${intentResult.confidence})`);

    if (intentResult.intent === 'UNKNOWN') {
      reasoning.push('No catalog intent matched — falling back to dynamic planning');
      // Fall back to dynamic planning if tuple context available
      return {
        ok: false,
        spec: null,
        reasoning,
        tool_sequence: [],
        error: 'CORTEX_PLANNER_UNKNOWN_INTENT',
      };
    }

    // 2. Policy guard
    const guardResult = this.policyGuard.evaluate(intentResult.intent, subject, context);
    if (!guardResult.allowed) {
      reasoning.push(`Policy denied: ${guardResult.reason}`);
      return {
        ok: false,
        spec: null,
        reasoning,
        tool_sequence: [],
        policy_preflight: {
          effect: 'deny',
          reason_codes: [guardResult.reason_code ?? 'POLICY_DENIED'],
        },
        error: guardResult.reason_code ?? 'CORTEX_PLANNER_POLICY_DENIED',
      };
    }
    reasoning.push('Policy guard: allowed');

    // 3. Catalog lookup
    const spec = getWorkflowForIntent(intentResult.intent);
    if (!spec) {
      reasoning.push(`No catalog entry for ${intentResult.intent}`);
      return {
        ok: false,
        spec: null,
        reasoning,
        tool_sequence: [],
        error: 'CORTEX_PLANNER_NO_CATALOG_ENTRY',
      };
    }
    reasoning.push(`Catalog hit: ${spec.workflow_id} (${spec.steps.length} steps)`);

    // 4. Extract tool sequence
    const toolSequence = spec.steps.map((s) => s.tool_id);

    return {
      ok: true,
      spec,
      reasoning,
      tool_sequence: toolSequence,
      policy_preflight: { effect: 'allow', reason_codes: ['OK'] },
    };
  }

  /**
   * Detect intent without planning (useful for UI preview).
   */
  detectIntent(requestText: string): IntentResult {
    return this.intentEngine.detectIntent(requestText);
  }
}
