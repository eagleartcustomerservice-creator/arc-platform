/**
 * Redis / BullMQ Queue Adapter
 *
 * Production-grade job queue backed by Redis (via BullMQ).
 * Provides persistence, retries, concurrency control, and multi-instance safety.
 *
 * Required env vars:
 *   REDIS_URL              – Redis connection string (redis://host:port)
 *   QUEUE_CONCURRENCY      – Jobs processed in parallel per queue (default 5)
 *
 * Install: npm i bullmq ioredis
 */

import { randomUUID } from 'crypto';
import type { QueueAdapter, JobHandler, JobPayload, JobOptions, QueueProvider } from './types.js';

// Lazy-loaded BullMQ — keeps module importable without deps installed
let _Queue: any = null;
let _Worker: any = null;

async function loadBullMQ() {
  if (_Queue) return;
  try {
    // @ts-ignore — optional dependency, lazy-loaded at runtime
    const mod = await import('bullmq');
    _Queue = mod.Queue;
    _Worker = mod.Worker;
  } catch {
    throw new Error('Redis queue adapter requires bullmq and ioredis. Install: npm i bullmq ioredis');
  }
}

function getRedisConnection() {
  const url = process.env.REDIS_URL || 'redis://localhost:6379';
  return { url };
}

export class RedisQueueAdapter implements QueueAdapter {
  readonly provider: QueueProvider = 'redis';
  private queues = new Map<string, any>();
  private workers = new Map<string, any>();
  private handlers = new Map<string, JobHandler>();
  private logger: any;
  private concurrency: number;

  constructor(logger?: any) {
    this.logger = logger || console;
    this.concurrency = parseInt(process.env.QUEUE_CONCURRENCY || '5', 10);
  }

  registerQueue(name: string, handler: JobHandler): void {
    this.handlers.set(name, handler);
  }

  async enqueue(queueName: string, payload: JobPayload, options: JobOptions = {}): Promise<string> {
    await loadBullMQ();

    let queue = this.queues.get(queueName);
    if (!queue) {
      queue = new _Queue(queueName, { connection: getRedisConnection() });
      this.queues.set(queueName, queue);
    }

    const jobId = options.deduplicationKey || randomUUID();

    await queue.add(queueName, payload, {
      jobId,
      delay: options.delay || 0,
      attempts: options.attempts || 3,
      priority: options.priority || 0,
      backoff: { type: 'exponential', delay: 2000 },
      removeOnComplete: { age: 86400, count: 1000 }, // Keep 1 day or 1000 jobs
      removeOnFail: { age: 604800, count: 5000 }, // Keep 7 days or 5000 failed
    });

    return jobId;
  }

  async getQueueDepth(queueName: string): Promise<number> {
    const queue = this.queues.get(queueName);
    if (!queue) return 0;
    const counts = await queue.getJobCounts('waiting', 'active', 'delayed');
    return (counts.waiting || 0) + (counts.active || 0) + (counts.delayed || 0);
  }

  async start(): Promise<void> {
    await loadBullMQ();
    const connection = getRedisConnection();

    for (const [name, handler] of this.handlers) {
      const worker = new _Worker(
        name,
        async (job: any) => {
          const start = Date.now();
          try {
            const result = await handler(job.data, this.logger);
            this.logger.info?.(
              {
                queue: name,
                jobId: job.id,
                attempt: job.attemptsMade + 1,
                duration_ms: Date.now() - start,
              },
              'Job completed',
            );
            return result;
          } catch (err: any) {
            this.logger.error?.(
              {
                queue: name,
                jobId: job.id,
                attempt: job.attemptsMade + 1,
                error: err.message,
              },
              'Job failed',
            );
            throw err;
          }
        },
        { connection, concurrency: this.concurrency },
      );

      this.workers.set(name, worker);

      // Also create the queue instance for depth queries
      if (!this.queues.has(name)) {
        this.queues.set(name, new _Queue(name, { connection }));
      }
    }

    this.logger.info?.(
      {
        provider: 'redis',
        queues: [...this.handlers.keys()],
        concurrency: this.concurrency,
      },
      'Redis queue adapter started',
    );
  }

  async stop(): Promise<void> {
    const closePromises: Promise<void>[] = [];

    for (const [, worker] of this.workers) {
      closePromises.push(worker.close());
    }
    for (const [, queue] of this.queues) {
      closePromises.push(queue.close());
    }

    await Promise.allSettled(closePromises);
    this.workers.clear();
    this.queues.clear();
  }
}

export default RedisQueueAdapter;
