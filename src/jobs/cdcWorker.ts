import fs from 'fs';
import path from 'path';

/**
 * CDC Worker
 *
 * Change Data Capture worker that exports events to lakehouse format.
 * Runs periodically to export new events to Parquet files for analytics.
 */

export interface CDCConfig {
  exportDir: string; // Base directory for exports
  batchSize: number; // Events per batch
  intervalMs: number; // How often to run
  format: 'ndjson' | 'csv'; // Export format
}

export class CDCWorker {
  private db: any;
  private logger: any;
  private config: CDCConfig;
  private timer: NodeJS.Timeout | null = null;

  constructor(db: any, config: Partial<CDCConfig> = {}, logger?: any) {
    this.db = db;
    this.logger = logger || console;
    this.config = {
      exportDir: config.exportDir || path.join(process.cwd(), 'data', 'lake'),
      batchSize: config.batchSize || 1000,
      intervalMs: config.intervalMs || 60000, // 1 minute
      format: config.format || 'ndjson',
    };

    // Backward compatibility: remap deprecated 'json' to 'ndjson'
    if ((this.config.format as any) === 'json') {
      this.logger.warn('CDC format "json" is deprecated, use "ndjson". Auto-remapping.');
      this.config.format = 'ndjson';
    }

    // Ensure export directory exists
    this.ensureExportDirectory();
  }

  /**
   * Start the CDC worker
   */
  start(): void {
    if (this.timer) {
      this.logger.warn('CDC worker already running');
      return;
    }

    this.logger.info(
      {
        export_dir: this.config.exportDir,
        batch_size: this.config.batchSize,
        interval_ms: this.config.intervalMs,
        format: this.config.format,
      },
      'Starting CDC worker',
    );

    // Run immediately
    this.processEvents().catch((err) => {
      this.logger.error({ error: err.message }, 'CDC worker error');
    });

    // Then run on interval
    this.timer = setInterval(() => {
      this.processEvents().catch((err) => {
        this.logger.error({ error: err.message }, 'CDC worker error');
      });
    }, this.config.intervalMs);
  }

