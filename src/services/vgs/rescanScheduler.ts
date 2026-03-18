import { randomUUID } from 'crypto';

export class RescanScheduler {
  private db: any;
  private logger: any;

  constructor(db: any, logger?: any) {
    this.db = db;
    this.logger = logger || console;
  }

  scheduleRescan(scanType: string, scope: string): any {
    const id = randomUUID();
    const now = new Date().toISOString();
    this.db.prepare(`
      INSERT INTO vgs_rescan_schedule (rescan_id, scan_type, scope, status, created_at)
      VALUES (?, ?, ?, 'pending', ?)
    `).run(id, scanType, scope, now);
    return this.db.prepare('SELECT * FROM vgs_rescan_schedule WHERE rescan_id = ?').get(id);
  }

  startRescan(rescanId: string): any {
    const now = new Date().toISOString();
    this.db.prepare(
      'UPDATE vgs_rescan_schedule SET status = ?, last_run_at = ? WHERE rescan_id = ?',
    ).run('running', now, rescanId);
    return this.db.prepare('SELECT * FROM vgs_rescan_schedule WHERE rescan_id = ?').get(rescanId);
  }

  completeRescan(rescanId: string, itemsScanned: number, itemsFlagged: number): any {
    this.db.prepare(
      'UPDATE vgs_rescan_schedule SET status = ?, items_scanned = ?, items_flagged = ? WHERE rescan_id = ?',
    ).run('completed', itemsScanned, itemsFlagged, rescanId);
    return this.db.prepare('SELECT * FROM vgs_rescan_schedule WHERE rescan_id = ?').get(rescanId);
  }

  getPendingRescans(): any[] {
    return this.db.prepare(
      `SELECT * FROM vgs_rescan_schedule WHERE status = 'pending' ORDER BY created_at`,
    ).all();
  }

  getRescanHistory(limit: number = 10): any[] {
    return this.db.prepare(
      'SELECT * FROM vgs_rescan_schedule ORDER BY created_at DESC LIMIT ?',
    ).all(limit);
  }
}
