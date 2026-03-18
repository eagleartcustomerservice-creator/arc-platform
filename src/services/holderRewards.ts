import { randomUUID } from 'crypto';

/**
 * Holder Rewards Service
 *
 * Tracks time-based utility unlocks for token holders
 * - OE-D: 30-day early access, 60-day poll participation
 * - LE-D: 30-day editorial license, 60-day governance vote
 * - ME-D: Immediate steward access + commercial license
 */

export interface UtilityGrant {
  grantId: string;
  tier: string;
  utilityType: string;
  privilegeLevel: string;
  timeUnlockDays: number;
}

export class HolderRewardsService {
  private db: any;
  private logger: any;

  constructor(db: any, logger?: any) {
    this.db = db;
    this.logger = logger || console;
  }

  /**
   * Update time_held_days for a token
   */
  updateHolderDuration(tokenId: string): number {
    const token: any = this.db.prepare('SELECT * FROM tokens WHERE token_id = ?').get(tokenId);

    if (!token || !token.holder_since) {
      return 0;
    }

    const holderSince = new Date(token.holder_since);
    const now = new Date();
    const daysHeld = Math.floor((now.getTime() - holderSince.getTime()) / (1000 * 60 * 60 * 24));

    // Update token
    this.db.prepare('UPDATE tokens SET time_held_days = ? WHERE token_id = ?').run(daysHeld, tokenId);

    return daysHeld;
  }

  /**
   * Check for newly unlocked rewards for a token
   */
  async checkRewardUnlocks(tokenId: string): Promise<UtilityGrant[]> {
    const token: any = this.db.prepare('SELECT * FROM tokens WHERE token_id = ?').get(tokenId);

    if (!token || !token.tier) {
      return [];
    }

    // Update holder duration
    const daysHeld = this.updateHolderDuration(tokenId);

    // Get utility grants for this tier that should be unlocked
    const unlockedGrants: any[] = this.db
      .prepare(
        `
      SELECT * FROM token_utility_grants
      WHERE tier = ? AND time_unlock_days <= ? AND time_unlock_days > 0
    `,
      )
      .all(token.tier, daysHeld);

    const newlyUnlocked: UtilityGrant[] = [];

    for (const grant of unlockedGrants) {
      // Check if already granted
      const existing = this.db
        .prepare(
          `
        SELECT * FROM holder_rewards
        WHERE token_id = ? AND person_id = ? AND reward_type = ?
      `,
        )
        .get(tokenId, token.owner_person_id, grant.privilege_level);

      if (!existing) {
        // Grant new reward
        const rewardId = randomUUID();

        this.db
          .prepare(
            `
          INSERT INTO holder_rewards (reward_id, token_id, person_id, days_held, reward_type, unlocked_at)
          VALUES (?, ?, ?, ?, ?, ?)
        `,
          )
          .run(rewardId, tokenId, token.owner_person_id, daysHeld, grant.privilege_level, new Date().toISOString());

        newlyUnlocked.push({
          grantId: grant.grant_id,
          tier: grant.tier,
          utilityType: grant.utility_type,
          privilegeLevel: grant.privilege_level,
          timeUnlockDays: grant.time_unlock_days,
        });

        this.logger.info(
          {
            token_id: tokenId,
            owner: token.owner_person_id,
            reward_type: grant.privilege_level,
            days_held: daysHeld,
          },
          'Holder reward unlocked',
        );
      }
    }

    return newlyUnlocked;
  }

  /**
   * Get all utility grants for a token (current + locked)
   */
  getTokenUtilities(tokenId: string): {
    tier: string;
    currentUtilities: UtilityGrant[];
    lockedUtilities: UtilityGrant[];
    daysHeld: number;
  } | null {
    const token: any = this.db.prepare('SELECT * FROM tokens WHERE token_id = ?').get(tokenId);

    if (!token || !token.tier) {
      return null;
    }

    const daysHeld = this.updateHolderDuration(tokenId);

    // Get all grants for tier
    const allGrants: any[] = this.db
      .prepare(
        `
      SELECT * FROM token_utility_grants
      WHERE tier = ?
      ORDER BY time_unlock_days ASC
    `,
      )
      .all(token.tier);

    const currentUtilities: UtilityGrant[] = [];
    const lockedUtilities: UtilityGrant[] = [];

    for (const grant of allGrants) {
      const utility: UtilityGrant = {
        grantId: grant.grant_id,
        tier: grant.tier,
        utilityType: grant.utility_type,
        privilegeLevel: grant.privilege_level,
        timeUnlockDays: grant.time_unlock_days,
      };

      if (grant.time_unlock_days <= daysHeld) {
        currentUtilities.push(utility);
      } else {
        lockedUtilities.push(utility);
      }
    }

    return {
      tier: token.tier,
      currentUtilities,
      lockedUtilities,
      daysHeld,
    };
  }

  /**
   * Get holder rewards for a person
   */
  getHolderRewards(personId: string): any[] {
    const rewards = this.db
      .prepare(
        `
      SELECT
        hr.*,
        t.master_id,
        t.tier,
        t.edition_type,
        ma.title as asset_title
      FROM holder_rewards hr
      JOIN tokens t ON hr.token_id = t.token_id
      LEFT JOIN master_assets ma ON t.master_id = ma.master_id
      WHERE hr.person_id = ?
      ORDER BY hr.unlocked_at DESC
    `,
      )
      .all(personId);

    return rewards;
  }

  /**
   * Batch update holder durations for all active tokens
   * (called by cron job)
   */
  async batchUpdateHolderDurations(): Promise<{
    updated: number;
    rewardsUnlocked: number;
  }> {
    const activeTokens: any[] = this.db
      .prepare(
        `
      SELECT token_id FROM tokens
      WHERE holder_since IS NOT NULL
        AND status IN ('minted', 'reserved', 'sold')
    `,
      )
      .all();

    let updated = 0;
    let rewardsUnlocked = 0;

    // Keep a sequential loop to avoid DB lock contention with better-sqlite3.
    for (const token of activeTokens) {
      try {
        this.updateHolderDuration(token.token_id);
        const newRewards = await this.checkRewardUnlocks(token.token_id);
        rewardsUnlocked += newRewards.length;
        updated++;
      } catch (error: any) {
        this.logger.error(
          {
            token_id: token.token_id,
            error: error.message,
          },
          'Failed to update holder duration',
        );
      }
    }

    this.logger.info(
      {
        updated,
        rewards_unlocked: rewardsUnlocked,
      },
      'Batch holder duration update complete',
    );

    return { updated, rewardsUnlocked };
  }

  /**
   * Reset holder since when token is transferred
   */
  resetHolderDuration(tokenId: string, newOwnerId: string): void {
    const now = new Date().toISOString();

    this.db
      .prepare(
        `
      UPDATE tokens
      SET holder_since = ?, time_held_days = 0, owner_person_id = ?
      WHERE token_id = ?
    `,
      )
      .run(now, newOwnerId, tokenId);

    this.logger.info(
      {
        token_id: tokenId,
        new_owner: newOwnerId,
      },
      'Holder duration reset on transfer',
    );
  }
}

export default HolderRewardsService;
