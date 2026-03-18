import { randomUUID } from 'crypto';

export class NodeRegistry {
  private db: any;
  private logger: any;

  constructor(db: any, logger?: any) {
    this.db = db;
    this.logger = logger || console;
  }

  registerNode(
    hubId: string,
    deviceProfileId: string,
    name: string,
    capacity: number = 50,
  ): any {
    const id = randomUUID();
    const now = new Date().toISOString();

    this.db.prepare(`
      INSERT INTO efos_production_nodes (
        node_id, hub_id, device_profile_id, node_name,
        capacity_jobs_per_day, current_queue_size, certification_status,
        status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, 0, 'certified', 'online', ?, ?)
    `).run(id, hubId, deviceProfileId, name, capacity, now, now);

    this.logger.info?.({ node_id: id, hub_id: hubId }, 'Node registered');

    return this.db.prepare(
      'SELECT * FROM efos_production_nodes WHERE node_id = ?',
    ).get(id);
  }

  getNode(nodeId: string): any {
    return this.db.prepare(
      'SELECT * FROM efos_production_nodes WHERE node_id = ?',
    ).get(nodeId);
  }

  getHubNodes(hubId: string, onlineOnly: boolean = false): any[] {
    if (onlineOnly) {
      return this.db.prepare(
        `SELECT * FROM efos_production_nodes
         WHERE hub_id = ? AND status = 'online' ORDER BY node_name`,
      ).all(hubId);
    }
    return this.db.prepare(
      'SELECT * FROM efos_production_nodes WHERE hub_id = ? ORDER BY node_name',
    ).all(hubId);
  }

  getAllNodes(onlineOnly: boolean = false): any[] {
    if (onlineOnly) {
      return this.db.prepare(
        `SELECT * FROM efos_production_nodes WHERE status = 'online' ORDER BY node_name`,
      ).all();
    }
    return this.db.prepare(
      'SELECT * FROM efos_production_nodes ORDER BY node_name',
    ).all();
  }

  updateNodeStatus(nodeId: string, status: string): any {
    const now = new Date().toISOString();
    this.db.prepare(`
      UPDATE efos_production_nodes SET status = ?, updated_at = ? WHERE node_id = ?
    `).run(status, now, nodeId);

    this.logger.info?.({ node_id: nodeId, status }, 'Node status updated');

    return this.db.prepare(
      'SELECT * FROM efos_production_nodes WHERE node_id = ?',
    ).get(nodeId);
  }

  updateNodeMetrics(
    nodeId: string,
    healthScore: number,
    deltaEAvg: number | null,
    queueSize: number,
  ): any {
    const now = new Date().toISOString();
    this.db.prepare(`
      UPDATE efos_production_nodes
      SET last_health_score = ?, last_delta_e_avg = ?,
          current_queue_size = ?, updated_at = ?
      WHERE node_id = ?
    `).run(healthScore, deltaEAvg, queueSize, now, nodeId);

    return this.db.prepare(
      'SELECT * FROM efos_production_nodes WHERE node_id = ?',
    ).get(nodeId);
  }

  updateCertificationStatus(nodeId: string, certStatus: string): any {
    const now = new Date().toISOString();
    this.db.prepare(`
      UPDATE efos_production_nodes
      SET certification_status = ?, updated_at = ?
      WHERE node_id = ?
    `).run(certStatus, now, nodeId);

    this.logger.info?.({ node_id: nodeId, certification_status: certStatus }, 'Certification updated');

    return this.db.prepare(
      'SELECT * FROM efos_production_nodes WHERE node_id = ?',
    ).get(nodeId);
  }

  getHub(hubId: string): any {
    return this.db.prepare(
      'SELECT * FROM efos_production_hubs WHERE hub_id = ?',
    ).get(hubId);
  }

  getAllHubs(activeOnly: boolean = false): any[] {
    if (activeOnly) {
      return this.db.prepare(
        `SELECT * FROM efos_production_hubs WHERE status = 'active' ORDER BY hub_name`,
      ).all();
    }
    return this.db.prepare(
      'SELECT * FROM efos_production_hubs ORDER BY hub_name',
    ).all();
  }

  incrementUsageHours(nodeId: string, hours: number): void {
    const now = new Date().toISOString();
    this.db.prepare(`
      UPDATE efos_production_nodes
      SET total_usage_hours = COALESCE(total_usage_hours, 0) + ?, updated_at = ?
      WHERE node_id = ?
    `).run(hours, now, nodeId);
  }

  rescheduleNodeJobs(fromNodeId: string, toNodeId: string): number {
    // Move all pending job assignments from one node to another
    const result = this.db.prepare(`
      UPDATE efos_job_assignments
      SET node_id = ?
      WHERE node_id = ? AND status IN ('assigned')
    `).run(toNodeId, fromNodeId);

    this.logger.info?.({ from: fromNodeId, to: toNodeId, moved: result.changes }, 'Jobs rescheduled');
    return result.changes;
  }
}
