/**
 * Queue Job Registration — wires background jobs to the queue adapter.
 *
 * When QUEUE_PROVIDER=redis, these jobs run through BullMQ with:
 *   - Persistent job storage (survives restarts)
 *   - Distributed processing (multi-instance safe)
 *   - Automatic retries with exponential backoff
 *   - Priority queues and concurrency control
 *
 * When QUEUE_PROVIDER=local, jobs still run via timers (no change).
 * This module provides the bridge for Redis activation.
 *
 * Queue Names:
 *   email-send          — Email delivery (from email_queue table)
 *   cdc-export          — Change data capture export
 *   webhook-deliver     — Outbound webhook delivery
 *   holder-rewards      — Holder reward unlock processing
 */

import type { QueueAdapter } from './types.js';

export async function registerQueueJobs(queue: QueueAdapter, db: any, log: any): Promise<void> {
  // Only register handlers for Redis adapter — local adapter uses timers
  if (queue.provider !== 'redis') {
    log.info({ provider: queue.provider }, 'Queue provider is local — jobs use timers');
    return;
  }

  log.info('Registering background jobs with Redis queue adapter...');

  // ── Email Delivery ───────────────────────────────────────────────────────
  queue.registerQueue('email-send', async (payload: any, logger: any) => {
    try {
      const { EmailServiceImpl } = await import('../emailService-impl.js');
      const emailService = new EmailServiceImpl(db, logger);
      const result = await emailService.processQueue(payload?.batchSize || 20);
      return result;
    } catch {
      // Email service may not be enabled
      return { skipped: true };
    }
  });

  // ── CDC Export ───────────────────────────────────────────────────────────
  queue.registerQueue('cdc-export', async (_payload: any, logger: any) => {
    const { CDCWorker } = await import('../../jobs/cdcWorker.js');
    const worker = new CDCWorker(db, {}, logger);
    await worker.forceProcess();
    return { exported: true };
  });

  // ── Webhook Delivery ─────────────────────────────────────────────────────
  queue.registerQueue('webhook-deliver', async (payload: any, logger: any) => {
    const { WebhookOutboxWorker } = await import('../../jobs/webhookOutboxWorker.js');
    const httpClient = async (url: string, options: any) => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), options.timeout);
      try {
        const res = await fetch(url, {
          method: options.method,
          headers: options.headers,
          body: options.body,
          signal: controller.signal,
        });
        const body = await res.text();
        return { status: res.status, body };
      } finally {
        clearTimeout(timer);
      }
    };

    const worker = new WebhookOutboxWorker(
      db,
      {
        batchSize: payload?.batchSize || 50,
        intervalMs: 0, // Single pass
        httpClient,
      },
      logger,
    );
    const processed = await worker.processBatch();
    return { delivered: processed };
  });

  // ── Holder Rewards ───────────────────────────────────────────────────────
  queue.registerQueue('holder-rewards', async (_payload: any, logger: any) => {
    const { runHolderRewardJob } = await import('../../jobs/holderRewardUnlock.js');
    const result = await runHolderRewardJob(logger);
    return result;
  });

  // Start all workers
  await queue.start();

  log.info(
    {
      provider: 'redis',
      registeredQueues: ['email-send', 'cdc-export', 'webhook-deliver', 'holder-rewards'],
    },
    'All queue jobs registered and workers started',
  );
}

/**
 * Enqueue recurring jobs — called on a timer to feed the queue.
 * Used with Redis adapter to replace native setInterval-based jobs.
 */
export async function enqueueRecurringJobs(queue: QueueAdapter, log: any): Promise<NodeJS.Timeout | null> {
  if (queue.provider !== 'redis') return null;

  // Schedule recurring jobs using the queue
  const schedules = [
    { name: 'email-send', intervalMs: 10_000, priority: 2 }, // Every 10 sec
    { name: 'webhook-deliver', intervalMs: 5_000, priority: 3 }, // Every 5 sec
    { name: 'cdc-export', intervalMs: 60_000, priority: 5 }, // Every 1 min
    { name: 'holder-rewards', intervalMs: 86_400_000, priority: 10 }, // Daily
  ];

  // Enqueue initial batch
  for (const sched of schedules) {
    try {
      await queue.enqueue(
        sched.name,
        { timestamp: Date.now() },
        {
          priority: sched.priority,
          deduplicationKey: `recurring-${sched.name}`,
        },
      );
    } catch (err: any) {
      log.warn({ queue: sched.name, error: err.message }, 'Failed to enqueue recurring job');
    }
  }

  // Re-enqueue on interval
  const timer = setInterval(async () => {
    for (const sched of schedules) {
      try {
        const depth = await queue.getQueueDepth(sched.name);
        if (depth < 2) {
          // Don't pile up
          await queue.enqueue(
            sched.name,
            { timestamp: Date.now() },
            {
              priority: sched.priority,
            },
          );
        }
      } catch {
        // Non-fatal
      }
    }
  }, 30_000); // Check every 30 seconds

  log.info({ schedules: schedules.map((s) => s.name) }, 'Recurring job scheduler started');
  return timer;
}
