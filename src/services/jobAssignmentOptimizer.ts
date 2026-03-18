import { randomUUID } from 'crypto';

export interface NodeScore {
  nodeId: string;
  hubId: string;
  nodeName: string;
  score: number;
  breakdown: {
    healthScore: number;
    queueCapacity: number;
    profileMatch: number;
    distanceScore: number;
  };
}

export class JobAssignmentOptimizer {
  private db: any;
  private logger: any;

  constructor(db: any, logger?: any) {
    this.db = db;
    this.logger = logger || console;
  }

  /**
   * Score all eligible nodes and return a ranked list (highest first).
   */
  findOptimalNode(
    materialId: string,
    deliveryLat?: number,
    deliveryLon?: number,
  ): NodeScore[] {
    const allNodes = this.db.prepare(
      'SELECT * FROM efos_production_nodes ORDER BY node_name',
    ).all() as any[];

    const scores: NodeScore[] = [];

    for (const node of allNodes) {
      if (!this.isNodeEligible(node, materialId)) continue;

      const scored = this.scoreNode(node, materialId, deliveryLat, deliveryLon);
      scores.push(scored);
    }

    // Sort descending by score
    scores.sort((a, b) => b.score - a.score);

    return scores;
  }

  /**
   * Compute weighted score for a single node.
   *
   * score = healthScore * 0.4 + queueCapacity * 0.2 + profileMatch * 0.3 + distanceScore * 0.1
   */
  scoreNode(
    node: any,
    materialId: string,
    deliveryLat?: number,
    deliveryLon?: number,
  ): NodeScore {
    // Health score (40%): from PM-CTC cached value, default 50 if unknown
    const healthScore = node.last_health_score ?? 50;

    // Queue capacity (20%): (1 - current/capacity) * 100
    const capacity = node.capacity_jobs_per_day || 50;
    const queueCapacity = Math.max(0, (1 - (node.current_queue_size || 0) / capacity) * 100);

    // Profile match (30%): 100 if calibrated profile exists, 50 if uncalibrated, 0 if unsupported
    const profileMatch = this.getProfileMatchScore(node.device_profile_id, materialId);

    // Distance score (10%): Haversine-based, defaults to 100 for same-hub/no coordinates
    const distanceScore = this.getDistanceScore(node.hub_id, deliveryLat, deliveryLon);

    const score = Math.round(
      healthScore * 0.4 +
      queueCapacity * 0.2 +
      profileMatch * 0.3 +
      distanceScore * 0.1,
    );

    return {
      nodeId: node.node_id,
      hubId: node.hub_id,
      nodeName: node.node_name,
      score,
      breakdown: { healthScore, queueCapacity, profileMatch, distanceScore },
    };
  }

  /**
   * A node is eligible if:
   * - status = 'online'
   * - certification_status IN ('certified', 'calibration_warning')
   * - Material is available in the node's hub inventory
   */
  isNodeEligible(node: any, materialId: string): boolean {
    if (node.status !== 'online') return false;
    if (!['certified', 'calibration_warning'].includes(node.certification_status)) return false;

    // Check material availability in hub
    const inv = this.db.prepare(
      'SELECT * FROM efos_hub_inventory WHERE hub_id = ? AND material_id = ?',
    ).get(node.hub_id, materialId) as any;

    if (!inv) return false;
    return (inv.quantity_on_hand - inv.quantity_reserved) > 0;
  }

