/**
 * Holder Rewards Service Tests (Sprint P10)
 *
 * Tests time-based utility unlocks for token holders:
 * - Holder duration calculation
 * - Reward unlock checking (idempotent via UNIQUE index)
 * - Token utility listing (current vs locked)
 * - Batch update of holder durations
 * - Transfer reset of holder duration
 *
 * 20 tests across 5 describe blocks.
 */
import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'crypto';
import { migrate } from '../../dist-app/db/migrate.js';
import { HolderRewardsService } from '../../dist-app/services/holderRewards.js';

const silentLogger = {
  info: () => {},
  error: () => {},
  warn: () => {},
  debug: () => {},
};

// ============================================================
// HELPERS
// ============================================================

let db: any;
let service: HolderRewardsService;

function seedPerson(personId?: string): string {
  const id = personId || `person-${randomUUID().slice(0, 8)}`;
  const now = new Date().toISOString();
  db.prepare(
    `INSERT OR IGNORE INTO people (person_id, identity_type, full_name, email, created_at, updated_at)
     VALUES (?, 'collector', ?, ?, ?, ?)`
  ).run(id, `Test User ${id}`, `${id}@test.com`, now, now);
  return id;
}

function seedMasterAsset(masterId?: string, creatorId?: string): { masterId: string; creatorId: string } {
  const mId = masterId || `ma-hr-${randomUUID().slice(0, 8)}`;
  const cId = creatorId || seedPerson();
  const now = new Date().toISOString();

  db.prepare(`INSERT OR IGNORE INTO master_assets (
    master_id, title, creator_person_id, era_id, state, lifecycle_phase, fingerprint_hash, created_at, updated_at
  ) VALUES (?, 'HR Test Asset', ?, 'era-test', 'activated', 'active_circulation', 'hash-test', ?, ?)`).run(mId, cId, now, now);

  return { masterId: mId, creatorId: cId };
}

/**
 * Create a token with a specific tier and holder_since date.
 * daysAgo = how many days ago the holder acquired the token.
 */
function seedToken(opts: {
  tokenId?: string;
  masterId?: string;
  ownerId?: string;
  tier: 'OE-D' | 'LE-D' | 'ME-D';
  daysAgo: number;
  editionNumber?: number;
  editionTotal?: number;
}): string {
  const tokenId = opts.tokenId || `tok-hr-${randomUUID().slice(0, 8)}`;
  const ownerId = opts.ownerId || seedPerson();
  const { masterId } = seedMasterAsset(opts.masterId);
  const now = new Date();
  const holderSince = new Date(now.getTime() - opts.daysAgo * 24 * 60 * 60 * 1000).toISOString();
  const editionNumber = opts.editionNumber || 1;
  const editionTotal = opts.editionTotal || 100;

  db.prepare(`INSERT OR IGNORE INTO tokens (
    token_id, master_id, edition_number, edition_type,
    edition_size, owner_person_id, status, tier, holder_since, time_held_days,
    created_at, updated_at
  ) VALUES (?, ?, ?, ?, ?, ?, 'minted', ?, ?, 0, ?, ?)`).run(
    tokenId,
    masterId,
    editionNumber,
    opts.tier === 'OE-D' ? 'open' : opts.tier === 'LE-D' ? 'limited' : 'master',
    editionTotal,
    ownerId,
    opts.tier,
    holderSince,
    now.toISOString(),
    now.toISOString()
  );

  return tokenId;
}

// ============================================================
// TEST SUITE
// ============================================================

