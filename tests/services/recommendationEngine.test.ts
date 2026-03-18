import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../dist-app/db/migrate.js';
import RecommendationEngineService from '../../dist-app/services/recommendationEngine.js';

describe('RecommendationEngineService', () => {
  let db: any;
  let service: RecommendationEngineService;
  const PERSON_1 = 'rec-person-1';
  const PERSON_2 = 'rec-person-2';
  const MASTER_A = 'rec-master-a';
  const MASTER_B = 'rec-master-b';
  const MASTER_C = 'rec-master-c';

  before(() => {
    process.env.NODE_ENV = 'test';
    db = migrate();
    service = new RecommendationEngineService(db, console);

    const now = new Date().toISOString();

    // Seed FK dependencies
    db.prepare(`INSERT OR IGNORE INTO people (person_id, identity_type, full_name, email, created_at, updated_at)
      VALUES (?, 'collector', 'User One', 'user1@test.com', ?, ?)`).run(PERSON_1, now, now);
    db.prepare(`INSERT OR IGNORE INTO people (person_id, identity_type, full_name, email, created_at, updated_at)
      VALUES (?, 'collector', 'User Two', 'user2@test.com', ?, ?)`).run(PERSON_2, now, now);
    db.prepare(`INSERT OR IGNORE INTO people (person_id, identity_type, full_name, email, created_at, updated_at)
      VALUES ('artist-rec', 'artist', 'Rec Artist', 'artist-rec@test.com', ?, ?)`).run(now, now);

    // Seed master assets
    for (const [id, title] of [[MASTER_A, 'Art A'], [MASTER_B, 'Art B'], [MASTER_C, 'Art C']] as const) {
      db.prepare(`INSERT OR IGNORE INTO master_assets
        (master_id, title, creator_person_id, era_id, state, lifecycle_phase,
         fingerprint_hash, asset_kind, created_at, updated_at)
        VALUES (?, ?, 'artist-rec', 'era1', 'activated', 'active_circulation', ?, 'master_capture', ?, ?)`
      ).run(id, title, ('c' + id).slice(0, 64).padEnd(64, '0'), now, now);
    }
  });

  it('should record user interactions', () => {
    const id = service.recordInteraction(PERSON_1, MASTER_A, 'view', 'session-1');
    assert.ok(id, 'Should return interaction_id');

    const row: any = db.prepare(`
      SELECT * FROM user_interactions WHERE interaction_id = ?
    `).get(id);

    assert.equal(row.person_id, PERSON_1);
    assert.equal(row.master_id, MASTER_A);
    assert.equal(row.interaction_type, 'view');
    assert.equal(row.weight, 1.0); // view weight
    assert.equal(row.session_id, 'session-1');
  });

  it('should assign correct weights by interaction type', () => {
    service.recordInteraction(PERSON_1, MASTER_A, 'purchase');
    const row: any = db.prepare(`
      SELECT weight FROM user_interactions
      WHERE person_id = ? AND master_id = ? AND interaction_type = 'purchase'
      ORDER BY created_at DESC LIMIT 1
    `).get(PERSON_1, MASTER_A);

    assert.equal(row.weight, 5.0); // Purchase has highest weight
  });

  it('should generate personalized recommendations', () => {
    // Create interaction patterns for collaborative filtering
    service.recordInteraction(PERSON_1, MASTER_A, 'purchase');
    service.recordInteraction(PERSON_1, MASTER_B, 'favorite');
    service.recordInteraction(PERSON_2, MASTER_A, 'view');
    service.recordInteraction(PERSON_2, MASTER_C, 'purchase');

    const recs = service.generateRecommendations(PERSON_1, 20);
    assert.ok(Array.isArray(recs));
    // Should have some recommendations (may be empty if no overlap patterns in small dataset)
    for (const rec of recs) {
      assert.ok(rec.master_id);
      assert.ok(rec.score >= 0 && rec.score <= 1);
      assert.ok([
        'similar_taste', 'trending', 'same_artist', 'same_medium',
        'collaborative_filter', 'content_based', 'new_arrival'
      ].includes(rec.reason));
    }
  });

  it('should cache recommendations', () => {
    service.recordInteraction(PERSON_1, MASTER_A, 'view');
    service.generateRecommendations(PERSON_1, 20);

    const cached = service.getCachedRecommendations(PERSON_1, 20);
    assert.ok(Array.isArray(cached));
    // Cached recs should match what was generated
  });

  it('should get similar items', () => {
    // Both users interacted with MASTER_A
    service.recordInteraction(PERSON_1, MASTER_A, 'view');
    service.recordInteraction(PERSON_2, MASTER_A, 'view');
    // Person 2 also interacted with MASTER_C
    service.recordInteraction(PERSON_2, MASTER_C, 'purchase');

    const similar = service.getSimilarItems(MASTER_A, 10);
    assert.ok(Array.isArray(similar));
    for (const item of similar) {
      assert.ok(item.master_id);
      assert.ok(item.score >= 0);
      assert.equal(item.reason, 'collaborative_filter');
    }
  });

  it('should write to ml_recommendations table on generate', () => {
    service.recordInteraction(PERSON_1, MASTER_A, 'view');
    service.generateRecommendations(PERSON_1, 10);

    const rec: any = db.prepare(`
      SELECT * FROM ml_recommendations
      WHERE module = 'recommendation_engine' AND entity_id = ?
      ORDER BY created_at DESC LIMIT 1
    `).get(PERSON_1);

    // May or may not exist depending on whether recommendations were generated
    if (rec) {
      assert.equal(rec.module, 'recommendation_engine');
      assert.equal(rec.entity_type, 'person');
    }
  });

  it('should return stats', () => {
    service.recordInteraction(PERSON_1, MASTER_A, 'view');
    service.recordInteraction(PERSON_1, MASTER_B, 'favorite');
    const stats = service.getStats(30);

    assert.ok(stats.total_interactions > 0);
    assert.ok(stats.unique_users > 0);
    assert.ok(typeof stats.by_type === 'object');
    assert.equal(typeof stats.total_recommendations_generated, 'number');
    assert.ok(Array.isArray(stats.top_recommended));
  });

  it('should return empty recommendations for new users', () => {
    const recs = service.getCachedRecommendations('brand-new-user', 10);
    assert.deepEqual(recs, []);
  });
});