  /**
   * Stop the CDC worker
   */
  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
      this.logger.info('CDC worker stopped');
    }
  }

  /**
   * Read CDC cursor state.
   */
  private getCursor(): { lastProcessedEventId: string | null; lastProcessedAt: string | null } {
    const cursor: any = this.db
      .prepare(
        `
      SELECT last_processed_event_id, last_processed_at
      FROM event_cursor
      WHERE cursor_id = 1
    `,
      )
      .get();

    return {
      lastProcessedEventId: cursor?.last_processed_event_id || null,
      lastProcessedAt: cursor?.last_processed_at || null,
    };
  }

  /**
   * Fetch unprocessed events using a stable two-part cursor:
   * occurred_at (primary) + event_id (tiebreaker).
   */
  private fetchUnprocessedEvents(limit: number): any[] {
    const { lastProcessedEventId, lastProcessedAt } = this.getCursor();

    if (lastProcessedAt && lastProcessedEventId) {
      return this.db
        .prepare(
          `
        SELECT * FROM domain_event
        WHERE occurred_at > ?
           OR (occurred_at = ? AND event_id > ?)
        ORDER BY occurred_at ASC, event_id ASC
        LIMIT ?
      `,
        )
        .all(lastProcessedAt, lastProcessedAt, lastProcessedEventId, limit);
    }

    if (lastProcessedAt) {
      return this.db
        .prepare(
          `
        SELECT * FROM domain_event
        WHERE occurred_at > ?
        ORDER BY occurred_at ASC, event_id ASC
        LIMIT ?
      `,
        )
        .all(lastProcessedAt, limit);
    }

    // Legacy fallback for cursors that only have event_id populated.
    if (lastProcessedEventId) {
      return this.db
        .prepare(
          `
        SELECT * FROM domain_event
        WHERE event_id > ?
        ORDER BY occurred_at ASC, event_id ASC
        LIMIT ?
      `,
        )
        .all(lastProcessedEventId, limit);
    }

    return this.db
      .prepare(
        `
      SELECT * FROM domain_event
      ORDER BY occurred_at ASC, event_id ASC
      LIMIT ?
    `,
      )
      .all(limit);
  }

  /**
   * Count unprocessed events using the same cursor predicate as fetchUnprocessedEvents.
   */
  private countUnprocessedEvents(): number {
    const { lastProcessedEventId, lastProcessedAt } = this.getCursor();

    if (lastProcessedAt && lastProcessedEventId) {
      const row: any = this.db
        .prepare(
          `
        SELECT COUNT(*) as count FROM domain_event
        WHERE occurred_at > ?
           OR (occurred_at = ? AND event_id > ?)
      `,
        )
        .get(lastProcessedAt, lastProcessedAt, lastProcessedEventId);
      return Number(row?.count || 0);
    }

    if (lastProcessedAt) {
      const row: any = this.db
        .prepare(
          `
        SELECT COUNT(*) as count FROM domain_event
        WHERE occurred_at > ?
      `,
        )
        .get(lastProcessedAt);
      return Number(row?.count || 0);
    }

    if (lastProcessedEventId) {
      const row: any = this.db
        .prepare(
          `
        SELECT COUNT(*) as count FROM domain_event
        WHERE event_id > ?
      `,
        )
        .get(lastProcessedEventId);
      return Number(row?.count || 0);
    }

    const row: any = this.db
      .prepare(
        `
      SELECT COUNT(*) as count FROM domain_event
    `,
      )
      .get();
    return Number(row?.count || 0);
  }

  /**
   * Persist cursor to the last exported event.
   */
  private updateCursor(lastEvent: any): void {
    const lastEventId = String(lastEvent.event_id);
    const lastOccurredAt = String(lastEvent.occurred_at || new Date().toISOString());

    this.db
      .prepare(
        `
      UPDATE event_cursor
      SET last_processed_event_id = ?,
          last_processed_at = ?
      WHERE cursor_id = 1
    `,
      )
      .run(lastEventId, lastOccurredAt);
  }

  /**
   * Process new events
   */
  private async processEvents(): Promise<void> {
    const startTime = Date.now();

    try {
      // Get new events based on stable cursor ordering.
      const events: any[] = this.fetchUnprocessedEvents(this.config.batchSize);

      if (events.length === 0) {
        this.logger.debug('No new events to process');
        return;
      }

      // Export events
      await this.exportEvents(events);

      // Update cursor to the last exported event.
      const lastEvent = events[events.length - 1];
      this.updateCursor(lastEvent);

      const duration = Date.now() - startTime;

      this.logger.info(
        {
          events_processed: events.length,
          duration_ms: duration,
          last_event_id: String(lastEvent.event_id),
        },
        'CDC batch processed',
      );
    } catch (err: any) {
      this.logger.error(
        {
          error: err.message,
          stack: err.stack,
        },
        'Failed to process CDC batch',
      );
      throw err;
    }
  }

  /**
   * Export events to lakehouse format
   */
  private async exportEvents(events: any[]): Promise<void> {
    if (events.length === 0) return;

    // Parse JSON fields
    const parsed = events.map((event) => ({
      ...event,
      event_data: JSON.parse(event.event_data),
      metadata: event.metadata ? JSON.parse(event.metadata) : null,
    }));

    // Group by partition key (date)
    const byPartition = this.groupByPartition(parsed);

    // Export each partition
    for (const [partitionKey, partitionEvents] of Object.entries(byPartition)) {
      await this.exportPartition(partitionKey, partitionEvents);
    }
  }

  /**
   * Group events by partition key
   */
  private groupByPartition(events: any[]): Record<string, any[]> {
    const grouped: Record<string, any[]> = {};

    for (const event of events) {
      const key = event.partition_key;
      if (!grouped[key]) {
        grouped[key] = [];
      }
      grouped[key].push(event);
    }

    return grouped;
  }

  /**
   * Export a partition to disk
   */
  private async exportPartition(partitionKey: string, events: any[]): Promise<void> {
    const partitionDir = path.join(this.config.exportDir, 'events', partitionKey);

    // Ensure partition directory exists
    if (!fs.existsSync(partitionDir)) {
      fs.mkdirSync(partitionDir, { recursive: true });
    }

    const timestamp = Date.now();
    const ext = this.config.format === 'ndjson' ? 'ndjson' : this.config.format;
    const filename = `events_${timestamp}.${ext}`;
    const filePath = path.join(partitionDir, filename);

    switch (this.config.format) {
      case 'ndjson':
        await this.exportNDJSON(filePath, events);
        break;
      case 'csv':
        await this.exportCSV(filePath, events);
        break;
      default:
        throw new Error(`Unsupported export format: ${this.config.format}`);
    }

    this.logger.info(
      {
        partition_key: partitionKey,
        file_path: filePath,
        event_count: events.length,
      },
      'Partition exported',
    );
  }

  /**
   * Export to NDJSON (Newline-Delimited JSON) format
   */
  private async exportNDJSON(filePath: string, events: any[]): Promise<void> {
    // Newline-delimited JSON (NDJSON) for easy streaming
    const ndjson = events.map((event) => JSON.stringify(event)).join('\n');
    fs.writeFileSync(filePath, ndjson, 'utf8');
  }

  /**
   * Export to CSV format
   */
  private async exportCSV(filePath: string, events: any[]): Promise<void> {
    // CSV header
    const header = [
      'event_id',
      'event_type',
      'event_version',
      'occurred_at',
      'aggregate_type',
      'aggregate_id',
      'actor_id',
      'actor_type',
      'event_data',
      'correlation_id',
      'partition_key',
    ].join(',');

    // CSV rows
    const rows = events.map((event) =>
      [
        event.event_id,
        event.event_type,
        event.event_version,
        event.occurred_at,
        event.aggregate_type,
        event.aggregate_id,
        event.actor_id || '',
        event.actor_type || '',
        JSON.stringify(event.event_data).replace(/"/g, '""'), // Escape quotes
        event.correlation_id || '',
        event.partition_key,
      ].join(','),
    );

    const csv = [header, ...rows].join('\n');
    fs.writeFileSync(filePath, csv, 'utf8');
  }

  /**
   * Ensure export directory exists
   */
  private ensureExportDirectory(): void {
    if (!fs.existsSync(this.config.exportDir)) {
      fs.mkdirSync(this.config.exportDir, { recursive: true });
      this.logger.info({ dir: this.config.exportDir }, 'Created export directory');
    }
  }

  /**
   * Validate that a file is well-formed NDJSON.
   * Returns { valid, lineCount, errors }.
   */
  validateNDJSON(filePath: string): { valid: boolean; lineCount: number; errors: string[] } {
    const content = fs.readFileSync(filePath, 'utf8');
    const lines = content
      .trim()
      .split('\n')
      .filter((l) => l.length > 0);
    const errors: string[] = [];
    for (let i = 0; i < lines.length; i++) {
      try {
        JSON.parse(lines[i]);
      } catch {
        errors.push(`Line ${i + 1}: invalid JSON`);
      }
    }
    return { valid: errors.length === 0, lineCount: lines.length, errors };
  }

  /**
   * Get CDC stats
   */
  getStats(): {
    last_processed_event_id: string;
    last_processed_at: string;
    total_events: number;
    unprocessed_events: number;
  } {
    const { lastProcessedEventId, lastProcessedAt } = this.getCursor();

    const totalEvents: any = this.db
      .prepare(
        `
      SELECT COUNT(*) as count FROM domain_event
    `,
      )
      .get();

    return {
      last_processed_event_id: lastProcessedEventId || 'none',
      last_processed_at: lastProcessedAt || 'never',
      total_events: Number(totalEvents.count || 0),
      unprocessed_events: this.countUnprocessedEvents(),
    };
  }

  /**
   * Force process all unprocessed events
   */
  async forceProcess(): Promise<void> {
    this.logger.info('Force processing all unprocessed events');

    let processed = 0;
    let hasMore = true;

    while (hasMore) {
      const events: any[] = this.fetchUnprocessedEvents(this.config.batchSize);

      if (events.length === 0) {
        hasMore = false;
        break;
      }

      await this.exportEvents(events);

      const lastEvent = events[events.length - 1];
      this.updateCursor(lastEvent);

      processed += events.length;
      this.logger.info({ processed }, 'Processing batch');
    }

    this.logger.info({ total_processed: processed }, 'Force process complete');
  }
}

/**
 * Start CDC worker (called from server)
 */
export function startCDCWorker(logger: any, db: any): CDCWorker {
  const config: Partial<CDCConfig> = {
    exportDir: process.env.CDC_EXPORT_DIR || path.join(process.cwd(), 'data', 'lake'),
    batchSize: parseInt(process.env.CDC_BATCH_SIZE || '1000'),
    intervalMs: parseInt(process.env.CDC_INTERVAL_MS || '60000'),
    format: (process.env.CDC_EXPORT_FORMAT || 'ndjson') as 'ndjson' | 'csv',
  };

  const worker = new CDCWorker(db, config, logger);

  if (process.env.CDC_ENABLED !== 'false') {
    worker.start();
  } else {
    logger.info('CDC worker disabled (CDC_ENABLED=false)');
  }

  return worker;
}

export default CDCWorker;