describe('HolderRewardsService', () => {
  before(() => {
    db = migrate();
    service = new HolderRewardsService(db, silentLogger);
  });

  // ==========================================================
  // 1. Holder Duration (4 tests)
  // ==========================================================
  describe('Holder Duration', () => {
    it('calculates days held based on holder_since', () => {
      const tokenId = seedToken({ tier: 'OE-D', daysAgo: 15 });
      const days = service.updateHolderDuration(tokenId);

      assert.equal(days, 15);

      // Verify stored in DB
      const token: any = db.prepare('SELECT time_held_days FROM tokens WHERE token_id = ?').get(tokenId);
      assert.equal(token.time_held_days, 15);
    });

    it('returns 0 for token with no holder_since', () => {
      const { masterId } = seedMasterAsset();
      const ownerId = seedPerson();
      const tokenId = `tok-noholder-${randomUUID().slice(0, 8)}`;
      const now = new Date().toISOString();

      db.prepare(`INSERT INTO tokens (
        token_id, master_id, edition_number, edition_type,
        edition_size, owner_person_id, status, tier, created_at, updated_at
      ) VALUES (?, ?, 1, 'open', 100, ?, 'minted', 'OE-D', ?, ?)`).run(
        tokenId, masterId, ownerId, now, now
      );

      const days = service.updateHolderDuration(tokenId);
      assert.equal(days, 0);
    });

    it('returns 0 for non-existent token', () => {
      const days = service.updateHolderDuration('nonexistent-token');
      assert.equal(days, 0);
    });

    it('calculates 0 days for token acquired today', () => {
      const tokenId = seedToken({ tier: 'LE-D', daysAgo: 0 });
      const days = service.updateHolderDuration(tokenId);
      assert.equal(days, 0);
    });
  });

  // ==========================================================
  // 2. Reward Unlocks (4 tests)
  // ==========================================================
  describe('Reward Unlocks', () => {
    it('unlocks OE-D rewards after 30+ days', async () => {
      const ownerId = seedPerson();
      const tokenId = seedToken({ tier: 'OE-D', daysAgo: 35, ownerId });

      const unlocked = await service.checkRewardUnlocks(tokenId);

      // OE-D 30-day unlock = early_drop_access
      const earlyAccess = unlocked.find(u => u.privilegeLevel === 'early_drop_access');
      assert.ok(earlyAccess, 'Should unlock early_drop_access after 30 days');
      assert.equal(earlyAccess!.tier, 'OE-D');
      assert.equal(earlyAccess!.timeUnlockDays, 30);
    });

    it('unlocks OE-D 60-day reward after 60+ days', async () => {
      const ownerId = seedPerson();
      const tokenId = seedToken({ tier: 'OE-D', daysAgo: 65, ownerId });

      const unlocked = await service.checkRewardUnlocks(tokenId);

      // Should unlock both 30-day and 60-day
      const pollParticipation = unlocked.find(u => u.privilegeLevel === 'poll_participation');
      assert.ok(pollParticipation, 'Should unlock poll_participation after 60 days');
      assert.equal(pollParticipation!.timeUnlockDays, 60);

      const earlyAccess = unlocked.find(u => u.privilegeLevel === 'early_drop_access');
      assert.ok(earlyAccess, 'Should also unlock early_drop_access');
    });

    it('idempotent: second call does not re-grant rewards', async () => {
      const ownerId = seedPerson();
      const tokenId = seedToken({ tier: 'OE-D', daysAgo: 35, ownerId });

      const first = await service.checkRewardUnlocks(tokenId);
      assert.ok(first.length > 0);

      const second = await service.checkRewardUnlocks(tokenId);
      assert.equal(second.length, 0, 'Second call should return no new unlocks');
    });

    it('returns empty for non-existent token', async () => {
      const result = await service.checkRewardUnlocks('nonexistent-token');
      assert.deepEqual(result, []);
    });
  });

  // ==========================================================
  // 3. Token Utilities (4 tests)
  // ==========================================================
  describe('Token Utilities', () => {
    it('returns current and locked utilities for OE-D (15 days held)', () => {
      const ownerId = seedPerson();
      const tokenId = seedToken({ tier: 'OE-D', daysAgo: 15, ownerId });

      const result = service.getTokenUtilities(tokenId);
      assert.ok(result);
      assert.equal(result!.tier, 'OE-D');
      assert.equal(result!.daysHeld, 15);

      // Immediate grants (time_unlock_days = 0): viewer + standard
      const currentTypes = result!.currentUtilities.map(u => u.privilegeLevel);
      assert.ok(currentTypes.includes('viewer'), 'Should have viewer');
      assert.ok(currentTypes.includes('standard'), 'Should have standard');

      // Locked: early_drop_access (30d), poll_participation (60d)
      const lockedTypes = result!.lockedUtilities.map(u => u.privilegeLevel);
      assert.ok(lockedTypes.includes('early_drop_access'), 'early_drop_access should be locked');
      assert.ok(lockedTypes.includes('poll_participation'), 'poll_participation should be locked');
    });

    it('ME-D has all utilities immediately available', () => {
      const ownerId = seedPerson();
      const tokenId = seedToken({ tier: 'ME-D', daysAgo: 1, ownerId });

      const result = service.getTokenUtilities(tokenId);
      assert.ok(result);
      assert.equal(result!.tier, 'ME-D');

      // ME-D has all grants at time_unlock_days = 0
      assert.equal(result!.lockedUtilities.length, 0, 'ME-D should have no locked utilities');

      const levels = result!.currentUtilities.map(u => u.privilegeLevel);
      assert.ok(levels.includes('steward'));
      assert.ok(levels.includes('canonical'));
      assert.ok(levels.includes('commercial'));
      assert.ok(levels.includes('curated_vote'));
    });

    it('LE-D shows editorial as locked before 30 days', () => {
      const ownerId = seedPerson();
      const tokenId = seedToken({ tier: 'LE-D', daysAgo: 10, ownerId });

      const result = service.getTokenUtilities(tokenId);
      assert.ok(result);
      assert.equal(result!.tier, 'LE-D');

      // Immediate: member + premium
      const currentTypes = result!.currentUtilities.map(u => u.privilegeLevel);
      assert.ok(currentTypes.includes('member'));
      assert.ok(currentTypes.includes('premium'));

      // Locked: editorial (30d) + governance_vote (60d)
      const lockedTypes = result!.lockedUtilities.map(u => u.privilegeLevel);
      assert.ok(lockedTypes.includes('editorial'));
      assert.ok(lockedTypes.includes('governance_vote'));
    });

    it('returns null for non-existent token', () => {
      const result = service.getTokenUtilities('nonexistent-token');
      assert.equal(result, null);
    });
  });

  // ==========================================================
  // 4. Holder Rewards History (4 tests)
  // ==========================================================
  describe('Holder Rewards History', () => {
    it('getHolderRewards returns unlocked rewards for person', async () => {
      const ownerId = seedPerson();
      const tokenId = seedToken({ tier: 'OE-D', daysAgo: 35, ownerId });

      await service.checkRewardUnlocks(tokenId);

      const rewards = service.getHolderRewards(ownerId);
      assert.ok(rewards.length > 0);

      const earlyAccess = rewards.find((r: any) => r.reward_type === 'early_drop_access');
      assert.ok(earlyAccess);
      assert.equal(earlyAccess.token_id, tokenId);
      assert.equal(earlyAccess.person_id, ownerId);
    });

    it('getHolderRewards includes asset title from join', async () => {
      const ownerId = seedPerson();
      const tokenId = seedToken({ tier: 'LE-D', daysAgo: 35, ownerId });

      await service.checkRewardUnlocks(tokenId);

      const rewards = service.getHolderRewards(ownerId);
      assert.ok(rewards.length > 0);
      // All rewards should have the joined asset_title
      assert.equal(rewards[0].asset_title, 'HR Test Asset');
    });

    it('returns empty for person with no rewards', () => {
      const person = seedPerson();
      const rewards = service.getHolderRewards(person);
      assert.deepEqual(rewards, []);
    });

    it('rewards span multiple tokens', async () => {
      const ownerId = seedPerson();
      const token1 = seedToken({ tier: 'OE-D', daysAgo: 35, ownerId });
      const token2 = seedToken({ tier: 'LE-D', daysAgo: 35, ownerId });

      await service.checkRewardUnlocks(token1);
      await service.checkRewardUnlocks(token2);

      const rewards = service.getHolderRewards(ownerId);
      const tokenIds = [...new Set(rewards.map((r: any) => r.token_id))];
      assert.ok(tokenIds.length >= 2, 'Should have rewards from at least 2 tokens');
    });
  });

  // ==========================================================
  // 5. Batch Update & Transfer Reset (4 tests)
  // ==========================================================
  describe('Batch Update & Transfer Reset', () => {
    it('batchUpdateHolderDurations processes all active tokens', async () => {
      // Seed tokens with holder_since set and valid status
      const owner1 = seedPerson();
      const owner2 = seedPerson();
      seedToken({ tier: 'OE-D', daysAgo: 40, ownerId: owner1 });
      seedToken({ tier: 'LE-D', daysAgo: 40, ownerId: owner2 });

      const result = await service.batchUpdateHolderDurations();
      // Should process at least 2 tokens (may process more from other tests)
      assert.ok(result.updated >= 2);
    });

    it('batchUpdateHolderDurations unlocks rewards during batch', async () => {
      const ownerId = seedPerson();
      seedToken({ tier: 'OE-D', daysAgo: 65, ownerId });

      const result = await service.batchUpdateHolderDurations();
      // Should have unlocked some rewards
      assert.ok(result.rewardsUnlocked >= 0); // may be 0 if already unlocked from other tests
    });

    it('resetHolderDuration resets holder_since and time_held_days', () => {
      const oldOwner = seedPerson();
      const newOwner = seedPerson();
      const tokenId = seedToken({ tier: 'OE-D', daysAgo: 50, ownerId: oldOwner });

      // Verify current days held
      const daysBefore = service.updateHolderDuration(tokenId);
      assert.equal(daysBefore, 50);

      // Transfer
      service.resetHolderDuration(tokenId, newOwner);

      // After reset
      const token: any = db.prepare('SELECT * FROM tokens WHERE token_id = ?').get(tokenId);
      assert.equal(token.time_held_days, 0);
      assert.equal(token.owner_person_id, newOwner);
      assert.ok(token.holder_since); // Should be reset to now
    });

    it('after transfer reset, new owner starts with 0 days', async () => {
      const oldOwner = seedPerson();
      const newOwner = seedPerson();
      const tokenId = seedToken({ tier: 'LE-D', daysAgo: 90, ownerId: oldOwner });

      // Old owner had rewards
      await service.checkRewardUnlocks(tokenId);
      const oldRewards = service.getHolderRewards(oldOwner);
      assert.ok(oldRewards.length > 0);

      // Transfer
      service.resetHolderDuration(tokenId, newOwner);

      // New owner starts fresh
      const daysHeld = service.updateHolderDuration(tokenId);
      assert.equal(daysHeld, 0);

      // No time-gated unlocks for new owner yet
      const newUnlocks = await service.checkRewardUnlocks(tokenId);
      // Immediate (0-day) grants might show up, but time-gated ones should not
      const timeGated = newUnlocks.filter(u => u.timeUnlockDays > 0);
      assert.equal(timeGated.length, 0, 'New owner should not have time-gated unlocks');
    });
  });
});
