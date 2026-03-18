import { getDatabase } from '../db/migrate.js';
import HolderRewardsService from '../services/holderRewards.js';

/**
 * Holder Reward Unlock Cron Job
 *
 * Runs daily at 2 AM to:
 * - Update time_held_days for all active tokens
 * - Check for newly unlocked rewards
 * - Notify holders of new utilities
 */

function msUntilNext2AM(now: Date): number {
  const next = new Date(now);
  next.setHours(2, 0, 0, 0);
  if (next.getTime() <= now.getTime()) {
    next.setDate(next.getDate() + 1);
  }
  return next.getTime() - now.getTime();
}

/**
 * Start a lightweight scheduler that runs daily at 2:00 AM local time.
 * (Avoids external cron deps and keeps the job portable.)
 */
export function startHolderRewardCron(logger?: any) {
  const log = logger || console;

  let timeout: NodeJS.Timeout | undefined;
  let interval: NodeJS.Timeout | undefined;

  const runOnce = async () => {
    log.info('Starting holder reward unlock job');
    try {
      const db = getDatabase();
      const holderRewardsService = new HolderRewardsService(db, log);
      const result = await holderRewardsService.batchUpdateHolderDurations();
      log.info(
        {
          updated: result.updated,
          rewards_unlocked: result.rewardsUnlocked,
          completed_at: new Date().toISOString(),
        },
        'Holder reward unlock job completed',
      );
    } catch (error: any) {
      log.error({ error: error.message, stack: error.stack }, 'Holder reward unlock job failed');
    }
  };

  const scheduleNext = () => {
    const delay = msUntilNext2AM(new Date());
    timeout = setTimeout(async () => {
      await runOnce();
      // After the first run, continue every 24h.
      interval = setInterval(
        () => {
          void runOnce();
        },
        24 * 60 * 60 * 1000,
      );
    }, delay);
  };

  scheduleNext();
  log.info('Holder reward unlock job scheduled (daily at 2:00 AM)');

  return {
    stop() {
      if (timeout) clearTimeout(timeout);
      if (interval) clearInterval(interval);
    },
  };
}

// Allow manual trigger for testing
export async function runHolderRewardJob(logger?: any) {
  const log = logger || console;

  log.info('Manually triggering holder reward unlock job');

  const db = getDatabase();
  const holderRewardsService = new HolderRewardsService(db, log);

  const result = await holderRewardsService.batchUpdateHolderDurations();

  log.info(
    {
      updated: result.updated,
      rewards_unlocked: result.rewardsUnlocked,
    },
    'Manual holder reward unlock job completed',
  );

  return result;
}

export default startHolderRewardCron;
