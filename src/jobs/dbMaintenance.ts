/**
 * Database Maintenance Job
 *
 * Automated SQLite maintenance for production health:
 *   - Hourly WAL checkpoint (prevents unbounded WAL growth)
 *   - Daily ANALYZE (keeps query planner statistics fresh)
 *   - PRAGMA tuning on startup (cache size, sync mode, mmap)
 *
 * Pattern mirrors SLAWatchdog: start()/stop() lifecycle, idempotent.
 */

export interface DBMaintenanceConfig {
  checkpointIntervalMs: number;
  analyzeIntervalMs: number;
  cacheSizeMB: number;
  enabled: boolean;
}

const DEFAULT_CONFIG: DBMaintenanceConfig = {
  checkpointIntervalMs: 3_600_000, // 1 hour
  analyzeIntervalMs: 86_400_000, // 24 hours
  cacheSizeMB: 64,
  enabled: true,
};

export interface CheckpointResult {
  walPages: number;
  pagesCheckpointed: number;
}

export class DBMaintenanceWorker {
  private db: any;
  private logger: any;
  private config: DBMaintenanceConfig;
  private checkpointTimer: NodeJS.Timeout | null = null;
  private analyzeTimer: NodeJS.Timeout | null = null;
  private running = false;
  private checkpointCount = 0;
  private analyzeCount = 0;

  constructor(db: any, config: Partial<DBMaintenanceConfig> = {}, logger?: any) {
    this.db = db;
    this.logger = logger || console;
    this.config = { ...DEFAULT_CONFIG, ...config };
  }

  /**
   * Start the maintenance loops.
   * Idempotent — calling start() twice logs a warning.
   */
  start(): void {
    if (!this.config.enabled) {
      this.logger.info('Database maintenance disabled');
      return;
    }

    if (this.running) {
      this.logger.warn('Database maintenance already running — ignoring duplicate start()');
      return;
    }

    this.running = true;

    // Tune PRAGMAs immediately on start
    this.tunePragmas();

    // Checkpoint timer (hourly by default)
    this.checkpointTimer = setInterval(() => this.checkpoint(), this.config.checkpointIntervalMs);
    this.checkpointTimer.unref();

    // ANALYZE timer (daily by default)
    this.analyzeTimer = setInterval(() => this.analyze(), this.config.analyzeIntervalMs);
    this.analyzeTimer.unref();

    this.logger.info(
      {
        checkpoint_interval_ms: this.config.checkpointIntervalMs,
        analyze_interval_ms: this.config.analyzeIntervalMs,
        cache_size_mb: this.config.cacheSizeMB,
      },
      'Database maintenance started',
    );
  }

  /**
   * Stop all maintenance timers.
   */
  stop(): void {
    if (this.checkpointTimer) {
      clearInterval(this.checkpointTimer);
      this.checkpointTimer = null;
    }
    if (this.analyzeTimer) {
      clearInterval(this.analyzeTimer);
      this.analyzeTimer = null;
    }
    this.running = false;
    this.logger.info(
      { checkpoints_run: this.checkpointCount, analyzes_run: this.analyzeCount },
      'Database maintenance stopped',
    );
  }

  /**
   * Whether maintenance is currently running.
   */
  isRunning(): boolean {
    return this.running;
  }

  /**
   * Tune SQLite PRAGMAs for production performance.
   * Safe to call multiple times (idempotent).
   */
  tunePragmas(): Record<string, string | number> {
    const applied: Record<string, string | number> = {};

    try {
      // cache_size: negative value = KB (e.g., -65536 = 64MB)
      const cacheSizeKB = -(this.config.cacheSizeMB * 1024);
      this.db.pragma(`cache_size = ${cacheSizeKB}`);
      applied.cache_size = cacheSizeKB;

      // synchronous: NORMAL is safe with WAL mode (fsync on checkpoint, not every commit)
      this.db.pragma('synchronous = NORMAL');
      applied.synchronous = 'NORMAL';

      // mmap_size: 256MB memory-mapped I/O for faster reads
      this.db.pragma('mmap_size = 268435456');
      applied.mmap_size = 268435456;

      // temp_store: keep temporary tables in memory
      this.db.pragma('temp_store = MEMORY');
      applied.temp_store = 'MEMORY';

      this.logger.info({ pragmas: applied }, 'SQLite PRAGMAs tuned');
    } catch (err: any) {
      this.logger.error({ error: err.message }, 'Failed to tune PRAGMAs');
    }

    return applied;
  }

  /**
   * Run a WAL checkpoint (PASSIVE — non-blocking).
   * Returns the number of WAL pages and pages checkpointed.
   */
  checkpoint(): CheckpointResult {
    try {
      // PRAGMA wal_checkpoint(PASSIVE) returns: [busy, log, checkpointed]
      const result = this.db.pragma('wal_checkpoint(PASSIVE)');
      const row = Array.isArray(result) ? result[0] : result;

      // In :memory: databases, checkpoint returns -1 (not applicable)
      const rawWalPages = row?.log ?? 0;
      const rawCheckpointed = row?.checkpointed ?? 0;
      const walPages = rawWalPages < 0 ? 0 : rawWalPages;
      const pagesCheckpointed = rawCheckpointed < 0 ? 0 : rawCheckpointed;

      this.checkpointCount++;

      this.logger.info(
        { wal_pages: walPages, pages_checkpointed: pagesCheckpointed, total_checkpoints: this.checkpointCount },
        'WAL checkpoint complete',
      );

      return { walPages, pagesCheckpointed };
    } catch (err: any) {
      this.logger.error({ error: err.message }, 'WAL checkpoint failed');
      return { walPages: 0, pagesCheckpointed: 0 };
    }
  }

  /**
   * Run ANALYZE to update query planner statistics.
   */
  analyze(): void {
    try {
      this.db.exec('ANALYZE');
      this.analyzeCount++;

      this.logger.info({ total_analyzes: this.analyzeCount }, 'ANALYZE complete — query planner statistics updated');
    } catch (err: any) {
      this.logger.error({ error: err.message }, 'ANALYZE failed');
    }
  }

  /**
   * Get maintenance stats (for health checks / diagnostics).
   */
  getStats(): {
    running: boolean;
    checkpoint_interval_ms: number;
    analyze_interval_ms: number;
    checkpoints_run: number;
    analyzes_run: number;
  } {
    return {
      running: this.running,
      checkpoint_interval_ms: this.config.checkpointIntervalMs,
      analyze_interval_ms: this.config.analyzeIntervalMs,
      checkpoints_run: this.checkpointCount,
      analyzes_run: this.analyzeCount,
    };
  }
}
