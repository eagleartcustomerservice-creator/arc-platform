// digestScheduler.ts
// Schedules daily intelligence digest generation at 6 AM.
// Follows BillingIntegritySweep pattern: start() → cron, stop(), run().

import type { Database } from 'better-sqlite3';
import { generateDigest, type IntelligenceDigest } from './digestGenerator.js';
import type { CortexEventBus } from '../runtime/CortexEventBus.js';

interface DigestSchedulerLogger {
  info: (obj: Record<string, unknown>, msg: string) => void;
  warn: (obj: Record<string, unknown>, msg: string) => void;
  error: (obj: Record<string, unknown>, msg: string) => void;
}

export class DigestScheduler {
  private readonly db: Database;
  private readonly logger: DigestSchedulerLogger;
  private readonly eventBus: CortexEventBus | null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private _lastDigest: IntelligenceDigest | null = null;
  private _lastRunAt: string | null = null;

  constructor(
    db: Database,
    opts?: {
      logger?: DigestSchedulerLogger;
      eventBus?: CortexEventBus | null;
    },
  ) {
    this.db = db;
    this.logger = opts?.logger ?? { info() {}, warn() {}, error() {} };
    this.eventBus = opts?.eventBus ?? null;
  }

  /**
   * Start the daily digest schedule.
   * Runs every hour and checks if it's 6 AM (to avoid node-cron dependency).
   */
  start(): void {
    if (this.timer) return;

    // Check every hour
    this.timer = setInterval(() => {
      const hour = new Date().getHours();
      if (hour === 6) {
        this.run().catch((err) => {
          this.logger.error({ error: (err as Error).message }, 'Digest generation failed');
        });
      }
    }, 60 * 60 * 1000);

    this.logger.info({}, 'DigestScheduler started — daily at 6 AM');
  }

  /**
   * Stop the scheduler.
   */
  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  /**
   * Manually trigger digest generation.
   */
  async run(): Promise<IntelligenceDigest> {
    const digest = generateDigest(this.db);

    this._lastDigest = digest;
    this._lastRunAt = digest.generated_at;

    this.logger.info(
      {
        goals_completed: digest.goals.completed,
        tasks_dispatched: digest.tasks.dispatched,
        fraud_scans: digest.fraud.scans_completed,
        highlights_count: digest.highlights.length,
      },
      'Intelligence digest generated',
    );

    // Broadcast via SSE
    if (this.eventBus) {
      try {
        this.eventBus.publish('digest:generated', {
          summary: digest.highlights.join('; '),
          period_start: digest.period_start,
          period_end: digest.period_end,
        });
      } catch { /* non-critical */ }
    }

    return digest;
  }

  /**
   * Get the most recent digest.
   */
  get lastDigest(): IntelligenceDigest | null {
    return this._lastDigest;
  }

  /**
   * Get when the last digest was generated.
   */
  get lastRunAt(): string | null {
    return this._lastRunAt;
  }

  /**
   * Check if the scheduler is running.
   */
  get isRunning(): boolean {
    return this.timer !== null;
  }
}
