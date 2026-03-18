/**
 * SLA Watchdog Job
 *
 * Polls for print orders that have exceeded their SLA deadline
 * and marks them as breached. Runs on a configurable interval.
 *
 * Pattern mirrors WebhookOutboxWorker: start()/stop() lifecycle.
 */

import { checkBreaches } from '../services/slaEnforcement.js';

export interface SLAWatchdogConfig {
  intervalMs: number;
  enabled: boolean;
}

const DEFAULT_CONFIG: SLAWatchdogConfig = {
  intervalMs: 60_000, // 1 minute
  enabled: true,
};

export class SLAWatchdog {
  private db: any;
  private logger: any;
  private config: SLAWatchdogConfig;
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(db: any, config: Partial<SLAWatchdogConfig> = {}, logger?: any) {
    this.db = db;
    this.logger = logger || console;
    this.config = { ...DEFAULT_CONFIG, ...config };
  }

  /**
   * Start the watchdog polling loop.
   * Idempotent — calling start() twice logs a warning.
   */
  start(): void {
    if (this.running) {
      this.logger.warn('SLA watchdog already running — ignoring duplicate start()');
      return;
    }

    this.running = true;

    // Run immediately on start
    this.poll();

    // Then on interval
    this.timer = setInterval(() => this.poll(), this.config.intervalMs);

    this.logger.info({ interval_ms: this.config.intervalMs }, 'SLA watchdog started');
  }

  /**
   * Stop the polling loop.
   */
  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    this.running = false;
    this.logger.info('SLA watchdog stopped');
  }

  /**
   * Whether the watchdog is currently running.
   */
  isRunning(): boolean {
    return this.running;
  }

  /**
   * Single poll iteration: check for SLA breaches.
   */
  private poll(): void {
    try {
      const breachCount = checkBreaches(this.db, this.logger);
      if (breachCount > 0) {
        this.logger.warn({ breaches_detected: breachCount }, 'SLA watchdog detected breaches');
      }
    } catch (err: any) {
      this.logger.error({ error: err.message }, 'SLA watchdog poll failed');
    }
  }

  /**
   * Get watchdog stats (for health checks).
   */
  getStats(): { running: boolean; interval_ms: number } {
    return {
      running: this.running,
      interval_ms: this.config.intervalMs,
    };
  }
}
