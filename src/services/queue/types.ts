/**
 * Job Queue — Type Definitions
 *
 * Provider-agnostic interface for background job processing.
 * Implementations:
 *   - LocalQueueAdapter   (dev/test — in-process, no external deps)
 *   - RedisQueueAdapter   (prod   — BullMQ over Redis)
 */

export interface JobPayload {
  [key: string]: any;
}

export interface JobOptions {
  /** Delay before processing (ms) */
  delay?: number;
  /** Max retry attempts (default 3) */
  attempts?: number;
  /** Priority (lower = higher priority, default 0) */
  priority?: number;
  /** Job deduplication key — prevents duplicate enqueue */
  deduplicationKey?: string;
}

export interface JobResult {
  jobId: string;
  status: 'completed' | 'failed';
  result?: any;
  error?: string;
  duration_ms?: number;
}

export interface JobHandler<T extends JobPayload = JobPayload> {
  (payload: T, logger?: any): Promise<any>;
}

export type QueueProvider = 'local' | 'redis';

export interface QueueAdapter {
  readonly provider: QueueProvider;

  /** Register a named queue with its handler */
  registerQueue(name: string, handler: JobHandler): void;

  /** Enqueue a job for async processing */
  enqueue(queueName: string, payload: JobPayload, options?: JobOptions): Promise<string>;

  /** Get current queue depth */
  getQueueDepth(queueName: string): Promise<number>;

  /** Start processing jobs (call after all queues registered) */
  start(): Promise<void>;

  /** Graceful shutdown — finish in-flight, stop accepting */
  stop(): Promise<void>;
}
