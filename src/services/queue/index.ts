/**
 * Job Queue — Factory
 *
 * Creates the appropriate queue adapter based on environment configuration.
 *
 * QUEUE_PROVIDER=local   → In-process (dev/test)
 * QUEUE_PROVIDER=redis   → BullMQ over Redis (prod)
 */

export type { QueueAdapter, JobPayload, JobOptions, JobResult, JobHandler, QueueProvider } from './types.js';

import type { QueueAdapter } from './types.js';

export async function createQueueAdapter(logger?: any): Promise<QueueAdapter> {
  const provider = (process.env.QUEUE_PROVIDER || 'local').trim().toLowerCase();

  if (provider === 'redis') {
    const { RedisQueueAdapter } = await import('./redisAdapter.js');
    return new RedisQueueAdapter(logger);
  }

  const { LocalQueueAdapter } = await import('./localAdapter.js');
  return new LocalQueueAdapter(logger);
}

export default createQueueAdapter;
