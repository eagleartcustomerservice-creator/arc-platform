/**
 * Local Queue Adapter
 *
 * In-process job queue for development and testing.
 * Jobs are processed immediately (or after a delay) using setTimeout.
 * No persistence — jobs are lost on process restart.
 */

import { randomUUID } from 'crypto';
import type { QueueAdapter, JobHandler, JobPayload, JobOptions, QueueProvider } from './types.js';

interface QueueEntry {
  handler: JobHandler;
  pending: number;
}

export class LocalQueueAdapter implements QueueAdapter {
  readonly provider: QueueProvider = 'local';
  private queues = new Map<string, QueueEntry>();
  private timers: NodeJS.Timeout[] = [];
  private running = false;
  private logger: any;
  private deduplicationSet = new Set<string>();

  constructor(logger?: any) {
    this.logger = logger || console;
  }

  registerQueue(name: string, handler: JobHandler): void {
    this.queues.set(name, { handler, pending: 0 });
  }

  async enqueue(queueName: string, payload: JobPayload, options: JobOptions = {}): Promise<string> {
    const queue = this.queues.get(queueName);
    if (!queue) {
      throw new Error(`Queue "${queueName}" not registered`);
    }

    // Deduplication check
    if (options.deduplicationKey) {
      if (this.deduplicationSet.has(options.deduplicationKey)) {
        return `dedup:${options.deduplicationKey}`;
      }
      this.deduplicationSet.add(options.deduplicationKey);
      // Auto-expire dedup keys after 5 minutes
      setTimeout(() => this.deduplicationSet.delete(options.deduplicationKey!), 300_000);
    }

    const jobId = randomUUID();
    queue.pending++;

    const execute = async () => {
      const start = Date.now();
      let attempts = 0;
      const maxAttempts = options.attempts || 3;

      while (attempts < maxAttempts) {
        attempts++;
        try {
          await queue.handler(payload, this.logger);
          this.logger.info?.(
            {
              queue: queueName,
              jobId,
              attempts,
              duration_ms: Date.now() - start,
            },
            'Job completed',
          ) ?? undefined;
          break;
        } catch (err: any) {
          if (attempts >= maxAttempts) {
            this.logger.error?.(
              {
                queue: queueName,
                jobId,
                attempts,
                error: err.message,
              },
              'Job failed (exhausted retries)',
            ) ?? undefined;
          } else {
            // Exponential backoff: 1s, 2s, 4s...
            await new Promise((r) => setTimeout(r, 1000 * Math.pow(2, attempts - 1)));
          }
        }
      }
      queue.pending--;
    };

    if (options.delay && options.delay > 0) {
      const timer = setTimeout(execute, options.delay);
      this.timers.push(timer);
    } else {
      // Process on next tick to avoid blocking the enqueue caller
      const timer = setTimeout(execute, 0);
      this.timers.push(timer);
    }

    return jobId;
  }

  async getQueueDepth(queueName: string): Promise<number> {
    return this.queues.get(queueName)?.pending || 0;
  }

  async start(): Promise<void> {
    this.running = true;
    this.logger.info?.({ provider: 'local', queues: [...this.queues.keys()] }, 'Local queue adapter started');
  }

  async stop(): Promise<void> {
    this.running = false;
    for (const timer of this.timers) {
      clearTimeout(timer);
    }
    this.timers = [];
    this.deduplicationSet.clear();
  }
}

export default LocalQueueAdapter;
