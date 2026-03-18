/**
 * Cortex Capability Graph — DAG encoding tool dependencies and execution order.
 *
 * Every tool_id has:
 *   - produces:  what output slots it creates (used by downstream tools)
 *   - requires:  what output slots must exist before this tool can run
 *   - capability: semantic category for intent matching
 *
 * The graph powers:
 *   1. Planner: intent → tool sequence via capability matching + topological sort
 *   2. Validation: verify a workflow is well-ordered before execution
 *   3. Discovery: which tools are reachable from a given starting tool
 *
 * The graph is built from ToolSpec metadata + explicit edge declarations.
 * Both arccore.* and arc.*.v1 naming conventions are supported.
 */

import type { ToolSpec } from './types.js';
import type { ToolRegistry } from './toolRegistry.js';

// ── Types ──

export type Capability =
  | 'asset_ingestion'
  | 'asset_hashing'
  | 'metadata_processing'
  | 'asset_creation'
  | 'certification'
  | 'derivative_generation'
  | 'derivative_hashing'
  | 'watermarking'
  | 'downsampling'
  | 'licensing'
  | 'delivery'
  | 'listing'
  | 'minting'
  | 'fulfillment'
  | 'cms'
  | 'ops';

export interface ToolNode {
  tool_id: string;
  verb: string;
  domain: string;
  capabilities: Capability[];
  /** Output slots this tool produces (available in workflow ctx after execution) */
  produces: string[];
  /** Output slots this tool requires (must exist in ctx before execution) */
  requires: string[];
  /** Optional: tool_ids that must run before this one in a standard workflow */
  depends_on: string[];
}

export interface GraphEdge {
  from: string;  // tool_id
  to: string;    // tool_id
  via: string;   // output slot that connects them
}

// ── Verb → capability mapping ──

const VERB_CAPABILITY_MAP: Record<string, Capability[]> = {
  'asset.ingest.create': ['asset_ingestion'],
  'asset.ingest.attach_file': ['asset_ingestion'],
  'asset.ingest.compute_hashes': ['asset_hashing'],
  'asset.metadata.extract': ['metadata_processing'],
  'asset.metadata.validate': ['metadata_processing'],
  'asset.record.create': ['asset_creation'],
  'asset.record.read': ['asset_creation'],
  'asset.certification.issue': ['certification'],

  'derivative.job.create': ['derivative_generation'],
  'derivative.job.run': ['derivative_generation'],
  'derivative.job.status': ['derivative_generation'],
  'derivative.bundle.hash': ['derivative_hashing'],
  'derivative.watermark.apply': ['watermarking'],
  'derivative.downsample.apply': ['downsampling'],

  'license.request.create': ['licensing'],
  'license.contract.generate': ['licensing'],
  'license.grant.issue': ['licensing'],
  'license.entitlement.check': ['licensing'],
  'license.delivery.package': ['delivery'],

  'listing.create': ['listing'],
  'listing.publish': ['listing'],

  'mint.request.create': ['minting'],
  'mint.preflight.rights_check': ['minting'],
  'mint.queue.enqueue': ['minting'],
  'mint.anchor.provenance': ['minting'],
  'mint.certificate.issue': ['minting'],

  'order.create': ['fulfillment'],
  'print.preset.bundle.build': ['fulfillment'],
  'print.preset.bundle.hash': ['fulfillment'],
  'print.job.create': ['fulfillment'],
  'print.job.dispatch': ['fulfillment'],

  'cms.page.create': ['cms'],
  'cms.asset.attach': ['cms'],
  'cms.publish': ['cms'],

  'ops.health.check': ['ops'],
  'ops.migrations.plan': ['ops'],
  'ops.migrations.run': ['ops'],
};

// ── Verb → produces/requires ──

