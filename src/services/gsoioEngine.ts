import type { NodeRegistry } from './nodeRegistry.js';
import type { JobAssignmentOptimizer } from './jobAssignmentOptimizer.js';

// Stub interface after commerce removal — inventory operations are no-ops
interface InventoryManager {
  reserveMaterial(hubId: string, materialId: string, qty: number): void;
  consumeMaterial(hubId: string, materialId: string, qty: number): void;
  releaseMaterial(hubId: string, materialId: string, qty: number): void;
  getHubInventory(hubId: string): any[];
  getLowStockAlerts(hubId: string): any[];
}

export interface GSOIOEngineOptions {
  nodeRegistry: NodeRegistry;
  inventoryManager: InventoryManager;
  optimizer: JobAssignmentOptimizer;
  pmCtcEngine?: any;
}

export class GSOIOEngine {
  private db: any;
  private logger: any;
  private registry: NodeRegistry;
  private inventory: InventoryManager;
  private optimizer: JobAssignmentOptimizer;
  private pmCtcEngine: any;

  constructor(db: any, logger: any, options: GSOIOEngineOptions) {
    this.db = db;
    this.logger = logger || console;
    this.registry = options.nodeRegistry;
    this.inventory = options.inventoryManager;
    this.optimizer = options.optimizer;
    this.pmCtcEngine = options.pmCtcEngine || null;
  }

  /**
   * Submit a job: find optimal node, check inventory, assign, reserve material.
   * Returns the assignment record or null if no eligible node found.
   */
  submitJob(
    sublimationJobId: string,
    materialId: string,
    deliveryLat?: number,
    deliveryLon?: number,
  ): any {
    // 1. Find optimal node
    const ranked = this.optimizer.findOptimalNode(materialId, deliveryLat, deliveryLon);

    if (ranked.length === 0) {
      this.logger.warn?.({ job_id: sublimationJobId, material_id: materialId }, 'No eligible nodes for job');
      return null;
    }

    const best = ranked[0];

    // 2. Reserve material
    this.inventory.reserveMaterial(best.hubId, materialId, 1);

    // 3. Assign job
    const assignment = this.optimizer.assignJob(sublimationJobId, best.nodeId);

    this.logger.info?.({
      job_id: sublimationJobId,
      node_id: best.nodeId,
      hub_id: best.hubId,
      score: best.score,
    }, 'Job submitted and assigned');

    return assignment;
  }

  /**
   * Complete a job: consume material, release queue slot, update assignment.
   */
  completeJob(sublimationJobId: string): any {
    const assignment = this.db.prepare(
      `SELECT * FROM efos_job_assignments
       WHERE sublimation_job_id = ? AND status IN ('assigned','in_progress')`,
    ).get(sublimationJobId) as any;

    if (!assignment) {
      this.logger.warn?.({ job_id: sublimationJobId }, 'No active assignment found for job');
      return null;
    }

    // Get the job to find material
    const job = this.db.prepare(
      'SELECT * FROM efos_sublimation_jobs WHERE sublimation_job_id = ?',
    ).get(sublimationJobId) as any;

    // Consume material (decrements both on_hand and reserved)
    if (job?.material_id) {
      this.inventory.consumeMaterial(assignment.hub_id, job.material_id, 1);
    }

    // Update assignment status
    const now = new Date().toISOString();
    this.db.prepare(`
      UPDATE efos_job_assignments
      SET status = 'completed', completed_at = ?
      WHERE assignment_id = ?
    `).run(now, assignment.assignment_id);

    // Decrement queue
    const node = this.registry.getNode(assignment.node_id);
    if (node) {
      const newSize = Math.max(0, (node.current_queue_size || 0) - 1);
      this.db.prepare(`
        UPDATE efos_production_nodes
        SET current_queue_size = ?, updated_at = ?
        WHERE node_id = ?
      `).run(newSize, now, assignment.node_id);
    }

    // Sync PM-CTC metrics if available
    if (this.pmCtcEngine && job?.device_profile_id) {
      try {
        this.syncNodeMetrics(assignment.node_id);
      } catch { /* best effort */ }
    }

    this.logger.info?.({ job_id: sublimationJobId, assignment_id: assignment.assignment_id }, 'Job completed');

    return this.db.prepare(
      'SELECT * FROM efos_job_assignments WHERE assignment_id = ?',
    ).get(assignment.assignment_id);
  }

