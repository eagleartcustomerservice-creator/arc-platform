import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { HubFoundingArtistService } from '../../dist-app/src/services/hubFoundingArtistService.js';

describe('HubFoundingArtistService', () => {
  let db: any;
  let service: HubFoundingArtistService;

  before(() => {
    db = new Database(':memory:');
    db.pragma('journal_mode = WAL');
    db.pragma('foreign_keys = OFF');
    db.exec(`
      CREATE TABLE IF NOT EXISTS people (person_id TEXT PRIMARY KEY, identity_type TEXT NOT NULL DEFAULT 'artist', full_name TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now')));
      CREATE TABLE IF NOT EXISTS hub_artist_tiers (person_id TEXT PRIMARY KEY, tier TEXT NOT NULL DEFAULT 'emerging' CHECK(tier IN ('founding','pioneer','established','emerging')), enrolled_at TEXT NOT NULL DEFAULT (datetime('now')), milestone_count INTEGER NOT NULL DEFAULT 0, perks_json TEXT, updated_at TEXT NOT NULL DEFAULT (datetime('now')));
      CREATE TABLE IF NOT EXISTS hub_artist_milestones (milestone_id TEXT PRIMARY KEY, person_id TEXT NOT NULL, milestone_type TEXT NOT NULL CHECK(milestone_type IN ('first_asset','first_sale','first_exhibition','quality_threshold','community_contribution','ten_assets','hundred_sales','institutional_recognition')), detail_json TEXT, achieved_at TEXT NOT NULL DEFAULT (datetime('now')));
    `);
    service = new HubFoundingArtistService(db);
  });

  after(() => db.close());

  beforeEach(() => {
    db.exec('DELETE FROM hub_artist_milestones');
    db.exec('DELETE FROM hub_artist_tiers');
    db.exec('DELETE FROM people');
    db.prepare('INSERT INTO people (person_id, identity_type, full_name, updated_at) VALUES (?, ?, ?, ?)').run('p1', 'artist', 'Alice', new Date().toISOString());
    db.prepare('INSERT INTO people (person_id, identity_type, full_name, updated_at) VALUES (?, ?, ?, ?)').run('p2', 'artist', 'Bob', new Date().toISOString());
  });

  it('enrolls an artist with default emerging tier', () => {
    const result = service.enrollArtist('p1');
    assert.equal(result.tier, 'emerging');
    assert.equal(result.full_name, 'Alice');
  });

  it('enrolls with specific tier', () => {
    const result = service.enrollArtist('p1', 'founding');
    assert.equal(result.tier, 'founding');
  });

  it('upgrades tier (prevents downgrade)', () => {
    service.enrollArtist('p1', 'emerging');
    const ok = service.upgradeTier('p1', 'pioneer');
    assert.equal(ok.ok, true);
    const tier = service.getArtistTier('p1');
    assert.equal(tier.tier, 'pioneer');

    const fail = service.upgradeTier('p1', 'established');
    assert.equal(fail.ok, false);
  });

  it('awards milestones and increments count', () => {
    service.enrollArtist('p1');
    const ms1 = service.awardMilestone('p1', 'first_asset', { master_id: 'm1' });
    assert.ok(ms1.milestone_id);
    assert.equal(ms1.milestone_type, 'first_asset');

    // Awarding same milestone again returns existing
    const ms2 = service.awardMilestone('p1', 'first_asset');
    assert.equal(ms2.milestone_id, ms1.milestone_id);

    service.awardMilestone('p1', 'first_sale');
    const tier = service.getArtistTier('p1');
    assert.equal(tier.milestone_count, 2);
  });

  it('lists milestones for artist', () => {
    service.enrollArtist('p1');
    service.awardMilestone('p1', 'first_asset');
    service.awardMilestone('p1', 'community_contribution');
    const milestones = service.getMilestones('p1');
    assert.equal(milestones.length, 2);
  });

  it('returns founding roster sorted by tier and enrollment date', () => {
    service.enrollArtist('p1', 'founding');
    service.enrollArtist('p2', 'pioneer');
    const roster = service.getFoundingRoster();
    assert.equal(roster.length, 2);
    assert.equal(roster[0].tier, 'founding');
    assert.equal(roster[1].tier, 'pioneer');
  });

  it('returns program stats', () => {
    service.enrollArtist('p1', 'founding');
    service.enrollArtist('p2', 'emerging');
    service.awardMilestone('p1', 'first_asset');
    const stats = service.getProgramStats();
    assert.equal(stats.total_enrolled, 2);
    assert.equal(stats.founding_count, 1);
    assert.equal(stats.emerging_count, 1);
    assert.equal(stats.total_milestones, 1);
  });

  it('returns null for unenrolled artist', () => {
    const result = service.getArtistTier('nonexistent');
    assert.equal(result, null);
  });
});