const VERB_IO_MAP: Record<string, { produces: string[]; requires: string[] }> = {
  'asset.ingest.create': { produces: ['ingest_id'], requires: [] },
  'asset.ingest.attach_file': { produces: ['file_id'], requires: ['ingest_id'] },
  'asset.ingest.compute_hashes': { produces: ['sha256', 'sha512'], requires: ['ingest_id', 'file_id'] },
  'asset.metadata.extract': { produces: ['metadata_raw_id'], requires: ['ingest_id', 'file_id'] },
  'asset.metadata.validate': { produces: ['arc_meta_norm_id'], requires: ['ingest_id'] },
  'asset.record.create': { produces: ['asset_id', 'version_id'], requires: ['ingest_id', 'sha256', 'arc_meta_norm_id'] },
  'asset.record.read': { produces: ['asset'], requires: ['asset_id'] },
  'asset.certification.issue': { produces: ['certificate_id'], requires: ['asset_id', 'version_id'] },

  'derivative.job.create': { produces: ['job_id'], requires: ['asset_id', 'version_id'] },
  'derivative.job.run': { produces: ['bundle_id', 'manifest_hash', 'primary_output_id'], requires: ['job_id'] },
  'derivative.job.status': { produces: ['status'], requires: ['job_id'] },
  'derivative.bundle.hash': { produces: ['bundle_sha256'], requires: ['bundle_id', 'manifest_hash'] },
  'derivative.watermark.apply': { produces: ['output_id', 'new_output_hash'], requires: ['output_id'] },
  'derivative.downsample.apply': { produces: ['output_id', 'new_output_hash'], requires: ['output_id'] },

  'license.request.create': { produces: ['license_request_id'], requires: [] },
  'license.contract.generate': { produces: ['contract_id', 'contract_object_key'], requires: ['license_request_id'] },
  'license.grant.issue': { produces: ['license_grant_id'], requires: ['contract_id'] },
  'license.entitlement.check': { produces: ['entitled'], requires: [] },
  'license.delivery.package': { produces: ['delivery_id', 'delivery_object_key', 'delivery_manifest_hash'], requires: ['license_grant_id', 'bundle_id'] },

  'listing.create': { produces: ['listing_id'], requires: ['asset_id'] },
  'listing.publish': { produces: ['listing_id', 'status'], requires: ['listing_id'] },

  'mint.request.create': { produces: ['mint_request_id'], requires: ['asset_id', 'version_id'] },
  'mint.preflight.rights_check': { produces: ['eligible'], requires: ['mint_request_id'] },
  'mint.queue.enqueue': { produces: ['queue_id'], requires: ['mint_request_id'] },
  'mint.anchor.provenance': { produces: ['anchor_id', 'anchor_ref'], requires: ['asset_id', 'version_id', 'bundle_sha256'] },
  'mint.certificate.issue': { produces: ['certificate_id'], requires: ['anchor_id'] },

  'order.create': { produces: ['order_id'], requires: [] },
  'print.preset.bundle.build': { produces: ['print_preset_bundle_id'], requires: [] },
  'print.preset.bundle.hash': { produces: ['bundle_sha256'], requires: ['print_preset_bundle_id'] },
  'print.job.create': { produces: ['print_job_id'], requires: [] },
  'print.job.dispatch': { produces: ['print_job_id', 'status'], requires: ['print_job_id'] },
};

// ── Graph ──

export class CapabilityGraph {
  private nodes = new Map<string, ToolNode>();
  private edges: GraphEdge[] = [];
  private byCapability = new Map<Capability, ToolNode[]>();

  constructor(registry?: ToolRegistry) {
    if (registry) {
      this.buildFromRegistry(registry);
    }
  }

  // ── Build ──

  /**
   * Populate graph from all tools in a registry.
   */
  buildFromRegistry(registry: ToolRegistry): void {
    for (const spec of registry.getAll()) {
      this.addTool(spec);
    }
    this.computeEdges();
  }

  /**
   * Add a single tool to the graph.
   */
  addTool(spec: ToolSpec): void {
    const io = VERB_IO_MAP[spec.verb] ?? { produces: spec.output_contract.returns, requires: [] };
    const capabilities = VERB_CAPABILITY_MAP[spec.verb] ?? [];

    const node: ToolNode = {
      tool_id: spec.tool_id,
      verb: spec.verb,
      domain: spec.domain,
      capabilities,
      produces: io.produces,
      requires: io.requires,
      depends_on: [],
    };

    this.nodes.set(spec.tool_id, node);

    for (const cap of capabilities) {
      const list = this.byCapability.get(cap) ?? [];
      list.push(node);
      this.byCapability.set(cap, list);
    }
  }