  /**
   * Cancel a job: release material reservation, decrement queue, cancel assignment.
   */
  cancelJob(sublimationJobId: string): any {
    const assignment = this.db.prepare(
      `SELECT * FROM efos_job_assignments
       WHERE sublimation_job_id = ? AND status IN ('assigned','in_progress')`,
    ).get(sublimationJobId) as any;

    if (!assignment) {
      this.logger.warn?.({ job_id: sublimationJobId }, 'No active assignment found to cancel');
      return null;
    }

    // Get the job to find material
    const job = this.db.prepare(
      'SELECT * FROM efos_sublimation_jobs WHERE sublimation_job_id = ?',
    ).get(sublimationJobId) as any;

    // Release material reservation
    if (job?.material_id) {
      this.inventory.releaseMaterial(assignment.hub_id, job.material_id, 1);
    }

    // Release the assignment (decrements queue, cancels)
    this.optimizer.releaseAssignment(sublimationJobId, assignment.node_id);

    this.logger.info?.({ job_id: sublimationJobId, assignment_id: assignment.assignment_id }, 'Job cancelled');

    return this.db.prepare(
      'SELECT * FROM efos_job_assignments WHERE assignment_id = ?',
    ).get(assignment.assignment_id);
  }

  /**
   * Get global status: all hubs with node counts, inventory alerts, queue depths.
   */
  getGlobalStatus(): any {
    const hubs = this.registry.getAllHubs();
    const hubStatuses = hubs.map((hub: any) => {
      const nodes = this.registry.getHubNodes(hub.hub_id);
      const inventory = this.inventory.getHubInventory(hub.hub_id);
      const lowStockAlerts = this.inventory.getLowStockAlerts(hub.hub_id);

      const totalQueue = nodes.reduce((sum: number, n: any) => sum + (n.current_queue_size || 0), 0);
      const totalCapacity = nodes.reduce((sum: number, n: any) => sum + (n.capacity_jobs_per_day || 0), 0);
      const onlineNodes = nodes.filter((n: any) => n.status === 'online').length;

      return {
        hubId: hub.hub_id,
        hubName: hub.hub_name,
        region: hub.region,
        status: hub.status,
        nodeCount: nodes.length,
        onlineNodes,
        totalCapacity,
        totalQueue,
        inventoryCount: inventory.length,
        lowStockAlerts: lowStockAlerts.length,
      };
    });

    return {
      totalHubs: hubs.length,
      hubs: hubStatuses,
    };
  }

  /**
   * Get detailed hub status: nodes, inventory, pending jobs.
   */
  getHubStatus(hubId: string): any {
    const hub = this.registry.getHub(hubId);
    if (!hub) return null;

    const nodes = this.registry.getHubNodes(hubId);
    const inventory = this.inventory.getHubInventory(hubId);
    const lowStockAlerts = this.inventory.getLowStockAlerts(hubId);

    const pendingAssignments = this.db.prepare(
      `SELECT ja.*, n.node_name
       FROM efos_job_assignments ja
       JOIN efos_production_nodes n ON ja.node_id = n.node_id
       WHERE ja.hub_id = ? AND ja.status IN ('assigned','in_progress')
       ORDER BY ja.assigned_at`,
    ).all(hubId);

    return {
      hub,
      nodes,
      inventory,
      lowStockAlerts,
      pendingAssignments,
    };
  }

  /**
   * Sync PM-CTC health metrics into the node's cached fields.
   */
  syncNodeMetrics(nodeId: string): void {
    if (!this.pmCtcEngine) return;

    const node = this.registry.getNode(nodeId);
    if (!node) return;

    try {
      const report = this.pmCtcEngine.runNodeHealthCheck(node.device_profile_id);
      this.registry.updateNodeMetrics(
        nodeId,
        report.healthScore,
        report.avgDeltaE,
        node.current_queue_size || 0,
      );
    } catch (err: any) {
      this.logger.error?.({ node_id: nodeId, error: err.message }, 'Failed to sync node metrics');
    }
  }
}
