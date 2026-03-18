import { randomUUID } from 'crypto';

export class DividendSchedulingService {
  private db: any;
  private logger: any;

  constructor(db: any, logger?: any) {
    this.db = db;
    this.logger = logger || console;
  }

  createSchedule(listingId: string, frequency: string, distributionType: string, autoDistribute: boolean = false): any {
    const id = randomUUID();
    const now = new Date();
    const nowIso = now.toISOString();

    // Calculate next distribution date based on frequency
    const intervals: Record<string, number> = { monthly: 30, quarterly: 90, annual: 365, one_time: 0 };
    const days = intervals[frequency] ?? 30;
    const nextDate = days > 0 ? new Date(now.getTime() + days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10) : nowIso.slice(0, 10);

    this.db.prepare(`
      INSERT INTO exchange_dividend_schedule (schedule_id, listing_id, frequency, distribution_type, next_distribution_date, auto_distribute, status, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, 'active', ?, ?)
    `).run(id, listingId, frequency, distributionType, nextDate, autoDistribute ? 1 : 0, nowIso, nowIso);

    this.logger.info?.({ schedule_id: id, listing_id: listingId, frequency, next: nextDate }, 'Dividend schedule created');
    return this.db.prepare('SELECT * FROM exchange_dividend_schedule WHERE schedule_id = ?').get(id);
  }

  checkDueDistributions(): any[] {
    const today = new Date().toISOString().slice(0, 10);
    return this.db.prepare(
      `SELECT * FROM exchange_dividend_schedule WHERE status = 'active' AND next_distribution_date <= ? ORDER BY next_distribution_date`,
    ).all(today);
  }

  markDistributed(scheduleId: string): any {
    const now = new Date();
    const nowIso = now.toISOString();
    const schedule = this.db.prepare('SELECT * FROM exchange_dividend_schedule WHERE schedule_id = ?').get(scheduleId) as any;
    if (!schedule) return null;

    // Calculate next distribution date
    const intervals: Record<string, number> = { monthly: 30, quarterly: 90, annual: 365, one_time: 0 };
    const days = intervals[schedule.frequency] ?? 0;

    let nextDate: string | null = null;
    let newStatus = schedule.status;
    if (days > 0) {
      nextDate = new Date(now.getTime() + days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    } else {
      newStatus = 'completed'; // one_time
    }

    this.db.prepare(
      'UPDATE exchange_dividend_schedule SET last_distributed_at = ?, next_distribution_date = ?, status = ?, updated_at = ? WHERE schedule_id = ?',
    ).run(nowIso, nextDate, newStatus, nowIso, scheduleId);

    return this.db.prepare('SELECT * FROM exchange_dividend_schedule WHERE schedule_id = ?').get(scheduleId);
  }

  getSchedule(listingId: string): any {
    return this.db.prepare("SELECT * FROM exchange_dividend_schedule WHERE listing_id = ? AND status != 'completed' ORDER BY created_at DESC LIMIT 1").get(listingId) ?? null;
  }

  pauseSchedule(scheduleId: string): any {
    const now = new Date().toISOString();
    this.db.prepare("UPDATE exchange_dividend_schedule SET status = 'paused', updated_at = ? WHERE schedule_id = ?").run(now, scheduleId);
    return this.db.prepare('SELECT * FROM exchange_dividend_schedule WHERE schedule_id = ?').get(scheduleId);
  }

  resumeSchedule(scheduleId: string): any {
    const now = new Date().toISOString();
    this.db.prepare("UPDATE exchange_dividend_schedule SET status = 'active', updated_at = ? WHERE schedule_id = ?").run(now, scheduleId);
    return this.db.prepare('SELECT * FROM exchange_dividend_schedule WHERE schedule_id = ?').get(scheduleId);
  }

  getUpcomingDividends(days: number = 30): any[] {
    const future = new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const today = new Date().toISOString().slice(0, 10);
    return this.db.prepare(
      `SELECT * FROM exchange_dividend_schedule WHERE status = 'active' AND next_distribution_date BETWEEN ? AND ? ORDER BY next_distribution_date`,
    ).all(today, future);
  }
}