  /**
   * Compute edges: tool A → tool B if B.requires intersects A.produces.
   */
  private computeEdges(): void {
    this.edges = [];
    const allNodes = Array.from(this.nodes.values());

    for (const consumer of allNodes) {
      for (const slot of consumer.requires) {
        for (const producer of allNodes) {
          if (producer.tool_id === consumer.tool_id) continue;
          if (producer.produces.includes(slot)) {
            this.edges.push({
              from: producer.tool_id,
              to: consumer.tool_id,
              via: slot,
            });
            if (!consumer.depends_on.includes(producer.tool_id)) {
              consumer.depends_on.push(producer.tool_id);
            }
          }
        }
      }
    }
  }

  // ── Query ──

  /**
   * Get all tools for a capability.
   */
  getToolsByCapability(cap: Capability): ToolNode[] {
    return this.byCapability.get(cap) ?? [];
  }

  /**
   * Get a single node by tool_id.
   */
  getNode(toolId: string): ToolNode | undefined {
    return this.nodes.get(toolId);
  }

  /**
   * Get all nodes.
   */
  getAllNodes(): ToolNode[] {
    return Array.from(this.nodes.values());
  }

  /**
   * Get all edges.
   */
  getAllEdges(): GraphEdge[] {
    return [...this.edges];
  }

  /**
   * Find tools that can produce a given output slot.
   */
  getProducersOf(slot: string): ToolNode[] {
    return Array.from(this.nodes.values()).filter((n) => n.produces.includes(slot));
  }

  /**
   * Find tools that require a given output slot.
   */
  getConsumersOf(slot: string): ToolNode[] {
    return Array.from(this.nodes.values()).filter((n) => n.requires.includes(slot));
  }

  /**
   * Get downstream tools reachable from a starting tool (BFS).
   */
  getReachable(fromToolId: string): ToolNode[] {
    const visited = new Set<string>();
    const queue = [fromToolId];
    const result: ToolNode[] = [];

    while (queue.length > 0) {
      const current = queue.shift()!;
      if (visited.has(current)) continue;
      visited.add(current);

      const node = this.nodes.get(current);
      if (node && current !== fromToolId) result.push(node);

      for (const edge of this.edges) {
        if (edge.from === current && !visited.has(edge.to)) {
          queue.push(edge.to);
        }
      }
    }

    return result;
  }

  /**
   * Topological sort of a set of tool_ids.
   * Returns tool_ids in execution order (dependencies first).
   * Throws if cycle detected.
   */
  topologicalSort(toolIds: string[]): string[] {
    const subset = new Set(toolIds);
    const inDegree = new Map<string, number>();
    const adj = new Map<string, string[]>();

    for (const id of subset) {
      inDegree.set(id, 0);
      adj.set(id, []);
    }

    for (const edge of this.edges) {
      if (!subset.has(edge.from) || !subset.has(edge.to)) continue;
      adj.get(edge.from)!.push(edge.to);
      inDegree.set(edge.to, (inDegree.get(edge.to) ?? 0) + 1);
    }

    const queue: string[] = [];
    for (const [id, deg] of inDegree) {
      if (deg === 0) queue.push(id);
    }

    const sorted: string[] = [];
    while (queue.length > 0) {
      const current = queue.shift()!;
      sorted.push(current);

      for (const next of adj.get(current) ?? []) {
        const newDeg = (inDegree.get(next) ?? 1) - 1;
        inDegree.set(next, newDeg);
        if (newDeg === 0) queue.push(next);
      }
    }

    if (sorted.length !== subset.size) {
      throw new Error('CORTEX_CAPABILITY_GRAPH_CYCLE_DETECTED');
    }

    return sorted;
  }

  /**
   * Validate that a list of tool_ids forms a valid execution order.
   * Returns { valid, violations[] }.
   */
  validateOrder(toolIds: string[]): { valid: boolean; violations: string[] } {
    const violations: string[] = [];
    const produced = new Set<string>();

    for (const id of toolIds) {
      const node = this.nodes.get(id);
      if (!node) {
        violations.push(`Unknown tool: ${id}`);
        continue;
      }

      for (const req of node.requires) {
        if (!produced.has(req)) {
          violations.push(`${id} requires "${req}" but no prior tool produces it`);
        }
      }

      for (const p of node.produces) {
        produced.add(p);
      }
    }

    return { valid: violations.length === 0, violations };
  }
}
