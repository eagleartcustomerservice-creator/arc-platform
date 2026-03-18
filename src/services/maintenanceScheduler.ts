import { randomUUID } from 'crypto';

const MAINTENANCE_STATE_TRANSITIONS: Record<string, string[]> = {
  scheduled:   ['in_progress', 'cancelled'],
  in_progress: ['completed', 'cancelled'],
  completed:   [],
  cancelled:   [],
};

export class MaintenanceScheduler {
  private db: any;
  private logger: any;

  constructor(db: any, logger?: any) {
    this.db = db;
    this.logger = logger || console;
  }

  scheduleMaintenance(
    deviceProfileId: string,
    task: string,
    priority: string,
    triggeredBy?: string,
    triggeredValue?: number,
    thresholdValue?: number,
  ): any {
    const id = randomUUID();
    const now = new Date().toISOString();

    this.db.prepare(`
      INSERT INTO efos_maintenance_schedules (
        schedule_id, device_profile_id, task, priority,
        triggered_by, triggered_value, threshold_value,
        status, scheduled_at, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 'scheduled', ?, ?, ?)
    `).run(id, deviceProfileId, task, priority,
           triggeredBy ?? null, triggeredValue ?? null, thresholdValue ?? null,
           now, now, now);

    this.logger.info?.({ schedule_id: id, task, priority }, 'Maintenance scheduled');

    return this.db.prepare('SELECT * FROM efos_maintenance_schedules WHERE schedule_id = ?').get(id);
  }

  advanceMaintenanceState(scheduleId: string, nextState: string): any {
    const schedule = this.db.prepare(
      'SELECT * FROM efos_maintenance_schedules WHERE schedule_id = ?',
    ).get(scheduleId) as any;

    if (!schedule) throw new Error(`Maintenance schedule not found: ${scheduleId}`);

    const allowed = MAINTENANCE_STATE_TRANSITIONS[schedule.status];
    if (!allowed || !allowed.includes(nextState)) {
      throw new Error(`Invalid maintenance state transition: ${schedule.status} → ${nextState}`);
    }

    const now = new Date().toISOString();
    const isTerminal = nextState === 'completed' || nextState === 'cancelled';

    this.db.prepare(`
      UPDATE efos_maintenance_schedules
      SET status = ?, completed_at = ?, updated_at = ?
      WHERE schedule_id = ?
    `).run(nextState, isTerminal ? now : null, now, scheduleId);

    return this.db.prepare('SELECT * FROM efos_maintenance_schedules WHERE schedule_id = ?').get(scheduleId);
  }

  getPendingMaintenance(deviceProfileId?: string): any[] {
    if (deviceProfileId) {
      return this.db.prepare(
        `SELECT * FROM efos_maintenance_schedules
         WHERE device_profile_id = ? AND status IN ('scheduled','in_progress')
         ORDER BY scheduled_at`,
      ).all(deviceProfileId);
    }
    return this.db.prepare(
      `SELECT * FROM efos_maintenance_schedules
       WHERE status IN ('scheduled','in_progress') ORDER BY scheduled_at`,
    ).all();
  }

  getMaintenanceHistory(deviceProfileId: string, limit: number = 10): any[] {
    return this.db.prepare(
      `SELECT * FROM efos_maintenance_schedules
       WHERE device_profile_id = ? ORDER BY created_at DESC LIMIT ?`,
    ).all(deviceProfileId, limit);
  }

  isNodeProductionReady(deviceProfileId: string): boolean {
    const criticalPending = this.db.prepare(
      `SELECT COUNT(*) as c FROM efos_maintenance_schedules
       WHERE device_profile_id = ? AND priority = 'critical'
       AND status IN ('scheduled','in_progress')`,
    ).get(deviceProfileId) as any;

    return (criticalPending?.c ?? 0) === 0;
  }
}