  /**
   * Create an assignment: reserve material, increment queue, record assignment.
   */
  assignJob(sublimationJobId: string, nodeId: string): any {
    const node = this.db.prepare(
      'SELECT * FROM efos_production_nodes WHERE node_id = ?',
    ).get(nodeId) as any;

    if (!node) throw new Error(`Node not found: ${nodeId}`);

    const now = new Date().toISOString();
    const id = randomUUID();

    // Get the job to find its material
    const job = this.db.prepare(
      'SELECT * FROM efos_sublimation_jobs WHERE sublimation_job_id = ?',
    ).get(sublimationJobId) as any;

    // Score for the assignment record
    const materialId = job?.material_id || 'unknown';
    const scored = this.scoreNode(node, materialId);

    // Create assignment
    this.db.prepare(`
      INSERT INTO efos_job_assignments (
        assignment_id, sublimation_job_id, node_id, hub_id,
        score, status, assigned_at, created_at
      ) VALUES (?, ?, ?, ?, ?, 'assigned', ?, ?)
    `).run(id, sublimationJobId, nodeId, node.hub_id, scored.score, now, now);

    // Increment queue
    this.db.prepare(`
      UPDATE efos_production_nodes
      SET current_queue_size = current_queue_size + 1, updated_at = ?
      WHERE node_id = ?
    `).run(now, nodeId);

    this.logger.info?.({ assignment_id: id, job_id: sublimationJobId, node_id: nodeId }, 'Job assigned');

    return this.db.prepare(
      'SELECT * FROM efos_job_assignments WHERE assignment_id = ?',
    ).get(id);
  }

  /**
   * Release an assignment: decrement queue, cancel assignment.
   */
  releaseAssignment(sublimationJobId: string, nodeId: string): void {
    const now = new Date().toISOString();

    // Cancel the assignment
    this.db.prepare(`
      UPDATE efos_job_assignments
      SET status = 'cancelled', completed_at = ?
      WHERE sublimation_job_id = ? AND node_id = ? AND status IN ('assigned','in_progress')
    `).run(now, sublimationJobId, nodeId);

    // Decrement queue (floor at 0)
    const node = this.db.prepare(
      'SELECT * FROM efos_production_nodes WHERE node_id = ?',
    ).get(nodeId) as any;

    if (node) {
      const newSize = Math.max(0, (node.current_queue_size || 0) - 1);
      this.db.prepare(`
        UPDATE efos_production_nodes
        SET current_queue_size = ?, updated_at = ?
        WHERE node_id = ?
      `).run(newSize, now, nodeId);
    }

    this.logger.info?.({ job_id: sublimationJobId, node_id: nodeId }, 'Assignment released');
  }

  /**
   * Check if a calibrated press profile exists for this device+material combo.
   * Returns 100 (calibrated), 50 (uncalibrated/fallback), or 0 (unsupported).
   */
  private getProfileMatchScore(deviceProfileId: string, materialId: string): number {
    // Check if a press profile exists for this material
    const profile = this.db.prepare(
      `SELECT * FROM efos_sublimation_press_profiles
       WHERE material_id = ? AND status = 'active'`,
    ).get(materialId) as any;

    if (!profile) return 0;

    // Check if STCC thermal compensation data exists for this device+material
    const stccProfile = this.db.prepare(
      `SELECT * FROM efos_stcc_thermal_profiles
       WHERE device_profile_id = ? AND material_id = ? AND status = 'active'`,
    ).get(deviceProfileId, materialId) as any;

    return stccProfile ? 100 : 50;
  }

  /**
   * Calculate distance score using Haversine formula.
   * Returns max(0, 100 - distance_miles * 0.1). Defaults to 100 for no coordinates.
   */
  private getDistanceScore(
    hubId: string,
    deliveryLat?: number,
    deliveryLon?: number,
  ): number {
    if (deliveryLat == null || deliveryLon == null) return 100;

    const hub = this.db.prepare(
      'SELECT latitude, longitude FROM efos_production_hubs WHERE hub_id = ?',
    ).get(hubId) as any;

    if (!hub || hub.latitude == null || hub.longitude == null) return 100;

    const miles = this.haversineDistanceMiles(
      hub.latitude, hub.longitude,
      deliveryLat, deliveryLon,
    );

    return Math.max(0, Math.round(100 - miles * 0.1));
  }

  /**
   * Haversine distance in miles between two lat/lon points.
   */
  private haversineDistanceMiles(
    lat1: number, lon1: number,
    lat2: number, lon2: number,
  ): number {
    const R = 3958.8; // Earth radius in miles
    const dLat = this.toRad(lat2 - lat1);
    const dLon = this.toRad(lon2 - lon1);
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(this.toRad(lat1)) * Math.cos(this.toRad(lat2)) *
      Math.sin(dLon / 2) * Math.sin(dLon / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return R * c;
  }

  private toRad(deg: number): number {
    return deg * (Math.PI / 180);
  }
}
